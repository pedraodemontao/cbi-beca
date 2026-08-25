'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { treasuryFormSchema } from '@/lib/schemas';

export interface TreasuryActionState {
  error: string | null;
  success?: boolean;
}

/**
 * Tesouro Direto tem arquivo próprio de actions pelo mesmo motivo da renda
 * fixa: tabela própria, e `carteira/actions.ts` já é o CRUD de `positions`.
 */

function toRow(data: ReturnType<typeof treasuryFormSchema.parse>) {
  return {
    bond_code: data.bondCode,
    quantity: data.quantity,
    avg_unit_price: data.avgUnitPrice,
    purchased_on: data.purchasedOn,
  };
}

function revalidate() {
  revalidatePath('/carteira');
  revalidatePath('/resumo');
}

/**
 * A FK para `treasury_bonds` é a validação do título, e é ela que faz o
 * trabalho: código que não está no catálogo é recusado pelo banco. Traduzir o
 * erro aqui evita que a aluna veja mensagem do Postgres — mesma divisão de
 * papéis do resto do app (o banco protege, o app explica).
 */
function describe(code: string | undefined): string {
  if (code === '23503') return 'Esse título não está no catálogo do Tesouro.';
  return 'Não foi possível salvar. Tente novamente.';
}

export async function addTreasury(
  _prev: TreasuryActionState,
  formData: FormData
): Promise<TreasuryActionState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'Sessão expirada. Faça login novamente.' };

  const parsed = treasuryFormSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const { error } = await supabase
    .from('treasury_positions')
    .insert({ user_id: user.id, ...toRow(parsed.data) });

  if (error) return { error: describe(error.code) };

  revalidate();
  return { error: null, success: true };
}

export async function updateTreasury(
  _prev: TreasuryActionState,
  formData: FormData
): Promise<TreasuryActionState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'Sessão expirada. Faça login novamente.' };

  const id = formData.get('id');
  if (typeof id !== 'string') return { error: 'Título não encontrado.' };

  const parsed = treasuryFormSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  // O `eq('user_id')` é redundante com a RLS e fica de propósito: segunda
  // tranca, custo zero.
  const { error } = await supabase
    .from('treasury_positions')
    .update(toRow(parsed.data))
    .eq('id', id)
    .eq('user_id', user.id);

  if (error) return { error: describe(error.code) };

  revalidate();
  return { error: null, success: true };
}

export async function deleteTreasury(formData: FormData) {
  const id = formData.get('id');
  if (typeof id !== 'string') return;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  await supabase
    .from('treasury_positions')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id);

  revalidate();
}
