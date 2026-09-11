'use client';

import { useActionState, useState } from 'react';
import Link from 'next/link';
import { formatBRL, formatQuantity } from '@/lib/format';
import { ASSET_TYPE_LABEL } from '@/lib/asset-type';
import { SKIP_REASON_LABEL, type SkipReason } from '@/lib/investidor10';
import { InfoNote } from '@/components/shared/info-note';
import {
  readWallet,
  confirmWalletImport,
  type ReadWalletState,
  type ConfirmWalletState,
} from '@/app/carteira/importar/investidor10/actions';

const readInitial: ReadWalletState = { error: null };
const confirmInitial: ConfirmWalletState = { error: null };

/**
 * Importação da carteira do Investidor 10, em dois passos: colar o link e
 * revisar.
 *
 * A revisão existe porque a importação é parcial POR CONSTRUÇÃO — Tesouro,
 * renda fixa e ativo em dólar não têm lugar aqui, e a data de compra não vem
 * no link público. O que fica de fora aparece NOMEADO, com o motivo: sumir
 * esconderia da aluna um ativo que ela tem.
 */
export function Investidor10ImportForm() {
  const [read, readAction, isReading] = useActionState(readWallet, readInitial);
  const [saved, confirmAction, isSaving] = useActionState(
    confirmWalletImport,
    confirmInitial
  );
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

  const positions = read.positions ?? [];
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
        <InfoNote title="Como pegar o link">
          <span className="block">
            No Investidor 10, abra a sua carteira e use a opção de{' '}
            <strong className="font-bold text-foreground">
              compartilhar / carteira pública
            </strong>
            . Copie o endereço que aparece — ele termina com um número, como{' '}
            <span className="num">/wallet/public/123456</span> — e cole aqui.
          </span>
          <span className="mt-2 block">
            {/* Mesma regra do extrato da B3: a autenticação acontece no site
                deles, nunca aqui dentro. */}
            <strong className="font-bold text-foreground">
              A sua senha do Investidor 10 não é pedida aqui
            </strong>{' '}
            e nunca será. A Central CBI lê só o que esse link já mostra para
            quem o abre.
          </span>
        </InfoNote>

        <form action={readAction} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-bold text-foreground">
              Link da carteira pública
            </span>
            <input
              type="url"
              name="link"
              inputMode="url"
              autoComplete="off"
              required
              placeholder="https://investidor10.com.br/wallet/public/123456"
              className="field"
            />
          </label>

          {read.error && (
            <p className="text-sm font-semibold text-negative">{read.error}</p>
          )}

          <button type="submit" disabled={isReading} className="btn-primary">
            {isReading ? 'Buscando a carteira…' : 'Buscar carteira'}
          </button>
        </form>

        <p className="micro-hint">
          Essa leitura é feita uma vez, na hora em que você clica. O link não
          fica guardado, e a carteira daqui não acompanha mudanças feitas lá
          depois.
        </p>
      </div>
    );
  }

  const skipped = read.skipped ?? [];
  const hasForeign = positions.some((position) => position.assetType === 'foreign');
  const byReason = new Map<SkipReason, string[]>();
  for (const item of skipped) {
    const list = byReason.get(item.reason) ?? [];
    list.push(item.label);
    byReason.set(item.reason, list);
  }

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h2 className="text-lg font-extrabold tracking-tight">
          Confira antes de importar
        </h2>
        <p className="micro-hint mt-1">
          {positions.length === 1
            ? '1 ativo pode vir para a Central CBI.'
            : `${positions.length} ativos podem vir para a Central CBI.`}{' '}
          Desmarque o que não quiser trazer.
        </p>
      </div>

      {byReason.size > 0 && (
        <InfoNote title="O que ficou de fora">
          {[...byReason].map(([reason, labels]) => (
            <span key={reason} className="mt-1 block first:mt-0">
              <strong className="font-bold text-foreground">
                {labels.join(', ')}
              </strong>{' '}
              — {SKIP_REASON_LABEL[reason]}.
            </span>
          ))}
        </InfoNote>
      )}

      {/* A data de compra é o que o link público não tem, e é justamente o
          campo de que o cálculo de proventos depende. Dizer antes de gravar
          evita a pergunta "por que o total recebido está baixo?". */}
      <InfoNote title="Sobre a data de compra">
        <span className="block">
          O link público não informa quando cada compra foi feita, então as
          posições entram sem data. O total de proventos já recebidos vai contar
          a partir de hoje, e fica menor que o real — dá para preencher a data
          ativo por ativo na carteira, ou importar o extrato da B3, que traz essa
          informação.
        </span>
        {hasForeign && (
          <span className="mt-2 block">
            Os ativos em dólar foram convertidos para reais pelo câmbio de hoje,
            pelo mesmo motivo. O resultado deles não inclui a variação do dólar
            desde a compra até aqui.
          </span>
        )}
      </InfoNote>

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
                      {ASSET_TYPE_LABEL[position.assetType]}
                    </span>
                  </span>
                  <span className="num mt-2 block text-sm font-bold">
                    {formatQuantity(position.quantity)} × {formatBRL(position.avgPrice)}
                  </span>
                </span>
              </label>
            </li>
          );
        })}
      </ul>

      <form action={confirmAction} className="flex flex-col gap-3">
        <input
          type="hidden"
          name="positions"
          value={JSON.stringify(
            selected.map((position) => ({
              ticker: position.ticker,
              assetType: position.assetType,
              quantity: position.quantity,
              avgPrice: position.avgPrice,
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
