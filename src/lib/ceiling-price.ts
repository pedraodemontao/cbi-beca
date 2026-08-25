/**
 * Preço teto: até quanto pagar numa ação pra que o dividendo esperado entregue
 * o yield desejado.
 *
 * Tudo aqui é função pura, sem rede nem banco — é o que permite recalcular a
 * tabela inteira no client no instante em que a usuária mexe no payout ou
 * digita outro lucro.
 *
 * Empresa no prejuízo não tem preço teto: as funções devolvem `null` em vez de
 * número negativo, porque "teto de R$ -3,00" não significa nada pra ninguém.
 */

/** Bazin sugeria distribuir ~metade do lucro; o mercado costuma projetar 60%. */
export const DEFAULT_PAYOUT = 0.6;

/** Os três yields que as plataformas de referência exibem lado a lado. */
export const TARGET_YIELDS = [0.06, 0.08, 0.1] as const;

/** Yield clássico do método Bazin. */
export const BAZIN_YIELD = 0.06;

/** Múltiplo usado por Graham: P/L 15 × P/VP 1,5. */
const GRAHAM_MULTIPLIER = 22.5;

function isPositive(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

/** As plataformas de referência exibem o teto no múltiplo de R$ 0,50 mais próximo. */
export function roundToHalf(value: number): number {
  return Math.round(value * 2) / 2;
}

/** Lucro por ação. Aceita lucro negativo — prejuízo é fato, não erro. */
export function earningsPerShare(
  profit: number | null,
  sharesOutstanding: number | null
): number | null {
  if (!isPositive(sharesOutstanding)) return null;
  if (typeof profit !== 'number' || !Number.isFinite(profit)) return null;
  return profit / sharesOutstanding;
}

/** Dividendo por ação projetado a partir do LPA e do payout. */
export function dividendPerShare(eps: number | null, payout: number): number | null {
  if (typeof eps !== 'number' || !Number.isFinite(eps)) return null;
  if (!isPositive(payout)) return null;
  return eps * payout;
}

/** Preço teto projetado: o DPA esperado dividido pelo yield que se quer receber. */
export function projectedCeiling(dps: number | null, targetYield: number): number | null {
  if (!isPositive(dps) || !isPositive(targetYield)) return null;
  return roundToHalf(dps / targetYield);
}

/** Bazin clássico: parte dos dividendos já pagos, não de projeção de lucro. */
export function bazinCeiling(
  dividendsPerShare12m: number | null,
  targetYield: number = BAZIN_YIELD
): number | null {
  if (!isPositive(dividendsPerShare12m) || !isPositive(targetYield)) return null;
  return roundToHalf(dividendsPerShare12m / targetYield);
}

/**
 * Yield que o mercado de FII usa como régua. É o padrão da calculadora da
 * Comunidade da Riqueza, que é a referência que a Beca segue.
 */
export const DEFAULT_FII_YIELD = 0.09;

/**
 * Faixa que o slider abre.
 *
 * Era 6–15%. A Beca pediu 4–14% em 2026-08-17, e o motivo dela é o conselho
 * que dá junto: "se sua meta é 10% ao ano, calcula com 11% ou 12%". Quem puxa
 * a régua pra cima precisa de espaço embaixo também — um fundo de tijolo com
 * contrato longo pode ser avaliado a 4% sem que isso seja erro.
 */
export const FII_YIELD_RANGE = { min: 4, max: 14 } as const;

/**
 * Preço teto de FII: o que ele distribuiu por cota em 12 meses dividido pelo
 * yield que se quer receber.
 *
 * Mesma conta da calculadora de referência, que entra com o rendimento MENSAL e
 * multiplica por doze — aqui já guardamos o acumulado do ano.
 *
 * Diferente do teto de ação, **não arredonda pra R$ 0,50**. O passo de meio real
 * foi calibrado pra ação e distorce cota barata: MXRF11 custa R$ 9,43 e o teto
 * de 10% dela sai R$ 10,77, que arredondado viraria R$ 11,00 — 2,1% de erro
 * inventado pela régua.
 */
export function fiiCeiling(
  dividendsPerShare12m: number | null,
  targetYield: number = DEFAULT_FII_YIELD
): number | null {
  if (!isPositive(dividendsPerShare12m) || !isPositive(targetYield)) return null;
  return dividendsPerShare12m / targetYield;
}

/** Valor intrínseco de Graham: √(22,5 × LPA × VPA). */
export function grahamCeiling(
  eps: number | null,
  bookValuePerShare: number | null
): number | null {
  if (!isPositive(eps) || !isPositive(bookValuePerShare)) return null;
  return roundToHalf(Math.sqrt(GRAHAM_MULTIPLIER * eps * bookValuePerShare));
}

/**
 * Gordon: D₁ ÷ (k − g). Crescimento maior ou igual à taxa exigida faz o modelo
 * explodir pro infinito — nesse caso não há resposta, e devolvemos null.
 */
export function gordonCeiling(
  expectedDividend: number | null,
  requiredReturn: number,
  growth: number
): number | null {
  if (!isPositive(expectedDividend)) return null;
  const spread = requiredReturn - growth;
  if (!isPositive(spread)) return null;
  return roundToHalf(expectedDividend / spread);
}

/**
 * O dobro (ou a metade) do lucro normal já não descreve a empresa.
 *
 * Simétrico de propósito: lucro inflado infla o teto e convida a pagar caro,
 * lucro deprimido afunda o teto e faz parecer que não tem margem nenhuma. Os
 * dois enganam.
 */
const ATYPICAL_PROFIT_FACTOR = 2;

/** Menos de dois anos de balanço não formam mediana em que se possa confiar. */
const MIN_QUARTERS_FOR_MEDIAN = 8;

export type ProfitDeviation = 'high' | 'low' | null;

/**
 * O lucro de agora comparado com a mediana histórica da própria empresa.
 *
 * Substitui o P/L baixo como sinal de lucro atípico, e o dado de 2026-08-05
 * mostra por quê: PETR4 tem P/L 5,09 (que o critério antigo condenava) mas o
 * lucro TTM dela é 0,98× a mediana de cinco anos — é o normal da empresa. Já
 * TEND3 tem P/L 8,12, passava batido, e está com 9,5× o lucro de sempre.
 */
export function profitDeviation(
  profit: number | null,
  median: number | null,
  quarters: number | null
): ProfitDeviation {
  if (!isPositive(profit) || !isPositive(median)) return null;
  if ((quarters ?? 0) < MIN_QUARTERS_FOR_MEDIAN) return null;

  const ratio = profit / median;
  if (ratio > ATYPICAL_PROFIT_FACTOR) return 'high';
  if (ratio < 1 / ATYPICAL_PROFIT_FACTOR) return 'low';
  return null;
}

/**
 * Margem de segurança: quanto do teto a cotação de hoje NÃO cobra.
 *
 * É a definição clássica do Graham — desconto sobre o valor justo, não ganho
 * potencial. Divide pelo TETO, não pelo preço, e é isso que faz a frase "a
 * cotação está 47,7% abaixo do teto" ficar literalmente correta: uma cota de
 * R$ 14,38 contra teto de R$ 27,50 é 27,50 × (1 − 0,477).
 *
 * A conta pelo preço — (teto − preço) ÷ preço — mede outra coisa (o quanto
 * poderia subir) e dá 91,2% no mesmo par. Misturar as duas com o mesmo rótulo
 * já produziu erro de leitura aqui; o app usa esta, com este nome, em todo lugar.
 *
 * Preço acima do teto devolve negativo: é ágio, não desconto.
 */
export function safetyMargin(ceiling: number | null, price: number | null): number | null {
  if (!isPositive(ceiling) || !isPositive(price)) return null;
  return (ceiling - price) / ceiling;
}

/** Dividend yield que o preço de hoje entregaria com o DPA projetado. */
export function projectedDividendYield(
  dps: number | null,
  price: number | null
): number | null {
  if (dps === null || !isPositive(price)) return null;
  return dps / price;
}

export interface CeilingInput {
  price: number | null;
  /** Lucro reportado no balanço (TTM), em reais. */
  reportedProfit: number | null;
  /** Lucro digitado por cima do reportado — vence quando presente. */
  manualProfit?: number | null;
  sharesOutstanding: number | null;
  /** VPA, usado só pelo Graham. */
  bookValuePerShare?: number | null;
  payout?: number;
}

export interface CeilingAtYield {
  targetYield: number;
  ceiling: number | null;
  /** Margem de segurança deste teto — o desconto que a cotação tem sobre ele. */
  margin: number | null;
}

export interface CeilingProjection {
  profitUsed: number | null;
  profitSource: 'manual' | 'reported' | 'none';
  payout: number;
  eps: number | null;
  dps: number | null;
  dividendYield: number | null;
  ceilings: CeilingAtYield[];
  graham: number | null;
  /** Margem de segurança no yield de 6% — é por ela que o ranking ordena. */
  headlineMargin: number | null;
}

/**
 * Os métodos que a curadoria pode eleger como O teto de um ativo.
 *
 * Espelha o enum `public.ceiling_method` (migration 0023). É `as const` para
 * que `CeilingMethod` seja união de literais: método novo no banco sem
 * tratamento aqui vira erro de compilação, não texto faltando na tela — mesma
 * razão de `ASSET_TYPE_LABEL` ser `Record<AssetType, …>`.
 */
export const CEILING_METHODS = [
  'yield_6',
  'yield_8',
  'yield_10',
  'graham',
  'gordon',
  'fii_yield',
] as const;

export type CeilingMethod = (typeof CEILING_METHODS)[number];

export function isCeilingMethod(value: unknown): value is CeilingMethod {
  return (
    typeof value === 'string' && (CEILING_METHODS as readonly string[]).includes(value)
  );
}

/** Como cada método se chama na tela, no mesmo vocabulário dos blocos do card. */
export const CEILING_METHOD_LABEL: Record<CeilingMethod, string> = {
  yield_6: 'Rendimento de 6% ao ano',
  yield_8: 'Rendimento de 8% ao ano',
  yield_10: 'Rendimento de 10% ao ano',
  graham: 'Graham',
  gordon: 'Gordon',
  fii_yield: 'Rendimento desejado do fundo',
};

/** O yield-alvo de um método de rendimento; nulo para Graham e Gordon. */
export function methodTargetYield(method: CeilingMethod): number | null {
  if (method === 'yield_6') return 0.06;
  if (method === 'yield_8') return 0.08;
  if (method === 'yield_10') return 0.1;
  if (method === 'fii_yield') return DEFAULT_FII_YIELD;
  return null;
}

export interface ChosenCeilingInput {
  method: CeilingMethod;
  projection: CeilingProjection | null;
  /** Só para fundo: o teto que sai da distribuição paga. */
  fiiCeilingValue?: number | null;
  /** Gordon depende de premissas que vivem na tela; entra já calculado. */
  gordonValue?: number | null;
}

/**
 * O teto que a curadoria elegeu, resolvido a partir da projeção.
 *
 * Devolve `null` quando o método escolhido não produz número para aquele ativo
 * — empresa no prejuízo não tem teto por yield, e fundo não tem Graham. Quem
 * chama deve cair no padrão do app nesse caso, em vez de exibir vazio: a
 * escolha da Beca é uma preferência, e preferência que não se aplica não pode
 * apagar o número que existia.
 */
export function chosenCeiling(input: ChosenCeilingInput): number | null {
  const { method, projection } = input;

  if (method === 'fii_yield') return input.fiiCeilingValue ?? null;
  if (method === 'gordon') return input.gordonValue ?? null;
  if (method === 'graham') return projection?.graham ?? null;

  const target = methodTargetYield(method);
  if (target === null || !projection) return null;

  // Comparação por proximidade e não por igualdade exata: os yields vêm de
  // `TARGET_YIELDS` como 0.06/0.08/0.1, e 0.1 em ponto flutuante não é
  // confiável para `===`.
  const match = projection.ceilings.find(
    (item) => Math.abs(item.targetYield - target) < 1e-9
  );
  return match?.ceiling ?? null;
}

/** Monta uma linha inteira da tabela de preço teto a partir dos dados crus. */
export function buildCeilingProjection(input: CeilingInput): CeilingProjection {
  const payout = isPositive(input.payout) ? input.payout : DEFAULT_PAYOUT;

  const hasManual =
    typeof input.manualProfit === 'number' && Number.isFinite(input.manualProfit);
  const profitUsed = hasManual ? input.manualProfit! : input.reportedProfit;
  const profitSource: CeilingProjection['profitSource'] = hasManual
    ? 'manual'
    : typeof input.reportedProfit === 'number'
      ? 'reported'
      : 'none';

  const eps = earningsPerShare(profitUsed, input.sharesOutstanding);
  const dps = dividendPerShare(eps, payout);

  const ceilings = TARGET_YIELDS.map((targetYield) => {
    const ceiling = projectedCeiling(dps, targetYield);
    return { targetYield, ceiling, margin: safetyMargin(ceiling, input.price) };
  });

  return {
    profitUsed,
    profitSource,
    payout,
    eps,
    dps,
    dividendYield: projectedDividendYield(dps, input.price),
    ceilings,
    graham: grahamCeiling(eps, input.bookValuePerShare ?? null),
    headlineMargin: ceilings[0]?.margin ?? null,
  };
}
