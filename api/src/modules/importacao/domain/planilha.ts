/**
 * Leitor da planilha CONTROLE_FINANCEIRO (uma aba por mês).
 * Lê só os blocos que têm correspondência no app e ignora o resto
 * (cartões, tabela de dívidas, números soltos). Não grava nada: devolve uma prévia.
 */
import ExcelJS from 'exceljs';

export interface LinhaFixa {
  descricao: string;
  data: string | null;
  valor: number | null; // centavos; null = "falta valor"
  categoria: string;
  status: 'paga' | 'aberta';
  semDescricao?: boolean;
  /** Linha que na planilha é o "Abatendo" (M21 ou M31) de um bloco de pessoa. */
  derivadoDe?: 'ela' | 'eu';
  /** Valor que estava na célula da planilha, quando o app usa outro (o do bloco). */
  valorPlanilha?: number | null;
}
export interface LinhaPessoa {
  descricao: string;
  aPagar: number; // centavos
  aReceber: number; // centavos
}
export interface PreviaMes {
  aba: string;
  competencia: string;
  balanco: { entrada: number; saida: number };
  entradas: { descricao: string; valor: number }[];
  /** Mês de previsão: as entradas não são importadas, pra o aviso de recebimento continuar valendo. */
  previsao?: boolean;
  fixos: LinhaFixa[];
  gastosEla: LinhaPessoa[];
  gastosEu: LinhaPessoa[];
  /** A pagar menos a receber de cada bloco (o "Abatendo" da planilha). */
  abatendo: { ela: number; eu: number };
  avisos: string[];
}

const MESES: Record<string, string> = {
  JANEIRO: '01', FEVEREIRO: '02', MARCO: '03', 'MARÇO': '03', ABRIL: '04', MAIO: '05', JUNHO: '06',
  JULHO: '07', AGOSTO: '08', SETEMBRO: '09', OUTUBRO: '10', NOVEMBRO: '11', DEZEMBRO: '12',
};

/** "DEZEMBRO 26" → "2026-12"; "JANEIRO 2027" → "2027-01". */
export function competenciaDaAba(nome: string): string | null {
  const m = nome.trim().toUpperCase().match(/^([A-ZÇ]+)\s+(\d{2,4})$/);
  const mes = m && MESES[m[1]!];
  if (!m || !mes) return null;
  const ano = m[2]!.length === 2 ? `20${m[2]}` : m[2]!;
  return `${ano}-${mes}`;
}

const txt = (v: ExcelJS.CellValue): string => {
  if (v == null) return '';
  if (typeof v === 'object' && 'result' in v) return txt(v.result as ExcelJS.CellValue);
  if (typeof v === 'object' && 'richText' in v) return v.richText.map((r) => r.text).join('');
  return String(v).trim();
};
const num = (v: ExcelJS.CellValue): number | null => {
  if (typeof v === 'object' && v && 'result' in v) return num(v.result as ExcelJS.CellValue);
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
};
export const emCentavos = (reais: number) => Math.round(reais * 100);
const iso = (v: ExcelJS.CellValue): string | null =>
  v instanceof Date ? v.toISOString().slice(0, 10) : null;

/** Primeira linha cuja coluna tem exatamente esse texto (sem diferenciar caixa nem espaços). */
function achar(ws: ExcelJS.Worksheet, col: string, texto: string, de = 1): number | null {
  const alvo = texto.trim().toUpperCase();
  for (let r = de; r <= Math.min(ws.rowCount, 80); r++) {
    if (txt(ws.getCell(`${col}${r}`).value).toUpperCase() === alvo) return r;
  }
  return null;
}

function lerBlocoPessoa(ws: ExcelJS.Worksheet, titulo: string): LinhaPessoa[] {
  const t = achar(ws, 'J', titulo);
  if (!t) return [];
  const out: LinhaPessoa[] = [];
  for (let r = t + 2; r <= t + 12; r++) {
    const d = txt(ws.getCell(`J${r}`).value);
    if (d.toUpperCase() === 'TOTAL') break;
    const aPagar = num(ws.getCell(`K${r}`).value);
    const aReceber = num(ws.getCell(`L${r}`).value);
    if (!d || (aPagar == null && aReceber == null)) continue;
    out.push({ descricao: d, aPagar: emCentavos(aPagar ?? 0), aReceber: emCentavos(aReceber ?? 0) });
  }
  return out;
}

/** Linhas dos gastos fixos que são o "Abatendo" de um bloco, e não uma conta à parte. */
export const FIXOS_DERIVADOS: Record<string, 'ela' | 'eu'> = { mommy: 'ela', 'mae sid': 'eu' };

const abater = (ls: LinhaPessoa[]) => ls.reduce((a, l) => a + l.aPagar - l.aReceber, 0);

export function lerMes(ws: ExcelJS.Worksheet, opcoes: { previsao?: boolean } = {}): PreviaMes | null {
  const competencia = competenciaDaAba(ws.name);
  if (!competencia) return null;
  const avisos: string[] = [];

  // Balanço: Entrada (C6) e Saída (C7). O valor logo abaixo da saída é ignorado.
  const rE = achar(ws, 'B', 'Entrada') ?? 6;
  const rS = achar(ws, 'B', 'Saida') ?? 7;
  const balanco = {
    entrada: emCentavos(num(ws.getCell(`C${rE}`).value) ?? 0),
    saida: emCentavos(num(ws.getCell(`C${rS}`).value) ?? 0),
  };

  // Entradas: de J5 até a linha "Total" (coluna L)
  const entradas: PreviaMes['entradas'] = [];
  const fimE = achar(ws, 'L', 'Total', 5) ?? 9;
  for (let r = 5; r < fimE; r++) {
    const d = txt(ws.getCell(`J${r}`).value);
    const v = num(ws.getCell(`M${r}`).value);
    if (d && v != null && v !== 0) entradas.push({ descricao: d, valor: emCentavos(v) });
  }

  // Gastos fixos: do cabeçalho até "Total" (coluna B)
  const fixos: LinhaFixa[] = [];
  const g = achar(ws, 'B', 'Gastos Fixos');
  if (g) {
    const fim = achar(ws, 'B', 'Total', g + 2) ?? g + 17;
    for (let r = g + 2; r < fim; r++) {
      const d = txt(ws.getCell(`B${r}`).value);
      const v = num(ws.getCell(`E${r}`).value);
      const st = txt(ws.getCell(`G${r}`).value).toLowerCase();
      if (!d && v == null) continue; // linha vazia
      if (!d) avisos.push(`linha ${r}: valor ${v} sem descrição (entra como "Sem descrição")`);
      fixos.push({
        descricao: d || 'Sem descrição',
        data: iso(ws.getCell(`C${r}`).value),
        valor: v == null || v === 0 ? null : emCentavos(v),
        categoria: txt(ws.getCell(`F${r}`).value) || 'Sem categoria',
        status: st.startsWith('pago') ? 'paga' : 'aberta',
        semDescricao: !d || undefined,
        derivadoDe: FIXOS_DERIVADOS[d.toLowerCase()],
      });
    }
  }

  const gastosEla = lerBlocoPessoa(ws, 'GASTOS MÃE');
  const gastosEu = lerBlocoPessoa(ws, 'GASTOS MÃE/PAI SID');
  const prev: PreviaMes = {
    aba: ws.name, competencia, balanco, entradas, fixos,
    gastosEla, gastosEu,
    abatendo: { ela: abater(gastosEla), eu: abater(gastosEu) },
    avisos,
  };

  // Conferências com os totais da própria planilha
  if (opcoes.previsao) {
    prev.previsao = true;
    avisos.push(`mês de previsão: ${entradas.length} entrada(s) da planilha não foram importadas`);
    entradas.length = 0;
  }
  const somaE = entradas.reduce((a, e) => a + e.valor, 0);
  if (!opcoes.previsao && Math.abs(somaE - balanco.entrada) > 1) avisos.push(`entradas somam ${somaE / 100}, balanço diz ${balanco.entrada / 100}`);
  const somaF = fixos.reduce((a, f) => a + ((f.valorPlanilha !== undefined ? f.valorPlanilha : f.valor) ?? 0), 0);
  if (Math.abs(somaF - balanco.saida) > 1) avisos.push(`fixos somam ${somaF / 100}, balanço diz ${balanco.saida / 100}`);
  // O valor de MOMMY / MAE SID vale o do bloco (abatendo); a diferença com a célula é avisada.
  for (const f of fixos) {
    if (!f.derivadoDe) continue;
    f.valorPlanilha = f.valor;
    const esperado = prev.abatendo[f.derivadoDe];
    if (f.valor != null && Math.abs(f.valor - esperado) > 1)
      avisos.push(`"${f.descricao}": planilha tem ${f.valor / 100}, usei ${esperado / 100} do bloco (diferença de ${(f.valor - esperado) / 100})`);
    f.valor = esperado > 0 ? esperado : f.valor;
  }
  for (const f of fixos) if (f.valor == null) avisos.push(`"${f.descricao}" sem valor: fica como "falta valor"`);
  return prev;
}

export async function lerPlanilha(caminho: string, abas: string[], previsao: string[] = []): Promise<PreviaMes[]> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(caminho);
  const alvo = abas.map((a) => a.toUpperCase());
  return wb.worksheets
    .filter((ws) => alvo.length === 0 || alvo.includes(ws.name.trim().toUpperCase()))
    .map((ws) => lerMes(ws, { previsao: previsao.map((a) => a.toUpperCase()).includes(ws.name.trim().toUpperCase()) }))
    .filter((p): p is PreviaMes => p !== null);
}
