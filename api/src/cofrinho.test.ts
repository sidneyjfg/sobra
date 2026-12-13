import { describe, it, expect } from 'vitest';
import { criarApp } from './test/helper';
import { mesesEntre, planoCofrinho } from './modules/metas/domain/cofrinho';

describe('plano do cofrinho', () => {
  it('conta o mês atual e o do prazo', () => {
    expect(mesesEntre('2026-12', '2027-06')).toBe(6);
    // dez/26 até jun/27 = 7 meses para guardar
    expect(planoCofrinho(700000, 0, 0, '2027-06', '2026-12')).toEqual({ mesesRestantes: 7, mensal: 100000, faltaNoMes: 100000, atrasada: false });
  });
  it('arredonda para cima para nunca ficar devendo', () => {
    expect(planoCofrinho(100000, 0, 0, '2027-02', '2026-12')!.mensal).toBe(33334);
  });
  it('depósito do mês abate a parcela do mês sem mudar o valor mensal', () => {
    const p = planoCofrinho(700000, 40000, 40000, '2027-06', '2026-12')!;
    expect(p.mensal).toBe(Math.ceil((660000 + 40000) / 7));
    expect(p.faltaNoMes).toBe(p.mensal - 40000);
  });
  it('mês do prazo: guarda tudo que falta; prazo vencido marca atrasada; meta batida zera', () => {
    expect(planoCofrinho(50000, 10000, 0, '2026-12', '2026-12')).toMatchObject({ mesesRestantes: 1, mensal: 40000 });
    expect(planoCofrinho(50000, 10000, 0, '2026-10', '2026-12')).toMatchObject({ atrasada: true, mensal: 40000 });
    expect(planoCofrinho(50000, 50000, 0, '2027-06', '2026-12')).toEqual({ mesesRestantes: 0, mensal: 0, faltaNoMes: 0, atrasada: false });
  });
  it('sem prazo não tem plano', () => expect(planoCofrinho(1, 0, 0, null, '2026-12')).toBeNull());
});

describe('metas com prazo (API)', () => {
  it('cria com prazo, calcula o mensal e o que falta no mês, e permite tirar o prazo', async () => {
    const { pedir, entrar } = await criarApp();
    const { accessToken: t } = await entrar();
    const mes = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date()).slice(0, 7);
    const [a, m] = mes.split('-').map(Number) as [number, number];
    const mais = (k: number) => { const x = a * 12 + (m - 1) + k; return `${Math.floor(x / 12)}-${String((x % 12) + 1).padStart(2, '0')}`; };
    const g = (await pedir('POST', '/goals', t, { nome: 'Viagem', alvo: 600000, prazo: mais(5) })).json(); // 6 meses contando o atual
    let lista = (await pedir('GET', '/goals', t)).json();
    expect(lista[0]).toMatchObject({ nome: 'Viagem', prazo: mais(5), mesesRestantes: 6, mensal: 100000, faltaNoMes: 100000, atrasada: false });
    await pedir('POST', `/goals/${g.id}/deposits`, t, { valor: 40000, data: `${mes}-10` });
    lista = (await pedir('GET', '/goals', t)).json();
    expect(lista[0]).toMatchObject({ guardado: 40000, mensal: 100000, faltaNoMes: 60000 });
    await pedir('PATCH', `/goals/${g.id}`, t, { prazo: null });
    lista = (await pedir('GET', '/goals', t)).json();
    expect(lista[0].prazo).toBeNull();
    expect(lista[0].mensal).toBeUndefined();
    expect((await pedir('POST', '/goals', t, { nome: 'Sem prazo', alvo: 1000 })).statusCode).toBe(201);
    expect((await pedir('POST', '/goals', t, { nome: 'Ruim', alvo: 1000, prazo: '2026-13' })).statusCode).toBe(400);
  }, 60000);
});
