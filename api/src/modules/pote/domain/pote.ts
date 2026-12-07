/**
 * Motor do Pote do Sobra.
 * Função pura: recebe os dados já filtrados do mês e devolve tudo que o Início mostra.
 * Todos os valores são inteiros em centavos. Competência no formato "AAAA-MM".
 */

export type Pessoa = 'eu' | 'ela';
export type Dono = 'casa' | Pessoa;
export type Divisao = 'meio' | 'proporcional';

export interface Entrada {
  pessoa: Pessoa;
  valor: number;
}

/** Instância de conta do mês (fixa, dívida, temporária ou parcela). */
export interface ContaMes {
  valor: number;
  /** true quando o valor ainda não foi informado e estamos usando o valor padrão. */
  estimada?: boolean;
  /** De quem é a conta. 'casa' (padrão) sai do salário conjunto; 'eu'/'ela' saem só do saldo pessoal. */
  dono?: Dono;
}

export interface Transacao {
  valor: number;
  dono: Dono;
  status: 'confirmada' | 'a_classificar';
  /** Dia da compra, "AAAA-MM-DD". */
  data: string;
  /** Mês em que a compra pesa no Pote: o mês do vencimento (cartão) ou o mês da compra. */
  competencia: string;
}

export interface EntradaPote {
  competencia: string;
  entradas: Entrada[];
  contas: ContaMes[];
  transacoes: Transacao[];
  /** Depósitos em metas no mês. Saem sempre do saldo de "eu". */
  metasEu: number;
  /** Déficit que o mês anterior deixou para este mês. */
  deficitAnterior: number;
  /** Dívidas pessoais que caem neste mês: saem do saldo de quem paga (não do Livre da casa). */
  dividasDoMes?: { eu: number; ela: number };
  divisao: Divisao;
}

export type EstadoPote = 'vazio' | 'normal' | 'no_vermelho';

export interface SaidaPote {
  estado: EstadoPote;
  entradas: number;
  contas: number;
  contasEstimadas: boolean;
  sobra: number;
  gastosCasa: number;
  comprometido: { deficit: number; cartoes: number; total: number };
  livreReal: number;
  pendentesTotal: number;
  livreSePendentesCorretos: number;
  /** Quanto falta pra fechar o mês quando o Livre é negativo. */
  falta: number;
  /** Metade (ou proporção) do Livre, antes de metas e gastos pessoais. */
  saldos: { eu: number; ela: number };
  /** Saldo depois de metas e gastos pessoais. Pode ficar negativo. */
  saldosPessoais: { eu: number; ela: number };
  dividasDoMes: { eu: number; ela: number };
  contasPessoais: { eu: number; ela: number };
  deficitParaProximo: number;
  /** Déficit que vai para o próximo mês mais as compras de cartão que vencem nele. */
  comprometidoProximo: number;
}

const soma = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const mesDe = (data: string) => data.slice(0, 7);

export function proximoMes(competencia: string): string {
  const [a, m] = competencia.split('-').map(Number) as [number, number];
  return m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, '0')}`;
}

function dividir(livre: number, entradas: Entrada[], modo: Divisao): { eu: number; ela: number } {
  if (livre <= 0) return { eu: 0, ela: 0 };
  if (modo === 'proporcional') {
    const total = soma(entradas.map((e) => e.valor));
    const ela = Math.floor((livre * soma(entradas.filter((e) => e.pessoa === 'ela').map((e) => e.valor))) / total);
    return { eu: livre - ela, ela };
  }
  const ela = Math.floor(livre / 2);
  return { eu: livre - ela, ela }; // centavo que sobra fica com "eu"
}

export function calcularPote(i: EntradaPote): SaidaPote {
  const M = i.competencia;
  const N = proximoMes(M);
  const entradas = soma(i.entradas.map((e) => e.valor));
  const doDono = (d: Dono) => i.contas.filter((c) => (c.dono ?? 'casa') === d);
  const contasPessoais = { eu: soma(doDono('eu').map((c) => c.valor)), ela: soma(doDono('ela').map((c) => c.valor)) };
  const contas = soma(doDono('casa').map((c) => c.valor));
  const contasEstimadas = doDono('casa').some((c) => c.estimada);
  const sobra = entradas - contas;

  const doMes = i.transacoes.filter((t) => t.competencia === M);
  const conf = (t: Transacao) => t.status === 'confirmada';

  const gastosCasa = soma(doMes.filter((t) => conf(t) && t.dono === 'casa' && mesDe(t.data) === M).map((t) => t.valor));
  const cartoes = soma(doMes.filter((t) => conf(t) && t.dono === 'casa' && mesDe(t.data) < M).map((t) => t.valor));
  const gastosPessoais = (p: Pessoa) => soma(doMes.filter((t) => conf(t) && t.dono === p).map((t) => t.valor));
  const pendentesTotal = soma(doMes.filter((t) => t.status === 'a_classificar' && t.dono === 'casa').map((t) => t.valor));

  const comprometido = { deficit: i.deficitAnterior, cartoes, total: i.deficitAnterior + cartoes };

  const vazio = entradas === 0;
  const livreBruto = sobra - gastosCasa - comprometido.total;
  const livreReal = vazio ? 0 : livreBruto;
  const estado: EstadoPote = vazio ? 'vazio' : livreBruto < 0 ? 'no_vermelho' : 'normal';
  const falta = estado === 'no_vermelho' ? -livreBruto : 0;

  const saldos = dividir(livreReal, i.entradas, i.divisao);
  const saldosPessoais = {
    eu: saldos.eu - i.metasEu - gastosPessoais('eu') - (i.dividasDoMes?.eu ?? 0) - contasPessoais.eu,
    ela: saldos.ela - gastosPessoais('ela') - (i.dividasDoMes?.ela ?? 0) - contasPessoais.ela,
  };

  const cartoesProximo = soma(
    i.transacoes.filter((t) => conf(t) && t.dono === 'casa' && t.competencia === N && mesDe(t.data) <= M).map((t) => t.valor),
  );

  return {
    estado,
    entradas,
    contas,
    contasEstimadas,
    sobra,
    gastosCasa,
    comprometido,
    livreReal,
    pendentesTotal,
    livreSePendentesCorretos: livreReal - pendentesTotal,
    falta,
    saldos,
    saldosPessoais,
    dividasDoMes: i.dividasDoMes ?? { eu: 0, ela: 0 },
    contasPessoais,
    deficitParaProximo: falta,
    comprometidoProximo: falta + cartoesProximo,
  };
}

export type NivelLimite = 'ok' | 'aviso_80' | 'estourou_100';

/** Nível do limite de uma categoria. Sem limite, sempre "ok". */
export function nivelLimite(gasto: number, limite: number | null): NivelLimite {
  if (!limite || limite <= 0) return 'ok';
  if (gasto >= limite) return 'estourou_100';
  if (gasto * 100 >= limite * 80) return 'aviso_80';
  return 'ok';
}
