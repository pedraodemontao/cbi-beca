/**
 * Renda fixa: valor de curva e imposto.
 *
 * 100% função pura — sem rede e sem banco, como `ceiling-price.ts` e
 * `market-radar.ts`. Quem busca o CDI é `lib/bcb.ts`, e o fator acumulado
 * chega aqui pronto. É o que permite testar a conta sem subir nada.
 */

/** O que a aluna cadastra. Espelha `public.fixed_income_kind`. */
export type FixedIncomeKind =
  | 'cdb'
  | 'lci'
  | 'lca'
  | 'cri'
  | 'cra'
  | 'debenture'
  | 'poupanca';

/** Espelha `public.fixed_income_index`. */
export type FixedIncomeIndex = 'cdi' | 'prefixado' | 'ipca';

/** Um mês da série 433 do SGS: `2026-07` → 0,07 (% no mês). */
export interface IpcaPoint {
  month: string;
  monthly: number;
}

export interface IpcaAccrual {
  /** Fator multiplicativo do IPCA no período: 1,0312 = 3,12% acumulados. */
  factor: number;
  /** Último mês com IPCA oficial que entrou na conta (`AAAA-MM`). */
  publishedThrough: string;
  /**
   * Meses do período que ainda não têm IPCA divulgado e entraram com o último
   * valor publicado como projeção. O IBGE solta o índice de um mês por volta
   * do dia 10 do mês seguinte, então o mês corrente é SEMPRE projeção, e o
   * anterior também até essa data.
   */
  projectedMonths: number;
}

function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

/** `2026-08-18` → `['2026-08', 18]`, sem passar por `Date`. */
function splitDay(day: string): [string, number] {
  return [day.slice(0, 7), Number(day.slice(8, 10))];
}

function nextMonth(month: string): string {
  const year = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7));
  return m === 12 ? `${year + 1}-01` : `${year}-${String(m + 1).padStart(2, '0')}`;
}

/**
 * IPCA acumulado entre dois dias, composto MÊS a MÊS com pro-rata por dias
 * corridos dentro do mês.
 *
 * Cada mês entra como `(1 + IPCA_m)^(dias do período no mês ÷ dias do mês)`:
 * quem aplicou dia 20 leva um terço do IPCA daquele mês, não o mês inteiro.
 * O intervalo é meio-aberto — `[from, to)` —, então aplicar e consultar no
 * mesmo dia dá fator 1.
 *
 * Mês sem IPCA divulgado entra PROJETADO com o último publicado. É a prática
 * de mercado (o VNA do Tesouro usa projeção pro período corrente), e zerar o
 * mês corrente deixaria o saldo abaixo do que a corretora mostra — a pessoa
 * leria como erro nosso. `projectedMonths` existe para a tela dizer quantos
 * meses são projeção, e `publishedThrough` até onde é oficial.
 *
 * Buraco no MEIO da série (mês anterior ao último publicado sem ponto) devolve
 * `null`: não é projeção, é dado faltando, e chutar ali seria inventar.
 */
export function accrueIpca(
  points: IpcaPoint[],
  fromDay: string,
  toDay: string
): IpcaAccrual | null {
  if (points.length === 0) return null;

  const byMonth = new Map<string, number>();
  let publishedThrough = '';
  for (const point of points) {
    if (!Number.isFinite(point.monthly)) continue;
    byMonth.set(point.month, point.monthly);
    if (point.month > publishedThrough) publishedThrough = point.month;
  }
  if (!publishedThrough) return null;
  const lastPublished = byMonth.get(publishedThrough) as number;

  const [fromMonth, fromDate] = splitDay(fromDay);
  const [toMonth, toDate] = splitDay(toDay);
  if (toDay <= fromDay) return { factor: 1, publishedThrough, projectedMonths: 0 };

  let factor = 1;
  let projectedMonths = 0;

  for (let month = fromMonth; month <= toMonth; month = nextMonth(month)) {
    const year = Number(month.slice(0, 4));
    const monthNumber = Number(month.slice(5, 7));
    const total = daysInMonth(year, monthNumber);

    // Dias do período dentro deste mês, no intervalo [from, to).
    const start = month === fromMonth ? fromDate : 1;
    const end = month === toMonth ? toDate : total + 1;
    const days = end - start;
    if (days <= 0) continue;

    let monthly = byMonth.get(month);
    if (monthly === undefined) {
      if (month <= publishedThrough) return null;
      monthly = lastPublished;
      projectedMonths += 1;
    }

    factor *= (1 + monthly / 100) ** (days / total);
  }

  return { factor, publishedThrough, projectedMonths };
}

/**
 * Quem é isento de IR.
 *
 * LCI e LCA são isentas para pessoa física por lei — é justamente o que faz
 * uma LCI de 95% do CDI render mais que um CDB de 105%. CRI e CRA também são
 * isentos; ficam de fora desta primeira versão porque não entraram no escopo,
 * mas a lista já os prevê para quando entrarem.
 */
const TAX_EXEMPT: ReadonlySet<FixedIncomeKind> = new Set([
  'lci',
  'lca',
  'cri',
  'cra',
  'poupanca',
]);

export function isTaxExempt(kind: FixedIncomeKind): boolean {
  return TAX_EXEMPT.has(kind);
}

/**
 * Tabela regressiva do IR sobre renda fixa tributada.
 *
 * A alíquota cai com o PRAZO DA APLICAÇÃO, contado em dias corridos desde o
 * aporte — não em dias úteis, e não no ano-calendário. Incide só sobre o
 * rendimento, nunca sobre o principal.
 */
const TAX_BRACKETS = [
  { upToDays: 180, rate: 0.225 },
  { upToDays: 360, rate: 0.2 },
  { upToDays: 720, rate: 0.175 },
  { upToDays: Infinity, rate: 0.15 },
] as const;

/**
 * A alíquota da tabela regressiva, sem olhar isenção.
 *
 * Exportada porque o Tesouro Direto usa a MESMA tabela e não tem o conceito
 * de papel isento — título público é sempre tributado. Duas cópias da tabela
 * seria a forma mais barata de um lado ficar desatualizado do outro.
 */
export function regressiveTaxRate(elapsedDays: number): number {
  const bracket = TAX_BRACKETS.find((item) => elapsedDays <= item.upToDays);
  return bracket?.rate ?? 0.15;
}

export function incomeTaxRate(kind: FixedIncomeKind, elapsedDays: number): number {
  if (isTaxExempt(kind)) return 0;
  return regressiveTaxRate(elapsedDays);
}

/** Dias corridos entre duas datas, sem hora. Negativo vira zero. */
export function daysBetween(from: Date, to: Date): number {
  const ms = to.getTime() - from.getTime();
  return ms <= 0 ? 0 : Math.floor(ms / 86_400_000);
}

export interface CurveInput {
  principal: number;
  indexKind: FixedIncomeIndex;
  /** "110% do CDI" → 110. Ignorado em prefixado. */
  indexPercent: number | null;
  /** "12,5% ao ano" → 12.5. Ignorado em CDI puro. */
  ratePercent: number | null;
  /** Fator acumulado do CDI no período, já com o percentual aplicado por dia. */
  cdiFactor: number | null;
  /** Pregões no período — o expoente do prefixado (e do juro real do IPCA+) é `dias/252`. */
  businessDays: number | null;
  /** IPCA acumulado no período. Só usado em `ipca`. */
  ipcaAccrual: IpcaAccrual | null;
}

/**
 * Valor de curva: quanto o papel vale hoje seguindo a taxa contratada.
 *
 * É o saldo que a corretora mostra, e NÃO é preço de resgate antecipado.
 * Prefixado e IPCA+ oscilam com a marcação a mercado se vendidos antes do
 * vencimento; a curva ignora isso de propósito, porque é o número que a
 * pessoa reconhece. A tela precisa dizer isso — ver o card em `/carteira`.
 */
export function curveValue(input: CurveInput): number | null {
  if (!(input.principal > 0)) return null;

  if (input.indexKind === 'cdi') {
    if (input.cdiFactor === null || !Number.isFinite(input.cdiFactor)) return null;
    return input.principal * input.cdiFactor;
  }

  // Prefixado: juro anual capitalizado em dias ÚTEIS sobre 252, que é a
  // convenção da B3 — daí o `businessDays` vir da contagem de pregões do CDI
  // em vez de uma estimativa sobre dias corridos.
  if (input.ratePercent === null || input.businessDays === null) return null;
  if (!Number.isFinite(input.ratePercent) || input.ratePercent < 0) return null;
  const fixedLeg = (1 + input.ratePercent / 100) ** (input.businessDays / 252);

  if (input.indexKind === 'prefixado') return input.principal * fixedLeg;

  // IPCA+: o principal é corrigido pela inflação do período e, sobre o valor
  // corrigido, incide o juro real contratado — "IPCA + 6%" é multiplicação,
  // não soma. A mesma perna prefixada de cima entra aqui como juro real.
  if (input.ipcaAccrual === null || !Number.isFinite(input.ipcaAccrual.factor)) return null;
  return input.principal * input.ipcaAccrual.factor * fixedLeg;
}

export interface FixedIncomeValuation {
  /** Valor de curva hoje, antes do imposto. */
  grossValue: number;
  /** Valor de curva menos o principal. */
  grossYield: number;
  taxRate: number;
  taxDue: number;
  /** O que sobraria resgatando hoje: principal + rendimento líquido. */
  netValue: number;
  netYield: number;
  elapsedDays: number;
  /** Nulo quando não há vencimento (liquidez diária). Negativo já venceu. */
  daysToMaturity: number | null;
  /** Parou de render: passou do vencimento. */
  isMatured: boolean;
  /**
   * Só em IPCA+: até onde o IPCA é oficial e quantos meses entraram
   * projetados. A tela precisa dizer, senão o número parece definitivo.
   */
  ipca: { publishedThrough: string; projectedMonths: number } | null;
}

export interface ValuationInput extends CurveInput {
  kind: FixedIncomeKind;
  appliedOn: Date;
  maturesOn: Date | null;
  /** Injetado pra manter a função pura e o resultado testável. */
  now: Date;
}

/**
 * Papel vencido para de render.
 *
 * Sem isso o patrimônio infla sozinho para sempre: um CDB que venceu em 2024
 * continuaria acumulando CDI até hoje. Quem chama precisa buscar o CDI só até
 * a data de vencimento — esta função não corrige o fator, ela sinaliza.
 */
export function valuate(input: ValuationInput): FixedIncomeValuation | null {
  const gross = curveValue(input);
  if (gross === null) return null;

  const isMatured = input.maturesOn !== null && input.maturesOn <= input.now;
  const endDate = isMatured ? input.maturesOn! : input.now;

  const elapsedDays = daysBetween(input.appliedOn, endDate);
  const grossYield = gross - input.principal;
  const taxRate = incomeTaxRate(input.kind, elapsedDays);
  // O imposto morde só o rendimento. Rendimento negativo (não acontece em
  // curva, mas o tipo permite) não gera imposto a pagar.
  const taxDue = grossYield > 0 ? grossYield * taxRate : 0;

  return {
    grossValue: gross,
    grossYield,
    taxRate,
    taxDue,
    netValue: gross - taxDue,
    netYield: grossYield - taxDue,
    elapsedDays,
    daysToMaturity:
      input.maturesOn === null
        ? null
        : Math.ceil((input.maturesOn.getTime() - input.now.getTime()) / 86_400_000),
    isMatured,
    ipca:
      input.indexKind === 'ipca' && input.ipcaAccrual
        ? {
            publishedThrough: input.ipcaAccrual.publishedThrough,
            projectedMonths: input.ipcaAccrual.projectedMonths,
          }
        : null,
  };
}

/**
 * "110% do CDI", "12,5% ao ano (prefixado)", "IPCA + 6% ao ano".
 *
 * Um lugar só: o card da carteira e o contexto do chat descreviam a taxa cada
 * um do seu jeito, e com o terceiro indexador um deles ia ficar para trás.
 * `format` é injetado porque o card usa `pt-BR` com vírgula e o chat manda o
 * número cru.
 */
export function indexLabel(
  indexKind: FixedIncomeIndex,
  indexPercent: number | null,
  ratePercent: number | null,
  format: (value: number | null) => string = (value) => String(value ?? '—')
): string {
  if (indexKind === 'cdi') return `${format(indexPercent)}% do CDI`;
  if (indexKind === 'ipca') return `IPCA + ${format(ratePercent)}% ao ano`;
  return `${format(ratePercent)}% ao ano (prefixado)`;
}

export const KIND_LABEL: Record<FixedIncomeKind, string> = {
  cdb: 'CDB',
  lci: 'LCI',
  lca: 'LCA',
  cri: 'CRI',
  cra: 'CRA',
  debenture: 'Debênture',
  poupanca: 'Poupança',
};
