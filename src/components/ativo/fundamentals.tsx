import type { BrapiStatistics } from '@/lib/brapi';
import type { AssetType } from '@/types/portfolio';

interface FundamentalsProps {
  statistics: BrapiStatistics | null;
  /**
   * Sem isto a tela chamava a Apple de FII.
   *
   * O texto de "sem indicador" era um só e presumia fundo — mas quem mais cai
   * nele é BDR: os 870 do catálogo não têm NENHUMA linha em
   * `company_fundamentals`, porque a bolsai não cobre empresa estrangeira.
   * Abrir AAPL34 lia "FIIs quase nunca têm esses números… como o rendimento
   * mensal ali embaixo", com o agravante de mandar olhar um rendimento que
   * não existe na página.
   */
  assetType: AssetType;
}

interface Indicator {
  label: string;
  value: string;
  hint: string;
}

const decimal = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const percent = new Intl.NumberFormat('pt-BR', {
  style: 'percent',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Indicadores que a brapi realmente preenche na B3, cada um traduzido. */
function buildIndicators(stats: BrapiStatistics): Indicator[] {
  const list: Indicator[] = [];
  const pe = stats.trailingPE ?? stats.priceEarnings;

  if (typeof pe === 'number') {
    list.push({
      label: 'P/L',
      value: decimal.format(pe),
      hint: `Preço da ação dividido pelo lucro por ação. O valor de ${decimal.format(pe)} indica quantos anos de lucro atual seriam necessários para equivaler ao preço pago.`,
    });
  }

  if (typeof stats.priceToBook === 'number') {
    list.push({
      label: 'P/VP',
      value: decimal.format(stats.priceToBook),
      hint:
        stats.priceToBook > 1
          ? 'Cotação acima do valor patrimonial por ação. O mercado precifica a empresa acima do registrado em balanço.'
          : 'Cotação abaixo do valor patrimonial por ação. O indicador isolado não distingue ativo descontado de deterioração do negócio.',
    });
  }

  if (typeof stats.dividendYield === 'number') {
    list.push({
      label: 'Dividend Yield',
      value: percent.format(stats.dividendYield),
      hint: 'Proventos distribuídos nos últimos 12 meses em relação à cotação atual, em percentual ao ano.',
    });
  }

  if (typeof stats.beta === 'number') {
    list.push({
      label: 'Beta',
      value: decimal.format(stats.beta),
      hint:
        stats.beta > 1
          ? 'Oscila mais que o índice de referência, tanto na alta quanto na queda.'
          : 'Oscila menos que o índice de referência.',
    });
  }

  if (typeof stats.earningsPerShare === 'number') {
    list.push({
      label: 'Lucro por ação',
      value: `R$ ${decimal.format(stats.earningsPerShare)}`,
      hint: 'Quanto de lucro a empresa gerou no ano para cada ação que existe.',
    });
  }

  if (typeof stats.profitMargins === 'number') {
    list.push({
      label: 'Margem de lucro',
      value: percent.format(stats.profitMargins),
      hint: 'De cada real que a empresa vende, quanto sobra de lucro no fim.',
    });
  }

  return list;
}

export function Fundamentals({ statistics, assetType }: FundamentalsProps) {
  const indicators = statistics ? buildIndicators(statistics) : [];

  return (
    <section className="card-lg">
      <h2 className="text-lg font-extrabold tracking-tight">
        Os números da empresa
      </h2>
      <p className="micro-hint">
        Cada indicador com a tradução do que ele quer dizer.
      </p>

      {indicators.length === 0 ? (
        <p className="mt-4 rounded-panel bg-background px-4 py-3 text-sm font-medium text-muted-foreground">
          {assetType === 'bdr' ? (
            <>
              BDR é um recibo negociado aqui que representa ação de uma empresa
              de fora — e os indicadores saem do balanço entregue à CVM, que só
              cobre empresa brasileira. Não é dado faltando: esses números não
              existem na nossa base para BDR, e é preciso olhar a empresa na
              bolsa de origem.
            </>
          ) : assetType === 'fii' ? (
            <>
              Fundo não se avalia por esses números — não há lucro por cota nem
              patrimônio de empresa. O que conta aqui é o rendimento
              distribuído e o P/VP, que ficam na aba Fundos do preço teto.
            </>
          ) : assetType === 'crypto' ? (
            <>
              Criptomoeda não tem balanço, lucro nem patrimônio: não há
              indicador fundamentalista a exibir.
            </>
          ) : (
            <>
              Os indicadores deste ativo não estão disponíveis agora. Eles
              aparecem assim que o balanço for sincronizado.
            </>
          )}
        </p>
      ) : (
        <ul className="mt-4 flex flex-col divide-y divide-border">
          {indicators.map((indicator) => (
            <li key={indicator.label} className="py-4 first:pt-0 last:pb-0">
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="font-extrabold">{indicator.label}</h3>
                <span className="num text-lg font-extrabold text-primary-deep">
                  {indicator.value}
                </span>
              </div>
              <p className="mt-1 text-sm font-medium text-muted-foreground">
                {indicator.hint}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
