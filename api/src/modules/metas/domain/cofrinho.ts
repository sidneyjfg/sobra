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
