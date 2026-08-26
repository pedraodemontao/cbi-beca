'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { formatBRL, formatRatioSigned } from '@/lib/format';
import { bandForScore, type ContributionReading } from '@/lib/contribution-radar';
import { AssetLogo } from '@/components/shared/asset-logo';
import { InfoNote } from '@/components/shared/info-note';
import type { MarketAssetType } from '@/types/ceiling';

/**
 * A leitura mais o que os filtros precisam. Tudo já resolvido no servidor.
 *
 * NÃO estende `ContributionReading` inteiro, e o que ficou de fora é medida de
 * payload: são ~790 linhas por carregamento, então cada campo custa. Saíram
 * `discountScore` e `timingScore` (o card decide a frase de meia leitura por
 * `margin`, que já vem) e o `dailyTraded` cru, que virou o booleano `isLiquid`
 * — o piso de liquidez é o mesmo para todo mundo, então mandar um número de
 * nove dígitos por linha para o client refazer a comparação é desperdício.
 *
 * `score` e `monthPosition` chegam ARREDONDADOS porque é assim que a tela os
 * desenha: mandar 87,34567 quando o card imprime 87 é precisão que não vira
 * pixel nenhum.
 */
export type ContributionRow = Pick<
  ContributionReading,
  'ticker' | 'name' | 'margin' | 'monthPosition' | 'monthLow' | 'monthHigh' | 'score' | 'componentsUsed'
> & {
  price: number | null;
  assetType: MarketAssetType;
  /** Setor traduzido (ação) ou segmento (fundo) — ver `categoryOf`. */
  category: string | null;
  logoUrl: string | null;
  /** Já comparado com o piso do tipo, no servidor. */
  isLiquid: boolean;
  owned: boolean;
  /** O teto veio da eleição da curadoria. */
  curated: boolean;
};

/**
 * Mesma página do preço teto: 30 por vez, com "ver mais".
 *
 * A lista inteira de uma vez seriam ~790 cards no DOM, e o radar existe para
 * ler o topo — quem chega na linha 400 está usando a busca, não rolando.
 */
const PAGE_SIZE = 30;

interface ContributionBoardProps {
  rows: ContributionRow[];
  /** Se a pessoa tem alguma posição — decide se o filtro de carteira aparece. */
  hasPositions: boolean;
}

export function ContributionBoard({ rows, hasPositions }: ContributionBoardProps) {
  const [kind, setKind] = useState<MarketAssetType>('stock');
  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [onlyOwned, setOnlyOwned] = useState(false);
  const [onlyLiquid, setOnlyLiquid] = useState(true);
  const [visible, setVisible] = useState(PAGE_SIZE);

  /*
   * As opções de categoria saem só do tipo que está na aba, e não do universo
   * inteiro. Foi um defeito real da tabela de preço teto em 2026-08-17:
   * escolher um setor de empresa esvaziava a aba de fundos, porque nenhum
   * fundo carrega setor da B3.
   */
  const categories = useMemo(() => {
    const found = new Set<string>();
    for (const row of rows) {
      if (row.assetType !== kind) continue;
      if (row.category) found.add(row.category);
    }
    return [...found].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [rows, kind]);

  const filtered = useMemo(() => {
    const term = search.trim().toUpperCase();

    return rows.filter((row) => {
      if (row.assetType !== kind) return false;
      if (onlyOwned && !row.owned) return false;
      if (category !== 'all' && row.category !== category) return false;
      if (onlyLiquid && !row.isLiquid) return false;
      if (term) {
        const alvo = `${row.ticker} ${row.name}`.toUpperCase();
        if (!alvo.includes(term)) return false;
      }
      return true;
    });
  }, [rows, kind, category, onlyOwned, onlyLiquid, search]);

  const illiquidCount = useMemo(
    () => rows.filter((row) => row.assetType === kind && !row.isLiquid).length,
    [rows, kind]
  );

  const shown = filtered.slice(0, visible);

  /** Qualquer mexida nos filtros volta para a primeira página. */
  function reset<T>(setter: (value: T) => void) {
    return (value: T) => {
      setter(value);
      setVisible(PAGE_SIZE);
    };
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3">
        {/* Mesma pílula da tabela de preço teto: as duas telas percorrem o
            mesmo universo e trocar de aba tem que parecer o mesmo gesto. */}
        <div className="flex w-full gap-1 rounded-full bg-surface p-1 shadow-soft sm:w-auto sm:self-start">
          {(
            [
              { key: 'stock', label: 'Ações' },
              // "Fundos" e não "Fundos imobiliários": a aba abriga Fiagro e
              // FI-Infra também.
              { key: 'fii', label: 'Fundos' },
            ] as const
          ).map(({ key, label }) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setKind(key);
                // O setor de empresa não casa com fundo nenhum: manter a
                // escolha ao trocar de aba esvaziaria a lista.
                setCategory('all');
                setVisible(PAGE_SIZE);
              }}
              aria-pressed={kind === key}
              className={`flex-1 whitespace-nowrap rounded-full px-5 py-2.5 text-sm font-bold transition-colors sm:flex-none ${
                kind === key
                  ? 'bg-primary-wash text-primary-deep'
                  : 'text-muted-foreground hover:text-primary'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="flex min-w-[12rem] flex-1 flex-col gap-1">
            <span className="micro-label">Buscar</span>
            <input
              type="search"
              value={search}
              onChange={(event) => reset(setSearch)(event.target.value)}
              placeholder="Ticker ou nome"
              className="field"
            />
          </label>

          <label className="flex min-w-[12rem] flex-1 flex-col gap-1">
            <span className="micro-label">
              {kind === 'fii' ? 'Segmento' : 'Setor'}
            </span>
            <select
              value={category}
              onChange={(event) => reset(setCategory)(event.target.value)}
              className="field"
            >
              <option value="all">Todos</option>
              {categories.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          {/* `py-2` e o input em 16px põem o alvo em 36px de altura, o piso
              que o app usa desde o QA de celular de 2026-08-06. Sem isso o
              controle media 13px — menos de metade. */}
          <label className="flex cursor-pointer items-center gap-2 py-2 text-sm font-bold">
            <input
              type="checkbox"
              checked={onlyLiquid}
              onChange={(event) => reset(setOnlyLiquid)(event.target.checked)}
              className="h-4 w-4 flex-none"
            />
            Só as mais negociadas
          </label>

          {/* Sem posição nenhuma o filtro só produziria lista vazia. */}
          {hasPositions && (
            <label className="flex cursor-pointer items-center gap-2 py-2 text-sm font-bold">
              <input
                type="checkbox"
                checked={onlyOwned}
                onChange={(event) => reset(setOnlyOwned)(event.target.checked)}
                className="h-4 w-4 flex-none"
              />
              Só o que eu tenho
            </label>
          )}
        </div>

        <p className="micro-hint">
          {filtered.length === 0
            ? 'Nenhum ativo com esses filtros.'
            : `${filtered.length} ${
                kind === 'fii' ? 'fundos' : 'ações'
              } na lista, ordenados pela nota.`}
          {onlyLiquid && illiquidCount > 0 && (
            <>
              {' '}
              {illiquidCount} fora por negociar pouco no dia — desmarque acima
              para incluir.
            </>
          )}
        </p>
      </div>

      {/* `grid-cols-1` explícito, e não só as colunas de `lg`/`xl`: sem ele a
          coluna implícita do mobile é `auto`, que herda o `min-width: auto` do
          item e CRESCE até caber o conteúdo em vez de encolher. Medido a
          375px: a coluna saía com 529,8px dentro de um `ul` de 320px, e a
          página rolava de lado. `grid-cols-1` emite `minmax(0, 1fr)`, que é o
          que deixa o card encolher e o texto quebrar. */}
      {shown.length > 0 && (
        <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2 xl:grid-cols-3">
          {shown.map((row) => (
            <ContributionCard key={row.ticker} row={row} />
          ))}
        </ul>
      )}

      {visible < filtered.length && (
        <button
          type="button"
          onClick={() => setVisible((current) => current + PAGE_SIZE)}
          className="btn-ghost self-center"
        >
          Ver mais {Math.min(PAGE_SIZE, filtered.length - visible)}
        </button>
      )}

      <InfoNote title="Como a nota é calculada">
        <p>
          Duas leituras, com o mesmo peso. O{' '}
          <strong className="font-bold text-foreground">desconto</strong> é a
          margem de segurança sobre o preço teto — quanto a cotação está abaixo
          dele. A{' '}
          <strong className="font-bold text-foreground">posição no mês</strong>{' '}
          é onde o preço está entre a mínima e a máxima dos últimos 30 pregões:
          0% significa fechar na mínima do período.
        </p>
        <p className="mt-2">
          Os pesos são iguais por decisão, não por otimização: nada nos dados
          justifica dizer que uma leitura vale mais que a outra, e um peso
          escolhido a dedo viraria um número com cara de ciência.
        </p>
        <p className="mt-2">
          <strong className="font-bold text-foreground">
            A janela do momento é de 30 pregões
          </strong>{' '}
          — cerca de um mês e meio. Ela responde &ldquo;caiu recentemente?&rdquo;,
          e não &ldquo;está barata no ano?&rdquo;. Um papel que cai três dias
          seguidos marca perto de 0% sem estar descontado de verdade; é por isso
          que o desconto sobre o teto entra junto, e por isso que o Radar do
          Ibovespa usa 252 pregões para falar do índice.
        </p>
        <p className="mt-2">
          A cotação usada é a do fechamento da última sincronização, a mesma da
          tabela de preço teto — cotar centenas de ativos ao vivo a cada
          carregamento não cabe no plano contratado.
        </p>
      </InfoNote>

      <p className="micro-hint">
        <span aria-hidden="true" className="mr-1.5">
          ⚠️
        </span>
        A nota descreve desconto e posição de preço — nada além disso entra na
        conta. Não considera o resultado da empresa daqui para a frente, nem
        constitui recomendação de compra ou venda: a decisão é sempre de quem
        investe.
      </p>
    </div>
  );
}

/**
 * O card mostra as DUAS leituras separadas, e não só a nota.
 *
 * Uma nota sozinha é um número que a pessoa aceita ou rejeita sem entender.
 * Com o desconto e a posição no mês à vista, ela consegue discordar com
 * argumento — que é o que a didática do produto pede.
 */
function ContributionCard({ row }: { row: ContributionRow }) {
  const band = row.score === null ? null : bandForScore(row.score);

  return (
    <li className="card flex flex-col">
      <div className="flex items-start justify-between gap-3">
        <Link
          href={`/ativo/${row.ticker}`}
          className="flex min-w-0 items-center gap-3"
        >
          <AssetLogo ticker={row.ticker} url={row.logoUrl} size={38} />
          <span className="min-w-0">
            <span className="flex items-center gap-2">
              <span className="font-extrabold tracking-tight">{row.ticker}</span>
              {row.owned && <span className="chip chip-neutral">tenho</span>}
            </span>
            <span className="micro-hint block truncate">{row.name}</span>
          </span>
        </Link>

        {row.score !== null && band && (
          <span className="flex flex-none flex-col items-end">
            <span
              className="num text-2xl font-extrabold leading-none"
              style={{ color: band.color }}
            >
              {row.score}
            </span>
            <span className="micro-hint">de 100</span>
          </span>
        )}
      </div>

      {row.score === null || !band ? (
        <p className="micro-hint mt-3">
          Sem cotação no momento — não dá para ler nem o desconto nem a posição
          no mês.
        </p>
      ) : (
        <>
          <p className="mt-3 text-sm font-bold" style={{ color: band.color }}>
            {band.label}
          </p>

          <dl className="mt-4 grid grid-cols-2 gap-4">
            <div>
              <dt className="micro-hint">
                desconto sobre o teto
                {row.curated && ' · teto CBI'}
              </dt>
              <dd className="num font-bold">
                {row.margin === null ? '—' : formatRatioSigned(row.margin)}
              </dd>
            </div>
            <div>
              <dt className="micro-hint">posição em 30 pregões</dt>
              <dd className="num font-bold">
                {row.monthPosition === null
                  ? '—'
                  : `${row.monthPosition}%`}
              </dd>
            </div>
          </dl>

          {row.monthLow !== null && row.monthHigh !== null && (
            <p className="micro-hint mt-2">
              {row.price !== null && <>Cotação {formatBRL(row.price)}; n</>}
              {row.price === null && 'N'}o mês oscilou entre{' '}
              {formatBRL(row.monthLow)} e {formatBRL(row.monthHigh)}.
            </p>
          )}

          {/* Nota feita com metade da informação precisa dizer isso, senão ela
              compete de igual para igual com as completas. */}
          {row.componentsUsed === 1 && (
            <p className="micro-hint mt-2">
              {row.margin === null
                ? 'Sem preço teto para este ativo: a nota considera só a posição no mês.'
                : 'Sem histórico de 30 pregões: a nota considera só o desconto.'}
            </p>
          )}
        </>
      )}
    </li>
  );
}
