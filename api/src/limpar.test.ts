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

describe('dívida que cai no mês', () => {
  it('aparece em Contas e sai do saldo pessoal de quem paga, não do Livre da casa', async () => {
    const { pedir, entrar } = await criarApp();
    const { accessToken: t } = await entrar();
    await pedir('POST', '/people', t, { nome: 'Sid', tipo: 'eu' });
    await pedir('POST', '/people', t, { nome: 'Ana', tipo: 'ela' });
    const mae = (await pedir('POST', '/people', t, { nome: 'Mae', tipo: 'terceiro' })).json();
    await pedir('POST', '/incomes', t, { pessoa: 'eu', tipo: 'salario', valor: 200000, competencia: '2026-12', recebidoEm: '2026-12-05' });
    await pedir('POST', '/incomes', t, { pessoa: 'ela', tipo: 'salario', valor: 200000, competencia: '2026-12', recebidoEm: '2026-12-05' });
    const antes = (await pedir('GET', '/months/2026-12/pote', t)).json().pote;
    const d = await pedir('POST', '/debts', t, { pessoaId: mae.id, forma: 'pix', total: 37300, descricao: 'Empréstimo', dono: 'eu', origem: '2026-11', vence: '2026-12' });
    expect(d.statusCode).toBe(201);
    const depois = (await pedir('GET', '/months/2026-12/pote', t)).json().pote;
    expect(depois.livreReal).toBe(antes.livreReal);
    expect(depois.saldosPessoais.eu).toBe(antes.saldosPessoais.eu - 37300);
    expect(depois.saldosPessoais.ela).toBe(antes.saldosPessoais.ela);
    const mes = (await pedir('GET', '/months/2026-12/bills', t)).json();
    expect(mes.dividas).toHaveLength(1);
    expect(mes.dividas[0]).toMatchObject({ pessoa: 'Mae', origem: '2026-11', vence: '2026-12', total: 37300, dono: 'eu' });
    expect((await pedir('GET', '/months/2027-01/bills', t)).json().dividas).toHaveLength(0);
  }, 60000);

  it('dívida antiga ganha mês e dono por PATCH e passa a contar', async () => {
    const { pedir, entrar } = await criarApp();
    const { accessToken: tk } = await entrar();
    await pedir('POST', '/people', tk, { nome: 'Sid', tipo: 'eu' });
    await pedir('POST', '/people', tk, { nome: 'Ana', tipo: 'ela' });
    const pai = (await pedir('POST', '/people', tk, { nome: 'Pai', tipo: 'terceiro' })).json();
    await pedir('POST', '/incomes', tk, { pessoa: 'eu', tipo: 'salario', valor: 200000, competencia: '2026-12', recebidoEm: '2026-12-05' });
    const d = (await pedir('POST', '/debts', tk, { pessoaId: pai.id, forma: 'pix', total: 10000 })).json();
    const antes = (await pedir('GET', '/months/2026-12/pote', tk)).json().pote.saldosPessoais.eu;
    expect((await pedir('PATCH', `/debts/${d.id}`, tk, { origem: '2026-11', vence: '2026-12' })).statusCode).toBe(200);
    expect((await pedir('GET', '/months/2026-12/pote', tk)).json().pote.saldosPessoais.eu).toBe(antes - 10000);
    expect((await pedir('GET', '/months/2026-12/bills', tk)).json().dividas).toHaveLength(1);
    await pedir('PATCH', `/debts/${d.id}`, tk, { vence: null });
    expect((await pedir('GET', '/months/2026-12/pote', tk)).json().pote.saldosPessoais.eu).toBe(antes);
  }, 60000);

  it('editar dívida paga, reabrir e apagar sem duplicar', async () => {
    const { pedir, entrar } = await criarApp();
    const { accessToken: tk } = await entrar();
    await pedir('POST', '/people', tk, { nome: 'Sid', tipo: 'eu' });
    await pedir('POST', '/people', tk, { nome: 'Ana', tipo: 'ela' });
    const pai = (await pedir('POST', '/people', tk, { nome: 'Pai', tipo: 'terceiro' })).json();
    const d = (await pedir('POST', '/debts', tk, { pessoaId: pai.id, forma: 'pix', total: 10000, vence: '2026-12' })).json();
    await pedir('POST', `/debts/${d.id}/payments`, tk, { valor: 10000, data: '2026-12-05' });
    const lista = async () => (await pedir('GET', '/debts', tk)).json();
    expect((await lista())[0].saldo).toBe(0);
    expect((await pedir('PATCH', `/debts/${d.id}`, tk, { total: 5000 })).statusCode).toBe(409);
    expect((await pedir('PATCH', `/debts/${d.id}`, tk, { total: 12000, descricao: 'Pai' })).statusCode).toBe(200);
    expect((await lista())[0]).toMatchObject({ total: 12000, saldo: 2000, descricao: 'Pai' });
    expect((await pedir('POST', `/debts/${d.id}/reopen`, tk)).statusCode).toBe(200);
    expect((await lista())[0]).toMatchObject({ total: 12000, saldo: 12000 });
    expect(await lista()).toHaveLength(1);
    expect((await pedir('DELETE', `/debts/${d.id}`, tk)).statusCode).toBe(204);
    expect(await lista()).toHaveLength(0);
    expect((await pedir('GET', '/months/2026-12/bills', tk)).json().dividas).toHaveLength(0);
  }, 60000);

  it('conta pessoal sai só do saldo de quem é, não do salário conjunto', async () => {
    const { pedir, entrar } = await criarApp();
    const { accessToken: tk } = await entrar();
    await pedir('POST', '/people', tk, { nome: 'Sid', tipo: 'eu' });
    await pedir('POST', '/people', tk, { nome: 'Ana', tipo: 'ela' });
    await pedir('POST', '/incomes', tk, { pessoa: 'eu', tipo: 'salario', valor: 300000, competencia: '2026-12', recebidoEm: '2026-12-05' });
    await pedir('POST', '/incomes', tk, { pessoa: 'ela', tipo: 'salario', valor: 300000, competencia: '2026-12', recebidoEm: '2026-12-05' });
    await pedir('POST', '/bills', tk, { nome: 'Luz', valorPadrao: 20000, tipo: 'fixa', variavel: false, diaVenc: 10, dono: 'casa', inicio: '2026-12' });
    const cel = (await pedir('POST', '/bills', tk, { nome: 'celular Sid', valorPadrao: 18000, tipo: 'fixa', variavel: false, diaVenc: 10, dono: 'casa', inicio: '2026-12' })).json();
    const antes = (await pedir('GET', '/months/2026-12/pote', tk)).json().pote;
    expect(antes.contas).toBe(38000);
    expect((await pedir('PATCH', `/bills/${cel.id}`, tk, { dono: 'eu' })).statusCode).toBe(200);
    const depois = (await pedir('GET', '/months/2026-12/pote', tk)).json().pote;
    expect(depois.contas).toBe(20000);
    expect(depois.livreReal).toBe(antes.livreReal + 18000);
    expect(depois.contasPessoais).toEqual({ eu: 18000, ela: 0 });
    expect(depois.saldosPessoais.eu).toBe(depois.saldos.eu - 18000);
    expect(depois.saldosPessoais.ela).toBe(depois.saldos.ela);
  }, 60000);
});

describe('parcelado pessoal', () => {
  it('PATCH /installments/:id muda o dono e tira do Livre da casa', async () => {
    const { pedir, entrar } = await criarApp();
    const { accessToken: t } = await entrar();
    await pedir('POST', '/people', t, { nome: 'Sid', tipo: 'eu' });
    await pedir('POST', '/people', t, { nome: 'Ana', tipo: 'ela' });
    const c = await pedir('POST', '/installments', t, { descricao: 'Viagem', valorAvista: 100000, nParcelas: 2, valorParcela: 50000, primeiraCompetencia: '2026-12' });
    expect(c.statusCode).toBe(201);
    const id = c.json().id;
    const antes = (await pedir('GET', '/months/2026-12/pote', t)).json().pote;
    expect((await pedir('PATCH', `/installments/${id}`, t, { dono: 'eu' })).statusCode).toBe(200);
    const depois = (await pedir('GET', '/months/2026-12/pote', t)).json().pote;
    expect(antes.contas - depois.contas).toBe(50000);
    expect(depois.contasPessoais.eu).toBe(50000);
    expect((await pedir('GET', `/installments/${id}`, t)).json().dono).toBe('eu');
  }, 60000);
});

describe('parcelado já em andamento', () => {
  it('começa na 2 de 4 e o próximo mês traz a 3 de 4', async () => {
    const { pedir, entrar } = await criarApp();
    const { accessToken: t } = await entrar();
    await pedir('POST', '/people', t, { nome: 'Sid', tipo: 'eu' });
    await pedir('POST', '/people', t, { nome: 'Ana', tipo: 'ela' });
    const c = await pedir('POST', '/installments', t, { descricao: 'Sofá', valorAvista: 40000, nParcelas: 4, valorParcela: 10000, primeiraCompetencia: '2026-12', parcelaAtual: 2 });
    expect(c.statusCode).toBe(201);
    const crono = c.json().cronograma;
    expect(crono.map((x: any) => x.rotulo)).toEqual(['2/4', '3/4', '4/4']);
    expect(crono[0].competencia).toBe('2026-12');
    expect((await pedir('POST', '/installments', t, { descricao: 'X', valorAvista: 100, nParcelas: 2, valorParcela: 50, primeiraCompetencia: '2026-12', parcelaAtual: 3 })).statusCode).toBe(400);
  }, 60000);
});
