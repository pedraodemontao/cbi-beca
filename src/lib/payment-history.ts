import type { StoredPayment } from '@/lib/dividends';

/**
 * "Histórico de proventos" da página de ativo, a partir de `dividend_payments`.
 *
 * Até 2026-09-06 a lista vinha de `getDividends` da brapi, que no plano
 * gratuito responde `FEATURE_NOT_AVAILABLE` fora do sandbox — CPFE3 aparecia
 * com "Nenhum pagamento registrado" tendo 36 pagamentos gravados desde 2021.
 * O mesmo banco já alimentava `/proventos` e o calendário; só esta tela
 * continuava presa ao endpoint pago.
 *
 * Função pura: recebe o histórico e o dia de hoje, devolve as linhas prontas.
 */

export type PaymentStatus =
  /** Data de pagamento no passado. */
  | 'paid'
  /** Anunciado, com data de pagamento futura. */
  | 'scheduled'
  /** A fonte não informou quando cai (comum em fundo e em parcela ainda sem data). */
  | 'unknown';

export interface PaymentHistoryRow {
  /** 'Dividendo', 'JCP' ou 'Rendimento' — já em português de tela. */
  label: string;
  /** JCP tem 15% de IR retido na fonte, e a linha precisa dizer. */
  isJcp: boolean;
  /** `AAAA-MM-DD`, data-com. */
  exDate: string;
  /** `AAAA-MM-DD` ou nulo. */
  paymentDate: string | null;
  status: PaymentStatus;
  valuePerShare: number;
}

export interface PaymentHistory {
  rows: PaymentHistoryRow[];
  /** Quantos pagamentos existem no total — a lista mostra só os mais recentes. */
  total: number;
  /** Ano do pagamento mais antigo gravado, para "desde 2021". */
  firstYear: number | null;
}

/** Um ano de FII pagando todo mês. Ação com parcelas também cabe. */
export const DEFAULT_HISTORY_LIMIT = 12;

/**
 * O banco grava 'Provento' quando a bolsai não distingue — e isso é o
 * rendimento de fundo, que é como a aluna conhece. 'Rendimento' propriamente
 * dito não existe em nenhuma linha hoje, mas o rótulo é o mesmo.
 */
export function paymentTypeLabel(type: string): string {
  if (type === 'Provento' || type === 'Rendimento') return 'Rendimento';
  return type;
}

function compareDesc(a: string | null, b: string | null): number {
  // Nulo por último: parcela sem data anunciada fica depois das datadas.
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return b.localeCompare(a);
}

/**
 * Ordena por data-com (a que decide quem recebe), mais recente primeiro, e
 * dentro da mesma data-com pela data de pagamento. É diferente da versão da
 * brapi, que ordenava pela data de pagamento e DESCARTAVA quem não tinha —
 * 13 mil dos 18 mil pagamentos gravados não têm data de pagamento (a bolsai
 * informa só a competência mensal dos fundos), e essa regra deixaria todo FII
 * de novo com histórico vazio.
 */
export function buildPaymentHistory(
  payments: StoredPayment[],
  today: string,
  limit = DEFAULT_HISTORY_LIMIT
): PaymentHistory {
  // Valor maior primeiro no último desempate: duas parcelas com a mesma
  // data-com e a mesma data de pagamento (CPFE3 tem) sairiam em ordem
  // arbitrária a cada render.
  const sorted = [...payments].sort(
    (a, b) =>
      compareDesc(a.exDate, b.exDate) ||
      compareDesc(a.paymentDate, b.paymentDate) ||
      b.valuePerShare - a.valuePerShare
  );

  const rows = sorted.slice(0, limit).map((payment): PaymentHistoryRow => ({
    label: paymentTypeLabel(payment.type),
    isJcp: payment.type === 'JCP',
    exDate: payment.exDate,
    paymentDate: payment.paymentDate,
    status:
      payment.paymentDate === null
        ? 'unknown'
        : payment.paymentDate > today
          ? 'scheduled'
          : 'paid',
    valuePerShare: payment.valuePerShare,
  }));

  const oldest = sorted.at(-1);
  const firstYear = oldest ? Number(oldest.exDate.slice(0, 4)) : null;

  return {
    rows,
    total: payments.length,
    firstYear: firstYear !== null && Number.isFinite(firstYear) ? firstYear : null,
  };
}
