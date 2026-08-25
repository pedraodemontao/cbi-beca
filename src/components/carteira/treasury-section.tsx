'use client';

import { useActionState, useMemo, useState } from 'react';
import {
  addTreasury,
  updateTreasury,
  deleteTreasury,
  type TreasuryActionState,
} from '@/app/carteira/treasury-actions';
import { formatBRL, formatTaxRate } from '@/lib/format';
import {
  TREASURY_INDEX,
  TREASURY_KIND_LABEL,
  paysCoupons,
  rateLabel,
} from '@/lib/treasury';
import type { TreasuryBondOption, TreasuryHolding, TreasurySummary } from '@/types/treasury';

const initialState: TreasuryActionState = { error: null };

interface TreasurySectionProps {
  summary: TreasurySummary;
  bonds: TreasuryBondOption[];
}

/**
 * Tesouro Direto na carteira.
 *
 * Seção irmã da renda fixa, e separada dela de propósito: o número em
 * destaque aqui é MARCAÇÃO A MERCADO — quantidade × preço de recompra do dia
 * —, enquanto o da renda fixa é valor de curva. São contas diferentes
 * respondendo perguntas diferentes ("quanto recebo se vender hoje" contra
 * "quanto rendeu pela taxa contratada"), e misturá-las num bloco só faria
 * parecer que o app usa uma régua só.
 */
export function TreasurySection({ summary, bonds }: TreasurySectionProps) {
  const [isAdding, setIsAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const {
    holdings,
    totalInvested,
    totalNet,
    custodyYearly,
    hasIncomplete,
    oldestReferenceDate,
  } = summary;
  const totalYield = totalNet - totalInvested;

  const canAdd = bonds.length > 0;

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold tracking-tight">Tesouro Direto</h2>
          <p className="micro-hint">
            Títulos públicos, avaliados pelo preço de recompra que o Tesouro
            publica — é o que você receberia vendendo hoje, não o valor da
            taxa contratada.
          </p>
        </div>
        {!isAdding && canAdd && (
          <button
            type="button"
            onClick={() => setIsAdding(true)}
            className="btn-ghost flex-none"
          >
            + Adicionar título
          </button>
        )}
      </div>

      {holdings.length > 0 && (
        <div className="card-lg">
          <p className="micro-label">Vendendo hoje</p>
          <p className="micro-hint">já descontado o imposto de renda</p>
          <p className="num mt-2 text-[clamp(1.9rem,7vw,2.6rem)] font-extrabold leading-none tracking-tight">
            {formatBRL(totalNet)}
          </p>
          <dl className="mt-4 flex flex-wrap gap-x-8 gap-y-2 text-sm">
            <div>
              <dt className="micro-hint">total investido</dt>
              <dd className="num font-bold">{formatBRL(totalInvested)}</dd>
            </div>
            <div>
              <dt className="micro-hint">resultado líquido</dt>
              <dd
                className={`num font-bold ${
                  totalYield >= 0 ? 'text-positive-deep' : 'text-negative-deep'
                }`}
              >
                {totalYield >= 0 ? '+' : ''}
                {formatBRL(totalYield)}
              </dd>
            </div>
            <div>
              <dt className="micro-hint">custódia da B3, por ano</dt>
              <dd className="num font-bold">
                {custodyYearly > 0 ? `−${formatBRL(custodyYearly)}` : 'isento'}
              </dd>
            </div>
          </dl>

          <p className="micro-hint mt-3">
            {/* A custódia é debitada da conta, não do saldo do título — por
                isso aparece separada, e não descontada do número acima. */}
            A taxa de custódia é 0,20% ao ano sobre o valor dos títulos, cobrada
            pela B3 a cada seis meses. Os primeiros R$ 10.000 em Tesouro Selic
            são isentos, somando todas as suas posições em Selic.
          </p>

          {oldestReferenceDate && (
            <p className="micro-hint mt-2">
              Preços de {formatDay(oldestReferenceDate)}. O Tesouro publica em
              dia útil, então na segunda de manhã o preço à vista ainda é o de
              sexta.
            </p>
          )}

          {hasIncomplete && (
            <p className="micro-hint mt-2">
              Algum título ficou sem preço de recompra. Ele entra no total pelo
              que você pagou, e o resultado dele não está somado aqui.
            </p>
          )}
        </div>
      )}

      {isAdding && (
        <TreasuryForm
          bonds={bonds}
          action={addTreasury}
          onDone={() => setIsAdding(false)}
          submitLabel="Salvar título"
        />
      )}

      {holdings.map((holding) =>
        editingId === holding.id ? (
          <TreasuryForm
            key={holding.id}
            holding={holding}
            bonds={bonds}
            action={updateTreasury}
            onDone={() => setEditingId(null)}
            submitLabel="Salvar alterações"
          />
        ) : (
          <TreasuryCard
            key={holding.id}
            holding={holding}
            onEdit={() => setEditingId(holding.id)}
          />
        )
      )}

      {holdings.length === 0 && !isAdding && (
        <p className="micro-hint">
          {canAdd
            ? 'Nenhum título cadastrado. O valor de hoje vem do preço de recompra publicado pelo Tesouro Nacional, não de uma estimativa.'
            : 'O catálogo do Tesouro ainda não foi carregado. Os títulos aparecem aqui na próxima sincronização.'}
        </p>
      )}
    </section>
  );
}

function TreasuryCard({
  holding,
  onEdit,
}: {
  holding: TreasuryHolding;
  onEdit: () => void;
}) {
  const { valuation } = holding;
  const invested = holding.quantity * holding.avgUnitPrice;

  return (
    <article className="card">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-base font-extrabold tracking-tight">{holding.name}</h3>
          <p className="micro-hint">
            {formatQuantity(holding.quantity)}{' '}
            {holding.quantity === 1 ? 'título' : 'títulos'} · comprado a{' '}
            {formatBRL(holding.avgUnitPrice)} cada
          </p>
        </div>
        <span className="flex flex-none gap-1">
          <button
            type="button"
            onClick={onEdit}
            className="rounded-full px-3 py-2.5 text-xs font-bold text-muted-foreground transition-colors hover:bg-primary-wash hover:text-primary-deep"
          >
            Editar
          </button>
          <form action={deleteTreasury}>
            <input type="hidden" name="id" value={holding.id} />
            <button
              type="submit"
              className="rounded-full px-3 py-2.5 text-xs font-bold text-muted-foreground transition-colors hover:bg-negative-tint hover:text-negative-deep"
            >
              Remover
            </button>
          </form>
        </span>
      </div>

      {valuation === null ? (
        <p className="micro-hint mt-3">
          O Tesouro não divulgou preço de recompra para este título. Você
          investiu {formatBRL(invested)}.
        </p>
      ) : (
        <>
          <p className="num mt-3 text-2xl font-extrabold leading-none tracking-tight">
            {formatBRL(valuation.netValue)}
          </p>
          <p className="micro-hint">líquido, vendendo hoje</p>

          <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-4">
            <Field label="Investido" value={formatBRL(valuation.invested)} />
            <Field label="Valor bruto" value={formatBRL(valuation.grossValue)} />
            <Field
              label="Resultado"
              value={`${valuation.grossYield >= 0 ? '+' : ''}${formatBRL(valuation.grossYield)}`}
              tone={valuation.grossYield >= 0 ? 'up' : 'down'}
            />
            {/* Sem ganho não há imposto, e "IR 17,5% / —" lia como se algo
                estivesse faltando. A faixa continua dita no rodapé do card. */}
            <Field
              label={valuation.taxDue > 0 ? `IR ${formatTaxRate(valuation.taxRate)}` : 'Imposto'}
              value={
                valuation.taxDue > 0
                  ? `−${formatBRL(valuation.taxDue)}`
                  : 'não há — sem ganho'
              }
            />
          </dl>

          {holding.unitPriceSell !== null && (
            <p className="micro-hint mt-3">
              Recompra a {formatBRL(holding.unitPriceSell)} por título
              {holding.referenceDate && `, preço de ${formatDay(holding.referenceDate)}`}.
            </p>
          )}

          <p className="micro-hint mt-2">
            {valuation.isMatured ? (
              <>Venceu em {formatDay(holding.maturesOn)}. O valor acima é o do vencimento.</>
            ) : (
              <>
                Vence em {formatDay(holding.maturesOn)}, daqui a{' '}
                {valuation.daysToMaturity.toLocaleString('pt-BR')} dias.{' '}
                {daysToNextBracket(valuation.elapsedDays)}
              </>
            )}
          </p>

          {/* O papel que oscila é o que precisa do aviso. Selic segue a taxa
              básica e praticamente não se move; prefixado e indexado a índice
              variam de verdade se vendidos antes. */}
          {TREASURY_INDEX[holding.kind] !== 'selic' && !valuation.isMatured && (
            <p className="micro-hint mt-2">
              O preço acima oscila todo dia. Levando até o vencimento, você
              recebe a taxa contratada na compra — vender antes pode render
              mais ou menos que isso.
            </p>
          )}

          {paysCoupons(holding.kind) && (
            <p className="micro-hint mt-2">
              Este título paga cupom no meio do caminho. O que já caiu na sua
              conta não está somado aqui — o valor acima é só o do título.
            </p>
          )}
        </>
      )}
    </article>
  );
}

/**
 * Quanto falta para o IR cair de faixa.
 *
 * Mesma tabela e mesma razão da renda fixa: vender três dias antes de
 * completar 721 custa 2,5 pontos de imposto sobre todo o ganho, e nenhuma
 * corretora avisa.
 */
function daysToNextBracket(elapsedDays: number): string {
  const limits = [
    { day: 180, next: '20%' },
    { day: 360, next: '17,5%' },
    { day: 720, next: '15%' },
  ];
  const target = limits.find((item) => elapsedDays <= item.day);
  if (!target) return 'O IR já está na menor faixa, 15%.';
  return `Faltam ${target.day - elapsedDays + 1} dias para o IR cair para ${target.next}.`;
}

function Field({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: 'up' | 'down';
}) {
  return (
    <div>
      <dt className="micro-hint">{label}</dt>
      <dd
        className={`num font-bold ${
          tone === 'up'
            ? 'text-positive-deep'
            : tone === 'down'
              ? 'text-negative-deep'
              : ''
        }`}
      >
        {value}
      </dd>
    </div>
  );
}

function TreasuryForm({
  holding,
  bonds,
  action,
  onDone,
  submitLabel,
}: {
  holding?: TreasuryHolding;
  bonds: TreasuryBondOption[];
  action: (
    prev: TreasuryActionState,
    formData: FormData
  ) => Promise<TreasuryActionState>;
  onDone: () => void;
  submitLabel: string;
}) {
  const [state, formAction, isPending] = useActionState(
    async (prev: TreasuryActionState, formData: FormData) => {
      const result = await action(prev, formData);
      if (result.success) onDone();
      return result;
    },
    initialState
  );

  const [bondCode, setBondCode] = useState(holding?.bondCode ?? bonds[0]?.code ?? '');

  const selected = useMemo(
    () => bonds.find((bond) => bond.code === bondCode) ?? null,
    [bonds, bondCode]
  );

  /**
   * Os títulos agrupados por tipo no `<select>`.
   *
   * São 58 numa lista só, e o Educa+ sozinho ocupa 19 delas — sem
   * `<optgroup>` quem procura "Tesouro Selic" rola metade da lista até achar.
   */
  const groups = useMemo(() => {
    const byKind = new Map<TreasuryBondOption['kind'], TreasuryBondOption[]>();
    for (const bond of bonds) {
      const list = byKind.get(bond.kind) ?? [];
      list.push(bond);
      byKind.set(bond.kind, list);
    }
    return [...byKind.entries()];
  }, [bonds]);

  return (
    <form action={formAction} className="card-lg flex flex-col gap-4">
      {holding && <input type="hidden" name="id" value={holding.id} />}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 sm:col-span-2">
          <span className="text-sm font-bold">Título</span>
          <select
            name="bondCode"
            value={bondCode}
            onChange={(event) => setBondCode(event.target.value)}
            className="field"
            required
          >
            {groups.map(([kind, list]) => (
              <optgroup key={kind} label={TREASURY_KIND_LABEL[kind]}>
                {list.map((bond) => (
                  <option key={bond.code} value={bond.code}>
                    {bond.name} — {rateLabel(bond.kind, bond.rateBuy, formatNumber)}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          {selected && (
            <span className="micro-hint">
              Vence em {formatDay(selected.maturesOn)}
              {selected.unitPriceBuy !== null && (
                <>
                  {' '}
                  · à venda hoje por {formatBRL(selected.unitPriceBuy)} o título
                </>
              )}
            </span>
          )}
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-bold">Quantidade de títulos</span>
          <input
            name="quantity"
            type="number"
            min="0"
            // `step="any"`: o Tesouro vende a partir de 0,01 título e a
            // corretora informa com casas quebradas. Step restritivo barra o
            // submit em silêncio — já aconteceu duas vezes neste projeto.
            step="any"
            inputMode="decimal"
            required
            placeholder="0,5"
            defaultValue={holding?.quantity}
            className="field num"
          />
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-bold">Preço pago por título</span>
          <span className="flex items-center gap-2 rounded-panel border border-border bg-panel px-4 focus-within:border-primary">
            <span className="flex-none text-sm font-bold text-muted-foreground">R$</span>
            <input
              name="avgUnitPrice"
              type="number"
              min="0"
              step="any"
              inputMode="decimal"
              required
              defaultValue={holding?.avgUnitPrice ?? selected?.unitPriceBuy ?? ''}
              className="num w-full bg-transparent py-3 text-base outline-none"
            />
          </span>
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-bold">
            Data da compra{' '}
            <span className="font-medium text-muted-foreground">
              (define a faixa do IR)
            </span>
          </span>
          <input
            name="purchasedOn"
            type="date"
            required
            defaultValue={holding?.purchasedOn}
            className="field"
          />
        </label>
      </div>

      {state.error && (
        <p className="text-sm font-semibold text-negative">{state.error}</p>
      )}

      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={isPending} className="btn-primary">
          {isPending ? 'Salvando…' : submitLabel}
        </button>
        <button type="button" onClick={onDone} className="btn-ghost">
          Cancelar
        </button>
      </div>
    </form>
  );
}

/** Duas casas sempre: o Tesouro anuncia "IPCA + 7,90%", não "7,9%". */
function formatNumber(value: number): string {
  return value.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/** Fração de título é normal; inteiro não deve aparecer como "1,00". */
function formatQuantity(value: number): string {
  return value.toLocaleString('pt-BR', { maximumFractionDigits: 8 });
}

/** Data pura fatiada, nunca `new Date(string)` — ver `treasury-data.ts`. */
function formatDay(day: string): string {
  const [year, month, date] = day.split('-');
  return `${date}/${month}/${year}`;
}
