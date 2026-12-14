export type Titular = 'eu' | 'ela' | 'outro';

export interface CartaoMes {
  id: string;
  nome: string;
  titular: Titular;
  /** Quando o titular é "outro": de quem é o cartão (ex.: "Mãe dela"). */
  quem: string | null;
  limite: number | null;
  /** O que pesa neste mês no cartão (compras com vencimento no mês + dívidas que caem nele). */
  fatura: number;
  /** Quanto do limite está tomado: compras de agora em diante + dívidas ainda não pagas. */
  usado: number;
  /** Limite menos o usado. Negativo quando passou do limite. Null sem limite. */
  disponivel: number | null;
  /** Percentual do limite usado (0 a 100+). Null sem limite. */
  usoPct: number | null;
  /** Parte deste cartão no total das faturas do mês, em %. */
  participacaoPct: number;
}

/** Calcula disponível, uso do limite e participação de cada cartão. */
export function resumirCartoes(base: Array<Omit<CartaoMes, 'disponivel' | 'usoPct' | 'participacaoPct'>>): CartaoMes[] {
  const totalFaturas = base.reduce((s, c) => s + c.fatura, 0);
  return base.map((c) => ({
    ...c,
    disponivel: c.limite === null ? null : c.limite - c.usado,
    usoPct: c.limite === null ? null : Math.round((c.usado / c.limite) * 100),
    participacaoPct: totalFaturas === 0 ? 0 : Math.round((c.fatura / totalFaturas) * 100),
  }));
}
