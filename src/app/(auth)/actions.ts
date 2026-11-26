'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { safeNext } from '@/lib/safe-next';
import {
  emailLinkSchema,
  loginSchema,
  newPasswordSchema,
  passwordResetRequestSchema,
} from '@/lib/schemas';

export interface AuthFormState {
  error: string | null;
  success?: string;
}

export async function login(
  _prev: AuthFormState,
  formData: FormData
): Promise<AuthFormState> {
  const parsed = loginSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { error: parsed.error.issues[0].message };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    // Conta revogada (reembolso, chargeback, cancelamento) responde
    // `user_banned`. Dizer "senha incorreta" aqui faria a pessoa trocar a
    // senha três vezes antes de descobrir que o problema é outro — e, vindo
    // do webhook, ninguém avisou antes.
    //
    // Medido em 2026-08-18: o GoTrue devolve `user_banned` ANTES de conferir
    // a senha, então quem chamar a API direto com a anon key já descobre que o
    // e-mail é de conta revogada. Esconder a mensagem na tela não fecharia
    // essa fresta — só tiraria a explicação de quem tem direito a ela.
    if (error.code === 'user_banned' || /banned/i.test(error.message)) {
      return {
        error:
          'Este acesso está suspenso. Se a compra foi reembolsada ou a assinatura foi cancelada, é por isso; se acha que é engano, fale com o suporte.',
      };
    }
    return { error: 'E-mail ou senha incorretos' };
  }

  redirect('/carteira');
}

/*
 * NÃO existe action de cadastro, e isso é decisão de produto, não esquecimento.
 *
 * O acesso à plataforma é liberado por autorização: as contas nascem pelo admin
 * API (`scripts/criar-alunos.mjs` hoje, webhook da Kiwify depois), já
 * confirmadas e com senha provisória. O `disable_signup` do projeto Supabase
 * está ligado desde 2026-08-13, então `supabase.auth.signUp()` responde
 * "Signups not allowed for this instance" — uma action aqui seria um caminho
 * que o servidor recusa por definição.
 */

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect('/login');
}

/**
 * Pede o link de redefinição de senha.
 *
 * **Responde a mesma coisa para e-mail existente e inexistente, de propósito.**
 * Uma resposta diferente para cada caso transforma este formulário em consulta
 * de quem tem conta na plataforma — é enumeração de usuária, e não custa nada
 * evitar.
 *
 * O CUSTO DISSO TEM NOME, e apareceu em 2026-08-27: um aluno pediu o link com
 * um e-mail diferente do que estava na planilha, recebeu esta mesma tela de
 * sucesso e ficou esperando uma mensagem que nunca ia sair — sem rastro nenhum
 * do lado de cá, porque `recovery_sent_at` só é carimbado quando a conta
 * existe. A saída não é revelar se o e-mail está cadastrado: é dizer, no
 * próprio texto, que o link só chega no endereço do cadastro e que o suporte
 * resolve divergência. Orienta sem responder a pergunta que a enumeração faria.
 */
export async function requestPasswordReset(
  _prev: AuthFormState,
  formData: FormData
): Promise<AuthFormState> {
  const parsed = passwordResetRequestSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { error: parsed.error.issues[0].message };
  }

  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${await siteOrigin()}/auth/confirm?next=/nova-senha`,
  });

  return {
    error: null,
    success:
      'Se existir uma conta com esse e-mail, o link de redefinição foi enviado. Confira também a caixa de spam. Se nada chegar em alguns minutos, confira se este é o mesmo e-mail que você informou no cadastro — se não for, fale com o suporte, porque o link só chega no endereço cadastrado.',
  };
}

/**
 * Gasta o token do link do e-mail e abre a sessão.
 *
 * **Isto é um POST de propósito.** O token é de uso único, e leitores de
 * e-mail (Hotmail, Outlook, antivírus corporativo) abrem os links da mensagem
 * sozinhos. Enquanto a validação acontecia no GET de `/auth/confirm`, o robô
 * gastava o token antes da pessoa — e pedir outro link repetia o ciclo. O GET
 * agora só mostra a página `/confirmar`; quem chama esta action é o botão.
 */
export async function confirmEmailLink(
  _prev: AuthFormState,
  formData: FormData
): Promise<AuthFormState> {
  const parsed = emailLinkSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { error: EXPIRED_LINK_MESSAGE };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({
    type: parsed.data.type,
    token_hash: parsed.data.token_hash,
  });
  if (error) {
    return { error: EXPIRED_LINK_MESSAGE };
  }

  redirect(safeNext(parsed.data.next));
}

const EXPIRED_LINK_MESSAGE =
  'Este link expirou ou já foi usado. Peça um novo em "Esqueci minha senha" e use sempre o e-mail mais recente.';

/** Grava a nova senha. Exige sessão — quem chega pelo link do e-mail já tem. */
export async function updatePassword(
  _prev: AuthFormState,
  formData: FormData
): Promise<AuthFormState> {
  const parsed = newPasswordSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { error: parsed.error.issues[0].message };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // O link de redefinição expira em 1 hora. Sem esta checagem o `updateUser`
  // falharia com mensagem em inglês, e a usuária não saberia que só precisa
  // pedir outro link.
  if (!user) {
    return {
      error: 'O link expirou ou já foi usado. Peça um novo em "Esqueci minha senha".',
    };
  }

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    // A proteção contra senha vazada (HaveIBeenPwned) está ligada desde
    // 2026-08-24, junto com o plano Pro. Ela incide no ATO DE DEFINIR a senha —
    // nunca no login — e recusa justamente as que a turma já conhece: medido em
    // 2026-08-25, `12345678` (a provisória distribuída para todo mundo) e
    // `senha123` voltam `weak_password`.
    //
    // Sem dizer o motivo, esta tela mandava "tente novamente", que é a única
    // instrução garantida a falhar de novo: quem chega pelo link do e-mail
    // digita a mesma senha, leva o mesmo erro e conclui que o acesso está
    // quebrado. O erro é do banco e não some — o que faltava era traduzi-lo.
    if (error.code === 'weak_password' || /weak|pwned|compromis/i.test(error.message)) {
      return {
        error:
          'Essa senha aparece em vazamentos públicos e por isso não é aceita. Escolha outra com pelo menos 8 caracteres, evitando sequências como 12345678 e palavras comuns.',
      };
    }
    if (error.code === 'same_password') {
      return { error: 'Essa já é a senha atual. Escolha uma diferente.' };
    }
    return { error: 'Não foi possível salvar a senha. Tente novamente.' };
  }

  return { error: null, success: 'Senha alterada.' };
}

/**
 * Origem pública do app, para montar o link que vai no e-mail.
 *
 * Sai do cabeçalho da requisição em vez de constante: o app responde em
 * `centralcbi.site`, em `beca-carteira.vercel.app` e em `localhost` durante o
 * desenvolvimento, e o link tem que voltar para o domínio de onde a pessoa
 * saiu. O Supabase só aceita destinos que estejam na lista de redirects do
 * projeto, então um domínio inventado no cabeçalho não vira link válido.
 */
async function siteOrigin(): Promise<string> {
  const headerList = await headers();
  const host = headerList.get('host') ?? 'centralcbi.site';
  const protocol = host.startsWith('localhost') ? 'http' : 'https';
  return `${protocol}://${host}`;
}
