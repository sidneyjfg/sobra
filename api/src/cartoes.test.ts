import { describe, it, expect } from 'vitest';
import { criarApp } from './test/helper';
import { resumirCartoes } from './modules/cartoes/domain/cartoes';

describe('resumo dos cartões (puro)', () => {
  it('calcula disponível, uso do limite e participação', () => {
    const r = resumirCartoes([
      { id: 'a', nome: 'A', titular: 'eu', quem: null, limite: 100000, fatura: 30000, usado: 80000 },
      { id: 'b', nome: 'B', titular: 'outro', quem: 'Mãe dela', limite: null, fatura: 10000, usado: 5000 },
    ]);
    expect(r[0]).toMatchObject({ disponivel: 20000, usoPct: 80, participacaoPct: 75 });
    expect(r[1]).toMatchObject({ disponivel: null, usoPct: null, participacaoPct: 25 });
    expect(resumirCartoes([{ id: 'a', nome: 'A', titular: 'eu', quem: null, limite: 1000, fatura: 0, usado: 1500 }])[0]).toMatchObject({ disponivel: -500, usoPct: 150, participacaoPct: 0 });
  });
});

describe('cartões (API)', () => {
  it('cadastra, liga compras e dívidas e mostra fatura, limite e participação', async () => {
    const { pedir, entrar } = await criarApp();
    const { accessToken: t } = await entrar();
    const mae = (await pedir('POST', '/people', t, { nome: 'Mae', tipo: 'terceiro' })).json();
    const nu = (await pedir('POST', '/cards', t, { nome: 'Nubank dela', titular: 'ela', limite: 500000 })).json();
    const pai = (await pedir('POST', '/cards', t, { nome: 'Cartão da mãe', titular: 'outro', quem: 'Mãe dela' })).json();
    expect((await pedir('POST', '/cards', t, { nome: 'nubank dela' })).statusCode).toBe(409);
    expect((await pedir('POST', '/transactions', t, { valor: 1000, estabelecimento: 'X', data: '2026-12-01', cardId: '00000000-0000-4000-8000-000000000000' })).statusCode).toBe(400);

    const mes = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date()).slice(0, 7);
    await pedir('POST', '/transactions', t, { valor: 30000, estabelecimento: 'Mercado', data: `${mes}-02`, vencimento: `${mes}-10`, cardId: nu.id });
    await pedir('POST', '/transactions', t, { valor: 20000, estabelecimento: 'Sem cartão definido', data: `${mes}-03`, vencimento: `${mes}-10` });
    await pedir('POST', '/debts', t, { pessoaId: mae.id, forma: 'cartao', total: 10000, origem: mes, vence: mes, cardId: pai.id, descricao: 'Remédio' });

    const r = (await pedir('GET', `/months/${mes}/cards`, t)).json();
    const por = Object.fromEntries(r.cartoes.map((c: any) => [c.nome, c]));
    expect(por['Nubank dela']).toMatchObject({ titular: 'ela', fatura: 30000, usado: 30000, disponivel: 470000, usoPct: 6, participacaoPct: 75 });
    expect(por['Cartão da mãe']).toMatchObject({ titular: 'outro', quem: 'Mãe dela', fatura: 10000, usado: 10000, disponivel: null, participacaoPct: 25 });
    expect(r.totalFaturas).toBe(40000);
    expect(r.semCartaoDefinido).toBe(20000);

    // mudar a compra de cartão e tirar o cartão
    const lista = (await pedir('GET', `/months/${mes}/transactions`, t)).json();
    const sem = lista.find((x: any) => x.estabelecimento === 'Sem cartão definido');
    expect((await pedir('PATCH', `/transactions/${sem.id}`, t, { cardId: pai.id })).statusCode).toBe(200);
    expect((await pedir('GET', `/months/${mes}/cards`, t)).json().semCartaoDefinido).toBe(0);
    await pedir('PATCH', `/transactions/${sem.id}`, t, { cardId: null });
    expect((await pedir('GET', `/months/${mes}/cards`, t)).json().semCartaoDefinido).toBe(20000);

    // editar limite e apagar
    await pedir('PATCH', `/cards/${pai.id}`, t, { limite: 200000 });
    expect((await pedir('GET', '/cards', t)).json().find((c: any) => c.id === pai.id).limite).toBe(200000);
    expect((await pedir('DELETE', `/cards/${nu.id}`, t)).statusCode).toBe(204);
    expect((await pedir('GET', '/cards', t)).json()).toHaveLength(1);
  }, 60000);
});
