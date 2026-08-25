'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { fetchPriceHistory } from '@/lib/ceiling-data';
import { isCurator } from '@/lib/curator';
import { ceilingOverrideSchema, ceilingMethodSchema } from '@/lib/schemas';

export interface CeilingOverrideActionState {
  error: string | null;
  success?: boolean;
}

const NOT_CURATOR = 'Apenas a Beca pode publicar ajustes para todas as contas.';

/**
 * Grava o payout e o lucro que se espera de uma empresa específica.
 *
 * Dois escopos: o ajuste da usuária, que só ela vê, e o da Beca (`user_id`
 * nulo), que vale pra todas — é o que faz a tabela chegar pra galera já com a
 * leitura dela, sem cada uma ter que refazer a conta.
 */
export async function saveCeilingOverride(
  _prev: CeilingOverrideActionState,
  formData: FormData
): Promise<CeilingOverrideActionState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { error: 'Sessão expirada. Faça login novamente.' };
  }

  const parsed = ceilingOverrideSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { error: parsed.error.issues[0].message };
  }

  const { ticker, payoutPercent, expectedEps, monthlyDistribution, scope } =
    parsed.data;

  // A RLS já barraria, mas o erro chegaria cru. E a checagem aqui é o que
  // garante que mexer no HTML não publica ajuste em nome da Beca.
  if (scope === 'global' && !(await isCurator(supabase, user.id))) {
    return { error: NOT_CURATOR };
  }

  // Qual ajuste vale depende do TIPO DO ATIVO, e o tipo vem do banco — nunca
  // do formulário. Sem isso, trocar um campo no HTML gravaria distribuição
  // manual numa ação (onde ela é ignorada no cálculo, mas fica no banco
  // parecendo verdade) ou payout num fundo, que não tem payout.
  const { data: company } = await supabase
    .from('companies')
    .select('asset_type')
    .eq('ticker', ticker)
    .maybeSingle();

  const isFund = (company as { asset_type: string } | null)?.asset_type === 'fii';

  if (isFund && payoutPercent !== undefined) {
    return { error: 'Fundo não tem payout: o teto sai da distribuição paga.' };
  }
  if (!isFund && monthlyDistribution !== undefined) {
    return {
      error: 'Distribuição mensal só se ajusta em fundo. Em ação, ajuste o lucro por ação.',
    };
  }
  if (!isFund && payoutPercent === undefined) {
    return { error: 'Informe o payout.' };
  }

  // O anual é o que a conta do teto consome e o que `dividends_12m` guarda —
  // manter as duas grandezas na mesma unidade evita a classe de erro de
  // escala que este projeto já teve com a bolsai.
  const manualDividends12m =
    monthlyDistribution === undefined ? null : monthlyDistribution * 12;

  // O lucro total sai do LPA digitado vezes as ações do banco — a quantidade
  // nunca vem do formulário, senão dava pra forjar o teto de qualquer empresa.
  let manualProfit: number | null = null;
  if (expectedEps !== undefined) {
    const { data: fundamentals } = await supabase
      .from('company_fundamentals')
      .select('shares_outstanding')
      .eq('ticker', ticker)
      .maybeSingle();

    const shares = (fundamentals as { shares_outstanding: number | null } | null)
      ?.shares_outstanding;

    if (!shares) {
      return {
        error: 'Quantidade de ações desta empresa indisponível. Apenas o payout pode ser ajustado.',
      };
    }
    manualProfit = expectedEps * shares;
  }

  // `unique nulls not distinct (user_id, ticker)` é o que faz o ON CONFLICT
  // enxergar o conflito quando o user_id é nulo — sem isso cada publicação da
  // Beca viraria uma linha nova.
  const { error } = await supabase.from('ceiling_overrides').upsert(
    {
      user_id: scope === 'global' ? null : user.id,
      ticker,
      payout: payoutPercent === undefined ? null : payoutPercent / 100,
      manual_profit: manualProfit,
      manual_dividends_12m: manualDividends12m,
    },
    { onConflict: 'user_id,ticker' }
  );

  if (error) {
    return { error: 'Não foi possível salvar o ajuste. Tente novamente.' };
  }

  // Publicou pra todo mundo: o ajuste antigo dela mesma sai do caminho. Como o
  // pessoal vence o global na hora de aplicar, deixar os dois faria a Beca
  // continuar vendo o número velho e achar que a publicação não pegou.
  if (scope === 'global') {
    await supabase
      .from('ceiling_overrides')
      .delete()
      .eq('ticker', ticker)
      .eq('user_id', user.id);
  }

  revalidatePath('/preco-teto');
  return { error: null, success: true };
}

export async function clearCeilingOverride(formData: FormData) {
  const ticker = formData.get('ticker');
  if (typeof ticker !== 'string') return;
  const scope = formData.get('scope') === 'global' ? 'global' : 'personal';

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  if (scope === 'global') {
    if (!(await isCurator(supabase, user.id))) return;
    // `is('user_id', null)` em vez de `eq`: no PostgREST comparar com nulo por
    // igualdade não casa linha nenhuma.
    await supabase
      .from('ceiling_overrides')
      .delete()
      .eq('ticker', ticker)
      .is('user_id', null);
  } else {
    // O `user_id` explícito protege os ajustes globais da Beca: a RLS deixa a
    // usuária ler os que têm user_id nulo, e sem o filtro o delete tentaria
    // levá-los junto.
    await supabase
      .from('ceiling_overrides')
      .delete()
      .eq('ticker', ticker)
      .eq('user_id', user.id);
  }

  revalidatePath('/preco-teto');
}

/**
 * Elege (ou desmarca) o teto que vale como "Preço Teto Comunidade CBI".
 *
 * SEMPRE grava no escopo GLOBAL — `user_id` nulo. Não existe versão pessoal
 * desta escolha: ela é, por definição, a régua que a comunidade adota para
 * aquele ativo. Quem quiser outro número continua tendo os outros tetos na
 * tela e o ajuste de payout/lucro, que é pessoal.
 *
 * A checagem de curadoria existe aqui E na RLS de propósito, como no
 * `saveCeilingOverride`: a RLS é quem protege, e esta devolve português em vez
 * de erro do Postgres.
 */
export async function setCeilingMethod(
  _prev: CeilingOverrideActionState,
  formData: FormData
): Promise<CeilingOverrideActionState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'Sessão expirada. Faça login novamente.' };

  if (!(await isCurator(supabase, user.id))) return { error: NOT_CURATOR };

  const parsed = ceilingMethodSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const { ticker, method } = parsed.data;

  if (method === '') {
    // Desmarcar não apaga a linha: ela pode carregar o payout ou o lucro que a
    // Beca publicou, e sumir com isso seria efeito colateral que ninguém
    // pediu. A constraint `ceiling_overrides_not_empty` cuida do caso em que a
    // linha existia SÓ pela escolha — aí o update falha e a linha some abaixo.
    const { error } = await supabase
      .from('ceiling_overrides')
      .update({ chosen_method: null })
      .eq('ticker', ticker)
      .is('user_id', null);

    if (error) {
      // Violou o `not_empty`: a linha não tinha mais nada além da escolha.
      if (error.code === '23514') {
        await supabase
          .from('ceiling_overrides')
          .delete()
          .eq('ticker', ticker)
          .is('user_id', null);
      } else {
        return { error: 'Não foi possível salvar. Tente novamente.' };
      }
    }
  } else {
    // Upsert e não update: pode não existir linha global para este ticker
    // ainda. O PostgREST só toca as colunas enviadas, então o payout e o lucro
    // que a Beca já tivesse publicado ficam de pé.
    const { error } = await supabase
      .from('ceiling_overrides')
      .upsert(
        { user_id: null, ticker, chosen_method: method },
        { onConflict: 'user_id,ticker' }
      );

    if (error) return { error: 'Não foi possível salvar. Tente novamente.' };
  }

  revalidatePath('/preco-teto');
  revalidatePath('/carteira');
  revalidatePath(`/ativo/${ticker}`);
  return { error: null, success: true };
}

/**
 * Sparklines das linhas que a tabela está mostrando agora.
 *
 * É Server Action e não rota de API porque a sessão já vem resolvida — a RLS
 * de `companies` decide o acesso do mesmo jeito que decide na renderização da
 * página, sem precisar reautenticar à mão numa rota nova.
 *
 * O teto de tickers por chamada é a rede contra a URL editada: a tabela pede
 * uma página de 30 por vez, e sem limite alguém poderia pedir o catálogo
 * inteiro por aqui — que é justamente o payload que este corte tirou da
 * página.
 */
const MAX_HISTORY_TICKERS = 120;

export async function loadPriceHistory(
  tickers: string[]
): Promise<Record<string, number[]>> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return {};

  const wanted = [...new Set(tickers)]
    .filter((ticker) => /^[A-Z][A-Z0-9]{3}\d{0,2}$/.test(ticker))
    .slice(0, MAX_HISTORY_TICKERS);

  const histories = await fetchPriceHistory(supabase, wanted);
  return Object.fromEntries(histories);
}
