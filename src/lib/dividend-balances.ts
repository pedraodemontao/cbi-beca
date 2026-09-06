/**
 * Linhas de SALDO que a bolsai mistura aos pagamentos de ação.
 *
 * Achado em 2026-09-06 na CPFE3: a data-com de 30/04/2026 vinha com sete
 * "pagamentos" somando R$ 12,54 por ação — DY de 26,8% numa empresa que
 * distribui ~R$ 3,70. Quatro eram parcelas de verdade (1,13 em maio, 0,13 em
 * junho, 0,22 em agosto, 2,26 em dezembro); as outras três eram o SALDO A
 * PAGAR depois de cada parcela: 3,73 (total declarado) → 2,60 → 2,47. A
 * bolsai soma tudo no `ttm_per_share` e no `annual_summary`, e nada no payload
 * distingue saldo de parcela (`adjusted` é falso em todas). O Yahoo, para a
 * mesma data-com, traz um pagamento só, de R$ 3,7315.
 *
 * A marca do saldo é estrutural, e é o que se detecta aqui: uma linha cujo
 * valor é a soma de duas ou mais OUTRAS linhas da mesma data-com, com datas de
 * pagamento DIFERENTES entre si, e cuja própria data de pagamento é nula ou
 * igual à da última parcela somada. As três condições importam:
 *
 * - Sem exigir datas diferentes, a Petrobras seria mutilada: ela paga em duas
 *   parcelas iguais e a primeira vem dividida em JCP + dividendo na MESMA
 *   data — 1,8577 = 1,4276 + 0,4302 é aritmética legítima.
 * - Sem exigir a data da candidata, a CPFE3 de 2025 perderia parcela: por
 *   coincidência de proporção, 0,7811 (junho) = 0,6075 (novembro) + 0,1736
 *   (outubro), mas quem paga em junho não é saldo de novembro.
 *
 * Medido no banco inteiro em 2026-09-06 (135 datas-com com três ou mais
 * linhas): a regra pega exatamente três tickers — CPFE3, HBTS5 e ABEV3 — e
 * deixa as 13 datas-com da Petrobras intactas.
 *
 * Função pura; `lib/bolsai.ts` aplica na ingestão e recalcula TTM, yield e
 * resumo anual só quando alguma linha caiu.
 */

export interface BalanceCandidate {
  /** Data-com (`AAAA-MM-DD`); nula não agrupa com ninguém. */
  exDate: string | null;
  paymentDate: string | null;
  valuePerShare: number;
}

/** Os valores vêm com seis casas; uma diferença de 1e-6 é arredondamento. */
const TOLERANCE = 5e-6;

/** Saldo precisa de pelo menos duas parcelas e uma linha para si. */
const MIN_GROUP = 3;

/**
 * A busca é por subconjunto (2^n): 14 linhas são 16 mil combinações por
 * candidata, e nenhuma data-com de ação passa disso — PINE3 tem 54 numa só
 * (dezenas de micro-JCP) e fica de fora, porque ali não há saldo a achar.
 */
const MAX_GROUP = 14;

export function dropBalanceRows<T extends BalanceCandidate>(
  payments: T[]
): { kept: T[]; dropped: T[] } {
  const groups = new Map<string, T[]>();
  for (const payment of payments) {
    if (!payment.exDate) continue;
    const group = groups.get(payment.exDate) ?? [];
    group.push(payment);
    groups.set(payment.exDate, group);
  }

  const dropped = new Set<T>();
  for (const group of groups.values()) {
    if (group.length < MIN_GROUP || group.length > MAX_GROUP) continue;
    for (const row of findBalanceRows(group)) dropped.add(row);
  }

  return {
    kept: payments.filter((payment) => !dropped.has(payment)),
    dropped: payments.filter((payment) => dropped.has(payment)),
  };
}

/** Saldos encadeados (3,73 → 2,60 → 2,47) caem um por vez, do maior pro menor. */
function findBalanceRows<T extends BalanceCandidate>(group: T[]): T[] {
  const dropped: T[] = [];
  let remaining = group;
  for (;;) {
    const balance = findOneBalance(remaining);
    if (!balance) return dropped;
    dropped.push(balance);
    remaining = remaining.filter((row) => row !== balance);
  }
}

function findOneBalance<T extends BalanceCandidate>(rows: T[]): T | null {
  // Saldo é soma de parcelas positivas, logo é maior que cada uma: testar do
  // maior para o menor acha o total declarado antes dos saldos parciais.
  const ordered = [...rows].sort((a, b) => b.valuePerShare - a.valuePerShare);
  for (const candidate of ordered) {
    const others = ordered.filter((row) => row !== candidate);
    if (isSumOfInstallments(candidate, others)) return candidate;
  }
  return null;
}

function isSumOfInstallments<T extends BalanceCandidate>(candidate: T, others: T[]): boolean {
  const n = others.length;
  for (let mask = 1; mask < 1 << n; mask += 1) {
    // Um bit só é uma parcela só — e uma linha igual a outra não é saldo.
    if ((mask & (mask - 1)) === 0) continue;

    let sum = 0;
    const dates = new Set<string>();
    let lastDate: string | null = null;
    for (let k = 0; k < n; k += 1) {
      if (!(mask & (1 << k))) continue;
      const part = others[k];
      sum += part.valuePerShare;
      dates.add(part.paymentDate ?? '');
      if (part.paymentDate && (lastDate === null || part.paymentDate > lastDate)) {
        lastDate = part.paymentDate;
      }
    }

    if (Math.abs(sum - candidate.valuePerShare) > TOLERANCE) continue;
    if (dates.size < 2) continue;
    if (candidate.paymentDate !== null && candidate.paymentDate !== lastDate) continue;
    return true;
  }
  return false;
}

/** `AAAA-MM-DD` um ano antes de `today`, sem passar por fuso. */
function oneYearBefore(today: string): string {
  const [year, rest] = [today.slice(0, 4), today.slice(4)];
  return `${Number(year) - 1}${rest}`;
}

/**
 * O TTM do jeito que a bolsai calcula (conferido em 2026-09-06 em cinco
 * tickers): soma dos pagamentos com data-com nos últimos 12 meses, inclusive
 * o dia. Só é usado quando alguma linha de saldo caiu — no resto do catálogo
 * o número dela continua valendo como está.
 */
export function ttmFromPayments(payments: BalanceCandidate[], today: string): number {
  const cutoff = oneYearBefore(today);
  return payments.reduce(
    (sum, payment) =>
      payment.exDate && payment.exDate >= cutoff ? sum + payment.valuePerShare : sum,
    0
  );
}

export interface AnnualTotal {
  year: number;
  totalPerShare: number;
  payments: number;
}

/** O `annual_summary` refeito a partir das linhas que sobraram, por ano da data-com. */
export function annualTotalsFromPayments(payments: BalanceCandidate[]): AnnualTotal[] {
  const byYear = new Map<number, AnnualTotal>();
  for (const payment of payments) {
    if (!payment.exDate) continue;
    const year = Number(payment.exDate.slice(0, 4));
    if (!Number.isFinite(year)) continue;
    const entry = byYear.get(year) ?? { year, totalPerShare: 0, payments: 0 };
    entry.totalPerShare += payment.valuePerShare;
    entry.payments += 1;
    byYear.set(year, entry);
  }
  return [...byYear.values()].sort((a, b) => b.year - a.year);
}
