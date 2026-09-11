'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { CRYPTO_IDS } from '@/lib/coingecko';
import { fetchPublicWallet } from '@/lib/investidor10-data';
import { getUsdBrlRate } from '@/lib/yahoo';
import {
  mapWalletAssets,
  parseWalletLink,
  type Investidor10Position,
  type Investidor10Skipped,
} from '@/lib/investidor10';

/**
 * Importação da carteira pública do Investidor 10, em DOIS PASSOS: ler e
 * revisar, depois gravar.
 *
 * A revisão no meio é a mesma do extrato da B3, e aqui pesa mais: a data de
 * compra não vem, parte da carteira dela não tem lugar aqui (Tesouro, renda
 * fixa, ativo em dólar) e gravar tudo de uma vez seria irreversível na
 * prática — ela teria de apagar posição por posição.
 *
 * O LINK NÃO É GUARDADO. Ele abre a carteira inteira da aluna para quem o
 * tiver; não há motivo para ele existir no nosso banco depois que a
 * importação terminou.
 */

const SUPPORTED_CRYPTO = new Set(Object.keys(CRYPTO_IDS));

export interface ReadWalletState {
  error: string | null;
  positions?: Investidor10Position[];
  skipped?: Investidor10Skipped[];
}

export async function readWallet(
  _prev: ReadWalletState,
  formData: FormData
): Promise<ReadWalletState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { error: 'Sessão expirada. Faça login novamente.' };
  }

  const ref = parseWalletLink(String(formData.get('link') ?? ''));
  if (!ref) {
    return {
      error:
        'Não reconheci esse link. Ele tem o formato https://investidor10.com.br/wallet/public/000000 — copie da opção de compartilhar carteira.',
    };
  }

  const result = await fetchPublicWallet(ref);
  if (!result.ok) {
    if (result.reason === 'not_found') {
      return {
        error:
          'Essa carteira não foi encontrada. Confira o número do link no Investidor 10.',
      };
    }
    if (result.reason === 'private') {
      return {
        error:
          'Essa carteira não está pública. No Investidor 10, ligue o compartilhamento da carteira e copie o link de novo.',
      };
    }
    return {
      error:
        'O Investidor 10 não respondeu agora. Tente daqui a pouco — ou traga o extrato da B3, que não depende deles.',
    };
  }

  let mapped;
  try {
    mapped = mapWalletAssets(result.payload, SUPPORTED_CRYPTO);
  } catch (cause) {
    // A mensagem do módulo já é escrita para a aluna ler. O que não pode subir
    // é erro técnico de formato.
    const message =
      cause instanceof Error && cause.message.length < 300
        ? cause.message
        : 'Não consegui ler essa carteira. Confira se o link é o da carteira pública.';
    return { error: message };
  }

  /*
   * Ativo em dólar chega com o custo em dólar e é convertido AQUI, antes da
   * revisão: a tela e o banco falam reais, como todo o resto do app.
   *
   * O câmbio é o de HOJE porque a carteira pública não expõe a data da compra
   * (o endpoint de lançamentos deles responde 401). O resultado desses ativos
   * passa a não incluir a variação do dólar desde a compra, e a tela diz isso
   * — subestimar de forma explicada é o padrão do projeto para dado que falta.
   */
  const needsFx = mapped.positions.some((position) => position.priceCurrency === 'USD');
  const rate = needsFx ? await getUsdBrlRate() : null;
  if (needsFx && rate === null) {
    return {
      error:
        'Não consegui a cotação do dólar para converter os ativos internacionais. Tente de novo em instantes.',
    };
  }

  mapped.positions = mapped.positions.map((position) =>
    position.priceCurrency === 'USD'
      ? { ...position, avgPrice: position.avgPrice * rate!, priceCurrency: 'BRL' as const }
      : position
  );

  if (mapped.positions.length === 0) {
    return {
      error:
        mapped.skipped.length > 0
          ? 'Achei a carteira, mas nenhum dos ativos dela pode ser importado — são títulos e aplicações que aqui têm caminho próprio.'
          : 'Essa carteira está vazia no Investidor 10.',
    };
  }

  /*
   * Cruza com o catálogo pelo mesmo motivo do extrato da B3: o tipo é palpite
   * de terceiro, e aqui existe a fonte de verdade. ETF não entra nessa
   * conferência porque `companies` não tem ETF — `/quote/list?type=etf` da
   * brapi devolve 400, e por isso eles nunca foram catalogados.
   */
  const { data: catalog } = await supabase
    .from('companies')
    .select('ticker,asset_type')
    .in(
      'ticker',
      // Ativo em dólar fica fora da consulta: ele não está no catálogo da B3, e
      // deixá-lo ali só abriria a chance de um código americano casar por
      // acidente e ser reclassificado como papel brasileiro.
      mapped.positions
        .filter((position) => position.assetType !== 'foreign')
        .map((position) => position.ticker)
    );

  const byTicker = new Map(
    ((catalog ?? []) as { ticker: string; asset_type: string }[]).map((row) => [
      row.ticker,
      row.asset_type,
    ])
  );

  const positions: Investidor10Position[] = mapped.positions.map((position) => {
    const known = byTicker.get(position.ticker);
    if (known === 'stock' || known === 'fii' || known === 'bdr') {
      return { ...position, assetType: known };
    }
    return position;
  });

  return { error: null, positions, skipped: mapped.skipped };
}

/**
 * O que a tela devolve para gravar.
 *
 * Vem do client, então é validado como qualquer entrada de usuária. Não há
 * escalação possível — ela já pode cadastrar o que quiser à mão —, mas número
 * fora de faixa quebraria a coluna `numeric` com erro em inglês.
 *
 * O ticker aceita dois formatos porque cripto não é código da B3: BTC tem três
 * letras e nenhum dígito.
 */
const confirmSchema = z.object({
  positions: z
    .array(
      z.object({
        ticker: z
          .string()
          .trim()
          .toUpperCase()
          .regex(/^[A-Z0-9]{1,10}$/, 'Código de ativo inválido.'),
        assetType: z.enum(['stock', 'fii', 'bdr', 'etf', 'crypto', 'foreign']),
        quantity: z.number().positive().max(1_000_000_000),
        avgPrice: z.number().positive().max(10_000_000),
      })
    )
    .min(1, 'Nenhuma posição selecionada.')
    .max(300, 'São muitas posições de uma vez.'),
});

export interface ConfirmWalletState {
  error: string | null;
  saved?: number;
}

export async function confirmWalletImport(
  _prev: ConfirmWalletState,
  formData: FormData
): Promise<ConfirmWalletState> {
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
   * INSERT, e não upsert, pela mesma razão do extrato da B3: `positions` não
   * tem unique por (user_id, ticker) de propósito, e é isso que permite dois
   * preços médios para o mesmo papel. Importar duas vezes duplica, e é a tela
   * que avisa antes; sobrescrever apagaria o lote cadastrado à mão.
   *
   * `purchase_date` vai nulo porque o Investidor 10 não expõe os lançamentos
   * na carteira pública — o endpoint deles responde 401. O cálculo de
   * proventos cai no `created_at` e subestima, que é o lado honesto de errar,
   * e a tela diz isso antes de gravar.
   */
  const { error } = await supabase.from('positions').insert(
    parsed.data.positions.map((position) => ({
      user_id: user.id,
      ticker: position.ticker,
      asset_type: position.assetType,
      quantity: position.quantity,
      avg_price: position.avgPrice,
      purchase_date: null,
    }))
  );

  if (error) {
    console.error('Falha ao gravar importação do Investidor 10', error);
    return { error: 'Não foi possível salvar as posições. Tente novamente.' };
  }

  revalidatePath('/carteira');
  revalidatePath('/resumo');
  revalidatePath('/proventos');
  return { error: null, saved: parsed.data.positions.length };
}
