import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { criarApp } from './test/helper';

async function planilhaBase64() {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('DEZEMBRO 26');
  ws.getCell('B6').value = 'Entrada '; ws.getCell('C6').value = 6000;
  ws.getCell('B7').value = 'Saida'; ws.getCell('C7').value = 1300;
  ws.getCell('J4').value = 'Entrada ';
  ws.getCell('J5').value = 'salario a'; ws.getCell('M5').value = 2500;
  ws.getCell('J6').value = 'salario b'; ws.getCell('M6').value = 3500;
  ws.getCell('L8').value = 'Total '; ws.getCell('M8').value = 6000;
  ws.getCell('B13').value = 'Gastos Fixos';
  ws.getCell('B15').value = 'Casa'; ws.getCell('E15').value = 1000; ws.getCell('F15').value = 'Moradia'; ws.getCell('G15').value = 'Pago ';
  ws.getCell('B16').value = 'Luz'; ws.getCell('F16').value = 'Moradia'; ws.getCell('G16').value = 'Não Pago ';
  ws.getCell('B29').value = 'Total';
  return Buffer.from(await wb.xlsx.writeBuffer()).toString('base64');
}

describe('importação da planilha', () => {
  it('prévia não grava; confirmar grava, respeita desmarcados e repetir não duplica', async () => {
    const { pedir, entrar } = await criarApp();
    const { accessToken: t } = await entrar();
    const arquivoBase64 = await planilhaBase64();
    await pedir('POST', '/people', t, { nome: 'Sid', tipo: 'eu' });
    await pedir('POST', '/people', t, { nome: 'Ana', tipo: 'ela' });

    const prev = await pedir('POST', '/imports/preview', t, { arquivoBase64 });
    expect(prev.statusCode, prev.body).toBe(200);
    const mes = prev.json().meses[0];
    expect(mes.competencia).toBe('2026-12');
    expect(mes.fixos.map((f: any) => f.descricao)).toEqual(['Casa', 'Luz']);
    expect(mes.fixos[1].status).toBe('falta_valor');
    expect((await pedir('GET', '/months/2026-12/bills', t)).json().contas).toHaveLength(0); // prévia não grava

    // falta dizer de quem são as entradas
    const sem = await pedir('POST', '/imports/confirm', t, { arquivoBase64 });
    expect(sem.statusCode).toBe(400);
    expect(sem.json().erro).toContain('salario a');

    const corpo = { arquivoBase64, donosDasEntradas: { 'salario a': 'eu', 'salario b': 'ela' }, ignorar: [mes.fixos[1].chave] };
    const ok = await pedir('POST', '/imports/confirm', t, corpo);
    expect(ok.statusCode, ok.body).toBe(201);
    expect(ok.json()).toMatchObject({ linhasCriadas: 1, entradasCriadas: 2, ignoradas: 1 });
    const contas = (await pedir('GET', '/months/2026-12/bills', t)).json().contas;
    expect(contas).toHaveLength(1);
    expect(contas[0]).toMatchObject({ nome: 'Casa', valor: 100000, status: 'paga' });
    expect((await pedir('GET', '/months/2026-12/pote', t)).json().pote.entradas).toBe(600000);

    const de_novo = await pedir('POST', '/imports/confirm', t, corpo);
    expect(de_novo.json()).toMatchObject({ linhasCriadas: 0, linhasJaExistiam: 1, entradasCriadas: 0, entradasJaExistiam: 2 });
    expect((await pedir('GET', '/months/2026-12/pote', t)).json().pote.entradas).toBe(600000);
  });

  it('recusa arquivo que não é xlsx e exige login', async () => {
    const { pedir, entrar } = await criarApp();
    const { accessToken: t } = await entrar();
    const falso = Buffer.from('isto nao e uma planilha '.repeat(10)).toString('base64');
    expect((await pedir('POST', '/imports/preview', t, { arquivoBase64: falso })).statusCode).toBe(400);
    expect((await pedir('POST', '/imports/preview', undefined, { arquivoBase64: falso })).statusCode).toBe(401);
  });
});
