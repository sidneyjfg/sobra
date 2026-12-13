export type PorDono = { casa: number; eu: number; ela: number };

export interface Projecao {
  diasPassados: number;
  diasNoMes: number;
  diasRestantes: number;
  ritmoDiario: PorDono;
  gastoProvavelAteOFim: PorDono;
  livreNoFim: number;
  saldosNoFim: { eu: number; ela: number };
  confianca: 'baixa' | 'media' | 'alta';
}

/**
 * Projeta o fim do mês mantendo o ritmo de gastos do dia a dia já visto.
 * Só vale para o mês em andamento; poucos dias de dados dão confiança baixa.
 */
export function projetarMes(livre: number, saldos: { eu: number; ela: number }, gastosDoDia: PorDono, diasPassados: number, diasNoMes: number): Projecao {
  const dias = Math.max(1, Math.min(diasPassados, diasNoMes));
  const restantes = Math.max(0, diasNoMes - dias);
  const ritmo = (v: number) => Math.round(v / dias);
  const rd: PorDono = { casa: ritmo(gastosDoDia.casa), eu: ritmo(gastosDoDia.eu), ela: ritmo(gastosDoDia.ela) };
  const g: PorDono = { casa: rd.casa * restantes, eu: rd.eu * restantes, ela: rd.ela * restantes };
  return {
    diasPassados: dias, diasNoMes, diasRestantes: restantes, ritmoDiario: rd, gastoProvavelAteOFim: g,
    livreNoFim: livre - g.casa,
    saldosNoFim: { eu: saldos.eu - g.eu, ela: saldos.ela - g.ela },
    confianca: dias < 7 ? 'baixa' : dias < 15 ? 'media' : 'alta',
  };
}

export interface LinhaCategoria { categoria: string; atual: number; anterior: number; limite: number | null }

/** Junta o mês atual e o anterior por categoria, com variação e uso do limite. */
export function compararCategorias(atual: Map<string, { v: number; limite: number | null }>, anterior: Map<string, number>): LinhaCategoria[] {
  const nomes = new Set([...atual.keys(), ...anterior.keys()]);
  return [...nomes].map((nome) => ({
    categoria: nome, atual: atual.get(nome)?.v ?? 0, anterior: anterior.get(nome) ?? 0, limite: atual.get(nome)?.limite ?? null,
  })).sort((a, b) => b.atual - a.atual);
}

export const variacaoPct = (atual: number, anterior: number): number | null => (anterior === 0 ? null : Math.round(((atual - anterior) / anterior) * 100));
