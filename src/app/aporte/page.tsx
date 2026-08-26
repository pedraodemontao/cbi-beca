import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import {
  fetchCeilingAssets,
  fetchAppliedOverrides,
  buildCeilingMap,
} from '@/lib/ceiling-data';
import { readContribution, compareByScore } from '@/lib/contribution-radar';
import { categoryOf, dailyTradedOf, minDailyTraded } from '@/lib/asset-filters';
import { fetchAllRows } from '@/lib/supabase/paginate';
import { BottomNav } from '@/components/layout/bottom-nav';
import { ContributionBoard } from '@/components/aporte/contribution-board';
import type { ContributionRow } from '@/components/aporte/contribution-board';

/**
 * Radar de Aporte: entre TODAS as ações e fundos listados, quais estão com mais
 * desconto sobre o preço teto e mais perto da mínima do último mês.
 *
 * O universo é o catálogo, e não a carteira. A primeira versão fazia o
 * contrário; a correção veio da Beca em áudio, em 2026-08-26, e o argumento
 * dela é o que define a tela: o radar existe para ENCONTRAR ativo, e um radar
 * que só varre o que a pessoa já comprou não encontra — confirma. Quem quer a
 * leitura da própria carteira liga o filtro "só o que eu tenho", que é o mesmo
 * controle que a tabela de preço teto já oferece.
 *
 * TODO O CÁLCULO ACONTECE AQUI, no servidor, e o client recebe as leituras
 * prontas. É a lição do corte de payload de `/preco-teto` (2026-08-24): mandar
 * os 30 fechamentos de cada ativo seriam ~23 mil números de alta entropia, que
 * é justamente o que não comprime. A posição no mês é um número por ativo, e
 * é só ele que atravessa a rede.
 */
export default async function AportePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const [ceilingAssets, overrides, positionRows] = await Promise.all([
    fetchCeilingAssets(supabase),
    fetchAppliedOverrides(supabase),
    supabase.from('positions').select('ticker'),
  ]);

  // O histórico do catálogo inteiro vem paginado: são ~790 linhas contra o teto
  // de 1.000 do PostgREST, e um corte silencioso aqui tiraria a leitura de
  // momento dos ativos do fim do alfabeto sem erro nenhum.
  const historyRows = await fetchAllRows<{
    ticker: string;
    price_history: number[] | null;
  }>((from, to) =>
    supabase
      .from('companies')
      .select('ticker,price_history')
      .in('asset_type', ['stock', 'fii'])
      .not('price_history', 'is', null)
      .range(from, to)
  );

  const histories = new Map<string, number[]>(
    historyRows.map((row) => [
      row.ticker,
      // O Postgres devolve numeric[] como string[]; a conta quer número.
      (row.price_history ?? []).map(Number).filter(Number.isFinite),
    ])
  );

  const ceilings = buildCeilingMap(ceilingAssets, overrides);
  const owned = new Set(
    ((positionRows.data ?? []) as { ticker: string }[]).map((row) => row.ticker)
  );
  const curated = new Set(
    [...overrides.values()]
      .filter((override) => override.chosenMethod !== null)
      .map((override) => override.ticker),
  );

  /*
   * O preço é o do catálogo, não o de mercado ao vivo, e isso é herdado da
   * tabela de preço teto pelo mesmo motivo: a brapi do nosso plano serve UM
   * ticker por requisição, então cotar centenas de ativos a cada pageview é
   * impossível. O carimbo de `price_updated_at` é o que a tela usa para dizer
   * de quando é o número.
   */
  // Ordenado aqui, no servidor: o client filtra preservando a ordem, então a
  // regra de ordenação mora num lugar só — o módulo puro.
  const rows: ContributionRow[] = ceilingAssets
    .map((asset): ContributionRow => {
      const reading = readContribution({
        ticker: asset.ticker,
        name: asset.name,
        price: asset.price,
        ceiling: ceilings.get(asset.ticker) ?? null,
        priceHistory: histories.get(asset.ticker) ?? null,
      });

      return {
        ticker: reading.ticker,
        name: reading.name,
        // Arredondados aqui porque é assim que o card desenha: mandar
        // 87,34567 para imprimir 87 é precisão que não vira pixel.
        score: reading.score === null ? null : Math.round(reading.score),
        monthPosition:
          reading.monthPosition === null ? null : Math.round(reading.monthPosition),
        margin: reading.margin === null ? null : round(reading.margin, 4),
        monthLow: reading.monthLow,
        monthHigh: reading.monthHigh,
        componentsUsed: reading.componentsUsed,
        price: asset.price,
        assetType: asset.assetType,
        category: categoryOf(asset),
        logoUrl: asset.logoUrl,
        // O piso é o mesmo para todo mundo: comparar aqui poupa mandar o
        // volume financeiro (nove dígitos) em cada uma das ~790 linhas.
        isLiquid:
          dailyTradedOf(asset.volume, asset.price) >= minDailyTraded(asset.assetType),
        owned: owned.has(asset.ticker),
        curated: curated.has(asset.ticker),
      };
    })
    .sort(compareByScore);

  return (
    <>
      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-5 pb-28 pt-8 sm:pb-8">
        <header>
          <h1 className="text-[clamp(1.9rem,6.5vw,2.4rem)] font-extrabold tracking-tight">
            Radar de Aporte
          </h1>
          <p className="micro-hint">
            Entre todas as ações e fundos listados, quais estão com mais
            desconto sobre o preço teto e mais perto da mínima do último mês.
          </p>
        </header>

        <ContributionBoard rows={rows} hasPositions={owned.size > 0} />
      </main>
      <BottomNav />
    </>
  );
}

/** Corta casas decimais que a tela nunca desenha. */
function round(value: number, places: number): number {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
}

