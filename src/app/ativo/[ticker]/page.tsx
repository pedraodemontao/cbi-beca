import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getHistorical, getQuote, type HistoricalRange } from '@/lib/brapi';
import { formatBRL, formatPercent, formatQuantity } from '@/lib/format';
import { fetchAssetNews } from '@/lib/news';
import { BottomNav } from '@/components/layout/bottom-nav';
import { InfoNote } from '@/components/shared/info-note';
import { AssetLogo } from '@/components/shared/asset-logo';
import {
  fetchAssetFundamentals,
  fetchCeilingAssets,
  fetchAppliedOverrides,
} from '@/lib/ceiling-data';
import { fetchPaymentHistory } from '@/lib/dividends';
import { isCurator } from '@/lib/curator';
import { PriceChart } from '@/components/ativo/price-chart';
import { CeilingCard } from '@/components/ativo/ceiling-card';
import { Fundamentals } from '@/components/ativo/fundamentals';
import { DividendsHistory } from '@/components/ativo/dividends-history';
import { AssetNews } from '@/components/ativo/asset-news';
import type { AssetType, PositionRow } from '@/types/portfolio';

const RANGE: HistoricalRange = '3mo';

export default async function AtivoPage({
  params,
}: {
  params: Promise<{ ticker: string }>;
}) {
  const { ticker: rawTicker } = await params;
  const ticker = decodeURIComponent(rawTicker).toUpperCase();

  if (!/^[A-Z0-9]{4,10}$/.test(ticker)) {
    notFound();
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const [{ data: rows }, { data: catalogRow }] = await Promise.all([
    supabase.from('positions').select('*').eq('ticker', ticker),
    supabase.from('companies').select('asset_type').eq('ticker', ticker).maybeSingle(),
  ]);
  const positions = (rows ?? []) as PositionRow[];

  /**
   * O tipo vem do CATÁLOGO primeiro, e da posição só como plano B.
   *
   * Enquanto saía só de `positions[0]`, quem abrisse um ativo que não tem na
   * carteira caía em 'stock' — e um BDR passava a ser tratado como ação
   * brasileira, que é a origem das mensagens erradas desta página. A posição
   * continua valendo de reserva para ticker fora do catálogo.
   */
  const assetType: AssetType =
    ((catalogRow as { asset_type: AssetType } | null)?.asset_type ??
      positions[0]?.asset_type) ??
    'stock';

  /**
   * Cripto e ativo em dólar não têm página de ativo, e o regex acima não basta
   * pra barrar. `BTC` e `ETH` caem no 404 por terem três letras, mas DOGE,
   * AVAX, USDT, LINK, PEPE, NEAR e AAVE têm quatro e passariam — a tela
   * tentaria carregar balanço da CVM e preço teto de uma moeda. Papel
   * americano cai no mesmo caso: a bolsai não cobre empresa estrangeira.
   */
  if (assetType === 'crypto' || assetType === 'foreign') {
    notFound();
  }

  // Indicadores e proventos saem do BANCO (bolsai), não da brapi: o plano
  // gratuito dela nega `defaultKeyStatistics` e dividendos fora dos quatro
  // tickers de sandbox, e as duas seções ficavam vazias em todo o resto do
  // catálogo — CPFE3 com balanço e 36 pagamentos gravados lia "indicadores
  // não disponíveis". Da brapi ficam só cotação e histórico de preço.
  const [
    quotes,
    fundamentals,
    history,
    payments,
    ceilingAssets,
    overrides,
    news,
    curator,
  ] = await Promise.all([
    getQuote([ticker]),
    fetchAssetFundamentals(supabase, ticker),
    getHistorical(ticker, RANGE),
    fetchPaymentHistory(supabase, ticker),
    fetchCeilingAssets(supabase, { tickers: [ticker] }),
    fetchAppliedOverrides(supabase),
    fetchAssetNews(ticker),
    isCurator(supabase, user.id),
  ]);

  const ceilingAsset = ceilingAssets[0] ?? null;

  const quote = quotes?.[0] ?? null;
  const dayChange = quote?.regularMarketChangePercent ?? null;

  const totalQuantity = positions.reduce((sum, p) => sum + p.quantity, 0);
  const investedValue = positions.reduce(
    (sum, p) => sum + p.quantity * p.avg_price,
    0
  );
  const currentValue =
    quote && totalQuantity > 0 ? quote.regularMarketPrice * totalQuantity : null;
  const profit = currentValue !== null ? currentValue - investedValue : null;

  return (
    <>
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-5 pb-28 pt-8 sm:pb-8">
        <div>
          <Link
            href="/carteira"
            className="text-sm font-bold text-primary hover:underline"
          >
            ← Voltar pra carteira
          </Link>
        </div>

        <header className="card-lg">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <AssetLogo ticker={ticker} url={ceilingAsset?.logoUrl ?? null} size={48} />
              <div>
                <h1 className="text-[clamp(1.8rem,6vw,2.2rem)] font-extrabold tracking-tight">
                  {ticker}
                </h1>
                {quote?.longName && (
                  <p className="text-[0.95rem] font-medium text-muted-foreground">
                    {quote.longName}
                  </p>
                )}
              </div>
            </div>
            {dayChange !== null && (
              <span className={`chip ${dayChange >= 0 ? 'chip-up' : 'chip-down'}`}>
                {dayChange >= 0 ? '↑' : '↓'} {formatPercent(dayChange)} hoje
              </span>
            )}
          </div>

          {quote ? (
            <>
              <p className="micro-label mt-5">Preço agora</p>
              <p className="num text-[clamp(2rem,7vw,2.6rem)] font-extrabold leading-tight">
                {formatBRL(quote.regularMarketPrice)}
              </p>
            </>
          ) : (
            <p className="mt-5 rounded-panel bg-accent px-4 py-3 text-sm font-medium text-accent-text">
              Não consegui buscar a cotação agora. Tenta recarregar daqui a
              pouco.
            </p>
          )}
        </header>

        {/* BDR nunca chega aqui com `ceilingAsset`: `fetchCeilingAssets`
            descarta quem não tem linha em `company_fundamentals`, e os 870 BDRs
            do catálogo não têm nenhuma. Sem este ramo a página ficava MUDA
            sobre o preço teto — nem o número, nem o motivo. */}
        {assetType === 'bdr' ? (
          <BdrCeilingNote />
        ) : (
          ceilingAsset && (
            <CeilingCard
              asset={ceilingAsset}
              override={overrides.get(ticker)}
              livePrice={quote?.regularMarketPrice ?? null}
              isCurator={curator}
            />
          )
        )}

        {history && history.length > 1 && (
          <section className="card-lg">
            <h2 className="text-lg font-extrabold tracking-tight">
              Como o preço andou
            </h2>
            <p className="micro-hint">
              Últimos 3 meses. Sobe e desce faz parte — o que importa é a
              tendência, não o susto do dia.
            </p>
            <div className="mt-4">
              <PriceChart history={history} />
            </div>
          </section>
        )}

        {totalQuantity > 0 && (
          <section className="card-lg">
            <h2 className="text-lg font-extrabold tracking-tight">
              O que você tem desse ativo
            </h2>
            <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
              <div>
                <dt className="text-xs font-semibold text-muted-foreground">
                  Quantidade
                </dt>
                <dd className="num mt-0.5 font-extrabold">
                  {formatQuantity(totalQuantity)}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-muted-foreground">
                  Investido
                </dt>
                <dd className="num mt-0.5 font-extrabold">
                  {formatBRL(investedValue)}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-muted-foreground">
                  Vale hoje
                </dt>
                <dd className="num mt-0.5 font-extrabold">
                  {currentValue !== null ? formatBRL(currentValue) : '—'}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-muted-foreground">
                  Resultado
                </dt>
                <dd
                  className={`num mt-0.5 font-extrabold ${
                    profit === null
                      ? 'text-muted-foreground'
                      : profit >= 0
                        ? 'text-positive'
                        : 'text-negative'
                  }`}
                >
                  {profit === null
                    ? '—'
                    : `${profit >= 0 ? '+' : ''}${formatBRL(profit)}`}
                </dd>
              </div>
            </dl>
          </section>
        )}

        <Fundamentals
          fundamentals={fundamentals}
          price={quote?.regularMarketPrice ?? ceilingAsset?.price ?? null}
          assetType={assetType}
        />

        <DividendsHistory history={payments} assetType={assetType} />

        <AssetNews ticker={ticker} items={news} />

        <InfoNote title="Aviso">
          Os indicadores desta página descrevem resultados passados e a situação
          atual do ativo; nenhum deles projeta desempenho futuro. O conteúdo tem
          finalidade educacional e não constitui recomendação de compra ou
          venda.
        </InfoNote>
      </main>
      <BottomNav />
    </>
  );
}

/**
 * Por que um BDR não tem preço teto.
 *
 * Existe pelo mesmo motivo do `FiiCeilingCard`: a ausência do número precisa
 * de explicação, senão lê como defeito. E aqui a explicação é diferente da do
 * fundo — no FII a conta é outra; no BDR a conta é a mesma, e o que falta é o
 * balanço, que a CVM não tem porque a empresa não é brasileira.
 */
function BdrCeilingNote() {
  return (
    <section className="card-lg">
      <h2 className="text-lg font-extrabold tracking-tight">Preço teto</h2>
      <p className="micro-hint mt-1">
        Não há preço teto para BDR, e isso não é dado faltando. A conta parte do
        lucro e do patrimônio da empresa, que vêm do balanço entregue à CVM — e
        a CVM só recebe balanço de empresa brasileira. Para avaliar a empresa
        por trás do recibo é preciso olhar os números dela na bolsa de origem.
      </p>
    </section>
  );
}
