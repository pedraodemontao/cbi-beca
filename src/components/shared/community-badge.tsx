/**
 * O selo do teto eleito pela curadoria.
 *
 * Mora em `shared/` porque aparece em quatro telas — o card da página de
 * ativo, a linha da tabela de preço teto, o card da carteira e (em texto) o
 * contexto do chat. Enquanto o texto vivesse copiado em cada uma, mudar a
 * palavra exigiria caçar as cópias, e o AGENTS.md já registra que foi assim
 * que "ajuste da curadoria" e "ajuste da Beca" conviveram na mesma tela.
 *
 * A cor é a de marca (ouro) e não a de mercado: isto não diz que o ativo subiu
 * nem que está barato — diz de quem é o número. É a mesma regra que fez o selo
 * de tipo de ativo deixar de ser verde.
 */
export function CommunityBadge() {
  return (
    <span className="chip chip-neutral mt-2 inline-flex border border-primary/40 text-primary-deep">
      Preço Teto Comunidade CBI
    </span>
  );
}
