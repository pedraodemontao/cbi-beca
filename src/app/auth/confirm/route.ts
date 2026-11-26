import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { safeNext } from '@/lib/safe-next';

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const tokenHash = searchParams.get('token_hash');
  const type = searchParams.get('type');
  const code = searchParams.get('code');
  const next = safeNext(searchParams.get('next'));

  /*
   * Template de e-mail com token_hash: o GET NÃO gasta o token.
   *
   * O token é de uso único, e quem abre este endereço primeiro nem sempre é a
   * pessoa. Hotmail, Outlook e e-mail corporativo abrem os links da mensagem
   * sozinhos para checar se são seguros; a prévia de link do WhatsApp faz o
   * mesmo. Enquanto o `verifyOtp` rodava aqui, esse robô consumia o token e a
   * aluna, ao clicar, caía em `/login?erro=confirmacao` — e pedir outro link
   * repetia o ciclo. Apareceu em 2026-11-26, numa conta @hotmail.com.
   *
   * Agora o GET só leva para `/confirmar`, e o token é gasto pelo clique no
   * botão de lá (POST). Robô abre página; não aperta botão.
   */
  if (tokenHash && type) {
    const target = new URL('/confirmar', request.url);
    target.searchParams.set('token_hash', tokenHash);
    target.searchParams.set('type', type);
    target.searchParams.set('next', next);
    return NextResponse.redirect(target);
  }

  // Template padrão com ?code= (fluxo PKCE). Só funciona no navegador que
  // pediu o link, porque depende de um cookie de lá: robô não consegue gastar.
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(new URL(next, request.url));
    }
  }

  return NextResponse.redirect(new URL('/login?erro=confirmacao', request.url));
}
