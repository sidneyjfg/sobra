export type ResultadoNotificacao =
  | { status: 'compra'; valor: number; estabelecimento: string }
  | { status: 'ignorada_promocao' | 'sem_cobranca' | 'erro' };

const PROMO = /\b(oferta|promo[cç][aã]o|promo[cç][oõ]es|desconto|cashback|cupom|ganhe|aproveite|black friday|liquida[cç][aã]o|frete gr[aá]tis|imperd[ií]vel|limite (dispon[ií]vel|pr[eé]-aprovado)|empr[eé]stimo)\b/i;
const COBRANCA = /\b(compra|aprovad[ao]|d[eé]bito|pagamento|pix (enviado|realizado)|transfer[eê]ncia enviada|cart[aã]o|debitad[ao])\b/i;
const VALOR = /R\$\s?(\d{1,3}(?:\.\d{3})*|\d+),(\d{2})/;
const LOCAL = /\b(?:em|no|na|para|loja)\s+([A-Za-zÀ-ú0-9*&'. -]{2,40}?)(?:\s+(?:em|às|as|dia|com|hoje|\d{2}\/)|[.,;!]|$)/i;

/** Lê a notificação de um banco. Promoção é ignorada; só vira compra o que tem cobrança e valor. */
export function interpretarNotificacao(texto: string): ResultadoNotificacao {
  const t = texto.replace(/\s+/g, ' ').trim();
  if (!t) return { status: 'erro' };
  if (PROMO.test(t) && !/compra aprovad/i.test(t)) return { status: 'ignorada_promocao' };
  if (!COBRANCA.test(t)) return { status: 'sem_cobranca' };
  const v = VALOR.exec(t);
  if (!v) return { status: 'sem_cobranca' };
  const valor = Number(v[1]!.replace(/\./g, '')) * 100 + Number(v[2]);
  if (!(valor > 0)) return { status: 'erro' };
  const resto = t.slice((v.index ?? 0) + v[0].length);
  const l = LOCAL.exec(resto) ?? LOCAL.exec(t);
  return { status: 'compra', valor, estabelecimento: (l?.[1] ?? 'Compra sem nome').trim().slice(0, 80) };
}
