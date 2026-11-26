import { z } from 'zod';
import { isCeilingMethod } from '@/lib/ceiling-price';

export const loginSchema = z.object({
  email: z.email('E-mail inválido'),
  password: z.string().min(1, 'Informe a senha'),
});

/*
 * Não há schema de cadastro: a plataforma não tem cadastro aberto. Nome e
 * e-mail da aluna entram pelo admin API, e a senha provisória é gerada, nunca
 * digitada — ver `scripts/criar-alunos.mjs`.
 */

export const passwordResetRequestSchema = z.object({
  email: z.email('E-mail inválido'),
});

/**
 * Nova senha, com confirmação.
 *
 * O mínimo de 8 é o mesmo do cadastro E o mesmo que o Supabase passou a exigir
 * em 2026-08-13 (`password_min_length`, que estava em 6). Os dois lados
 * precisam concordar: com o banco em 6 e o formulário em 8, uma senha aceita
 * pelo painel era recusada aqui sem explicação.
 */
export const newPasswordSchema = z
  .object({
    password: z.string().min(8, 'A senha precisa de pelo menos 8 caracteres'),
    passwordConfirmation: z.string(),
  })
  .refine((data) => data.password === data.passwordConfirmation, {
    message: 'As senhas não são iguais',
    path: ['passwordConfirmation'],
  });

/**
 * Parâmetros do link que vai no e-mail (confirmação, convite, recuperação).
 *
 * Chegam pela query string de `/confirmar` e voltam pelo formulário de lá —
 * nos dois casos é entrada de fora. `type` é lista fechada: são os tipos que o
 * `verifyOtp` do Supabase aceita para token de e-mail. `next` é só repassado;
 * quem decide se o destino é seguro é `safeNext`.
 */
export const emailLinkSchema = z.object({
  token_hash: z.string().min(1).max(512),
  type: z.enum(['signup', 'invite', 'magiclink', 'recovery', 'email_change', 'email']),
  next: z.string().max(512).optional(),
});

export type LoginFormData = z.infer<typeof loginSchema>;
export type NewPasswordFormData = z.infer<typeof newPasswordSchema>;

/**
 * Campo numérico OPCIONAL vindo de formulário.
 *
 * `z.string()` recebendo `undefined` estoura com "expected string, received
 * undefined" — em inglês, e na cara da usuária. E `undefined` é exatamente o
 * que chega quando o campo NÃO É RENDERIZADO: os formulários de preço teto e
 * de renda fixa trocam de campo conforme o tipo do ativo, então metade das
 * chaves simplesmente não existe no `FormData`.
 *
 * `.optional()` antes do transform é o que faz a chave ausente virar
 * `undefined` em silêncio, em vez de erro.
 */
function optionalNumber(message: string, check: (value: number) => boolean) {
  return z
    .string()
    .trim()
    .optional()
    .transform((value) => (value === undefined || value === '' ? undefined : Number(value)))
    .refine(
      (value) => value === undefined || (Number.isFinite(value) && check(value)),
      message
    );
}

/**
 * Mínimo de caracteres do código, por tipo.
 *
 * Era um piso único de 3, e ele barrou uma aluna de verdade: em 2026-09-10 o
 * Pedro filmou a tela recusando o **VT** (ETF da Vanguard), que tem duas
 * letras. Ticker americano vai de 1 a 5 letras — O, KO, VT, SCHD, GOOGL — e é
 * por isso que o piso passou a depender do tipo, em vez de afrouxar para todo
 * mundo.
 */
const TICKER_MIN: Record<string, number> = { foreign: 1, crypto: 3 };

export const positionFormSchema = z
  .object({
    ticker: z
      .string()
      .trim()
      .toUpperCase()
      // A mensagem nomeia os dois erros que de fato acontecem: colar o nome
      // inteiro do fundo no lugar do código (foi o que o vídeo mostrou) e
      // digitar um código que não existe.
      .regex(
        /^[A-Z0-9]{1,10}$/,
        'Digite só o código do ativo, sem o nome nem espaços. Exemplos: PETR4, MXRF11, VT.'
      ),
    assetType: z.enum(['stock', 'fii', 'bdr', 'etf', 'crypto', 'foreign'], {
      error: 'Selecione o tipo de ativo',
    }),
    quantity: z.coerce.number().positive('A quantidade deve ser maior que zero'),
    avgPrice: z.coerce.number().positive('O preço médio deve ser maior que zero'),
    /**
     * Em que moeda veio o `avgPrice` do formulário.
     *
     * Ativo em dólar é cadastrado com o preço que a corretora lá fora mostra, e
     * a action converte UMA vez, gravando reais. A edição já mostra reais e
     * manda 'BRL' — sem este campo ela converteria de novo, e o custo subiria
     * cinco vezes a cada correção de quantidade.
     */
    priceCurrency: z.enum(['BRL', 'USD']).optional().default('BRL'),
    purchaseDate: z
      .string()
      .trim()
      .optional()
      .transform((value) => (value === undefined || value === '' ? undefined : value))
      .pipe(z.iso.date('Data inválida').optional()),
  })
  .superRefine((data, ctx) => {
    const min = TICKER_MIN[data.assetType] ?? 4;
    if (data.ticker.length < min) {
      ctx.addIssue({
        code: 'custom',
        path: ['ticker'],
        message:
          data.assetType === 'foreign'
            ? 'Código de ativo inválido.'
            : `Esse código é curto demais para ${data.assetType === 'crypto' ? 'uma criptomoeda' : 'um ativo da B3'}.`,
      });
    }
  });

export type PositionFormData = z.infer<typeof positionFormSchema>;

/**
 * Renda fixa. Não tem ticker nem quantidade — tem emissor, taxa, indexador e
 * vencimento, e o rendimento é CALCULADO, nunca digitado.
 *
 * O `superRefine` no fim é o espelho da constraint
 * `fixed_income_rate_matches_index` do banco: o indexador decide qual taxa é
 * obrigatória. Existir nos dois lados é de propósito — o banco é quem
 * protege, e o Zod é quem devolve português em vez de erro do Postgres.
 */
export const fixedIncomeFormSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Dê um nome para reconhecer depois')
      .max(80, 'Nome muito longo'),
    kind: z.enum(['cdb', 'lci', 'lca', 'cri', 'cra', 'debenture', 'poupanca'], {
      error: 'Selecione o tipo',
    }),
    principal: z.coerce
      .number()
      .positive('O valor aplicado deve ser maior que zero'),
    appliedOn: z.iso.date('Data de aplicação inválida'),
    maturesOn: z
      .string()
      .trim()
      .optional()
      .transform((value) => (value === undefined || value === '' ? undefined : value))
      .pipe(z.iso.date('Data de vencimento inválida').optional()),
    indexKind: z.enum(['cdi', 'prefixado', 'ipca'], { error: 'Selecione o indexador' }),
    indexPercent: optionalNumber(
      'O percentual do CDI precisa ficar entre 0 e 500',
      (value) => value > 0 && value <= 500
    ),
    ratePercent: optionalNumber(
      'A taxa precisa ficar entre 0 e 100% ao ano',
      (value) => value > 0 && value <= 100
    ),
  })
  .superRefine((data, ctx) => {
    if (data.indexKind === 'cdi' && data.indexPercent === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['indexPercent'],
        message: 'Informe o percentual do CDI (ex.: 110)',
      });
    }
    if (data.indexKind === 'prefixado' && data.ratePercent === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['ratePercent'],
        message: 'Informe a taxa anual (ex.: 12,5)',
      });
    }
    if (data.indexKind === 'ipca' && data.ratePercent === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['ratePercent'],
        message: 'Informe a taxa acima do IPCA (ex.: 6)',
      });
    }
    if (data.maturesOn && data.maturesOn <= data.appliedOn) {
      ctx.addIssue({
        code: 'custom',
        path: ['maturesOn'],
        message: 'O vencimento precisa ser depois da aplicação',
      });
    }
  });

export type FixedIncomeFormData = z.infer<typeof fixedIncomeFormSchema>;

/**
 * Tesouro Direto. Ao contrário da renda fixa, aqui NÃO se digita taxa nenhuma
 * — ela vem do catálogo, junto com o preço e o vencimento. O que a pessoa
 * informa é o que só ela sabe: qual título, quantos e por quanto comprou.
 *
 * `purchasedOn` é OBRIGATÓRIA, e é a única data obrigatória de todos os
 * formulários do app. A alíquota do IR cai com o tempo de aplicação (22,5%
 * até 180 dias, 15% depois de 720), então sem a data não dá para dizer quanto
 * sobra — que é o número que esta tela existe para mostrar. Em `positions` a
 * data é opcional porque ação não tem IR regressivo.
 */
export const treasuryFormSchema = z.object({
  bondCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]+-[0-9]{4}$/, 'Selecione o título'),
  // O Tesouro vende a partir de 0,01 título, e é comum a corretora informar
  // fração com seis casas.
  quantity: z.coerce
    .number()
    .positive('A quantidade deve ser maior que zero')
    .max(1_000_000, 'Quantidade acima do que faz sentido'),
  avgUnitPrice: z.coerce
    .number()
    .positive('O preço por título deve ser maior que zero'),
  purchasedOn: z.iso.date('Data da compra inválida'),
});

export type TreasuryFormData = z.infer<typeof treasuryFormSchema>;

/**
 * Ajuste de preço teto por empresa.
 *
 * O lucro entra como lucro POR AÇÃO: ninguém digita "107583000000" pra dizer
 * quanto a Petrobras lucrou. A action multiplica pela quantidade de ações do
 * banco antes de gravar em `manual_profit`.
 */
export const ceilingOverrideSchema = z.object({
  ticker: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{4,10}$/, 'Ticker inválido'),
  /**
   * Opcional porque fundo não tem payout: o teto dele sai da distribuição
   * paga, não de uma parcela do lucro. O formulário de fundo não manda este
   * campo, e a action recusa se ele vier junto com o de distribuição.
   */
  payoutPercent: optionalNumber(
    'O payout precisa ficar entre 1% e 200%',
    (value) => value >= 1 && value <= 200
  ),
  expectedEps: optionalNumber(
    'O lucro por ação precisa ser maior que zero',
    (value) => value > 0
  ),
  /**
   * Distribuição MENSAL por cota, em reais — é como o mercado de fundo fala e
   * é o que a Beca pediu. A action multiplica por doze antes de gravar,
   * porque o banco e o cálculo do teto trabalham no anual.
   */
  monthlyDistribution: optionalNumber(
    'A distribuição mensal precisa ser maior que zero',
    (value) => value > 0
  ),
  /**
   * 'global' é o ajuste da Beca, que vale pra todas as usuárias. O padrão é
   * 'personal' porque o formulário só manda o campo pra quem é curadora — quem
   * não é nem vê a escolha, e a action confere de novo antes de gravar.
   */
  scope: z.enum(['personal', 'global']).default('personal'),
});

export type CeilingOverrideFormData = z.infer<typeof ceilingOverrideSchema>;

/**
 * A eleição do "Preço Teto Comunidade CBI": qual dos tetos exibidos é O teto
 * daquele ativo.
 *
 * Schema próprio, separado de `ceilingOverrideSchema`, porque é outra
 * natureza de edição: ali a curadora discorda de uma PREMISSA (payout, lucro
 * esperado); aqui ela escolhe entre números que o app já calculou. Misturar
 * obrigaria o formulário de payout a mandar um campo que ele não tem.
 *
 * `method` aceita string vazia porque é assim que o formulário desmarca — o
 * `<select>` volta para a opção "sem escolha" e a action apaga a coluna.
 */
export const ceilingMethodSchema = z.object({
  ticker: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{4,10}$/, 'Ticker inválido'),
  method: z
    .string()
    .trim()
    .refine(
      (value) => value === '' || isCeilingMethod(value),
      'Selecione um dos tetos exibidos'
    ),
});

export type CeilingMethodFormData = z.infer<typeof ceilingMethodSchema>;
