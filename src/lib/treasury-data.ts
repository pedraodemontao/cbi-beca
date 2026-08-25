import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import { custodyFee, valuateTreasury } from '@/lib/treasury';
import type {
  TreasuryBondOption,
  TreasuryBondRow,
  TreasuryHolding,
  TreasuryPositionRow,
  TreasurySummary,
} from '@/types/treasury';

/**
 * Leitura do Tesouro Direto para a tela.
 *
 * Ao contrário de `fetchFixedIncome`, aqui NÃO há chamada a API externa na
 * renderização: o preço de recompra já está gravado pelo cron. O CSV do
 * Tesouro tem 14 MB e é publicado uma vez por dia útil — buscá-lo a cada
 * pageview seria absurdo, e é a mesma razão pela qual `companies` guarda
 * cotação para o preço teto.
 */

/**
 * Data pura (`AAAA-MM-DD`) fatiada, nunca convertida.
 *
 * `new Date("2026-08-01")` é meia-noite UTC e vira 31/07 em São Paulo — o
 * defeito que já mandou 73% dos proventos pro mês errado. Aqui doeria no
 * prazo do IR, que é o que decide a alíquota.
 */
function parseDay(day: string): Date {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date);
}

export async function fetchTreasury(
  supabase: SupabaseClient,
  now: Date = new Date()
): Promise<TreasurySummary> {
  const { data } = await supabase
    .from('treasury_positions')
    .select('*, treasury_bonds!inner(*)')
    .order('purchased_on', { ascending: false });

  type Joined = TreasuryPositionRow & { treasury_bonds: TreasuryBondRow };
  const rows = (data ?? []) as Joined[];

  const holdings: TreasuryHolding[] = rows.map((row) => {
    const bond = row.treasury_bonds;
    const quantity = Number(row.quantity);
    const avgUnitPrice = Number(row.avg_unit_price);
    const unitPriceSell =
      bond.unit_price_sell === null ? null : Number(bond.unit_price_sell);

    return {
      id: row.id,
      bondCode: row.bond_code,
      name: bond.name,
      kind: bond.kind,
      maturesOn: bond.matures_on,
      quantity,
      avgUnitPrice,
      purchasedOn: row.purchased_on,
      unitPriceSell,
      referenceDate: bond.reference_date,
      valuation: valuateTreasury({
        quantity,
        avgUnitPrice,
        unitPriceSell,
        purchasedOn: parseDay(row.purchased_on),
        maturesOn: parseDay(bond.matures_on),
        now,
      }),
    };
  });

  let totalInvested = 0;
  let totalGross = 0;
  let totalNet = 0;
  let hasIncomplete = false;
  let oldestReferenceDate: string | null = null;

  for (const holding of holdings) {
    const reference = holding.referenceDate;
    if (reference !== null) {
      if (oldestReferenceDate === null || reference < oldestReferenceDate) {
        oldestReferenceDate = reference;
      }
    }

    const invested = holding.quantity * holding.avgUnitPrice;
    totalInvested += invested;

    if (holding.valuation === null) {
      hasIncomplete = true;
      // Sem preço de recompra, entra pelo que foi pago: é o piso conhecido, e
      // sumir do total seria pior — o patrimônio apareceria menor do que é.
      totalGross += invested;
      totalNet += invested;
      continue;
    }
    totalGross += holding.valuation.grossValue;
    totalNet += holding.valuation.netValue;
  }

  const fee = custodyFee(
    holdings.map((holding) => ({
      kind: holding.kind,
      grossValue: holding.valuation?.grossValue ?? holding.quantity * holding.avgUnitPrice,
    }))
  );

  return {
    holdings,
    totalInvested,
    totalGross,
    totalNet,
    custodyYearly: fee.yearly,
    hasIncomplete,
    oldestReferenceDate,
  };
}

/**
 * Os títulos que o formulário oferece.
 *
 * Ordenados por tipo e vencimento — é a ordem da plataforma do Tesouro, e a
 * pessoa escolhe pensando "Selic, o mais curto". Alfabética por código
 * misturaria Educa+ com IPCA+ sem motivo.
 */
export async function fetchTreasuryBonds(
  supabase: SupabaseClient
): Promise<TreasuryBondOption[]> {
  const { data } = await supabase
    .from('treasury_bonds')
    .select('code,name,kind,matures_on,unit_price_buy,rate_buy,reference_date')
    .order('kind')
    .order('matures_on');

  type Row = Pick<
    TreasuryBondRow,
    'code' | 'name' | 'kind' | 'matures_on' | 'unit_price_buy' | 'rate_buy' | 'reference_date'
  >;

  return ((data ?? []) as Row[]).map((row) => ({
    code: row.code,
    name: row.name,
    kind: row.kind,
    maturesOn: row.matures_on,
    unitPriceBuy: row.unit_price_buy === null ? null : Number(row.unit_price_buy),
    rateBuy: row.rate_buy === null ? null : Number(row.rate_buy),
    referenceDate: row.reference_date,
  }));
}
