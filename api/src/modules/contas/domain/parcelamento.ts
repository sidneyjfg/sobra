import { proximoMes } from '../../pote/domain/pote';

export interface Plano {
  dono?: 'casa' | 'eu' | 'ela';
  id: string;
  descricao: string;
  /** Total que será pago (soma das parcelas, com juros). Centavos. */
  valorTotal: number;
  /** Valor da compra à vista. Se faltar, considera-se sem juros (= valorTotal). */
  valorAvista?: number;
  nParcelas: number;
  apagado?: boolean;
}
export interface Parcela {
  planoId: string;
  numero: number; // 1..nParcelas
  competencia: string;
  valor: number;
  status: 'aberta' | 'paga';
}

export interface Juros {
  avista: number;
  totalPago: number;
  /** totalPago − avista, nunca negativo. */
  juros: number;
  /** juros ÷ avista em %, com 1 casa (800 de 2600 → 30.8). */
  percentual: number;
  temJuros: boolean;
}

/** Juros de um plano: quanto se paga a mais do que o valor à vista. */
export function jurosDoPlano(plano: Pick<Plano, 'valorTotal' | 'valorAvista'>): Juros {
  const avista = plano.valorAvista ?? plano.valorTotal;
  const juros = Math.max(0, plano.valorTotal - avista);
  const percentual = avista > 0 ? Math.round((juros / avista) * 1000) / 10 : 0;
  return { avista, totalPago: plano.valorTotal, juros, percentual, temJuros: juros > 0 };
}

/**
 * Monta o plano a partir do que o banco mostra: valor à vista, número de parcelas e
 * valor da parcela. Total pago = parcelas × valor da parcela (ex.: 10x de 20 = 200;
 * à vista 100 → juros de 100).
 */
export function montarPlano(d: {
  id: string; descricao: string; valorAvista: number; nParcelas: number; valorParcela: number;
}): Plano {
  return {
    id: d.id, descricao: d.descricao, valorAvista: d.valorAvista,
    nParcelas: d.nParcelas, valorTotal: d.nParcelas * d.valorParcela,
  };
}

/** Soma uma quantidade de meses a "AAAA-MM". */
export function somarMeses(competencia: string, n: number): string {
  let c = competencia;
  for (let i = 0; i < n; i++) c = proximoMes(c);
  return c;
}

/**
 * Cria todas as parcelas de um plano. Os centavos que sobram da divisão vão
 * para as primeiras parcelas, então a soma sempre fecha com o valor total.
 */
export function criarParcelas(plano: Plano, primeiraCompetencia: string, desde = 1): Parcela[] {
  const base = Math.floor(plano.valorTotal / plano.nParcelas);
  const resto = plano.valorTotal - base * plano.nParcelas;
  // desde > 1: a compra já andou; só cria da parcela atual em diante (primeiraCompetencia é o mês dela).
  return Array.from({ length: plano.nParcelas - desde + 1 }, (_, i) => {
    const k = desde - 1 + i;
    return {
      planoId: plano.id,
      numero: k + 1,
      competencia: somarMeses(primeiraCompetencia, i),
      valor: base + (k < resto ? 1 : 0),
      status: 'aberta' as const,
    };
  });
}

export interface ResumoParcela {
  planoId: string;
  descricao: string;
  numero: number;
  total: number;
  restantes: number; // depois desta
  valor: number;
  ultima: boolean;
  /** "3/10" para mostrar na tela. */
  rotulo: string;
}

/** Parcelas que caem em um mês, já com "3/10", quantas faltam e se é a última. */
export function parcelasDoMes(competencia: string, planos: Plano[], parcelas: Parcela[]): ResumoParcela[] {
  const porPlano = new Map(planos.filter((p) => !p.apagado).map((p) => [p.id, p]));
  return parcelas
    .filter((x) => x.competencia === competencia && porPlano.has(x.planoId))
    .map((x) => {
      const p = porPlano.get(x.planoId)!;
      return {
        planoId: p.id, descricao: p.descricao, numero: x.numero, total: p.nParcelas,
        restantes: p.nParcelas - x.numero, valor: x.valor, ultima: x.numero === p.nParcelas,
        rotulo: `${x.numero}/${p.nParcelas}`,
      };
    })
    .sort((a, b) => a.descricao.localeCompare(b.descricao));
}

/**
 * Confere os planos antes de gerar o mês: devolve as parcelas que deveriam existir
 * em `destino` e não existem (plano que ainda não terminou e tem parcela no mês atual).
 * Isso protege contra parcela perdida e mantém o acompanhamento certinho.
 */
export function parcelasFaltantes(destino: string, planos: Plano[], parcelas: Parcela[]): Parcela[] {
  const faltam: Parcela[] = [];
  for (const p of planos) {
    if (p.apagado) continue;
    const doPlano = parcelas.filter((x) => x.planoId === p.id);
    if (doPlano.some((x) => x.competencia === destino)) continue;
    const ultima = doPlano.reduce<Parcela | null>((m, x) => (!m || x.numero > m.numero ? x : m), null);
    if (!ultima || ultima.numero >= p.nParcelas) continue;
    if (proximoMes(ultima.competencia) !== destino) continue;
    faltam.push({ planoId: p.id, numero: ultima.numero + 1, competencia: destino, valor: ultima.valor, status: 'aberta' });
  }
  return faltam;
}
