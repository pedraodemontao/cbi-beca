import { redirect } from 'next/navigation';
import { EmailLinkForm } from '@/components/auth/email-link-form';
import { emailLinkSchema } from '@/lib/schemas';

export const metadata = {
  title: 'Confirmar acesso',
  robots: { index: false, follow: false },
  // O token está na URL desta página: não pode vazar em cabeçalho Referer.
  referrer: 'no-referrer' as const,
};

/**
 * Parada entre o link do e-mail e a sessão.
 *
 * Esta página NÃO valida o token ao abrir, e é esse o ponto dela: leitor de
 * e-mail que abre o link sozinho (Hotmail, Outlook, antivírus corporativo)
 * chega até aqui e para. Quem gasta o token é o botão do formulário.
 */
export default async function ConfirmarPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const parsed = emailLinkSchema.safeParse(await searchParams);
  if (!parsed.success) {
    redirect('/login?erro=confirmacao');
  }

  return (
    <EmailLinkForm
      tokenHash={parsed.data.token_hash}
      type={parsed.data.type}
      next={parsed.data.next ?? ''}
    />
  );
}
