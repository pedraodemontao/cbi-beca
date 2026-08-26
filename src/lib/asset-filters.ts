import { sectorLabel } from '@/lib/sector';
import type { MarketAssetType } from '@/types/ceiling';

/**
 * Os dois filtros que qualquer tela que percorre o catálogo precisa: o piso de
 * liquidez e o rótulo de categoria.
 *
 * Nasceram dentro de `ceiling-table.tsx` e saíram de lá quando o Radar de
 * Aporte passou a varrer o mesmo universo. Duas cópias divergiriam no pior
 * lugar possível: um ativo entraria como "pouco negociado" numa tela e não na
 * outra, e a mesma ação apareceria em setores diferentes conforme a aba — que
 * é exatamente o defeito que `lib/sector.ts` e `lib/asset-type.ts` existem
 * para não ter.
 */

/**
 * Piso de volume financeiro no dia. Abaixo disso o papel mal negocia e a
 * cotação fica parada há dias — EQPA7 e BNBR3 trocaram 200 ações num pregão em
 * que PETR4 trocou 25 milhões, e o preço velho deles inventa margem de +1.400%.
 *
 * O piso é POR TIPO porque a régua de ação não serve pra fundo. Medido em
 * 2026-08-17: com R$ 1 milhão, 284 dos 373 fundos entram como "pouco
 * negociada" — 76%, contra 48% das ações. Nessa proporção o toggle deixa de
 * filtrar e passa a esconder a aba inteira, que é o oposto do que ele existe
 * pra fazer. Em R$ 100 mil o fundo empata com a ação, em 44%.
 */
export const MIN_DAILY_TRADED_STOCK = 1_000_000;
export const MIN_DAILY_TRADED_FUND = 100_000;

export function minDailyTraded(assetType: MarketAssetType): number {
  return assetType === 'fii' ? MIN_DAILY_TRADED_FUND : MIN_DAILY_TRADED_STOCK;
}

/** Volume financeiro do dia: quantidade negociada × cotação. */
export function dailyTradedOf(
  volume: number | null,
  price: number | null
): number {
  if (volume === null || price === null) return 0;
  if (!Number.isFinite(volume) || !Number.isFinite(price)) return 0;
  return volume * price;
}

/** Interface mínima para categorizar — serve a `CeilingAsset` e às linhas do radar. */
export interface CategorizableAsset {
  assetType: MarketAssetType;
  sector: string | null;
  segment: string | null;
}

/**
 * O rótulo de categoria muda com o tipo do ativo, e é por isso que é função.
 *
 * `sector` é a taxonomia da B3 e só descreve empresa: nos 373 fundos ele vem
 * vazio em 221 e como "Miscellaneous" em 145 (medido em 2026-08-17), então o
 * filtro da aba Fundos oferecia "Miscellaneous" e "Finance" — em inglês, e
 * sem separar fundo nenhum. Quem descreve fundo é `segment`, preenchido em
 * 334 dos 373.
 *
 * A tradução do setor acontece AQUI, e não só na hora de desenhar a opção,
 * porque o dropdown filtra comparando o valor escolhido com o retorno desta
 * função: traduzir num lugar só faria a escolha nunca casar com linha nenhuma.
 * O segmento do fundo já vem em português da bolsai.
 */
export function categoryOf(asset: CategorizableAsset): string | null {
  return asset.assetType === 'fii' ? asset.segment : sectorLabel(asset.sector);
}
