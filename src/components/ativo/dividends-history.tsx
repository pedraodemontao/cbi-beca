import { formatPlainDay } from '@/lib/format';
import { ASSET_TYPE_UNIT } from '@/lib/asset-type';
import type { PaymentHistory, PaymentHistoryRow } from '@/lib/payment-history';
import type { AssetType } from '@/types/portfolio';

/** Provento por ação tem até quatro casas (R$ 0,0868), e cortar mentiria. */
const rateFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
});

interface DividendsHistoryProps {
  history: PaymentHistory;
  /**
   * BDR precisa de texto próprio, e a razão é a mesma que já vale na tela de
   * proventos (`tickersWithoutDividendData`): o recibo REPASSA o que a
   * empresa distribui lá fora, mas nenhuma das nossas fontes traz esse
   * pagamento. Dizer "nem todo ativo distribui proventos" na página da Apple
   * faz a aluna concluir que a Apple não paga dividendo. Ela paga.
   */
  assetType: AssetType;
}

export function DividendsHistory({ history, assetType }: DividendsHistoryProps) {
  const unit = ASSET_TYPE_UNIT[assetType];

  return (
    <section className="card-lg">
      <h2 className="text-lg font-extrabold tracking-tight">
        Histórico de proventos
      </h2>
      <p className="micro-hint">
        Últimas distribuições por {unit}. A data-com é o dia em que era
        preciso ter o ativo para receber; o pagamento pode cair semanas depois.
      </p>

      {history.rows.length === 0 ? (
        <p className="mt-4 rounded-panel bg-background px-4 py-3 text-sm font-medium text-muted-foreground">
          {assetType === 'bdr' ? (
            <>
              Não temos o histórico de proventos de BDR. O recibo repassa o que
              a empresa distribui no exterior, então isto NÃO quer dizer que ela
              não pague — quer dizer que a nossa base não cobre empresa
              estrangeira.
            </>
          ) : assetType === 'crypto' ? (
            <>Criptomoeda não distribui provento.</>
          ) : (
            <>
              Nenhum pagamento registrado. Nem todo ativo distribui proventos:
              parte das empresas reinveste integralmente o lucro.
            </>
          )}
        </p>
      ) : (
        <>
          <ul className="mt-4 flex flex-col divide-y divide-border">
            {history.rows.map((row, index) => (
              <li
                key={`${row.exDate}-${row.paymentDate ?? 'x'}-${row.valuePerShare}-${index}`}
                className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
              >
                <div className="min-w-0">
                  <p className="text-sm font-bold">
                    {row.label}
                    {row.isJcp && (
                      <span className="ml-1.5 text-xs font-semibold text-muted-foreground">
                        · IR de 15% na fonte
                      </span>
                    )}
                  </p>
                  <p className="text-xs font-semibold text-muted-foreground">
                    {describeDates(row)}
                  </p>
                </div>
                <span className="num flex-none font-extrabold text-primary-deep">
                  {rateFormatter.format(row.valuePerShare)}
                </span>
              </li>
            ))}
          </ul>

          {history.total > history.rows.length && (
            <p className="mt-4 border-t border-border pt-3 text-xs font-medium text-muted-foreground">
              Mostrando os {history.rows.length} mais recentes de {history.total}{' '}
              pagamentos registrados
              {history.firstYear !== null && ` desde ${history.firstYear}`}.
            </p>
          )}
        </>
      )}
    </section>
  );
}

function describeDates(row: PaymentHistoryRow): string {
  const exDate = `Data-com ${formatPlainDay(row.exDate)}`;
  if (row.paymentDate === null) return `${exDate} · data de pagamento não informada`;
  if (row.status === 'scheduled') return `${exDate} · pagamento em ${formatPlainDay(row.paymentDate)}`;
  return `${exDate} · pago em ${formatPlainDay(row.paymentDate)}`;
}
