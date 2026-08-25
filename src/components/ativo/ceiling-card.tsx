import Link from 'next/link';
import {
  buildCeilingProjection,
  safetyMargin,
  gordonCeiling,
  fiiCeiling,
  chosenCeiling,
  CEILING_METHOD_LABEL,
  DEFAULT_PAYOUT,
  DEFAULT_FII_YIELD,
} from '@/lib/ceiling-price';
import { formatBRL, formatRatio } from '@/lib/format';
import { CommunityBadge } from '@/components/shared/community-badge';
import { CuratorMethodForm } from '@/components/ativo/curator-method-form';
import type { CeilingMethod } from '@/lib/ceiling-price';
import type { AppliedOverride, CeilingAsset } from '@/types/ceiling';

/**
 * Preço teto de UM ativo, dentro da página dele.
 *
 * É estático de propósito — quem quer mexer no payout tem a tabela em
 * `/preco-teto`. Aqui o papel é responder "esse preço tá bom?" de bate-pronto.
 */

/** Mesmas premissas de Gordon que a tabela abre por padrão. */
const REQUIRED_RETURN = 0.1;
const GROWTH = 0.04;

interface CeilingCardProps {
  asset: CeilingAsset;
  override: AppliedOverride | undefined;
  /** Preço ao vivo da brapi; o do catálogo é o plano B. */
  livePrice: number | null;
  /** A Beca: ganha o controle de eleger o teto da comunidade. */
  isCurator: boolean;
}

export function CeilingCard({
  asset,
  override,
  livePrice,
  isCurator,
}: CeilingCardProps) {
  const price = livePrice ?? asset.price;
  const payout = override?.payout ?? DEFAULT_PAYOUT;

  // FII não tem lucro por cota, então nada aqui embaixo se aplica: o teto dele
  // sai do aluguel já distribuído. Mandar pro card próprio em vez de dizer que
  // "falta o balanço" — não falta, a conta é outra.
  if (asset.assetType === 'fii') {
    // A eleição do teto da comunidade não vale para fundo nesta versão: o
    // card de FII oferece quatro yields (8, 9, 10 e 12%) e o enum reserva um
    // só. Para fundo a Beca já move o teto pela distribuição manual, que é a
    // premissa de verdade. `fii_yield` fica no enum para quando isso mudar.
    return <FiiCeilingCard asset={asset} price={price} />;
  }

  const projection = buildCeilingProjection({
    price,
    reportedProfit: asset.netIncome,
    manualProfit: override?.manualProfit ?? null,
    sharesOutstanding: asset.sharesOutstanding,
    bookValuePerShare: asset.vpa,
    payout,
  });

  const nextDividend = projection.dps === null ? null : projection.dps * (1 + GROWTH);
  const gordon = gordonCeiling(nextDividend, REQUIRED_RETURN, GROWTH);

  /**
   * O destaque respeita o método que a curadoria elegeu para este ativo.
   *
   * Sem escolha — que é o caso da esmagadora maioria — vale o yield de 6%, o
   * padrão de sempre. Com escolha, o número grande vira o dela e ganha o selo
   * "Preço Teto Comunidade CBI".
   *
   * O `??` no fim não é enfeite: método escolhido que não produz número para
   * este ativo (Gordon sem dividendo projetado, Graham em empresa no prejuízo)
   * cai de volta no padrão. Uma preferência que não se aplica não pode apagar
   * o teto que existia.
   */
  const curated =
    override?.chosenMethod == null
      ? null
      : chosenCeiling({
          method: override.chosenMethod,
          projection,
          gordonValue: gordon,
        });

  const defaultHeadline = projection.ceilings[0]?.ceiling ?? null;
  const headline = curated ?? defaultHeadline;
  const isCurated = curated !== null;
  const margin = safetyMargin(headline, price);

  if (projection.eps === null) {
    return (
      <section className="card-lg">
        <h2 className="text-lg font-extrabold tracking-tight">Preço teto</h2>
        <p className="micro-hint mt-1">
          Lucro desta empresa ainda não disponível na base. O preço teto é
          exibido assim que o balanço for sincronizado.
        </p>
      </section>
    );
  }

  return (
    <section className="card-lg">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-extrabold tracking-tight">Preço teto</h2>
        <Link href="/preco-teto" className="text-sm font-bold text-primary hover:underline">
          Ver tabela completa
        </Link>
      </div>
      <p className="micro-hint">
        Preço máximo de compra para o rendimento anual desejado, considerando
        distribuição de {Math.round(payout * 100)}% do lucro
        {/* O payout fora do padrão precisa de dono: com o ajuste da Beca
            valendo pra todo mundo, a usuária vê um número diferente do de
            ontem sem ter mexido em nada. */}
        {override &&
          (override.isGlobal ? ' — ajuste da Beca' : ' — ajuste definido por você')}.
      </p>

      <div className="mt-5 flex flex-wrap items-end justify-between gap-4 rounded-panel bg-primary-wash px-5 py-4">
        <div>
          <p className="micro-label">
            {isCurated
              ? CEILING_METHOD_LABEL[override!.chosenMethod!]
              : 'Teto para rendimento de 6% ao ano'}
          </p>
          <p className="num text-[clamp(1.8rem,7vw,2.4rem)] font-extrabold leading-none text-primary-deep">
            {headline === null ? '—' : formatBRL(headline)}
          </p>
          {isCurated && <CommunityBadge />}
        </div>
        {margin !== null && (
          <span className={`chip ${margin >= 0 ? 'chip-up' : 'chip-down'}`}>
            {margin >= 0 ? 'preço abaixo do teto' : 'preço acima do teto'}
          </span>
        )}
      </div>

      <p className="micro-hint mt-3">
        {margin === null
          ? 'Cotação indisponível: não é possível comparar com o preço atual.'
          : margin >= 0
            ? `Cotação atual de ${formatBRL(price!)}, ${formatRatio(margin)} abaixo do preço teto. Essa diferença é a margem de segurança.`
            : `Cotação atual de ${formatBRL(price!)}, acima do preço teto. Não há margem de segurança neste preço.`}
      </p>

      <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {projection.ceilings.slice(1).map(({ targetYield, ceiling, margin: yieldMargin }) => (
          <Item
            key={targetYield}
            label={`Para ${formatRatio(targetYield)}`}
            value={ceiling}
            margin={yieldMargin}
          />
        ))}
        <Item
          label="Graham"
          value={projection.graham}
          margin={safetyMargin(projection.graham, price)}
          hint="lucro e patrimônio"
        />
        <Item
          label="Gordon"
          value={gordon}
          margin={safetyMargin(gordon, price)}
          hint="crescimento de 4% ao ano"
        />
      </dl>

      <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Item label="Lucro por ação" value={projection.eps} />
        <Item label="Dividendo previsto" value={projection.dps} />
      </dl>

      {asset.referenceDate && (
        <p className="micro-hint mt-4 border-t border-border pt-3">
          Lucro apurado no balanço de {formatReference(asset.referenceDate)},
          o mais recente publicado na CVM.
        </p>
      )}

      {/* Fica no fim do card de propósito: a curadora precisa ter visto os
          números acima antes de eleger um deles. */}
      {isCurator && (
        <CuratorMethodForm
          ticker={asset.ticker}
          current={override?.chosenMethod ?? null}
          values={{
            yield_6: projection.ceilings[0]?.ceiling ?? null,
            yield_8: projection.ceilings[1]?.ceiling ?? null,
            yield_10: projection.ceilings[2]?.ceiling ?? null,
            graham: projection.graham,
            gordon,
          }}
        />
      )}
    </section>
  );
}

/**
 * Preço teto de FII: rendimento pago em 12 meses dividido pelo yield desejado,
 * na régua de 9% ao ano que o mercado usa. Sem payout, sem Graham, sem Gordon —
 * fundo é obrigado a distribuir quase tudo que recebe.
 */
const FII_YIELDS = [0.08, DEFAULT_FII_YIELD, 0.1, 0.12] as const;

function FiiCeilingCard({
  asset,
  price,
}: {
  asset: CeilingAsset;
  price: number | null;
}) {
  const headline = fiiCeiling(asset.dividends12m);
  const margin = safetyMargin(headline, price);
  const monthly = asset.dividends12m === null ? null : asset.dividends12m / 12;

  if (headline === null) {
    return (
      <section className="card-lg">
        <h2 className="text-lg font-extrabold tracking-tight">Preço teto</h2>
        <p className="micro-hint mt-1">
          Distribuições por cota dos últimos 12 meses ainda não disponíveis.
          O preço teto depende desse dado.
        </p>
      </section>
    );
  }

  return (
    <section className="card-lg">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-extrabold tracking-tight">Preço teto</h2>
        <Link href="/preco-teto" className="text-sm font-bold text-primary hover:underline">
          Ver tabela completa
        </Link>
      </div>
      <p className="micro-hint">
        Preço máximo por cota para o rendimento anual desejado. Fundos
        listados não apuram lucro por cota: o teto é calculado sobre as
        distribuições já realizadas.
      </p>

      <div className="mt-5 flex flex-wrap items-end justify-between gap-4 rounded-panel bg-primary-wash px-5 py-4">
        <div>
          <p className="micro-label">
            Teto para rendimento de {formatRatio(DEFAULT_FII_YIELD)} ao ano
          </p>
          <p className="num text-[clamp(1.8rem,7vw,2.4rem)] font-extrabold leading-none text-primary-deep">
            {formatBRL(headline)}
          </p>
        </div>
        {margin !== null && (
          <span className={`chip ${margin >= 0 ? 'chip-up' : 'chip-down'}`}>
            {margin >= 0 ? 'cota abaixo do teto' : 'cota acima do teto'}
          </span>
        )}
      </div>

      <p className="micro-hint mt-3">
        {margin === null
          ? 'Cotação indisponível: não é possível comparar com o preço atual.'
          : margin >= 0
            ? `Cotação atual de ${formatBRL(price!)}, ${formatRatio(margin)} abaixo do preço teto. Essa diferença é a margem de segurança.`
            : `Cotação atual de ${formatBRL(price!)}, acima do preço teto. Nesse preço, a mesma distribuição rende menos de ${formatRatio(DEFAULT_FII_YIELD)} ao ano.`}
      </p>

      <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {FII_YIELDS.filter((y) => y !== DEFAULT_FII_YIELD).map((targetYield) => {
          const ceiling = fiiCeiling(asset.dividends12m, targetYield);
          return (
            <Item
              key={targetYield}
              label={`Para ${formatRatio(targetYield)}`}
              value={ceiling}
              margin={safetyMargin(ceiling, price)}
            />
          );
        })}
        <Item label="Distribuído em 12m" value={asset.dividends12m} />
        <Item label="Por mês" value={monthly} />
      </dl>

      <p className="micro-hint mt-4 border-t border-border pt-3">
        Cálculo: (distribuição mensal × 12) ÷ rendimento desejado.
        Distribuições passadas não garantem distribuições futuras.
      </p>
    </section>
  );
}

function Item({
  label,
  value,
  margin,
  hint,
}: {
  label: string;
  value: number | null;
  /** Margem de segurança deste teto. Ausente nos cards que não são teto. */
  margin?: number | null;
  hint?: string;
}) {
  return (
    <div className="rounded-panel bg-background px-3 py-2.5">
      <dt className="text-[0.68rem] font-extrabold uppercase tracking-wide text-muted-foreground">
        {label}
      </dt>
      <dd className="num text-base font-bold">
        {value === null ? '—' : formatBRL(value)}
      </dd>
      {margin !== null && margin !== undefined && (
        <p
          className={`num text-[0.7rem] font-bold ${
            margin >= 0 ? 'text-positive' : 'text-negative'
          }`}
        >
          {margin >= 0
            ? `${formatRatio(margin)} de margem`
            : `${formatRatio(Math.abs(margin))} acima do teto`}
        </p>
      )}
      {hint && <p className="text-[0.68rem] font-medium text-muted-foreground">{hint}</p>}
    </div>
  );
}

function formatReference(date: string): string {
  const [year, month, day] = date.split('-');
  return `${day}/${month}/${year}`;
}
