import { describe, expect, it } from 'vitest';
import { criarApp } from './test/helper';

describe('marcar como paga e reabrir', () => {
  it('não mexe no Pote, volta o status e limpa a data de pagamento', async () => {
    const { pedir, entrar } = await criarApp();
    const { accessToken: t } = await entrar();
    const ok = async (m: string, u: string, b?: unknown, code = 200) => {
      const r = await pedir(m, u, t, b);
      expect(r.statusCode, `${m} ${u}: ${r.body}`).toBe(code);
      return r.statusCode === 204 ? null : r.json();
    };
    await ok('POST', '/people', { nome: 'Sid', tipo: 'eu' }, 201);
    await ok('POST', '/people', { nome: 'Ana', tipo: 'ela' }, 201);
    await ok('POST', '/incomes', { pessoa: 'eu', tipo: 'salario', valor: 400000, competencia: '2026-12', recebidoEm: '2026-12-05' }, 201);
    await ok('POST', '/bills', { nome: 'Luz', valorPadrao: 20000, tipo: 'fixa', variavel: false, diaVenc: 10, dono: 'casa', inicio: '2026-12' }, 201);
    const mes = await ok('GET', '/months/2026-12/bills');
    const luz = mes.contas.find((c: any) => c.nome === 'Luz');
    const antes = (await ok('GET', '/months/2026-12/pote')).pote;
    expect((await ok('PATCH', `/bill-instances/${luz.id}`, { status: 'paga' })).status).toBe('paga');
    const paga = (await ok('GET', '/months/2026-12/bills')).contas.find((c: any) => c.nome === 'Luz');
    expect(paga.status).toBe('paga');
    expect(paga.pagoEm).toBeTruthy();
    expect((await ok('GET', '/months/2026-12/pote')).pote.livreReal).toBe(antes.livreReal);
    expect((await ok('PATCH', `/bill-instances/${luz.id}`, { status: 'aberta' })).status).toBe('aberta');
    const volta = (await ok('GET', '/months/2026-12/bills')).contas.find((c: any) => c.nome === 'Luz');
    expect(volta.status).toBe('aberta');
    expect(volta.pagoEm).toBeNull();
    expect((await ok('GET', '/months/2026-12/pote')).pote.livreReal).toBe(antes.livreReal);
    // conta sem valor: pagar e reabrir não pode virar "aberta" com valor zero
    await ok('POST', '/bills', { nome: 'Empréstimo', valorPadrao: 0, tipo: 'fixa', variavel: true, diaVenc: 12, dono: 'casa', inicio: '2026-12' }, 201);
    const emp = (await ok('GET', '/months/2026-12/bills')).contas.find((c: any) => c.nome === 'Empréstimo');
    expect(emp.status).toBe('falta_valor');
    await ok('PATCH', `/bill-instances/${emp.id}`, { status: 'paga' });
    await ok('PATCH', `/bill-instances/${emp.id}`, { status: 'aberta' });
    const emp2 = (await ok('GET', '/months/2026-12/bills')).contas.find((c: any) => c.nome === 'Empréstimo');
    expect(emp2.status).toBe('falta_valor');
  }, 60000);
});
