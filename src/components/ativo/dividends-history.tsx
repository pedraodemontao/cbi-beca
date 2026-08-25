import type { BrapiDividend } from '@/lib/brapi';
import type { AssetType } from '@/types/portfolio';

const rateFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
});

const dateFormatter = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  timeZone: 'America/Sao_Paulo',
});

interface DividendsHistoryProps {
  dividends: BrapiDividend[] | null;
  /**
   * BDR precisa de texto próprio, e a razão é a mesma que já vale na tela de
   * proventos (`tickersWithoutDividendData`): o recibo REPASSA o que a
   * empresa distribui lá fora, mas nenhuma das nossas fontes traz esse
   * pagamento. Dizer "nem todo ativo distribui proventos" na página da Apple
   * faz a aluna concluir que a Apple não paga dividendo. Ela paga.
   */
  assetType: AssetType;
}

export function DividendsHistory({ dividends, assetType }: DividendsHistoryProps) {
  const recent = (dividends ?? [])
    .filter((dividend) => dividend.paymentDate && typeof dividend.rate === 'number')
    .sort(
      (a, b) =>
        new Date(b.paymentDate!).getTime() - new Date(a.paymentDate!).getTime()
    )
    .slice(0, 10);

  return (
    <section className="card-lg">
      <h2 className="text-lg font-extrabold tracking-tight">
        Histórico de proventos
      </h2>
      <p className="micro-hint">
        Últimas distribuições por cota ou ação.
      </p>

      {recent.length === 0 ? (
        <p className="mt-4 rounded-panel bg-background px-4 py-3 text-sm font-medium text-muted-foreground">
          {assetType === 'bdr' ? (
            <>
              Não temos o histórico de proventos de BDR. O recibo repassa o que
              a empresa distribui no exterior, então isto NÃO quer dizer que ela
              não pague — quer dizer que a nossa base não cobre empresa
              estrangeira.
            </>
          ) : assetType === 'crypto' ? (
            <>
              Criptomoeda não distribui provento.
            </>
          ) : (
            <>
              Nenhum pagamento registrado. Nem todo ativo distribui proventos:
              parte das empresas reinveste integralmente o lucro.
            </>
          )}
        </p>
      ) : (
        <ul className="mt-4 flex flex-col divide-y divide-border">
          {recent.map((dividend, index) => (
            <li
              key={`${dividend.paymentDate}-${index}`}
              className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
            >
              <div>
                <p className="text-sm font-bold">
                  {dateFormatter.format(new Date(dividend.paymentDate!))}
                </p>
                {dividend.label && (
                  <p className="text-xs font-semibold text-muted-foreground">
                    {dividend.label}
                  </p>
                )}
              </div>
              <span className="num font-extrabold text-primary-deep">
                {rateFormatter.format(dividend.rate!)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
