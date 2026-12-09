import type { Pessoa, SaidaPote } from '../../pote/domain/pote';

export type Quem = 'casa' | Pessoa;
export type Veredito = 'cabe_folgado' | 'apertado' | 'nao_cabe';

export interface Disponivel {
  /** Livre da casa e saldo de cada pessoa, em centavos, já com tudo descontado. */
  livre: number;
  saldos: { eu: number; ela: number };
  /** true quando o mês ainda não tem salário e os números vêm da estimativa. */
  estimado: boolean;
}

/**
 * Quanto sobra no mês. Mês sem salário lançado usa o mesmo cálculo da tela Início:
 * salários do mês anterior − contas da casa − comprometido − gastos da casa do mês anterior,
 * dividido ao meio, menos o que é pessoal de cada um.
 */
export function disponivelDoMes(pote: SaidaPote, anterior: SaidaPote | null): Disponivel {
  const base = anterior?.entradas ?? 0;
  if (pote.estado === 'vazio' && anterior && base > 0) {
    const livre = base - pote.contas - pote.comprometido.total - anterior.gastosCasa;
    const ela = Math.floor(livre / 2);
    const eu = livre - ela;
    // Sem salário o saldo real é 0: o que ele guarda já é só o que sai de cada um.
    return { livre, saldos: { eu: eu + pote.saldosPessoais.eu, ela: ela + pote.saldosPessoais.ela }, estimado: true };
  }
  return { livre: pote.livreReal, saldos: { ...pote.saldosPessoais }, estimado: false };
}

export function simularCompra(d: Disponivel, quem: Quem, valor: number) {
  const disponivel = quem === 'casa' ? d.livre : d.saldos[quem];
  const restante = disponivel - valor;
  let veredito: Veredito;
  if (disponivel <= 0 || restante < 0) veredito = 'nao_cabe';
  else if (restante * 100 < disponivel * 25) veredito = 'apertado'; // sobraria menos de 25%
  else veredito = 'cabe_folgado';
  return { disponivel, valor, restante, veredito, estimado: d.estimado };
}
