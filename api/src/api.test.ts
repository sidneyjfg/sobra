import { describe, expect, it } from 'vitest';
import { criarApp } from './test/helper';

describe('fluxo completo da API', () => {
  it('pessoas, entradas, contas, parcelado com juros, Pote, gerar próximo mês e apagar', async () => {
    const { pedir, entrar } = await criarApp();
    const { accessToken: t } = await entrar();
    const ok = async (m: string, u: string, b?: unknown, code = 200) => {
      const r = await pedir(m, u, t, b);
      expect(r.statusCode, `${m} ${u}: ${r.body}`).toBe(code);
      return r.statusCode === 204 ? null : r.json();
    };

    await ok('POST', '/people', { nome: 'Sidney', tipo: 'eu' }, 201);
    await ok('POST', '/people', { nome: 'Ana', tipo: 'ela' }, 201);
    expect((await pedir('POST', '/people', t, { nome: 'Outro', tipo: 'eu' })).statusCode).toBe(409);

    await ok('POST', '/incomes', { pessoa: 'eu', tipo: 'salario', valor: 400000, competencia: '2026-12', recebidoEm: '2026-12-05' }, 201);
    const ent = await ok('POST', '/incomes', { pessoa: 'ela', tipo: 'salario', valor: 300000, competencia: '2026-12', recebidoEm: '2026-12-05' }, 201);

    await ok('POST', '/bills', { nome: 'Aluguel', valorPadrao: 150000, tipo: 'fixa', diaVenc: 5, inicio: '2026-12' }, 201);
    const luz = await ok('POST', '/bills', { nome: 'Luz', valorPadrao: 20000, tipo: 'fixa', variavel: true, diaVenc: 10, inicio: '2026-12' }, 201);

    // geladeira: 2.600 à vista, 10x de 340 = 3.400 → juros 800 (+30,8%)
    const g = await ok('POST', '/installments', { descricao: 'Geladeira', valorAvista: 260000, nParcelas: 10, valorParcela: 34000, primeiraCompetencia: '2026-12' }, 201);
    expect(g).toMatchObject({ totalPago: 340000, avista: 260000, juros: 80000, percentual: 30.8, temJuros: true, terminaEm: '2027-09' });
    expect(g.cronograma).toHaveLength(10);

    let pote = (await ok('GET', '/months/2026-12/pote')).pote;
    expect(pote.entradas).toBe(700000);
    expect(pote.contas).toBe(150000 + 20000 + 34000);
    expect(pote.sobra).toBe(496000);

    await ok('POST', '/transactions', { valor: 10000, estabelecimento: 'Mercado', data: '2026-12-03' }, 201);
    pote = (await ok('GET', '/months/2026-12/pote')).pote;
    expect(pote.gastosCasa).toBe(10000);
    expect(pote.livreReal).toBe(486000);
    expect(pote.saldos.eu + pote.saldos.ela).toBe(486000);

    // luz: informa o valor do mês e paga
    const mes = await ok('GET', '/months/2026-12/bills');
    expect(mes.parcelas[0]).toMatchObject({ descricao: 'Geladeira', rotulo: '1/10' });
    const instLuz = mes.contas.find((c: any) => c.nome === 'Luz');
    expect(instLuz.status).toBe('falta_valor');
    expect((await ok('PATCH', `/bill-instances/${instLuz.id}`, { valor: 23000 })).status).toBe('aberta');
    expect((await ok('PATCH', `/bill-instances/${instLuz.id}`, { status: 'paga' })).status).toBe('paga');

    // gerar janeiro
    const jan = await ok('POST', '/months/2026-12/generate-next');
    expect(jan.destino).toBe('2027-01');
    expect(jan.contasCriadas).toHaveLength(2);
    expect(jan.parcelasDoMes[0]).toMatchObject({ descricao: 'Geladeira', rotulo: '2/10' });
    const jan2 = await ok('POST', '/months/2026-12/generate-next');
    expect(jan2.contasCriadas).toHaveLength(0);
    expect(jan2.jaExistia).toBe(true);
    const mesJan = await ok('GET', '/months/2027-01/bills');
    expect(mesJan.contas).toHaveLength(2);
    expect(mesJan.contas.find((c: any) => c.nome === 'Luz')).toMatchObject({ status: 'falta_valor', estimada: true });
    expect(mesJan.contas.find((c: any) => c.nome === 'Aluguel')).toMatchObject({ status: 'aberta' });

    // resumo dos parcelados
    const lista = await ok('GET', '/installments');
    expect(lista.resumo).toMatchObject({ porMes: 34000, faltaPagar: 340000, jurosTotal: 80000 });

    // apagar tudo
    await ok('DELETE', `/incomes/${ent.id}`, undefined, 204);
    await ok('DELETE', `/bills/${luz.id}`, undefined, 204);
    await ok('DELETE', `/installments/${g.id}`, undefined, 204);
    expect((await pedir('DELETE', `/installments/${g.id}`, t)).statusCode).toBe(404);
    pote = (await ok('GET', '/months/2026-12/pote')).pote;
    expect(pote.entradas).toBe(400000);
    expect(pote.contas).toBe(150000);
  });

  it('compra de cartão pesa no mês do vencimento e aviso de duplicada', async () => {
    const { pedir, entrar } = await criarApp();
    const { accessToken: t } = await entrar();
    const a = await pedir('POST', '/transactions', t, { valor: 60000, estabelecimento: 'Loja', data: '2026-12-10', vencimento: '2027-01-08' });
    expect(a.json().competencia).toBe('2027-01');
    const b = await pedir('POST', '/transactions', t, { valor: 60000, estabelecimento: 'loja', data: '2026-12-10', vencimento: '2027-01-08' });
    expect(b.json().possivelDuplicada).toBe(true);
    const id = '8f0e2a7e-7a52-4c9e-9d57-2f2f5c5b0a11';
    const c1 = await pedir('POST', '/transactions', t, { valor: 500, estabelecimento: 'Pão', data: '2026-12-11', clientId: id });
    const c2 = await pedir('POST', '/transactions', t, { valor: 500, estabelecimento: 'Pão', data: '2026-12-11', clientId: id });
    expect(c2.json().id).toBe(c1.json().id); // sincronizar duas vezes não duplica
  });
});
