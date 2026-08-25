import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import type { BrapiQuote } from '@/lib/brapi';
import { getPositionQuotes } from '@/lib/quotes';
import { buildPortfolioSummary, groupByTicker } from '@/lib/portfolio';
import { buildDividendIncomeReport } from '@/lib/dividend-income';
import { fetchCeilingAssets, fetchAppliedOverrides } from '@/lib/ceiling-data';
import { fetchFixedIncome } from '@/lib/fixed-income-data';
import { fetchTreasury, fetchTreasuryBonds } from '@/lib/treasury-data';
import {
  buildCeilingProjection,
  fiiCeiling,
  chosenCeiling,
  gordonCeiling,
  DEFAULT_PAYOUT,
} from '@/lib/ceiling-price';

/**
 * As mesmas premissas de Gordon que o card da página de ativo abre por padrão.
 * Só entram na conta quando a curadoria elegeu Gordon como o teto do ativo.
 */
const CEILING_REQUIRED_RETURN = 0.1;
const CEILING_GROWTH = 0.04;
import { AppHeader } from '@/components/layout/app-header';
import { BottomNav } from '@/components/layout/bottom-nav';
import { AddPositionForm } from '@/components/carteira/add-position-form';
import { FixedIncomeSection } from '@/components/carteira/fixed-income-section';
import { TreasurySection } from '@/components/carteira/treasury-section';
import { PositionsGrid } from '@/components/carteira/positions-grid';
import { WealthCard } from '@/components/carteira/wealth-card';
import { InfoNote } from '@/components/shared/info-note';
import type { PositionRow } from '@/types/portfolio';

export default async function CarteiraPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const { data: rows } = await supabase
    .from('positions')
    .select('*')
    .order('created_at', { ascending: true });
  const positions = (rows ?? []) as PositionRow[];

  // Cripto não entra no catálogo nem no preço teto: `tickers` é só o que a
  // B3 conhece.
  const tickers = [
    ...new Set(
      positions.filter((p) => p.asset_type !== 'crypto').map((p) => p.ticker)
    ),
  ];

  const [
    { quoteMap },
    incomeReport,
    ceilingAssets,
    overrides,
    fixedIncome,
    treasury,
    treasuryBonds,
  ] = await Promise.all([
    getPositionQuotes(positions),
    buildDividendIncomeReport(supabase, positions),
    fetchCeilingAssets(supabase, { tickers }),
    fetchAppliedOverrides(supabase),
    fetchFixedIncome(supabase),
    fetchTreasury(supabase),
    fetchTreasuryBonds(supabase),
  ]);

  // Teto por ticker — é o que cada card compara com o preço de hoje. Ação sai do
  // lucro projetado; FII não tem lucro por cota e sai do rendimento pago, na
  // mesma conta da aba de fundos.
  const ceilings = new Map<string, number>();
  const logos = new Map<string, string | null>();
  for (const asset of ceilingAssets) {
    logos.set(asset.ticker, asset.logoUrl);

    const override = overrides.get(asset.ticker);

    let ceiling: number | null;
    if (asset.assetType === 'fii') {
      ceiling = fiiCeiling(asset.dividends12m);
    } else {
      const projection = buildCeilingProjection({
        price: asset.price,
        reportedProfit: asset.netIncome,
        manualProfit: override?.manualProfit ?? null,
        sharesOutstanding: asset.sharesOutstanding,
        bookValuePerShare: asset.vpa,
        payout: override?.payout ?? DEFAULT_PAYOUT,
      });

      // O teto eleito pela curadoria manda aqui também: se a Beca diz que o
      // teto da PETR4 é o de 8%, o alerta "abaixo do teto" do card tem que
      // usar esse número. Sem isso, a carteira e a página do ativo diriam
      // coisas diferentes sobre a mesma ação.
      const curated =
        override?.chosenMethod == null
          ? null
          : chosenCeiling({
              method: override.chosenMethod,
              projection,
              gordonValue: gordonCeiling(
                projection.dps === null ? null : projection.dps * (1 + CEILING_GROWTH),
                CEILING_REQUIRED_RETURN,
                CEILING_GROWTH
              ),
            });

      ceiling = curated ?? projection.ceilings[0]?.ceiling ?? null;
    }

    if (ceiling !== null) ceilings.set(asset.ticker, ceiling);
  }
  const summary = buildPortfolioSummary(positions, quoteMap);
  const dayChangePercent = weightedDayChange(summary.positions, quoteMap);

  return (
    <>
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-5 pb-28 pt-8 sm:pb-8">
        <AppHeader
          title="Carteira"
          subtitle="Posições cadastradas, preço médio e cotação atual."
        />

        {/* O card aparece com renda fixa sozinha também: quem só tem CDB
            cadastrado tem patrimônio, e cair no estado vazio esconderia o
            número que ela acabou de cadastrar. */}
        {positions.length === 0 &&
        fixedIncome.holdings.length === 0 &&
        treasury.holdings.length === 0 ? (
          <InfoNote>
            Cadastre os ativos que você já possui para acompanhar posição, preço
            médio e proventos.
          </InfoNote>
        ) : (
          <WealthCard
            summary={summary}
            dayChangePercent={dayChangePercent}
            totalReceived={incomeReport.netReceived}
            fixedIncomeNet={fixedIncome.totalNet + treasury.totalNet}
            fixedIncomeInvested={
              fixedIncome.totalPrincipal + treasury.totalInvested
            }
          />
        )}

        <AddPositionForm />

        <FixedIncomeSection summary={fixedIncome} />

        <TreasurySection summary={treasury} bonds={treasuryBonds} />

        <PositionsGrid
          holdings={groupByTicker(summary.positions)}
          positions={positions}
          quoteMap={quoteMap}
          ceilings={ceilings}
            logos={logos}
        />
      </main>
      <BottomNav />
    </>
  );
}

/** Variação do dia da carteira, ponderada pelo valor de cada posição. */
function weightedDayChange(
  valuations: { ticker: string; currentValue: number | null }[],
  quoteMap: Map<string, BrapiQuote>
): number | null {
  let weighted = 0;
  let base = 0;

  for (const valuation of valuations) {
    const change = quoteMap.get(valuation.ticker)?.regularMarketChangePercent;
    if (valuation.currentValue === null || typeof change !== 'number') continue;
    weighted += valuation.currentValue * change;
    base += valuation.currentValue;
  }

  return base > 0 ? weighted / base : null;
}
