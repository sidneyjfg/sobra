import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { competenciaDaAba, lerMes } from './planilha';

function abaSintetica() {
  const ws = new ExcelJS.Workbook().addWorksheet('DEZEMBRO 26');
  ws.getCell('B6').value = 'Entrada '; ws.getCell('C6').value = 6000;
  ws.getCell('B7').value = 'Saida'; ws.getCell('C7').value = 1300;
  ws.getCell('C8').value = 4700; // sobra: deve ser ignorada
  ws.getCell('J4').value = 'Entrada ';
  ws.getCell('J5').value = 'salario a'; ws.getCell('M5').value = 2500;
  ws.getCell('J6').value = 'salario b'; ws.getCell('M6').value = 3500;
  ws.getCell('J7').value = 'extra';
  ws.getCell('L8').value = 'Total '; ws.getCell('M8').value = 6000;
  ws.getCell('B13').value = 'Gastos Fixos';
  ws.getCell('B15').value = 'Casa'; ws.getCell('E15').value = 1000; ws.getCell('F15').value = 'Moradia'; ws.getCell('G15').value = 'Pago ';
  ws.getCell('B16').value = 'Luz'; ws.getCell('F16').value = 'Moradia'; ws.getCell('G16').value = 'Não Pago ';
  ws.getCell('E17').value = 300; ws.getCell('G17').value = 'Pago ';
  ws.getCell('B29').value = 'Total';
  ws.getCell('J13').value = 'GASTOS MÃE';
  ws.getCell('J15').value = 'TABLET'; ws.getCell('K15').value = 230;
  ws.getCell('J16').value = 'DENTISTA'; ws.getCell('K16').value = 325; ws.getCell('L16').value = 250;
  ws.getCell('J21').value = 'TOTAL';
  ws.getCell('J23').value = 'GASTOS MÃE/PAI SID';
  ws.getCell('J25').value = 'ACADEMIA'; ws.getCell('K25').value = 70;
  ws.getCell('J31').value = 'TOTAL';
  ws.getCell('Q35').value = 'PARCELAMENTO'; ws.getCell('U35').value = 108.37; // cartão: ignorado
  return ws;
}

describe('leitor da planilha', () => {
  const p = lerMes(abaSintetica())!;
  it('descobre a competência pelo nome da aba', () => {
    expect(competenciaDaAba('DEZEMBRO 26')).toBe('2026-12');
    expect(competenciaDaAba('JANEIRO 2027')).toBe('2027-01');
    expect(competenciaDaAba('Página7')).toBeNull();
  });
  it('lê entrada e saída e ignora a sobra', () => {
    expect(p.balanco).toEqual({ entrada: 600000, saida: 130000 });
  });
  it('lê entradas e pula o "extra" vazio', () => {
    expect(p.entradas.map((e) => e.descricao)).toEqual(['salario a', 'salario b']);
  });
  it('lê os fixos: sem valor vira "falta valor"; sem descrição é avisado', () => {
    expect(p.fixos).toHaveLength(3);
    expect(p.fixos[1]).toMatchObject({ descricao: 'Luz', valor: null, status: 'aberta' });
    expect(p.fixos[2]).toMatchObject({ descricao: 'Sem descrição', valor: 30000, status: 'paga' });
    expect(p.avisos.some((a) => a.includes('sem descrição'))).toBe(true);
  });
  it('lê gastos da mãe (ela) e do pai/mãe do Sid (eu)', () => {
    expect(p.gastosEla).toEqual([
      { descricao: 'TABLET', aPagar: 23000, aReceber: 0 },
      { descricao: 'DENTISTA', aPagar: 32500, aReceber: 25000 },
    ]);
    expect(p.gastosEu).toEqual([{ descricao: 'ACADEMIA', aPagar: 7000, aReceber: 0 }]);
  });
  it('calcula o abatendo (a pagar − a receber) de cada bloco', () => {
    expect(p.abatendo).toEqual({ ela: 23000 + 32500 - 25000, eu: 7000 });
  });
  it('liga as linhas MOMMY e MAE SID aos blocos e avisa se divergirem', () => {
    const ws = abaSintetica();
    ws.getCell('B18').value = 'MOMMY'; ws.getCell('E18').value = 1000;
    const q = lerMes(ws)!;
    expect(q.fixos.find((f) => f.descricao === 'MOMMY')?.derivadoDe).toBe('ela');
    const m = q.fixos.find((f) => f.descricao === 'MOMMY')!;
    expect(m.valor).toBe(30500); // usa o abatendo do bloco
    expect(m.valorPlanilha).toBe(100000);
    expect(q.avisos.some((a) => a.includes('MOMMY') && a.includes('usei'))).toBe(true);
  });
  it('mês de previsão não importa as entradas, mas lê os fixos', () => {
    const q = lerMes(abaSintetica(), { previsao: true })!;
    expect(q.entradas).toEqual([]);
    expect(q.previsao).toBe(true);
    expect(q.fixos.length).toBe(3);
  });
  it('não lê cartões', () => {
    expect(JSON.stringify(p)).not.toContain('PARCELAMENTO');
  });
});
