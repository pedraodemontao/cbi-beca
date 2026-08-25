import Link from 'next/link';
import { formatBRL, formatRatioSigned } from '@/lib/format';
import { bandForScore, type ContributionReading } from '@/lib/contribution-radar';
import { AssetLogo } from '@/components/shared/asset-logo';

interface ContributionListProps {
  readings: ContributionReading[];
  logos: Map<string, string | null>;
  /** Tickers em que o teto veio da eleição da curadoria. */
  curated: Set<string>;
}

/**
 * A lista do Radar de Aporte, ordenada pela nota.
 *
 * Mostra as DUAS leituras separadas em cada linha, e não só a nota: uma nota
 * sozinha é um número que a pessoa aceita ou rejeita sem entender. Com o
 * desconto e a posição no mês à vista, ela consegue discordar com argumento —
 * que é o que a didática do produto pede.
 */
export function ContributionList({ readings, logos, curated }: ContributionListProps) {
  return (
    <ul className="flex flex-col gap-3">
      {readings.map((reading) => {
        const band = reading.score === null ? null : bandForScore(reading.score);

        return (
          <li key={reading.ticker} className="card">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <Link
                href={`/ativo/${reading.ticker}`}
                className="flex min-w-0 items-center gap-3"
              >
                <AssetLogo
                  ticker={reading.ticker}
                  url={logos.get(reading.ticker) ?? null}
                  size={38}
                />
                <span className="min-w-0">
                  <span className="block font-extrabold tracking-tight">
                    {reading.ticker}
                  </span>
                  <span className="micro-hint block truncate">{reading.name}</span>
                </span>
              </Link>

              {reading.score !== null && band && (
                <span className="flex flex-none flex-col items-end">
                  <span
                    className="num text-2xl font-extrabold leading-none"
                    style={{ color: band.color }}
                  >
                    {Math.round(reading.score)}
                  </span>
                  <span className="micro-hint">de 100</span>
                </span>
              )}
            </div>

            {reading.score === null || !band ? (
              <p className="micro-hint mt-3">
                Sem cotação no momento — não dá para ler nem o desconto nem a
                posição no mês.
              </p>
            ) : (
              <>
                <p className="mt-3 text-sm font-bold" style={{ color: band.color }}>
                  {band.label}
                </p>
                <p className="micro-hint">{band.hint}</p>

                <dl className="mt-4 grid grid-cols-2 gap-4">
                  <div>
                    <dt className="micro-hint">
                      desconto sobre o teto
                      {curated.has(reading.ticker) && ' · teto CBI'}
                    </dt>
                    <dd className="num font-bold">
                      {reading.margin === null
                        ? '—'
                        : formatRatioSigned(reading.margin)}
                    </dd>
                  </div>
                  <div>
                    <dt className="micro-hint">posição nos últimos 30 pregões</dt>
                    <dd className="num font-bold">
                      {reading.monthPosition === null
                        ? '—'
                        : `${Math.round(reading.monthPosition)}%`}
                    </dd>
                  </div>
                </dl>

                {reading.monthLow !== null && reading.monthHigh !== null && (
                  <p className="micro-hint mt-2">
                    No mês oscilou entre {formatBRL(reading.monthLow)} e{' '}
                    {formatBRL(reading.monthHigh)}.
                  </p>
                )}

                {/* Nota feita com metade da informação precisa dizer isso, senão
                    ela compete de igual para igual com as completas. */}
                {reading.componentsUsed === 1 && (
                  <p className="micro-hint mt-2">
                    {reading.discountScore === null
                      ? 'Sem preço teto para este ativo: a nota considera só a posição no mês.'
                      : 'Sem histórico de 30 pregões para este ativo: a nota considera só o desconto.'}
                  </p>
                )}
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}
