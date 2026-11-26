/**
 * Destino depois de validar o token do e-mail.
 *
 * A confirmação de cadastro cai na carteira; a redefinição de senha precisa
 * cair no formulário de nova senha, e é o `next` que separa os dois — o mesmo
 * token vale para os dois fluxos.
 *
 * **Só aceita caminho relativo começando com uma barra.** O valor vem da query
 * string (e depois de um campo oculto de formulário), e sem essa checagem
 * `?next=https://outro-site` transformaria a rota num redirecionador aberto: o
 * link sairia de um domínio confiável e levaria a pessoa recém-autenticada
 * para fora. `//host` e `/\host` também são barrados — o navegador lê os dois
 * como URL absoluta com o protocolo atual.
 *
 * Mora em módulo próprio porque é usado pela rota `/auth/confirm` e pela
 * action que gasta o token: duas cópias de uma checagem de segurança é como
 * uma delas fica para trás.
 */
export function safeNext(value: string | null | undefined): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) {
    return '/carteira';
  }
  return value;
}
