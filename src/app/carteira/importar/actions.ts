'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { readFirstSheet } from '@/lib/xlsx';
import {
  classifyUnknownProducts,
  importB3Statement,
  type B3Position,
  type UnknownProducts,
} from '@/lib/b3-import';

/**
 * Importação do extrato da B3, em DOIS PASSOS: ler e revisar, depois gravar.
 *
 * A revisão no meio não é cerimônia. O extrato traz eventos societários que
 * este código não reconstrói (desdobro muda a quantidade sem mudar o custo), a
 * pessoa pode ter movimentação de anos que ela não quer trazer, e gravar 30
 * posições de uma vez sem ela ver seria irreversível na prática — teria de
 * apagar uma a uma.
 */

/** Teto do arquivo. O extrato de um ano inteiro raramente passa de 200 kB. */
const MAX_FILE_BYTES = 5 * 1024 * 1024;

export interface ParseState {
  error: string | null;
  positions?: B3Position[];
  /** Quantas linhas do arquivo não viraram posição. */
  ignored?: number;
  /** Tickers que existem no nosso catálogo — os outros a tela marca. */
  known?: string[];
  /**
   * O que apareceu no extrato e tem outro caminho aqui — Tesouro Direto e
   * renda fixa têm tabela própria, com taxa e vencimento. Sem nomear, a tela
   * dizia só "N linhas ignoradas" e quem tinha CDB concluía que a importação
   * falhou.
   */
  leftOut?: UnknownProducts;
}

export async function parseStatement(
  _prev: ParseState,
  formData: FormData
): Promise<ParseState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { error: 'Sessão expirada. Faça login novamente.' };
  }

  const file = formData.get('file');
  if (!(file instanceof File) || file.size === 0) {
    return { error: 'Escolha o arquivo Excel que você baixou na B3.' };
  }
  if (file.size > MAX_FILE_BYTES) {
    return { error: 'O arquivo passa de 5 MB — confira se é mesmo o extrato da B3.' };
  }

  let positions: B3Position[];
  let ignored: number;
  let leftOut: UnknownProducts;

  try {
    const rows = await readFirstSheet(await file.arrayBuffer());
    const result = importB3Statement(rows);
    positions = result.positions;
    ignored = result.ignored;
    leftOut = classifyUnknownProducts(result.unknownTickers);
  } catch (cause) {
    // A mensagem do módulo já é escrita para a aluna ler ("baixe o extrato de
    // movimentação em..."), então ela sobe. O que não pode subir é stack de
    // erro de ZIP corrompido.
    const message =
      cause instanceof Error && cause.message.length < 300
        ? cause.message
        : 'Não consegui ler este arquivo. Ele precisa ser o Excel do extrato de movimentação da B3, sem edições.';
    return { error: message };
  }

  if (positions.length === 0) {
    // O caso que fez a Beca reclamar: extrato só de renda fixa ou Tesouro
    // devolvia "não encontrei nenhuma compra", e a aluna concluía que a
    // importação estava quebrada. Estava certa — aqueles produtos têm seção
    // própria, e agora a mensagem diz isso.
    const named = [...leftOut.treasury, ...leftOut.fixedIncome];
    if (named.length > 0) {
      return {
        error: `Este extrato tem ${named.slice(0, 4).join(', ')} e nenhuma compra de ação ou fundo listado. Tesouro Direto e renda fixa não entram por aqui: eles têm seção própria na carteira, onde você informa taxa e vencimento.`,
      };
    }
    return {
      error:
        'Não encontrei nenhuma compra de ação ou fundo neste extrato. Confira se o período selecionado na B3 cobre as suas compras.',
    };
  }

  // Cruza com o catálogo: o `guessAssetType` do módulo puro erra em unit
  // (SAPR11 é unit de ação, não fundo), e aqui existe a fonte de verdade.
  const { data: catalog } = await supabase
    .from('companies')
    .select('ticker,asset_type')
    .in(
      'ticker',
      positions.map((position) => position.ticker)
    );

  const byTicker = new Map(
    ((catalog ?? []) as { ticker: string; asset_type: string }[]).map((row) => [
      row.ticker,
      row.asset_type,
    ])
  );

  const corrected: B3Position[] = positions.map((position) => {
    const known = byTicker.get(position.ticker);
    if (known === 'stock' || known === 'fii' || known === 'bdr') {
      return { ...position, assetType: known };
    }
    return position;
  });

  return {
    error: null,
    positions: corrected,
    ignored,
    known: [...byTicker.keys()],
    leftOut,
  };
}

/**
 * O que a tela devolve para gravar.
 *
 * Vem do client, então é validado como qualquer entrada de usuária. Não há
 * escalação possível — ela já pode cadastrar o que quiser à mão —, mas número
 * fora de faixa quebraria a coluna `numeric` do banco com erro em inglês.
 */
const confirmSchema = z.object({
  positions: z
    .array(
      z.object({
        ticker: z
          .string()
          .trim()
          .toUpperCase()
          .regex(/^[A-Z][A-Z0-9]{3}\d{1,2}$/, 'Código de ativo inválido.'),
        assetType: z.enum(['stock', 'fii', 'bdr']),
        quantity: z.number().positive().max(1_000_000_000),
        avgPrice: z.number().positive().max(10_000_000),
        purchaseDate: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .nullable(),
      })
    )
    .min(1, 'Nenhuma posição selecionada.')
    .max(300, 'São muitas posições de uma vez — importe por período.'),
});

export interface ConfirmState {
  error: string | null;
  saved?: number;
}

export async function confirmImport(
  _prev: ConfirmState,
  formData: FormData
): Promise<ConfirmState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { error: 'Sessão expirada. Faça login novamente.' };
  }

  let payload: unknown;
  try {
    payload = JSON.parse(String(formData.get('positions') ?? '[]'));
  } catch {
    return { error: 'Não consegui ler a seleção. Recarregue e tente de novo.' };
  }

  const parsed = confirmSchema.safeParse({ positions: payload });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]!.message };
  }

  /*
   * INSERT, e não upsert: `positions` não tem unique por (user_id, ticker) de
   * propósito — a tabela guarda lote a lote desde o início, e é isso que
   * permite dois preços médios para o mesmo papel. Importar duas vezes o mesmo
   * extrato duplica, e é a tela que avisa antes; sobrescrever apagaria o lote
   * que a pessoa cadastrou à mão.
   */
  const { error } = await supabase.from('positions').insert(
    parsed.data.positions.map((position) => ({
      user_id: user.id,
      ticker: position.ticker,
      asset_type: position.assetType,
      quantity: position.quantity,
      avg_price: position.avgPrice,
      purchase_date: position.purchaseDate,
    }))
  );

  if (error) {
    console.error('Falha ao gravar importação da B3', error);
    return { error: 'Não foi possível salvar as posições. Tente novamente.' };
  }

  revalidatePath('/carteira');
  revalidatePath('/resumo');
  revalidatePath('/proventos');
  return { error: null, saved: parsed.data.positions.length };
}
