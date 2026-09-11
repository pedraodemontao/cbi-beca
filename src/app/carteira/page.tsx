import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import type { BrapiQuote } from '@/lib/brapi';
import { getPositionQuotes } from '@/lib/quotes';
import { buildPortfolioSummary, groupByTicker } from '@/lib/portfolio';
import { buildDividendIncomeReport } from '@/lib/dividend-income';
import {
  fetchCeilingAssets,
  fetchAppliedOverrides,
  buildCeilingMap,
} from '@/lib/ceiling-data';
import { fetchFixedIncome } from '@/lib/fixed-income-data';
import { fetchTreasury, fetchTreasuryBonds } from '@/lib/treasury-data';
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

  // Cripto e ativo em dólar não entram no catálogo nem no preço teto:
  // `tickers` é só o que a B3 conhece.
  const tickers = [
    ...new Set(
      positions
        .filter((p) => p.asset_type !== 'crypto' && p.asset_type !== 'foreign')
        .map((p) => p.ticker)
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

  // Teto por ticker — é o que cada card compara com o preço de hoje, já com o
  // Preço Teto Comunidade CBI aplicado. A resolução mora em `ceiling-data.ts`
  // porque a carteira, o Radar de Aporte e o chat precisam do MESMO número.
  const ceilings = buildCeilingMap(ceilingAssets, overrides);
  const logos = new Map<string, string | null>(
    ceilingAssets.map((asset) => [asset.ticker, asset.logoUrl])
  );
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

        {/* O radar só faz sentido com ativo de bolsa cadastrado: ele compara
            desconto sobre o teto, e renda fixa e cripto não têm teto. */}
        {positions.some((p) => p.asset_type === 'stock' || p.asset_type === 'fii') && (
          <Link
            href="/aporte"
            className="card flex items-center justify-between gap-3 transition-colors hover:border-primary"
          >
            <span>
              <span className="micro-label block">Radar de Aporte</span>
              <span className="micro-hint block">
                Entre os ativos que você já tem, quais estão com mais desconto e
                mais perto da mínima do mês.
              </span>
            </span>
            <span className="flex-none text-sm font-bold text-primary">abrir →</span>
          </Link>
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
