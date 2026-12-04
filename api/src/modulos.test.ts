import { describe, expect, it } from 'vitest';
import { criarApp } from './test/helper';
import { rodarLembretes } from './modules/avisos/domain/lembretes';
import type { Push } from './infra/push';

async function preparar() {
  const c = await criarApp();
  const { accessToken: t } = await c.entrar();
  const ok = async (m: string, u: string, b?: unknown, code = 200) => {
    const r = await c.pedir(m, u, t, b);
    expect(r.statusCode, `${m} ${u}: ${r.body}`).toBe(code);
    return r.statusCode === 204 ? null : r.json();
  };
  return { ...c, t, ok };
}

describe('metas, vales, dívidas e categorias', () => {
  it('meta: depósito soma, repetido não soma, apagar devolve, e sai do saldo de "eu" no Pote', async () => {
    const { ok } = await preparar();
    await ok('POST', '/people', { nome: 'Sid', tipo: 'eu' }, 201);
    await ok('POST', '/people', { nome: 'Ana', tipo: 'ela' }, 201);
    await ok('POST', '/incomes', { pessoa: 'eu', tipo: 'salario', valor: 100000, competencia: '2026-12', recebidoEm: '2026-12-05' }, 201);
    const g = await ok('POST', '/goals', { nome: 'Viagem', alvo: 500000 }, 201);
    const id = '8f0e2a7e-7a52-4c9e-9d57-2f2f5c5b0a11';
    const d1 = await ok('POST', `/goals/${g.id}/deposits`, { valor: 20000, data: '2026-12-10', clientId: id }, 201);
    const d2 = await ok('POST', `/goals/${g.id}/deposits`, { valor: 20000, data: '2026-12-10', clientId: id }, 201);
    expect(d2.repetido).toBe(true);
    expect((await ok('GET', '/goals'))[0]).toMatchObject({ guardado: 20000, falta: 480000 });
    const p = (await ok('GET', '/months/2026-12/pote')).pote;
    expect(p.saldosPessoais.eu).toBe(p.saldos.eu - 20000);
    await ok('DELETE', `/goal-deposits/${d1.id}`, undefined, 204);
    expect((await ok('GET', '/goals'))[0].guardado).toBe(0);
  });

  it('vale: saldo sobe e desce e não fica negativo', async () => {
    const { ok, pedir, t } = await preparar();
    const v = await ok('POST', '/vouchers', { nome: 'Caju' }, 201);
    await ok('POST', `/vouchers/${v.id}/moves`, { tipo: 'caiu', valor: 80000, data: '2026-12-05' }, 201);
    const u = await ok('POST', `/vouchers/${v.id}/moves`, { tipo: 'usei', valor: 30000, onde: 'Mercado', data: '2026-12-06' }, 201);
    expect((await ok('GET', '/vouchers'))[0].saldo).toBe(50000);
    expect((await pedir('POST', `/vouchers/${v.id}/moves`, t, { tipo: 'usei', valor: 60000, data: '2026-12-07' })).statusCode).toBe(409);
    await ok('DELETE', `/voucher-moves/${u.id}`, undefined, 204);
    expect((await ok('GET', '/vouchers'))[0].saldo).toBe(80000);
  });

  it('dívida: pagamento abate, não passa do saldo, apagar devolve', async () => {
    const { ok, pedir, t } = await preparar();
    const p = await ok('POST', '/people', { nome: 'Mãe', tipo: 'terceiro' }, 201);
    const d = await ok('POST', '/debts', { pessoaId: p.id, forma: 'pix', total: 100000, descricao: 'Empréstimo' }, 201);
    const pg = await ok('POST', `/debts/${d.id}/payments`, { valor: 30000, data: '2026-12-10' }, 201);
    expect((await ok('GET', '/debts'))[0]).toMatchObject({ saldo: 70000, total: 100000, pessoa: 'Mãe' });
    expect((await pedir('POST', `/debts/${d.id}/payments`, t, { valor: 80000, data: '2026-12-11' })).statusCode).toBe(409);
    await ok('DELETE', `/debt-payments/${pg.id}`, undefined, 204);
    expect((await ok('GET', '/debts'))[0].saldo).toBe(100000);
  });

  it('categoria: limite com nível 80%/100% e vínculo com a compra', async () => {
    const { ok, pedir, t } = await preparar();
    const c = await ok('POST', '/categories', { nome: 'Mercado', limiteMensal: 100000 }, 201);
    expect((await pedir('POST', '/categories', t, { nome: 'mercado' })).statusCode).toBe(409);
    await ok('POST', '/transactions', { valor: 85000, estabelecimento: 'Super', data: '2026-12-02', categoriaId: c.id }, 201);
    expect((await ok('GET', '/months/2026-12/categories'))[0]).toMatchObject({ gasto: 85000, nivel: 'aviso_80' });
    expect((await pedir('POST', '/transactions', t, { valor: 100, estabelecimento: 'x', data: '2026-12-02', categoriaId: '8f0e2a7e-7a52-4c9e-9d57-2f2f5c5b0a99' })).statusCode).toBe(400);
    await ok('DELETE', `/categories/${c.id}`, undefined, 204);
  });

  it('fechar o mês leva o déficit para o seguinte', async () => {
    const { ok } = await preparar();
    await ok('POST', '/people', { nome: 'Sid', tipo: 'eu' }, 201);
    await ok('POST', '/incomes', { pessoa: 'eu', tipo: 'salario', valor: 100000, competencia: '2026-12', recebidoEm: '2026-12-05' }, 201);
    await ok('POST', '/transactions', { valor: 130000, estabelecimento: 'Reforma', data: '2026-12-09' }, 201);
    const f = await ok('POST', '/months/2026-12/close');
    expect(f.deficitLevado).toBe(30000);
    await ok('POST', '/incomes', { pessoa: 'eu', tipo: 'salario', valor: 200000, competencia: '2027-01', recebidoEm: '2027-01-05' }, 201);
    const jan = (await ok('GET', '/months/2027-01/pote')).pote;
    expect(jan.comprometido.deficit).toBe(30000);
    expect(jan.livreReal).toBe(170000);
    await ok('DELETE', '/months/2026-12/close', undefined, 204);
  });
});

describe('avisos e notificações', () => {
  it('lembrete: manda uma vez por dia até informar; informar cria a entrada e para', async () => {
    const { ok, db } = await preparar();
    const eu = await ok('POST', '/people', { nome: 'Sid', tipo: 'eu' }, 201);
    await ok('POST', '/devices', { fcmToken: 'x'.repeat(40) }, 204);
    await ok('POST', '/schedules', { alvo: 'income', refId: eu.id, rotulo: 'Salário', diaDoMes: 5, horaAviso: '08:00' }, 201);
    const enviados: string[] = [];
    const push: Push = { enviar: async (_t, titulo, corpo) => { enviados.push(corpo); return { invalidos: [] }; } };
    const hora = (iso: string) => new Date(iso);
    expect(await rodarLembretes(db, push, hora('2026-12-04T12:00:00Z'))).toBe(0); // dia 4: cedo
    expect(await rodarLembretes(db, push, hora('2026-12-05T09:00:00Z'))).toBe(0); // 06h em SP: cedo
    expect(await rodarLembretes(db, push, hora('2026-12-05T11:30:00Z'))).toBe(1); // 08h30 em SP
    expect(await rodarLembretes(db, push, hora('2026-12-05T15:00:00Z'))).toBe(0); // já avisou hoje
    expect(await rodarLembretes(db, push, hora('2026-12-06T11:30:00Z'))).toBe(1); // repete no dia seguinte
    expect(enviados[0]).toContain('Salário');
    const oc = (await ok('GET', '/months/2026-12/schedule-occurrences'))[0];
    await ok('POST', `/schedule-occurrences/${oc.id}/informar`, { valor: 450000 }, 204);
    expect((await ok('GET', '/months/2026-12/incomes'))[0]).toMatchObject({ valor: 450000, pessoa: 'eu' });
    expect(await rodarLembretes(db, push, hora('2026-12-07T11:30:00Z'))).toBe(0); // informado: parou
  });

  it('notificação: compra vira pendente, promoção é ignorada, texto fica cifrado e repetir não duplica', async () => {
    const { ok, db } = await preparar();
    const id = '8f0e2a7e-7a52-4c9e-9d57-2f2f5c5b0a22';
    const a = await ok('POST', '/notifications/capture', { app: 'Nubank', texto: 'Compra aprovada R$ 42,50 em PADARIA CENTRAL.', recebidoEm: '2026-12-03T14:00:00Z', clientId: id }, 201);
    expect(a.status).toBe('compra');
    const b = await ok('POST', '/notifications/capture', { app: 'Nubank', texto: 'Compra aprovada R$ 42,50 em PADARIA CENTRAL.', recebidoEm: '2026-12-03T14:00:00Z', clientId: id }, 201);
    expect(b.repetida).toBe(true);
    const promo = await ok('POST', '/notifications/capture', { app: 'iFood', texto: 'Cupom de desconto! Ganhe R$ 20,00 hoje', recebidoEm: '2026-12-03T15:00:00Z' }, 201);
    expect(promo.status).toBe('ignorada_promocao');
    const txs = await ok('GET', '/months/2026-12/transactions');
    expect(txs).toHaveLength(1);
    expect(txs[0]).toMatchObject({ valor: 4250, status: 'a_classificar', estabelecimento: 'PADARIA CENTRAL', origem: 'notificacao' });
    const bruto = (await db.query<{ texto_bruto: string }>(`select texto_bruto from notification_captures where client_id = $1`, [id])).rows[0]!.texto_bruto;
    expect(bruto).not.toContain('PADARIA');
    const lista = await ok('GET', '/notifications/captures');
    expect(lista.find((c: any) => c.id === a.id).texto).toContain('PADARIA CENTRAL');
    // pendente aparece no Pote como "se as pendentes estiverem certas"
    await ok('POST', '/people', { nome: 'Sid', tipo: 'eu' }, 201);
    expect((await ok('GET', '/months/2026-12/pote')).pote.pendentesTotal).toBe(4250);
  });
});
