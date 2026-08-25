import type { TreasuryKind, TreasuryValuation } from '@/lib/treasury';

/** Linha crua de `public.treasury_bonds` — o catálogo do cron. */
export interface TreasuryBondRow {
  code: string;
  name: string;
  kind: TreasuryKind;
  matures_on: string;
  rate_buy: number | null;
  rate_sell: number | null;
  unit_price_buy: number | null;
  unit_price_sell: number | null;
  reference_date: string;
  updated_at: string;
}

/** Linha crua de `public.treasury_positions`. */
export interface TreasuryPositionRow {
  id: string;
  user_id: string;
  bond_code: string;
  quantity: number;
  avg_unit_price: number;
  purchased_on: string;
  created_at: string;
  updated_at: string;
}

/** Uma posição já avaliada a preço de recompra, pronta pra tela. */
export interface TreasuryHolding {
  id: string;
  bondCode: string;
  name: string;
  kind: TreasuryKind;
  maturesOn: string;
  quantity: number;
  avgUnitPrice: number;
  purchasedOn: string;
  /** Preço de recompra usado no cálculo. Nulo quando o Tesouro não divulgou. */
  unitPriceSell: number | null;
  /** Dia a que o preço se refere — a tela precisa exibir. */
  referenceDate: string | null;
  /**
   * Nulo quando falta o preço de recompra. A tela diz "dado indisponível" em
   * vez de mostrar o investido como se fosse o valor de hoje — mesma regra de
   * degradação do preço de mercado e do valor de curva.
   */
  valuation: TreasuryValuation | null;
}

export interface TreasurySummary {
  holdings: TreasuryHolding[];
  /** Soma do que foi pago pelos títulos. */
  totalInvested: number;
  /** Soma a preço de recompra, antes do IR. */
  totalGross: number;
  /** O que cairia na conta vendendo tudo hoje, já sem IR. Sem a custódia. */
  totalNet: number;
  /**
   * Custo anual da taxa de custódia da B3, com a isenção do Selic aplicada
   * sobre o TOTAL em Selic — ela é por CPF, não por aplicação.
   */
  custodyYearly: number;
  /** Alguma posição ficou sem preço — o total está incompleto. */
  hasIncomplete: boolean;
  /** Data-base mais antiga entre os preços usados. Nula sem posição. */
  oldestReferenceDate: string | null;
}

/** O que o formulário oferece: um título vivo do catálogo. */
export interface TreasuryBondOption {
  code: string;
  name: string;
  kind: TreasuryKind;
  maturesOn: string;
  /** Preço de compra de hoje — preenche o campo de preço médio no cadastro. */
  unitPriceBuy: number | null;
  /** Taxa anual da compra, em %. É o "IPCA + 7,90%" que o Tesouro anuncia. */
  rateBuy: number | null;
  referenceDate: string;
}
