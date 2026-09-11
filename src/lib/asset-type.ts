import type { AssetType } from '@/types/portfolio';

/**
 * Como cada tipo de ativo se chama na tela.
 *
 * Mora fora dos componentes porque três lugares diziam a mesma coisa por
 * conta própria — o selo do card, a composição do resumo e o contexto que vai
 * pro chat. Enquanto eram dois tipos isso era barato; com BDR entrando, um
 * deles ia ficar pra trás e a mesma posição apareceria como "BDR" na carteira
 * e "Ação" na resposta da assistente.
 *
 * `Record<AssetType, …>` de propósito: acrescentar valor ao enum sem
 * acrescentar rótulo passa a ser erro de compilação, não texto faltando.
 */
export const ASSET_TYPE_LABEL: Record<AssetType, string> = {
  stock: 'Ação',
  fii: 'FII',
  bdr: 'BDR',
  etf: 'ETF',
  crypto: 'Cripto',
  foreign: 'Exterior',
};

/** Nome por extenso, pra legenda e gráfico onde cabe a palavra inteira. */
export const ASSET_TYPE_LABEL_LONG: Record<AssetType, string> = {
  stock: 'Ações',
  fii: 'Fundos imobiliários',
  bdr: 'BDRs (empresas de fora)',
  etf: 'ETFs (fundos de índice)',
  crypto: 'Criptomoedas',
  foreign: 'Ativos no exterior',
};

/**
 * As classes que aparecem na composição da carteira.
 *
 * É `AssetType` mais renda fixa, que não é `AssetType` porque não mora em
 * `positions` — tem tabela própria, sem ticker nem quantidade.
 */
/**
 * `foreign` é EXCLUÍDO no nível do tipo: ele não tem fatia própria, entra na
 * de BDR (ver `allocationClassOf`). Deixá-lo aqui obrigaria a inventar uma
 * cor que nunca seria desenhada.
 */
export type AllocationClass = Exclude<AssetType, 'foreign'> | 'fixed_income';

export const ALLOCATION_LABEL: Record<AllocationClass, string> = {
  ...ASSET_TYPE_LABEL_LONG,
  fixed_income: 'Renda fixa',
  // Na composição esta fatia deixou de ser só BDR — ver `allocationClassOf`.
  bdr: 'Exterior',
};

/**
 * Em que fatia da composição cada tipo entra.
 *
 * BDR e ativo em dólar caem na MESMA, e isso é decisão, não economia de
 * trabalho. Economicamente são a mesma exposição: AAPL34 é um recibo de AAPL,
 * e quem olha a composição pergunta quanto do dinheiro está lá fora, não por
 * qual instrumento chegou lá. O selo do card continua separando os dois, que
 * é onde a diferença importa (um é negociado na B3, em reais).
 *
 * Há também o limite medido: a rampa categórica tem seis cores, e o
 * comentário dela manda medir a sétima contra TODAS as anteriores. Varrendo o
 * cubo RGB em 2026-09-10, nenhuma cor com 3:1 sobre o card fica a ΔE 28 das
 * seis — sobram preto e cinza médio, e cinza numa composição lê como "sem
 * dado". Fundir as duas fatias é mais correto do que forçar uma cor que o
 * olho não separa numa faixa de 4px.
 */
export function allocationClassOf(assetType: AssetType): AllocationClass {
  return assetType === 'foreign' ? 'bdr' : assetType;
}

/**
 * Rampa categórica, definida no `globals.css`. Cor aqui não significa alta,
 * queda nem marca — significa só "esta é outra categoria". Ver o bloco
 * `--cat-*` para o porquê de ter deixado de emprestar token de mercado.
 */
export const ALLOCATION_COLOR: Record<AllocationClass, string> = {
  stock: 'bg-cat-1',
  fii: 'bg-cat-2',
  bdr: 'bg-cat-3',
  etf: 'bg-cat-4',
  fixed_income: 'bg-cat-5',
  crypto: 'bg-cat-6',
};

/** A unidade em que o provento é anunciado: "R$ 1,20 por ___". */
export const ASSET_TYPE_UNIT: Record<AssetType, string> = {
  stock: 'ação',
  fii: 'cota',
  bdr: 'BDR',
  etf: 'cota',
  crypto: 'unidade',
  foreign: 'ação',
};
