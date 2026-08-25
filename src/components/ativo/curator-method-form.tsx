'use client';

import { useActionState } from 'react';
import {
  setCeilingMethod,
  type CeilingOverrideActionState,
} from '@/app/preco-teto/actions';
import {
  CEILING_METHODS,
  CEILING_METHOD_LABEL,
  type CeilingMethod,
} from '@/lib/ceiling-price';
import { formatBRL } from '@/lib/format';

const initialState: CeilingOverrideActionState = { error: null };

interface CuratorMethodFormProps {
  ticker: string;
  /** O que está eleito hoje. Nulo = nenhum, e o app usa o padrão. */
  current: CeilingMethod | null;
  /**
   * Quanto vale cada método NESTE ativo. Sem isso a curadora escolheria às
   * cegas: "Gordon" não diz nada, "Gordon — R$ 17,00" diz. Método sem número
   * aparece desabilitado, porque eleger um teto que não existe deixaria o
   * card caindo no padrão sem explicar por quê.
   */
  values: Partial<Record<CeilingMethod, number | null>>;
}

/**
 * O controle de curadoria do "Preço Teto Comunidade CBI".
 *
 * Só é renderizado para quem é curadora — a página decide. A action confere de
 * novo, e a RLS é quem de fato protege: mexer no HTML não publica nada.
 *
 * Fica DENTRO do card de preço teto, e não numa tela de administração
 * separada, porque a escolha é sobre os números que estão ali na frente. Uma
 * tela à parte obrigaria a Beca a decorar os valores e trocar de contexto.
 */
export function CuratorMethodForm({ ticker, current, values }: CuratorMethodFormProps) {
  const [state, formAction, isPending] = useActionState(setCeilingMethod, initialState);

  const available = CEILING_METHODS.filter((method) => {
    const value = values[method];
    return typeof value === 'number' && Number.isFinite(value);
  });

  return (
    <form
      action={formAction}
      className="mt-5 rounded-panel border border-dashed border-primary/40 bg-primary-wash/40 px-4 py-3.5"
    >
      <input type="hidden" name="ticker" value={ticker} />

      <p className="micro-label text-primary-deep">Curadoria</p>
      <p className="micro-hint">
        Marque qual destes é o preço teto desta empresa. Ele passa a aparecer em
        destaque para todas as alunas, com o selo{' '}
        <strong className="font-bold text-foreground">Preço Teto Comunidade CBI</strong>
        {' '}— na carteira, na tabela e no chat.
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor={`method-${ticker}`}>
          Preço teto da comunidade
        </label>
        <select
          id={`method-${ticker}`}
          name="method"
          defaultValue={current ?? ''}
          className="field w-auto flex-1 min-w-[16rem]"
        >
          <option value="">Sem escolha — usa o padrão (6% ao ano)</option>
          {available.map((method) => (
            <option key={method} value={method}>
              {CEILING_METHOD_LABEL[method]} — {formatBRL(values[method] as number)}
            </option>
          ))}
        </select>

        <button type="submit" disabled={isPending} className="btn-primary flex-none">
          {isPending ? 'Salvando…' : 'Salvar'}
        </button>
      </div>

      {available.length === 0 && (
        <p className="micro-hint mt-2">
          Nenhum teto disponível para este ativo — não há o que eleger.
        </p>
      )}

      {state.error && (
        <p className="mt-2 text-sm font-semibold text-negative">{state.error}</p>
      )}
      {state.success && (
        <p className="mt-2 text-sm font-semibold text-positive-deep">
          Salvo. Todas as alunas passam a ver este número.
        </p>
      )}
    </form>
  );
}
