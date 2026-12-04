import { describe, expect, it } from 'vitest';
import { criarApp } from './test/helper';

describe('limpar tudo', () => {
  it('exige a frase e zera os lançamentos mantendo as pessoas', async () => {
    const { pedir, entrar } = await criarApp();
    const { accessToken: t } = await entrar();
    await pedir('POST', '/people', t, { nome: 'Sid', tipo: 'eu' });
    await pedir('POST', '/people', t, { nome: 'Ana', tipo: 'ela' });
    await pedir('POST', '/incomes', t, { pessoa: 'eu', tipo: 'salario', valor: 100000, competencia: '2026-12', recebidoEm: '2026-12-05' });
    await pedir('POST', '/bills', t, { nome: 'Luz', valorPadrao: 20000, tipo: 'fixa', variavel: false, diaVenc: 10, dono: 'casa', inicio: '2026-12' });
    expect((await pedir('POST', '/admin/limpar-tudo', t, { confirmacao: 'sim' })).statusCode).toBe(400);
    expect((await pedir('GET', '/months/2026-12/incomes', t)).json()).toHaveLength(1);
    expect((await pedir('POST', '/admin/limpar-tudo', t, { confirmacao: 'LIMPAR TUDO' })).statusCode).toBe(200);
    expect((await pedir('GET', '/months/2026-12/incomes', t)).json()).toHaveLength(0);
    expect((await pedir('GET', '/months/2026-12/bills', t)).json().contas).toHaveLength(0);
    expect((await pedir('GET', '/people', t)).json()).toHaveLength(2);
  }, 60000);
});
