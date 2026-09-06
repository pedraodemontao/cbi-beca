import 'server-only';
import { fetchAllRows } from '@/lib/supabase/paginate';
import {
  buildCeilingProjection,
  chosenCeiling,
  fiiCeiling,
  gordonCeiling,
  DEFAULT_PAYOUT,
} from '@/lib/ceiling-price';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { AssetFundamentals } from '@/lib/asset-indicators';
import type {
  AppliedOverride,
  CeilingAsset,
  CeilingOverrideRow,
  CompanyFundamentalsRow,
  CompanyRow,
} from '@/types/ceiling';

/**
 * Ticker que a brapi não lista há mais que isso saiu de negociação (ou mudou de
 * código) e some das telas. A janela é folgada porque o cron é diário e uma
 * falha pontual não pode esvaziar o catálogo.
 */
const STALE_LISTING_DAYS = 10;

/** Exportada porque o casamento de ticker das notícias usa a mesma régua. */
export function listedSince(): string {
  const threshold = new Date();
  threshold.setDate(threshold.getDate() - STALE_LISTING_DAYS);
  return threshold.toISOString();
}

/**
 * Leitura do que o preço teto precisa do banco.
 *
 * Mora aqui porque três telas consomem o mesmo par de tabelas: a tabela do
 * `/preco-teto`, o card da página de ativo e o alerta da carteira.
 */

type CompanyFields = Pick<
  CompanyRow,
  | 'ticker'
  | 'name'
  | 'sector'
  | 'segment'
  | 'fund_type'
  | 'logo_url'
  | 'price'
  | 'price_updated_at'
  | 'volume'
  | 'asset_type'
>;

type FundamentalFields = Pick<
  CompanyFundamentalsRow,
  | 'ticker'
  | 'net_income'
  | 'shares_outstanding'
  | 'vpa'
  | 'reference_date'
  | 'dividends_12m'
  | 'dividends_5y_avg'
  | 'dividends_years'
  | 'net_income_median'
  | 'net_income_median_quarters'
>;

const COMPANY_COLUMNS =
  'ticker,name,sector,segment,fund_type,logo_url,price,price_updated_at,volume,asset_type';
const FUNDAMENTAL_COLUMNS =
  'ticker,net_income,shares_outstanding,vpa,reference_date,dividends_12m,dividends_5y_avg,dividends_years,net_income_median,net_income_median_quarters';

interface FetchOptions {
  /** Quando informado, traz só esses tickers (página de ativo e carteira). */
  tickers?: string[];
  /** Teto de linhas quando o universo é a bolsa inteira. */
  limit?: number;
}

export async function fetchCeilingAssets(
  supabase: SupabaseClient,
  { tickers, limit }: FetchOptions = {}
): Promise<CeilingAsset[]> {
  // Duas consultas em vez de um join embutido: o PostgREST decide sozinho se a
  // relação vira objeto ou lista, e o casamento por ticker aqui é trivial.
  let companyQuery = supabase.from('companies').select(COMPANY_COLUMNS);
  let fundamentalQuery = supabase
    .from('company_fundamentals')
    .select(FUNDAMENTAL_COLUMNS);

  if (tickers) {
    if (tickers.length === 0) return [];
    companyQuery = companyQuery.in('ticker', tickers);
    fundamentalQuery = fundamentalQuery.in('ticker', tickers);
  } else {
    // BDR fica de fora: não tem balanço na CVM nem rendimento pra calcular teto.
    // Papel que saiu de listagem também: o preço dele congelou no dia em que
    // sumiu, e margem calculada em cima disso é ficção.
    companyQuery = companyQuery
      .in('asset_type', ['stock', 'fii'])
      .gte('last_seen_at', listedSince())
      .order('market_cap', { ascending: false, nullsFirst: false });
    if (limit) companyQuery = companyQuery.limit(limit);
  }

  // A de fundamentos vai paginada: são 747 linhas hoje contra o teto de 1.000
  // do PostgREST, e toda empresa sem fundamento correspondente é DESCARTADA em
  // silêncio no `flatMap` abaixo. Sem isso, ativos começariam a sumir da tabela
  // sem erro nenhum assim que o catálogo passasse de mil.
  const [{ data: companyRows }, fundamentalRows] = await Promise.all([
    companyQuery,
    fetchAllRows<FundamentalFields>((from, to) => fundamentalQuery.range(from, to)),
  ]);

  const fundamentals = new Map(fundamentalRows.map((row) => [row.ticker, row]));

  return ((companyRows ?? []) as CompanyFields[]).flatMap((company) => {
    const fundamental = fundamentals.get(company.ticker);
    if (!fundamental) return [];
    return [
      {
        ticker: company.ticker,
        name: company.name,
        sector: company.sector,
        segment: company.segment,
        fundType: company.fund_type,
        logoUrl: company.logo_url,
        price: company.price,
        priceUpdatedAt: company.price_updated_at,
        volume: company.volume,
        netIncome: fundamental.net_income,
        sharesOutstanding: fundamental.shares_outstanding,
        vpa: fundamental.vpa,
        referenceDate: fundamental.reference_date,
        assetType: company.asset_type,
        dividends12m: fundamental.dividends_12m,
        dividends5yAvg: fundamental.dividends_5y_avg,
        dividendsYears: fundamental.dividends_years,
        netIncomeMedian: fundamental.net_income_median,
        netIncomeMedianQuarters: fundamental.net_income_median_quarters,
      },
    ];
  });
}

/**
 * Fechamentos dos últimos 30 dias, só dos tickers pedidos.
 *
 * Vive separado de `fetchCeilingAssets` porque a sparkline é o único
 * consumidor do histórico e a tabela desenha 30 linhas por vez, não as 743 que
 * o universo carrega. Medido em 2026-08-24 sobre o catálogo elegível: o
 * payload de `/preco-teto` sai de 62 kB para 40 kB comprimido (399 kB para
 * 338 kB antes do gzip) só por não mandar os 9.060 números de histórico que
 * quase nenhuma pageview chega a desenhar.
 *
 * O corte tinha que ser assim, e não "mandar o histórico das 30 primeiras
 * linhas": a tabela ordena e filtra no client, então quem está na primeira
 * página depende do método, do payout e da ordenação que a usuária escolheu —
 * o servidor não tem como saber. Aqui ela pede o que está vendo.
 */
export async function fetchPriceHistory(
  supabase: SupabaseClient,
  tickers: string[]
): Promise<Map<string, number[]>> {
  if (tickers.length === 0) return new Map();

  const { data } = await supabase
    .from('companies')
    .select('ticker,price_history')
    .in('ticker', tickers);

  const histories = new Map<string, number[]>();
  for (const row of (data ?? []) as { ticker: string; price_history: number[] | null }[]) {
    // O Postgres devolve numeric[] como string[]; a sparkline quer número.
    const values = (row.price_history ?? [])
      .map((value) => Number(value))
      .filter(Number.isFinite);
    histories.set(row.ticker, values);
  }
  return histories;
}

/**
 * As mesmas premissas de Gordon que o card da página de ativo abre por padrão.
 * Só entram na conta quando a curadoria elegeu Gordon como o teto do ativo.
 */
const GORDON_REQUIRED_RETURN = 0.1;
const GORDON_GROWTH = 0.04;

/**
 * O teto que vale para cada ativo, já com a eleição da curadoria aplicada.
 *
 * Nasceu quando o terceiro consumidor apareceu: a carteira (alerta de "abaixo
 * do teto"), o Radar de Aporte e o contexto do chat resolviam o mesmo teto
 * cada um do seu jeito, e o "Preço Teto Comunidade CBI" precisa ser o MESMO
 * número nos três — dois deles discordando é o defeito que a feature existe
 * para não ter.
 *
 * Ativo sem teto calculável não entra no mapa: quem consome trata a ausência
 * como "não dá para comparar", que é diferente de teto zero.
 */
export function buildCeilingMap(
  assets: readonly CeilingAsset[],
  overrides: Map<string, AppliedOverride>
): Map<string, number> {
  const ceilings = new Map<string, number>();

  for (const asset of assets) {
    const override = overrides.get(asset.ticker);

    if (asset.assetType === 'fii') {
      // Fundo não tem eleição de método nesta versão — ver a migration 0023.
      const ceiling = fiiCeiling(asset.dividends12m);
      if (ceiling !== null) ceilings.set(asset.ticker, ceiling);
      continue;
    }

    const projection = buildCeilingProjection({
      price: asset.price,
      reportedProfit: asset.netIncome,
      manualProfit: override?.manualProfit ?? null,
      sharesOutstanding: asset.sharesOutstanding,
      bookValuePerShare: asset.vpa,
      payout: override?.payout ?? DEFAULT_PAYOUT,
    });

    const curated =
      override?.chosenMethod == null
        ? null
        : chosenCeiling({
            method: override.chosenMethod,
            projection,
            gordonValue: gordonCeiling(
              projection.dps === null ? null : projection.dps * (1 + GORDON_GROWTH),
              GORDON_REQUIRED_RETURN,
              GORDON_GROWTH
            ),
          });

    const ceiling = curated ?? projection.ceilings[0]?.ceiling ?? null;
    if (ceiling !== null) ceilings.set(asset.ticker, ceiling);
  }

  return ceilings;
}

/** Um fundo pronto pra simulação: preço e rendimento por cota. */
export interface FiiOption {
  ticker: string;
  name: string;
  price: number;
  /** R$ por cota nos últimos 12 meses. */
  dividends12m: number;
}

/**
 * FIIs que a calculadora de renda oferece.
 *
 * Existe pra que a simulação não peça número nenhum à usuária: escolhendo o
 * fundo, cotação e rendimento vêm do banco. A calculadora avulsa que circula por
 * aí precisa que a pessoa cole um token da brapi justamente porque não tem base
 * própria — aqui isso não faz falta.
 *
 * Sem piso de liquidez, ao contrário da tabela de preço teto: lá o filtro
 * protege um RANKING que a usuária percorre sem escolher, e papel parado subia
 * ao topo com margem inventada. Aqui ela digita um ticker que já conhece —
 * esconder o fundo que ela tem seria pior que mostrar um preço defasado, ainda
 * mais porque a cotação é editável.
 */
export async function fetchFiiOptions(supabase: SupabaseClient): Promise<FiiOption[]> {
  const [{ data: companyRows }, fundamentalRows] = await Promise.all([
    supabase
      .from('companies')
      .select('ticker,name,price')
      .eq('asset_type', 'fii')
      .gt('price', 0)
      .gte('last_seen_at', listedSince()),
    fetchAllRows<{ ticker: string; dividends_12m: number }>((from, to) =>
      supabase
        .from('company_fundamentals')
        .select('ticker,dividends_12m')
        .gt('dividends_12m', 0)
        .range(from, to)
    ),
  ]);

  const dividends = new Map(
    fundamentalRows.map((row) => [row.ticker, Number(row.dividends_12m)])
  );

  return ((companyRows ?? []) as { ticker: string; name: string; price: number }[])
    .flatMap((company) => {
      const dividends12m = dividends.get(company.ticker);
      const price = Number(company.price);
      if (!dividends12m || !price) return [];
      return [{ ticker: company.ticker, name: company.name, price, dividends12m }];
    })
    .sort((a, b) => a.ticker.localeCompare(b.ticker));
}

/** Uma ação pronta pra simulação de renda. */
export interface StockOption {
  ticker: string;
  name: string;
  sector: string | null;
  logoUrl: string | null;
  price: number;
  /** R$ por ação nos últimos 12 meses. */
  dividends12m: number;
  /**
   * Quanto do que ela pagou em 12 meses veio como JCP, em razão 0-1.
   *
   * Importa porque JCP leva 15% de imposto na fonte e dividendo não. Várias
   * empresas pagam 100% em JCP (B3SA3, VBBR3, ABCB4), e nesses casos o que cai
   * na conta é 15% menor que o dividend yield sugere. Nenhuma calculadora
   * genérica enxerga isso — a gente enxerga porque guarda o tipo de cada
   * pagamento em `dividend_payments`.
   */
  jcpShare: number;
}

interface PaymentTypeRow {
  ticker: string;
  type: string;
  value_per_share: number;
}

/** Ações que a calculadora de renda oferece. Mesmo critério da de FII. */
export async function fetchStockOptions(
  supabase: SupabaseClient
): Promise<StockOption[]> {
  const twelveMonthsAgo = new Date();
  twelveMonthsAgo.setFullYear(twelveMonthsAgo.getFullYear() - 1);

  const [{ data: companyRows }, { data: fundamentalRows }, paymentRows] =
    await Promise.all([
      supabase
        .from('companies')
        .select('ticker,name,sector,logo_url,price')
        .eq('asset_type', 'stock')
        .gt('price', 0)
        .gte('last_seen_at', listedSince()),
      supabase
        .from('company_fundamentals')
        .select('ticker,dividends_12m')
        .gt('dividends_12m', 0),
      // Paginado: são ~3.500 pagamentos em 12 meses e o PostgREST devolvia as
      // 1.000 primeiras, cobrindo 158 dos ~500 tickers. Quem ficava de fora ia
      // pra tela com `jcpShare: 0` — ou seja, o valor BRUTO no lugar do
      // líquido, justo na calculadora cujo diferencial é descontar o IR do JCP.
      fetchAllRows<PaymentTypeRow>((from, to) =>
        supabase
          .from('dividend_payments')
          .select('ticker,type,value_per_share')
          .gte('ex_date', twelveMonthsAgo.toLocaleDateString('en-CA'))
          .range(from, to)
      ),
    ]);

  const dividends = new Map(
    ((fundamentalRows ?? []) as { ticker: string; dividends_12m: number }[]).map((row) => [
      row.ticker,
      Number(row.dividends_12m),
    ])
  );

  const totals = new Map<string, { all: number; jcp: number }>();
  for (const row of paymentRows) {
    const value = Number(row.value_per_share);
    if (!Number.isFinite(value)) continue;
    const current = totals.get(row.ticker) ?? { all: 0, jcp: 0 };
    current.all += value;
    if (row.type === 'JCP') current.jcp += value;
    totals.set(row.ticker, current);
  }

  return ((companyRows ?? []) as {
    ticker: string;
    name: string;
    sector: string | null;
    logo_url: string | null;
    price: number;
  }[])
    .flatMap((company) => {
      const dividends12m = dividends.get(company.ticker);
      const price = Number(company.price);
      if (!dividends12m || !price) return [];

      const paid = totals.get(company.ticker);
      return [
        {
          ticker: company.ticker,
          name: company.name,
          sector: company.sector,
          logoUrl: company.logo_url,
          price,
          dividends12m,
          jcpShare: paid && paid.all > 0 ? paid.jcp / paid.all : 0,
        },
      ];
    })
    .sort((a, b) => a.ticker.localeCompare(b.ticker));
}

/** O mínimo pra preencher o seletor do comparador. */
export interface ComparableOption {
  ticker: string;
  name: string;
  assetType: 'stock' | 'fii';
}

/**
 * Catálogo enxuto pro seletor: só ticker, nome e tipo.
 *
 * Existe separado de `fetchStockOptions` porque aquele carrega preço, dividendo
 * e a proporção de JCP de TODO o catálogo — ~3.500 pagamentos paginados — pra
 * preencher uma lista de sugestão. Aqui a página só precisa dos nomes; os
 * números vêm depois, e só dos dois a quatro tickers que a usuária escolheu.
 */
export async function fetchComparableOptions(
  supabase: SupabaseClient
): Promise<ComparableOption[]> {
  const { data } = await supabase
    .from('companies')
    .select('ticker,name,asset_type')
    .in('asset_type', ['stock', 'fii'])
    .gt('price', 0)
    .gte('last_seen_at', listedSince())
    .order('ticker');

  return ((data ?? []) as { ticker: string; name: string; asset_type: 'stock' | 'fii' }[]).map(
    (row) => ({ ticker: row.ticker, name: row.name, assetType: row.asset_type })
  );
}

/**
 * Quanto dos proventos de 12 meses de cada ticker veio como JCP, em razão 0-1.
 *
 * É o que separa o rendimento BRUTO do líquido: JCP leva 15% de IR na fonte e
 * dividendo comum não. Ticker sem pagamento no período não entra no mapa, e
 * quem consome trata a ausência como zero — o que está certo, porque sem
 * pagamento não há imposto a descontar.
 *
 * Diferente de `fetchStockOptions`, aqui a consulta é filtrada por ticker: com
 * quatro ativos são dezenas de linhas, bem abaixo do corte de 1.000 do
 * PostgREST, e a paginação não faz falta.
 */
export async function fetchJcpShares(
  supabase: SupabaseClient,
  tickers: string[]
): Promise<Map<string, number>> {
  if (tickers.length === 0) return new Map();

  const twelveMonthsAgo = new Date();
  twelveMonthsAgo.setFullYear(twelveMonthsAgo.getFullYear() - 1);

  const { data } = await supabase
    .from('dividend_payments')
    .select('ticker,type,value_per_share')
    .in('ticker', tickers)
    .gte('ex_date', twelveMonthsAgo.toLocaleDateString('en-CA'));

  const totals = new Map<string, { all: number; jcp: number }>();
  for (const row of (data ?? []) as PaymentTypeRow[]) {
    const value = Number(row.value_per_share);
    if (!Number.isFinite(value)) continue;
    const current = totals.get(row.ticker) ?? { all: 0, jcp: 0 };
    current.all += value;
    if (row.type === 'JCP') current.jcp += value;
    totals.set(row.ticker, current);
  }

  const shares = new Map<string, number>();
  for (const [ticker, paid] of totals) {
    if (paid.all > 0) shares.set(ticker, paid.jcp / paid.all);
  }
  return shares;
}

export interface TopPayer {
  ticker: string;
  name: string;
  assetType: 'stock' | 'fii';
  price: number;
  /** R$ por ação/cota nos últimos 12 meses. */
  dividends12m: number;
  /** Razão 0-1. */
  dividendYield: number;
  /** Rendimento acima do normal denuncia evento que não se repete. */
  isOutlier: boolean;
}

/** Acima disso quase nunca é lucro recorrente — é venda de ativo ou devolução
 *  de capital. Mesmo critério da tabela de preço teto. */
const OUTLIER_YIELD = 0.15;

/** Sem liquidez o preço fica velho e o yield vira ficção. */
const MIN_DAILY_TRADED = 1_000_000;

/**
 * Quem mais pagou dividendo em 12 meses, proporcionalmente ao próprio preço.
 *
 * O filtro de liquidez e a marcação de outlier acontecem aqui pra que a lista
 * nunca prometa um rendimento que a usuária não conseguiria capturar.
 */
export async function fetchTopPayers(
  supabase: SupabaseClient,
  limitPerType = 8
): Promise<{ stocks: TopPayer[]; fiis: TopPayer[]; excluded: number }> {
  const [{ data: companyRows }, fundamentalRows] = await Promise.all([
    supabase
      .from('companies')
      .select('ticker,name,asset_type,price,volume')
      .in('asset_type', ['stock', 'fii'])
      .gte('last_seen_at', listedSince()),
    fetchAllRows<{ ticker: string; dividends_12m: number }>((from, to) =>
      supabase
        .from('company_fundamentals')
        .select('ticker,dividends_12m')
        .gt('dividends_12m', 0)
        .range(from, to)
    ),
  ]);

  const dividends = new Map(
    fundamentalRows.map((row) => [row.ticker, row.dividends_12m])
  );

  const all = ((companyRows ?? []) as (CompanyFields & { asset_type: 'stock' | 'fii' })[])
    .flatMap((company) => {
      const dividends12m = dividends.get(company.ticker);
      const price = company.price;
      if (!dividends12m || !price || price <= 0) return [];
      if ((company.volume ?? 0) * price < MIN_DAILY_TRADED) return [];

      const dividendYield = dividends12m / price;
      return [
        {
          ticker: company.ticker,
          name: company.name,
          assetType: company.asset_type,
          price,
          dividends12m,
          dividendYield,
          isOutlier: dividendYield > OUTLIER_YIELD,
        },
      ];
    })
    .sort((a, b) => b.dividendYield - a.dividendYield);

  // Sem tirar os extraordinários o ranking inteiro vira venda de ativo e
  // devolução de capital: o topo chegava a 63% ao ano, que ninguém recebe duas
  // vezes. A lista promete renda que tende a se repetir.
  const sustainable = all.filter((row) => !row.isOutlier);

  return {
    stocks: sustainable
      .filter((row) => row.assetType === 'stock')
      .slice(0, limitPerType),
    fiis: sustainable.filter((row) => row.assetType === 'fii').slice(0, limitPerType),
    excluded: all.length - sustainable.length,
  };
}

/**
 * Ajustes visíveis pra usuária logada. A RLS já entrega só os dela e os globais
 * da Beca; aqui o dela vence, porque a Beca dá o palpite e ela decide.
 */
export async function fetchAppliedOverrides(
  supabase: SupabaseClient
): Promise<Map<string, AppliedOverride>> {
  const { data } = await supabase
    .from('ceiling_overrides')
    .select('ticker,payout,manual_profit,manual_dividends_12m,chosen_method,user_id');

  type Row = Pick<
    CeilingOverrideRow,
    | 'ticker'
    | 'payout'
    | 'manual_profit'
    | 'manual_dividends_12m'
    | 'chosen_method'
    | 'user_id'
  >;

  const global = new Map<string, Row>();
  const personal = new Map<string, Row>();
  for (const row of (data ?? []) as Row[]) {
    (row.user_id === null ? global : personal).set(row.ticker, row);
  }

  const overrides = new Map<string, AppliedOverride>();
  for (const ticker of new Set([...personal.keys(), ...global.keys()])) {
    const row = personal.get(ticker) ?? global.get(ticker)!;
    overrides.set(ticker, {
      ticker,
      payout: row.payout,
      manualProfit: row.manual_profit,
      manualDividends12m: row.manual_dividends_12m,
      isGlobal: row.user_id === null,
      hasGlobal: global.has(ticker),
      // Do GLOBAL, sempre — ver o comentário em `AppliedOverride.chosenMethod`.
      chosenMethod: global.get(ticker)?.chosen_method ?? null,
    });
  }
  return overrides;
}

/**
 * A linha de `company_fundamentals` de UM ticker, no recorte que a seção
 * "Os números da empresa" da página de ativo usa.
 *
 * Separada de `fetchCeilingAssets` de propósito: `CeilingAsset` é o que vai
 * INTEIRO para o client na tabela do `/preco-teto` (743 linhas por pageview),
 * e ROE, margem e dívida/EBITDA só interessam à página de um ativo. Pôr os
 * campos lá engordaria o payload que 2026-08-24 acabou de enxugar.
 */
export async function fetchAssetFundamentals(
  supabase: SupabaseClient,
  ticker: string
): Promise<AssetFundamentals | null> {
  const { data } = await supabase
    .from('company_fundamentals')
    .select('reference_date,lpa,vpa,roe,net_margin,net_debt_ebitda,dividends_12m')
    .eq('ticker', ticker)
    .maybeSingle();

  if (!data) return null;

  const row = data as Pick<
    CompanyFundamentalsRow,
    'reference_date' | 'lpa' | 'vpa' | 'roe' | 'net_margin' | 'net_debt_ebitda' | 'dividends_12m'
  >;

  return {
    referenceDate: row.reference_date,
    lpa: numericOrNull(row.lpa),
    vpa: numericOrNull(row.vpa),
    roe: numericOrNull(row.roe),
    netMargin: numericOrNull(row.net_margin),
    netDebtEbitda: numericOrNull(row.net_debt_ebitda),
    dividends12m: numericOrNull(row.dividends_12m),
  };
}

/** O Postgres devolve `numeric` como string; nulo continua nulo. */
function numericOrNull(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}
