import 'server-only';

import { getQuote, type BrapiQuote } from '@/lib/brapi';
import { getCryptoQuotes } from '@/lib/coingecko';
import { getForeignQuotes, getUsdBrlRate } from '@/lib/yahoo';
import type { PositionRow } from '@/types/portfolio';

/**
 * Cotação de um conjunto de posições, venha de onde vier.
 *
 * EXISTE POR CAUSA DE UMA COLISÃO REAL, e ela é do tipo silencioso: a brapi
 * responde `BTC` com **"Grayscale Bitcoin Mini Trust ETF" a R$ 28,43**
 * (medido em 2026-08-17). Não é "não encontrado" — é outro ativo, com a mesma
 * sigla, e a tela mostraria uma posição de Bitcoin valendo trinta reais sem
 * nenhum sinal de erro.
 *
 * Enquanto cada tela montava o próprio mapa, `/carteira` separava as fontes e
 * `/resumo`, `/api/chat` e o cron de snapshot não — a composição chegou a
 * exibir "Ações 99,27%" numa carteira que era 99% cripto. Centralizar aqui é
 * o que garante que a próxima tela nasça certa.
 *
 * Devolve tudo como `BrapiQuote` de propósito: o cálculo de patrimônio não
 * deve precisar saber de onde veio o preço.
 */
export async function getPositionQuotes(
  positions: Pick<PositionRow, 'ticker' | 'asset_type'>[]
): Promise<{ quoteMap: Map<string, BrapiQuote>; marketUnavailable: boolean }> {
  const tickersOf = (kind: (type: PositionRow['asset_type']) => boolean) => [
    ...new Set(
      positions.filter((position) => kind(position.asset_type)).map((p) => p.ticker)
    ),
  ];

  const marketTickers = tickersOf(
    (type) => type !== 'crypto' && type !== 'foreign'
  );
  const cryptoTickers = tickersOf((type) => type === 'crypto');
  const foreignTickers = tickersOf((type) => type === 'foreign');

  const [market, crypto, foreign] = await Promise.all([
    marketTickers.length > 0
      ? getQuote(marketTickers)
      : Promise.resolve<BrapiQuote[]>([]),
    cryptoTickers.length > 0
      ? getCryptoQuotes(cryptoTickers)
      : Promise.resolve<BrapiQuote[]>([]),
    foreignTickers.length > 0
      ? quoteForeignInBrl(foreignTickers)
      : Promise.resolve<BrapiQuote[]>([]),
  ]);

  const quoteMap = new Map<string, BrapiQuote>(
    [...(market ?? []), ...(crypto ?? []), ...foreign].map((quote) => [
      quote.symbol,
      quote,
    ])
  );

  return {
    quoteMap,
    // Só a bolsa entra nesse aviso: é o que a tela já dizia antes de existir
    // cripto, e uma falha da CoinGecko não deve alegar que "as cotações de
    // mercado estão indisponíveis".
    marketUnavailable: marketTickers.length > 0 && market === null,
  };
}

/**
 * Ativo em dólar convertido para real, que é a moeda em que todo o resto do
 * app pensa.
 *
 * A conversão acontece AQUI e em nenhum outro lugar. `avg_price` já está em
 * reais (convertido no cadastro pelo dólar da data da compra), então o único
 * ponto do sistema que precisa saber de câmbio é o preço de agora — e ele é
 * este. Espalhar a multiplicação pelas telas é como a colisão do `BTC`
 * começou.
 *
 * Câmbio indisponível deixa a posição SEM cotação, nunca com o preço em dólar
 * exibido como se fosse real: um ETF de US$ 158 apareceria como R$ 158, que é
 * três vezes menos, sem nenhum sinal de erro.
 */
async function quoteForeignInBrl(symbols: string[]): Promise<BrapiQuote[]> {
  const [quotes, rate] = await Promise.all([
    getForeignQuotes(symbols),
    getUsdBrlRate(),
  ]);

  if (rate === null) {
    console.error('Câmbio indisponível: posições em dólar ficam sem cotação');
    return [];
  }

  return quotes.map((quote) => ({
    symbol: quote.symbol,
    shortName: quote.name ?? quote.symbol,
    longName: quote.name ?? quote.symbol,
    currency: 'BRL',
    regularMarketPrice: quote.priceUsd * rate,
    // A variação é a do ativo em dólar. Somar câmbio aqui faria o chip do card
    // dizer que a ação subiu num dia em que só o dólar se mexeu.
    regularMarketChangePercent: quote.changePercent ?? undefined,
  }));
}
