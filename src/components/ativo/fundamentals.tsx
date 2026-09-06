import { buildAssetIndicators, type AssetFundamentals } from '@/lib/asset-indicators';
import { formatPlainDay } from '@/lib/format';
import type { AssetType } from '@/types/portfolio';

interface FundamentalsProps {
  /** A linha de `company_fundamentals`; nula quando a bolsai não cobre o ticker. */
  fundamentals: AssetFundamentals | null;
  /** Cotação ao vivo, com a do catálogo de plano B. P/L, P/VP e DY saem dela. */
  price: number | null;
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

export function Fundamentals({ fundamentals, price, assetType }: FundamentalsProps) {
  const indicators = fundamentals
    ? buildAssetIndicators(fundamentals, price, assetType)
    : [];

  return (
    <section className="card-lg">
      <h2 className="text-lg font-extrabold tracking-tight">
        {assetType === 'fii' ? 'Os números do fundo' : 'Os números da empresa'}
      </h2>
      <p className="micro-hint">
        Cada indicador com a tradução do que ele quer dizer.
        {/* A data do balanço é obrigatória, não enfeite: a CVM publica com
            meses de defasagem, e sem ela a aluna lê o lucro como se fosse de
            hoje. Mesma regra da tabela de preço teto. */}
        {indicators.length > 0 && fundamentals?.referenceDate && (
          <>
            {' '}
            {assetType === 'fii'
              ? `Dados de ${formatPlainDay(fundamentals.referenceDate)}.`
              : `Balanço de ${formatPlainDay(fundamentals.referenceDate)}, o mais recente publicado na CVM.`}
          </>
        )}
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
              Os dados deste fundo ainda não estão na base. Fundo não apura
              lucro por cota: o que se avalia é o rendimento distribuído e o
              P/VP, que aparecem aqui assim que a sincronização os trouxer.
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
