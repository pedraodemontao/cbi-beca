'use client';

import { useActionState } from 'react';
import Link from 'next/link';
import { confirmEmailLink, type AuthFormState } from '@/app/(auth)/actions';

const initialState: AuthFormState = { error: null };

interface EmailLinkFormProps {
  tokenHash: string;
  type: string;
  next: string;
}

const COPY: Record<string, { title: string; hint: string; button: string }> = {
  recovery: {
    title: 'Redefinir senha',
    hint: 'Toque no botão para continuar e escolher a nova senha.',
    button: 'Continuar',
  },
  invite: {
    title: 'Acesso liberado',
    hint: 'Toque no botão para entrar e criar a sua senha.',
    button: 'Criar minha senha',
  },
};

const DEFAULT_COPY = {
  title: 'Confirmar acesso',
  hint: 'Toque no botão para confirmar e entrar.',
  button: 'Continuar',
};

export function EmailLinkForm({ tokenHash, type, next }: EmailLinkFormProps) {
  const [state, formAction, isPending] = useActionState(confirmEmailLink, initialState);
  const copy = COPY[type] ?? DEFAULT_COPY;

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h2 className="text-lg font-extrabold tracking-tight">{copy.title}</h2>
        <p className="micro-hint mt-1">{copy.hint}</p>
      </div>

      <form action={formAction} className="flex flex-col gap-4">
        <input type="hidden" name="token_hash" value={tokenHash} />
        <input type="hidden" name="type" value={type} />
        <input type="hidden" name="next" value={next} />

        {state.error && (
          <p className="text-sm font-semibold text-negative">{state.error}</p>
        )}

        <button type="submit" disabled={isPending} className="btn-primary">
          {isPending ? 'Confirmando…' : copy.button}
        </button>
      </form>

      {state.error && (
        <p className="text-center text-sm font-medium text-muted-foreground">
          <Link href="/recuperar" className="font-bold text-primary underline">
            Pedir um novo link
          </Link>
        </p>
      )}
    </div>
  );
}
