/**
 * Radar de Aporte: onde o próximo aporte encontra o melhor ponto de entrada
 * dentro do CATÁLOGO — todas as ações e fundos listados, como a tabela de
 * preço teto.
 *
 * A primeira versão (2026-08-24) lia só os ativos que a pessoa já tinha, e
 * isso estava errado. A correção veio da Beca em áudio, em 2026-08-26: o
 * DESCONTEX que ela usa "puxa todas as ações que estão nas mínimas... já
 * mostra as mais descontadas e o pessoal vê qual tem na carteira, qual quer
 * aportar". Um radar que só enxerga o que a pessoa já comprou não encontra
 * nada — ele confirma. A leitura da carteira não se perdeu: virou um filtro
 * na mesma tela, que é o que o áudio descreve.
 *
 * 100% função pura — sem rede e sem banco, como `ceiling-price.ts` e
 * `market-radar.ts`.
 *
 * A ideia veio do DESCONTEX do Scanner da Bolsa, que a Beca usa: "quais ações
 * da sua carteira valem a compra, do ponto de vista fundamentalista e
 * técnico". A metodologia deles é proprietária e não é publicada — o que este
 * módulo replica é o CONCEITO (cruzar desconto com momento), com a conta
 * escrita aqui e explicada na tela. Nada foi copiado.
 *
 * DUAS LEITURAS, exibidas separadas e nunca fundidas num número mágico:
 *
 * 1. DESCONTO (fundamentalista) — a margem de segurança sobre o preço teto,
 *    que é `(teto − preço) ÷ teto`, a única conta de margem do app. Quando a
 *    curadoria elegeu um teto para o ativo, é dele que a margem sai.
 * 2. MOMENTO (técnico) — onde o preço de hoje está entre a mínima e a máxima
 *    dos últimos 30 pregões. É o mesmo Estocástico %K do radar do Ibovespa,
 *    numa janela curta.
 *
 * A JANELA DE 30 DIAS É UMA LIMITAÇÃO CONHECIDA, e a tela precisa dizer:
 * `companies.price_history` guarda 30 fechamentos, então o momento responde
 * "caiu no último mês?", NÃO "está barata no ano?". O radar do Ibovespa usa
 * 252 pregões justamente porque janela curta satura nos extremos — um papel
 * que cai três dias seguidos marca 0% aqui sem estar barato de verdade.
 */

/** Fechamentos dos últimos 30 pregões, do mais antigo para o mais recente. */
export type PriceHistory = readonly number[];

/**
 * Quanto de margem já conta como desconto cheio.
 *
 * Meia margem — a cotação valendo metade do teto — é um desconto grande em
 * qualquer leitura, e acima disso a diferença deixa de ordenar bem: entre 60%
 * e 80% de margem, o que decide costuma ser um lucro atípico ou um preço
 * parado, não uma pechincha melhor. O teto existe para a escala não ser
 * dominada por um outlier.
 */
export const FULL_DISCOUNT_MARGIN = 0.5;

/** Pregões que a janela do momento usa — é o que `price_history` guarda. */
export const MOMENT_SESSIONS = 30;

export interface ContributionInput {
  ticker: string;
  name: string;
  /** Preço ao vivo; sem ele não há leitura nenhuma. */
  price: number | null;
  /**
   * O teto que vale para este ativo, JÁ resolvido — inclusive a eleição da
   * curadoria. Este módulo não recalcula teto: recebe pronto, como o chat
   * recebe os números prontos.
   */
  ceiling: number | null;
  priceHistory: PriceHistory | null;
}

export interface ContributionReading {
  ticker: string;
  name: string;
  /** `(teto − preço) ÷ teto`, em razão. Negativa = preço acima do teto. */
  margin: number | null;
  /** 0 = fechou na mínima dos 30 pregões; 100 = na máxima. */
  monthPosition: number | null;
  monthLow: number | null;
  monthHigh: number | null;
  /** 0-100. Nulo quando não há teto para comparar. */
  discountScore: number | null;
  /** 0-100. Nulo quando não há histórico suficiente. */
  timingScore: number | null;
  /**
   * A nota que ordena a lista, 0-100. Nula quando NENHUMA das duas leituras
   * existe — aí o ativo aparece no fim, dizendo o que falta.
   */
  score: number | null;
  /** Quantas das duas leituras entraram na nota. A tela precisa dizer. */
  componentsUsed: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * A margem virada em nota de 0 a 100.
 *
 * Margem negativa (preço acima do teto) é zero, e não número negativo: a nota
 * é uma escala de posicionamento, e negativo só faria sentido se houvesse algo
 * pior que "sem desconto nenhum".
 */
export function discountScoreOf(margin: number | null): number | null {
  if (margin === null || !Number.isFinite(margin)) return null;
  return clamp((margin / FULL_DISCOUNT_MARGIN) * 100, 0, 100);
}

/**
 * Onde o último fechamento está na faixa dos 30 pregões, de 0 a 100.
 *
 * Faixa achatada (papel que não se moveu no mês) devolve 50 em vez de dividir
 * por zero — o mesmo que `computeRadar` faz, e pela mesma razão: NaN pintaria
 * a tela de traço sem explicar nada.
 */
export function monthPositionOf(history: PriceHistory | null): number | null {
  if (!history) return null;
  const closes = history.filter((value) => Number.isFinite(value) && value > 0);
  // Dois pontos são o mínimo para existir faixa; menos que isso não é leitura.
  if (closes.length < 2) return null;

  const low = Math.min(...closes);
  const high = Math.max(...closes);
  const last = closes[closes.length - 1]!;

  if (high === low) return 50;
  return clamp(((last - low) / (high - low)) * 100, 0, 100);
}

/** `(teto − preço) ÷ TETO` — a única conta de margem do app. */
function marginOf(ceiling: number | null, price: number | null): number | null {
  if (ceiling === null || price === null) return null;
  if (!Number.isFinite(ceiling) || !Number.isFinite(price) || ceiling <= 0) return null;
  return (ceiling - price) / ceiling;
}

/**
 * A leitura de um ativo.
 *
 * As duas pernas têm PESO IGUAL na nota, e isso é decisão, não otimização:
 * nada nos nossos dados justifica dizer que o desconto vale mais que o momento
 * (ou o contrário), e um peso escolhido a dedo viraria número com cara de
 * ciência. Quando só uma das leituras existe, a nota é ela sozinha e
 * `componentsUsed` diz isso para a tela avisar.
 */
export function readContribution(input: ContributionInput): ContributionReading {
  const margin = marginOf(input.ceiling, input.price);
  const monthPosition = monthPositionOf(input.priceHistory);

  const closes = (input.priceHistory ?? []).filter(
    (value) => Number.isFinite(value) && value > 0
  );
  const hasRange = closes.length >= 2;

  const discountScore = discountScoreOf(margin);
  const timingScore = monthPosition === null ? null : 100 - monthPosition;

  const parts = [discountScore, timingScore].filter(
    (value): value is number => value !== null
  );

  return {
    ticker: input.ticker,
    name: input.name,
    margin,
    monthPosition,
    monthLow: hasRange ? Math.min(...closes) : null,
    monthHigh: hasRange ? Math.max(...closes) : null,
    discountScore,
    timingScore,
    score:
      parts.length === 0
        ? null
        : parts.reduce((sum, value) => sum + value, 0) / parts.length,
    componentsUsed: parts.length,
  };
}

export interface ContributionBand {
  /** Nota mínima da faixa, inclusive. */
  from: number;
  label: string;
  hint: string;
  /** Token de cor da rampa do radar — ver `RADAR_BANDS` em market-radar.ts. */
  color: string;
}

/**
 * As três faixas.
 *
 * DESCREVEM POSIÇÃO, NUNCA RECOMENDAM COMPRA. É regra inegociável do produto
 * (a mesma que proíbe a assistente de recomendar), e aqui ela aperta mais que
 * no radar do Ibovespa: lá o rótulo fala de um índice, aqui falaria de um
 * ativo específico da carteira de alguém. Por isso não há "oportunidade" nem
 * "hora de comprar" — há "desconto" e "posição no mês", que são fatos.
 */
export const CONTRIBUTION_BANDS: ContributionBand[] = [
  {
    from: 66,
    label: 'Descontado e perto da mínima do mês',
    hint: 'Preço abaixo do teto e na parte baixa da faixa dos últimos 30 pregões.',
    color: 'var(--scale-positive-deep, var(--positive-deep))',
  },
  {
    from: 33,
    label: 'Posição intermediária',
    hint: 'Uma das duas leituras favorece, a outra não.',
    color: 'var(--scale-caution)',
  },
  {
    from: 0,
    label: 'Pouco desconto ou preço esticado no mês',
    hint: 'Cotação perto do teto, perto da máxima do mês, ou os dois.',
    color: 'var(--scale-warn)',
  },
];

export function bandForScore(score: number): ContributionBand {
  return (
    CONTRIBUTION_BANDS.find((band) => score >= band.from) ??
    CONTRIBUTION_BANDS[CONTRIBUTION_BANDS.length - 1]!
  );
}

/**
 * O conjunto inteiro lido e ordenado pela nota.
 *
 * Ativo sem nota nenhuma vai para o fim — não some, porque sumir esconderia um
 * ativo que a pessoa pode ter na carteira. A tela diz o que falta em cada um.
 *
 * Chamava-se `readPortfolio` enquanto o universo era a carteira. O nome mudou
 * junto com o escopo: quem chama hoje passa o catálogo.
 */
export function readAssets(
  inputs: readonly ContributionInput[]
): ContributionReading[] {
  return inputs.map(readContribution).sort(compareByScore);
}

/**
 * A ordem da lista: maior nota primeiro, sem nota por último.
 *
 * Exportada porque quem monta a tela acrescenta campos à leitura (tipo do
 * ativo, categoria, se a pessoa tem) e ordena o objeto ampliado, não o
 * `ContributionReading` puro. Enquanto a regra vivia inline dentro de
 * `readAssets`, a página que montava as linhas por conta própria saía sem
 * ordenação nenhuma e a lista aparecia na ordem do catálogo — VALE3 com nota 2
 * antes de ABEV3 com 30.
 */
export function compareByScore(
  a: Pick<ContributionReading, 'score' | 'ticker' | 'componentsUsed'>,
  b: Pick<ContributionReading, 'score' | 'ticker' | 'componentsUsed'>
): number {
  if (a.score === null) return b.score === null ? 0 : 1;
  if (b.score === null) return -1;

  /*
   * LEITURA COMPLETA VEM ANTES DE MEIA LEITURA, e isso não é desempate: é o
   * que impede o topo da lista de virar lixo.
   *
   * Medido em 2026-08-26, na primeira vez que o radar varreu o catálogo:
   * BHIA3, BRKM3 e BRKM5 lideravam com nota 100 tendo SÓ a posição no mês —
   * fecharam na mínima dos 30 pregões e não têm preço teto. E "não tem preço
   * teto" aqui quase sempre quer dizer PREJUÍZO, porque é isso que
   * `buildCeilingProjection` devolve nulo. Ou seja: a tela abria liderada por
   * empresa no prejuízo que despencou, com nota máxima ganha por metade da
   * informação.
   *
   * Com a carteira como universo isso quase não aparecia — são cinco ativos.
   * Em 787 ele domina o topo.
   *
   * O ativo NÃO some: continua na lista, achável pela busca, e o card diz que
   * a nota saiu de uma leitura só. Ele apenas não lidera. É o mesmo critério
   * que a ordenação por margem do preço teto já aplica ao lucro atípico.
   */
  if (a.componentsUsed !== b.componentsUsed) {
    return b.componentsUsed - a.componentsUsed;
  }

  if (b.score !== a.score) return b.score - a.score;
  // Empate técnico desempata pelo ticker, para a ordem não dançar entre
  // recarregamentos com os mesmos dados.
  return a.ticker.localeCompare(b.ticker);
}
