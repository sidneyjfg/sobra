/** Meses entre duas competências (AAAA-MM): 0 se forem o mesmo mês, negativo se `ate` já passou. */
export function mesesEntre(de: string, ate: string): number {
  const [a, b] = de.split('-').map(Number) as [number, number];
  const [c, d] = ate.split('-').map(Number) as [number, number];
  return (c - a) * 12 + (d - b);
}

export interface PlanoCofrinho {
  /** Meses para guardar, contando o mês atual e o do prazo. */
  mesesRestantes: number;
  /** Quanto guardar por mês (centavos) para chegar ao alvo no prazo. */
  mensal: number;
  /** Quanto ainda falta guardar neste mês para cumprir a parcela do mês. */
  faltaNoMes: number;
  /** O prazo já passou e a meta não foi batida. */
  atrasada: boolean;
}

/**
 * Plano do cofrinho. A parcela do mês é calculada sobre o que faltava no começo do mês
 * (falta + o que já guardou neste mês), para não mudar a cada depósito.
 */
export function planoCofrinho(alvo: number, guardado: number, guardadoNoMes: number, prazo: string | null, mesAtual: string): PlanoCofrinho | null {
  if (!prazo) return null;
  const falta = Math.max(0, alvo - guardado);
  if (falta === 0) return { mesesRestantes: 0, mensal: 0, faltaNoMes: 0, atrasada: false };
  const meses = mesesEntre(mesAtual, prazo) + 1;
  if (meses < 1) return { mesesRestantes: 0, mensal: falta, faltaNoMes: falta, atrasada: true };
  const mensal = Math.ceil((falta + guardadoNoMes) / meses);
  return { mesesRestantes: meses, mensal, faltaNoMes: Math.max(0, mensal - guardadoNoMes), atrasada: false };
}

export const somarMeses = (mes: string, k: number): string => {
  const [a, m] = mes.split('-').map(Number) as [number, number];
  const x = a * 12 + (m - 1) + k;
  return `${Math.floor(x / 12)}-${String((x % 12) + 1).padStart(2, '0')}`;
};

export interface SimulacaoMeta {
  meses: number;
  /** Último mês de depósito (inclusive). */
  terminaEm: string;
  mensal: number;
  /** O que sobra de falta se guardar o `mensal` arredondado: sempre 0 ou menos. */
  modo: 'por_prazo' | 'por_valor_mensal';
}

/**
 * Duas perguntas do cofrinho:
 * - "quero juntar X até o mês Y": quanto guardar por mês;
 * - "consigo guardar Z por mês": em quantos meses chego lá.
 * Conta o mês atual como o primeiro mês de depósito.
 */
export function simularMeta(falta: number, mesAtual: string, opcoes: { ate?: string; porMes?: number }): SimulacaoMeta | null {
  if (falta <= 0) return { meses: 0, terminaEm: mesAtual, mensal: 0, modo: opcoes.ate ? 'por_prazo' : 'por_valor_mensal' };
  if (opcoes.ate) {
    const meses = mesesEntre(mesAtual, opcoes.ate) + 1;
    if (meses < 1) return null;
    return { meses, terminaEm: opcoes.ate, mensal: Math.ceil(falta / meses), modo: 'por_prazo' };
  }
  if (opcoes.porMes && opcoes.porMes > 0) {
    const meses = Math.ceil(falta / opcoes.porMes);
    return { meses, terminaEm: somarMeses(mesAtual, meses - 1), mensal: opcoes.porMes, modo: 'por_valor_mensal' };
  }
  return null;
}
