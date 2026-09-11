'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { positionFormSchema } from '@/lib/schemas';
import { CRYPTO_NAMES, isKnownCrypto } from '@/lib/coingecko';
import { getUsdBrlOn, getUsdBrlRate, isKnownForeignSymbol } from '@/lib/yahoo';

/** Amostra para a mensagem de erro — nomear algumas ajuda mais que listar 30. */
const SUPPORTED_CRYPTO_SAMPLE = ['BTC', 'ETH', 'SOL', 'XRP', 'ADA']
  .map((symbol) => `${symbol} (${CRYPTO_NAMES[symbol]})`)
  .join(', ');

export interface PositionActionState {
  error: string | null;
  success?: boolean;
}


/**
 * Cripto fora da lista curada não pode ser salva.
 *
 * Sem esta trava a posição entra no banco, nunca ganha preço e fica
 * "Preço indisponível agora" para sempre — sem dizer por quê. É pior que
 * recusar: a pessoa acha que cadastrou e o patrimônio dela mente para baixo.
 *
 * A lista é curada de propósito (ver `lib/coingecko.ts`: as siglas colidem
 * entre ~17 mil moedas), então crescer é acrescentar duas linhas lá.
 */
function rejectUnknownCrypto(
  assetType: string,
  ticker: string
): string | null {
  if (assetType !== 'crypto' || isKnownCrypto(ticker)) return null;
  return `${ticker} não está na lista de criptomoedas com cotação. Hoje temos ${SUPPORTED_CRYPTO_SAMPLE} e outras — se faltar a sua, me avise.`;
}

/**
 * Ativo em dólar: confere se ele existe e devolve o custo já em reais.
 *
 * DUAS COISAS ACONTECEM AQUI, e nenhuma pode acontecer depois:
 *
 * 1. **A existência é conferida contra o Yahoo.** Sem isso, um código
 *    digitado errado vira posição que nunca ganha preço — o mesmo estrago que
 *    `rejectUnknownCrypto` evita, e que a aluna leria como patrimônio menor.
 * 2. **O preço médio é convertido uma única vez**, pelo dólar da DATA DA
 *    COMPRA. É o que torna o resto do app cego a câmbio: `avg_price` chega em
 *    reais como o de todo mundo, e o resultado não realizado passa a incluir a
 *    variação do dólar — que para quem investe daqui é parte do ganho, não
 *    ruído. Sem a data, cai no dólar de hoje e o câmbio fica de fora; o
 *    formulário avisa disso antes.
 */
async function resolveForeignCost(
  ticker: string,
  avgPrice: number,
  priceCurrency: 'BRL' | 'USD',
  purchaseDate: string | undefined
): Promise<{ error: string } | { avgPriceBrl: number }> {
  if (!(await isKnownForeignSymbol(ticker))) {
    return {
      error: `Não encontrei ${ticker} nas bolsas americanas. Confira o código (o do ETF da Vanguard, por exemplo, é VT) — aqui entra ação, ETF e REIT listados nos Estados Unidos.`,
    };
  }

  // A edição manda 'BRL': o valor gravado já passou por esta conversão uma vez.
  if (priceCurrency === 'BRL') return { avgPriceBrl: avgPrice };

  const rate = (purchaseDate ? await getUsdBrlOn(purchaseDate) : null) ?? (await getUsdBrlRate());
  if (rate === null) {
    return {
      error: 'Não consegui a cotação do dólar agora para converter o preço. Tente de novo em instantes.',
    };
  }

  return { avgPriceBrl: avgPrice * rate };
}

export async function addPosition(
  _prev: PositionActionState,
  formData: FormData
): Promise<PositionActionState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { error: 'Sessão expirada. Faça login novamente.' };
  }

  const parsed = positionFormSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { error: parsed.error.issues[0].message };
  }

  const { ticker, assetType, quantity, avgPrice, priceCurrency, purchaseDate } =
    parsed.data;

  const cryptoError = rejectUnknownCrypto(assetType, ticker);
  if (cryptoError) return { error: cryptoError };

  let cost = avgPrice;
  if (assetType === 'foreign') {
    const resolved = await resolveForeignCost(ticker, avgPrice, priceCurrency, purchaseDate);
    if ('error' in resolved) return { error: resolved.error };
    cost = resolved.avgPriceBrl;
  }

  const { error } = await supabase.from('positions').insert({
    user_id: user.id,
    ticker,
    asset_type: assetType,
    quantity,
    avg_price: cost,
    purchase_date: purchaseDate ?? null,
  });

  if (error) {
    return { error: 'Não foi possível salvar. Tente novamente.' };
  }

  revalidatePath('/carteira');
  revalidatePath('/resumo');
  return { error: null, success: true };
}

export async function updatePosition(
  _prev: PositionActionState,
  formData: FormData
): Promise<PositionActionState> {
  const id = formData.get('id');
  if (typeof id !== 'string') {
    return { error: 'Posição inválida.' };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { error: 'Sessão expirada. Faça login novamente.' };
  }

  const parsed = positionFormSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { error: parsed.error.issues[0].message };
  }

  const { ticker, assetType, quantity, avgPrice, priceCurrency, purchaseDate } =
    parsed.data;

  const cryptoError = rejectUnknownCrypto(assetType, ticker);
  if (cryptoError) return { error: cryptoError };

  let cost = avgPrice;
  if (assetType === 'foreign') {
    const resolved = await resolveForeignCost(ticker, avgPrice, priceCurrency, purchaseDate);
    if ('error' in resolved) return { error: resolved.error };
    cost = resolved.avgPriceBrl;
  }

  // RLS garante que só o dono consegue atualizar
  const { error } = await supabase
    .from('positions')
    .update({
      ticker,
      asset_type: assetType,
      quantity,
      avg_price: cost,
      purchase_date: purchaseDate ?? null,
    })
    .eq('id', id);

  if (error) {
    return { error: 'Não foi possível salvar a alteração. Tente novamente.' };
  }

  revalidatePath('/carteira');
  revalidatePath('/resumo');
  return { error: null, success: true };
}

export async function deletePosition(formData: FormData) {
  const id = formData.get('id');
  if (typeof id !== 'string') return;

  const supabase = await createClient();
  // RLS garante que só o dono consegue deletar
  await supabase.from('positions').delete().eq('id', id);

  revalidatePath('/carteira');
  revalidatePath('/resumo');
}
