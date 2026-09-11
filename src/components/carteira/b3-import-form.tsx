'use client';

import { useActionState, useState } from 'react';
import Link from 'next/link';
import { formatBRL } from '@/lib/format';
import { InfoNote } from '@/components/shared/info-note';
import {
  parseStatement,
  confirmImport,
  type ParseState,
  type ConfirmState,
} from '@/app/carteira/importar/actions';

const parseInitial: ParseState = { error: null };
const confirmInitial: ConfirmState = { error: null };

/**
 * Importação do extrato da B3, em dois passos: escolher o arquivo e revisar.
 *
 * A revisão existe porque o extrato traz coisas que este código não
 * reconstrói: desdobro muda a quantidade sem mudar o custo, e a pessoa pode ter
 * anos de movimentação que não quer trazer. Gravar tudo direto seria
 * irreversível na prática — ela teria de apagar posição por posição.
 */
export function B3ImportForm() {
  const [parsed, parseAction, isParsing] = useActionState(parseStatement, parseInitial);
  const [saved, confirmAction, isSaving] = useActionState(confirmImport, confirmInitial);
  const [excluded, setExcluded] = useState<Set<string>>(new Set());

  if (saved.saved) {
    return (
      <div className="flex flex-col gap-4">
        <p className="rounded-panel bg-primary-wash px-4 py-3 text-sm font-semibold text-primary-deep">
          {saved.saved === 1
            ? '1 posição importada.'
            : `${saved.saved} posições importadas.`}
        </p>
        <Link href="/carteira" className="btn-primary text-center">
          Ver a carteira
        </Link>
      </div>
    );
  }

  const positions = parsed.positions ?? [];
  const selected = positions.filter((position) => !excluded.has(position.ticker));

  function toggle(ticker: string) {
    setExcluded((current) => {
      const next = new Set(current);
      if (next.has(ticker)) next.delete(ticker);
      else next.add(ticker);
      return next;
    });
  }

  if (positions.length === 0) {
    return (
      <div className="flex flex-col gap-5">
        <InfoNote title="Como baixar o extrato">
          <p>
            No site da B3, entre em{' '}
            <strong className="font-bold text-foreground">
              Extratos e Informativos → Movimentação
            </strong>
            , escolha o período que cobre as suas compras e baixe em Excel.
            Depois envie o arquivo aqui, sem abrir nem editar.
          </p>
          <p className="mt-2">
            {/* O desenho seguro é este, e é o mesmo que a API oficial da B3
                usa: a autenticação acontece no site dela. */}
            <strong className="font-bold text-foreground">
              A senha da B3 não é pedida aqui
            </strong>{' '}
            e nunca será — você baixa o arquivo já logada no site da B3, e a
            Central CBI lê só o arquivo.
          </p>
          {/* Dito ANTES do envio: quem tem CDB subia o arquivo e concluía que
              a importação falhou ao não ver a aplicação aparecer. */}
          <p className="mt-2">
            Entram ações e fundos listados. Tesouro Direto e renda fixa têm
            seção própria na carteira, porque precisam de taxa e vencimento — e
            investimento em corretora no exterior não está no extrato da B3.
          </p>
        </InfoNote>

        <form action={parseAction} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-bold text-foreground">
              Extrato de movimentação (.xlsx)
            </span>
            <input
              type="file"
              name="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              required
              className="field py-2.5"
            />
          </label>

          {parsed.error && (
            <p className="text-sm font-semibold text-negative">{parsed.error}</p>
          )}

          <button type="submit" disabled={isParsing} className="btn-primary">
            {isParsing ? 'Lendo o arquivo…' : 'Ler extrato'}
          </button>
        </form>
      </div>
    );
  }

  const withEvent = positions.filter((position) => position.hasCorporateEvent);
  const leftOut = [
    ...(parsed.leftOut?.treasury ?? []),
    ...(parsed.leftOut?.fixedIncome ?? []),
  ];

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h2 className="text-lg font-extrabold tracking-tight">
          Confira antes de importar
        </h2>
        <p className="micro-hint mt-1">
          {positions.length === 1
            ? '1 ativo encontrado no extrato.'
            : `${positions.length} ativos encontrados no extrato.`}{' '}
          Desmarque o que não quiser trazer.
          {parsed.ignored ? ` ${parsed.ignored} linhas não eram compra e foram ignoradas.` : ''}
        </p>
      </div>

      {leftOut.length > 0 && (
        <InfoNote title="O que não entra por aqui">
          <span className="block">
            <strong className="font-bold text-foreground">
              {leftOut.slice(0, 6).join(', ')}
              {leftOut.length > 6 ? ` e mais ${leftOut.length - 6}` : ''}
            </strong>{' '}
            {leftOut.length === 1 ? 'apareceu' : 'apareceram'} no extrato e não
            {leftOut.length === 1 ? ' virou posição' : ' viraram posições'}.
            Tesouro Direto e renda fixa têm seção própria na carteira, onde você
            informa taxa e vencimento — é o que permite calcular o rendimento
            sem você digitar quanto rendeu.
          </span>
        </InfoNote>
      )}

      {withEvent.length > 0 && (
        <InfoNote title="Confira o preço médio destes">
          <p>
            {withEvent.map((position) => position.ticker).join(', ')} tiveram
            desdobramento, bonificação ou grupamento no período. Esses eventos
            mudam a quantidade sem mudar o valor investido, e o extrato não traz
            o custo deles — o preço médio calculado aqui pode estar alto. Ajuste
            depois na carteira, se precisar.
          </p>
        </InfoNote>
      )}

      <ul className="flex flex-col gap-2">
        {positions.map((position) => {
          const isOn = !excluded.has(position.ticker);
          return (
            <li key={position.ticker} className="card">
              <label className="flex cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  checked={isOn}
                  onChange={() => toggle(position.ticker)}
                  className="mt-1 h-4 w-4 flex-none"
                />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-extrabold tracking-tight">
                      {position.ticker}
                    </span>
                    <span className="chip chip-neutral">
                      {position.assetType === 'fii'
                        ? 'Fundo'
                        : position.assetType === 'bdr'
                          ? 'BDR'
                          : 'Ação'}
                    </span>
                    {position.hasCorporateEvent && (
                      <span className="chip chip-neutral">confira o preço</span>
                    )}
                  </span>
                  <span className="micro-hint block truncate">{position.name}</span>
                  <span className="num mt-2 block text-sm font-bold">
                    {position.quantity.toLocaleString('pt-BR')} ×{' '}
                    {position.avgPrice === null
                      ? '—'
                      : formatBRL(position.avgPrice)}
                  </span>
                  {position.firstPurchase && (
                    <span className="micro-hint block">
                      primeira compra em{' '}
                      {position.firstPurchase.split('-').reverse().join('/')}
                    </span>
                  )}
                </span>
              </label>
            </li>
          );
        })}
      </ul>

      {/* Posição sem preço médio não pode ser gravada: `avg_price` é NOT NULL,
          e chutar um valor seria inventar o custo da pessoa. */}
      {selected.some((position) => position.avgPrice === null) && (
        <p className="text-sm font-semibold text-negative">
          Há ativo sem preço de compra no extrato (
          {selected
            .filter((position) => position.avgPrice === null)
            .map((position) => position.ticker)
            .join(', ')}
          ). Desmarque e cadastre à mão, com o preço que você pagou.
        </p>
      )}

      <form action={confirmAction} className="flex flex-col gap-3">
        <input
          type="hidden"
          name="positions"
          value={JSON.stringify(
            selected
              .filter((position) => position.avgPrice !== null)
              .map((position) => ({
                ticker: position.ticker,
                assetType: position.assetType,
                quantity: position.quantity,
                avgPrice: position.avgPrice,
                purchaseDate: position.firstPurchase,
              }))
          )}
        />

        {saved.error && (
          <p className="text-sm font-semibold text-negative">{saved.error}</p>
        )}

        <button
          type="submit"
          disabled={isSaving || selected.length === 0}
          className="btn-primary"
        >
          {isSaving
            ? 'Importando…'
            : `Importar ${selected.length} ${selected.length === 1 ? 'ativo' : 'ativos'}`}
        </button>

        <p className="micro-hint text-center">
          As posições são acrescentadas à carteira. Se você já tinha cadastrado
          algum destes à mão, ele vai aparecer duas vezes — dá para remover na
          carteira.
        </p>
      </form>
    </div>
  );
}
