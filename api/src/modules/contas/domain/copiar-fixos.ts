import { proximoMes } from '../../pote/domain/pote';

export interface Conta {
  id: string;
  nome: string;
  tipo: 'fixa' | 'divida' | 'temporaria';
  variavel: boolean;
  valorPadrao: number; // centavos
  inicio: string; // "AAAA-MM"
  fim: string | null;
  apagada?: boolean;
}
export interface InstanciaConta {
  contaId: string;
  competencia: string;
  valor: number;
  estimada: boolean;
  status: 'aberta' | 'paga' | 'falta_valor';
}

export function mesAnterior(competencia: string): string {
  const [a, m] = competencia.split('-').map(Number) as [number, number];
  return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, '0')}`;
}

/**
 * Parte "contas" do botão "Gerar próximo mês": cria, no mês de destino, uma instância para cada conta
 * do mês anterior que ainda vale e ainda não existe no destino.
 * Tudo nasce "aberta" e pronto pra editar. Conta variável (luz) nasce "falta valor",
 * com o valor do mês anterior como estimativa. Pode rodar de novo sem duplicar.
 */
export function copiarFixos(
  destino: string,
  contas: Conta[],
  instancias: InstanciaConta[],
): InstanciaConta[] {
  const anterior = mesAnterior(destino);
  const jaTem = new Set(instancias.filter((i) => i.competencia === destino).map((i) => i.contaId));
  const porConta = new Map(contas.map((c) => [c.id, c]));
  const novas: InstanciaConta[] = [];
  for (const i of instancias) {
    if (i.competencia !== anterior || jaTem.has(i.contaId)) continue;
    const c = porConta.get(i.contaId);
    if (!c || c.apagada) continue;
    if (c.inicio > destino || (c.fim !== null && c.fim < destino)) continue;
    const valor = i.valor > 0 ? i.valor : c.valorPadrao;
    novas.push({
      contaId: c.id,
      competencia: destino,
      valor,
      estimada: c.variavel || i.estimada,
      status: c.variavel ? 'falta_valor' : 'aberta',
    });
  }
  return novas;
}

export { proximoMes };
