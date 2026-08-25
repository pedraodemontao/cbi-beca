import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getPositionQuotes } from '@/lib/quotes';
import { getAccumulatedCdi, getCurrentCdiYearly } from '@/lib/bcb';
import { getUpcomingDividends } from '@/lib/dividends';
import {
  buildAllocation,
  buildPortfolioSummary,
  buildSectorConcentration,
} from '@/lib/portfolio';
import { fetchFixedIncome } from '@/lib/fixed-income-data';
import { fetchTreasury } from '@/lib/treasury-data';
import { buildDividendIncomeReport } from '@/lib/dividend-income';
import { formatBRL, formatPercent } from '@/lib/format';
import { BottomNav } from '@/components/layout/bottom-nav';
import { InfoNote } from '@/components/shared/info-note';
import { AllocationBar } from '@/components/resumo/allocation-bar';
import { DividendsCard } from '@/components/resumo/dividends-card';
import { EvolutionChart } from '@/components/resumo/evolution-chart';
import { CdiComparison } from '@/components/resumo/cdi-comparison';
import { IncomeGoalCard } from '@/components/resumo/income-goal-card';
import { SectorConcentration } from '@/components/resumo/sector-concentration';
import type { PortfolioSnapshot, PositionRow } from '@/types/portfolio';

export default async function ResumoPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const [{ data: positionRows }, { data: snapshotRows }, { data: profile }] =
    await Promise.all([
      supabase.from('positions').select('*').order('created_at', { ascending: true }),
      supabase
        .from('portfolio_snapshots')
        .select('captured_on,total_value,invested_value')
        .order('captured_on', { ascending: true })
        .limit(180),
      supabase.from('profiles').select('income_goal').eq('id', user.id).maybeSingle(),
    ]);

  const positions = (positionRows ?? []) as PositionRow[];
  const snapshots = (snapshotRows ?? []) as PortfolioSnapshot[];

  const tickers = [...new Set(positions.map((p) => p.ticker))];
  const [
    { quoteMap },
    upcomingDividends,
    incomeReport,
    { data: sectorRows },
    fixedIncome,
    treasury,
  ] = await Promise.all([
    getPositionQuotes(positions),
    getUpcomingDividends(supabase, positions),
    buildDividendIncomeReport(supabase, positions),
    tickers.length > 0
      ? supabase.from('companies').select('ticker,sector').in('ticker', tickers)
      : Promise.resolve({ data: [] }),
    fetchFixedIncome(supabase),
    fetchTreasury(supabase),
  ]);

  // Tesouro Direto entra na MESMA fatia da renda fixa, e não numa sétima cor
  // da rampa categórica. Título público é renda fixa: separar CDB de Tesouro
  // Selic na barra fragmentaria a leitura sem dizer nada que a seção própria
  // da carteira já não diga — e custaria remedir o ΔE das seis cores atuais,
  // que a sexta já reprovou uma vez.
  const fixedIncomeTotalNet = fixedIncome.totalNet + treasury.totalNet;
  const fixedIncomeTotalInvested =
    fixedIncome.totalPrincipal + treasury.totalInvested;
  const hasFixedIncome =
    fixedIncome.holdings.length > 0 || treasury.holdings.length > 0;
  const summary = buildPortfolioSummary(positions, quoteMap);
  // A composição soma as duas fontes de patrimônio: sem isso a barra fecha em
  // 100% ignorando a renda fixa, e quem tem CDB vê uma carteira que não é a
  // dele.
  const allocation = buildAllocation(summary.allocation, fixedIncomeTotalNet);

  // Os três cards do topo têm que falar do MESMO dinheiro. Somar a renda fixa
  // só no patrimônio, deixando investido e resultado com a bolsa, implicava um
  // ganho gigantesco que não existe: R$ 17.123 de patrimônio contra R$ 196 de
  // custo.
  const totalWealth = summary.totalValue + fixedIncomeTotalNet;
  const totalInvested = summary.investedValue + fixedIncomeTotalInvested;
  const totalProfit = totalWealth - totalInvested;
  const totalProfitPercent =
    totalInvested > 0 ? (totalProfit / totalInvested) * 100 : null;
  const concentration = buildSectorConcentration(
    summary.positions,
    new Map(
      ((sectorRows ?? []) as { ticker: string; sector: string | null }[]).map((row) => [
        row.ticker,
        row.sector,
      ])
    )
  );

  // CDI acumulado desde a compra mais antiga — a régua da renda fixa
  const since = earliestPurchase(positions);
  const [cdiPercent, cdiYearly] = await Promise.all([
    since ? getAccumulatedCdi(since) : Promise.resolve(null),
    getCurrentCdiYearly(),
  ]);

  return (
    <>
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-5 pb-28 pt-8 sm:pb-8">
        <header>
          <h1 className="text-[clamp(1.9rem,6.5vw,2.4rem)] font-extrabold tracking-tight">
            Resumo
          </h1>
          <p className="micro-hint">
            Visão consolidada da carteira: patrimônio, composição e renda
            projetada.
          </p>
        </header>

        {/* Renda fixa sozinha também gera painel: cair no estado vazio
            esconderia patrimônio que existe. */}
        {positions.length === 0 && !hasFixedIncome ? (
          <InfoNote>
            Nenhuma posição cadastrada. Registre seus ativos em{' '}
            <Link href="/carteira" className="font-bold underline">
              Carteira
            </Link>{' '}
            para gerar o painel.
          </InfoNote>
        ) : (
          <>
            <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="card">
                <p className="micro-label">Patrimônio</p>
                <p className="num mt-1.5 text-2xl font-extrabold">
                  {formatBRL(totalWealth)}
                </p>
                <p className="micro-hint mt-1">
                  {fixedIncomeTotalNet > 0
                    ? 'bolsa na cotação atual, mais renda fixa líquida'
                    : 'valor de mercado atual'}
                </p>
              </div>

              <div className="card">
                <p className="micro-label">Resultado</p>
                <p
                  className={`num mt-1.5 text-2xl font-extrabold ${
                    totalProfit >= 0 ? 'text-positive' : 'text-negative'
                  }`}
                >
                  {totalProfit >= 0 ? '+' : ''}
                  {formatBRL(totalProfit)}
                </p>
                <p className="micro-hint mt-1">
                  {totalProfitPercent !== null
                    ? `${formatPercent(totalProfitPercent)} sobre o custo`
                    : 'sobre o custo de aquisição'}
                </p>
              </div>

              <div className="card">
                <p className="micro-label">Investido</p>
                <p className="num mt-1.5 text-2xl font-extrabold">
                  {formatBRL(totalInvested)}
                </p>
                <p className="micro-hint mt-1">custo de aquisição</p>
              </div>
            </section>

            <IncomeGoalCard
              goal={(profile?.income_goal as number | null) ?? null}
              monthlyIncome={incomeReport.estimatedMonthlyIncome}
              portfolioValue={summary.totalValue}
            />

            <SectorConcentration concentration={concentration} />

            <EvolutionChart snapshots={snapshots} />

            <CdiComparison
              portfolioPercent={summary.profitPercent}
              cdiPercent={cdiPercent}
              cdiYearly={cdiYearly}
              since={since}
            />

            <AllocationBar allocation={allocation} />

            <DividendsCard dividends={upcomingDividends} />

            <InfoNote title="Como ler estes números">
              Patrimônio é o valor de mercado das posições na cotação atual.
              Resultado é a diferença entre esse valor e o custo de aquisição —
              trata-se de ganho ou perda não realizado, que só se converte em
              caixa na venda.
            </InfoNote>
          </>
        )}
      </main>
      <BottomNav />
    </>
  );
}

/** Data da compra mais antiga; cai no cadastro quando a data não foi informada. */
function earliestPurchase(positions: PositionRow[]): Date | null {
  const dates = positions
    .map((position) => position.purchase_date ?? position.created_at)
    .filter((value): value is string => Boolean(value))
    .map((value) => new Date(value))
    .filter((date) => !Number.isNaN(date.getTime()));

  if (dates.length === 0) return null;
  return new Date(Math.min(...dates.map((date) => date.getTime())));
}
