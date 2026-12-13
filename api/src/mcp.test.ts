import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { buildApp } from './app';
import type { Db } from './shared/db';
import { criarCofre } from './shared/cripto';
import { disponivelDoMes, simularCompra } from './modules/mcp/domain/simular';
import { projetarMes, compararCategorias, variacaoPct } from './modules/mcp/domain/relatorios';

const TOKEN = 'a'.repeat(40);
const envolver = (p: any): Db => ({
  query: async (sql, params) => ({ rows: (await p.query(sql, params as any[])).rows as any[] }),
  tx: async (fn) => p.transaction((t: any) => fn(envolver(t))),
});
async function montar(mcpToken?: string) {
  const pg = new PGlite();
  await pg.exec(readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  const db = envolver(pg);
  const app = await buildApp({ db, jwtSecret: 'x'.repeat(40), emailsPermitidos: [], cofre: criarCofre(Buffer.alloc(32, 9).toString('base64')), verificarGoogle: async () => { throw new Error('x'); }, mcpToken });
  const rpc = (method: string, params?: unknown, id: number | undefined = 1, token = TOKEN) =>
    app.inject({ method: 'POST', url: `/mcp/${token}`, payload: { jsonrpc: '2.0', id, method, params } });
  return { app, db, rpc };
}

describe('MCP', () => {
  it('sem MCP_TOKEN a rota não existe', async () => {
    const { app } = await montar();
    expect((await app.inject({ method: 'POST', url: `/mcp/${TOKEN}`, payload: {} })).statusCode).toBe(404);
  });
  it('segredo errado dá 404', async () => {
    const { rpc } = await montar(TOKEN);
    expect((await rpc('tools/list', undefined, 1, 'b'.repeat(40))).statusCode).toBe(404);
  });
  it('initialize e tools/list', async () => {
    const { rpc } = await montar(TOKEN);
    const i = (await rpc('initialize', { protocolVersion: '2025-03-26' })).json();
    expect(i.result.serverInfo.name).toBe('sobra');
    const l = (await rpc('tools/list')).json();
    expect(l.result.tools.map((t: any) => t.name)).toEqual(['sobra_saldo', 'sobra_simular_compra', 'sobra_resumo_mes', 'sobra_gastos_por_categoria', 'sobra_comparar_meses', 'sobra_projecao_mes', 'sobra_cofrinhos', 'sobra_lancar_gastos']);
  });
  it('lançar: prévia não grava, confirmar grava e o saldo pessoal cai', async () => {
    const { rpc, db } = await montar(TOKEN);
    const chamar = async (name: string, args: unknown) => JSON.parse((await rpc('tools/call', { name, arguments: args })).json().result.content[0].text);
    const itens = [{ valor_reais: 25.5, descricao: 'Padaria', dono: 'eu', data: '2026-12-03' }, { valor_reais: 100, descricao: 'Mercado', data: '2026-12-04' }];
    const previa = await chamar('sobra_lancar_gastos', { itens });
    expect(previa.gravado).toBe(false);
    expect((await db.query('select count(*)::int as n from transactions')).rows[0]!.n).toBe(0);
    const feito = await chamar('sobra_lancar_gastos', { itens, confirmar: true });
    expect(feito.gravado).toBe(true);
    const linhas = (await db.query<any>('select valor, dono, competencia, status from transactions order by valor')).rows;
    expect(linhas.map((l) => [Number(l.valor), l.dono, l.competencia, l.status])).toEqual([[2550, 'eu', '2026-12', 'confirmada'], [10000, 'casa', '2026-12', 'confirmada']]);
    const dup = await chamar('sobra_lancar_gastos', { itens: [itens[0]] });
    expect(dup.itens[0].atencao).toMatch(/já lançado/);
  });
  it('cartão com vencimento pesa no mês do vencimento', async () => {
    const { rpc, db } = await montar(TOKEN);
    await rpc('tools/call', { name: 'sobra_lancar_gastos', arguments: { confirmar: true, itens: [{ valor_reais: 400, descricao: 'nubank', data: '2026-12-06', vencimento: '2027-01-10' }] } });
    expect((await db.query<any>('select competencia from transactions')).rows[0]!.competencia).toBe('2027-01');
  });
  it('valor inválido volta como erro da ferramenta, não derruba', async () => {
    const { rpc } = await montar(TOKEN);
    const r = (await rpc('tools/call', { name: 'sobra_simular_compra', arguments: { valor_reais: -5 } })).json();
    expect(r.result.isError).toBe(true);
  });
  it('saldo e simulação respondem em mês vazio', async () => {
    const { rpc } = await montar(TOKEN);
    const s = JSON.parse((await rpc('tools/call', { name: 'sobra_saldo', arguments: { mes: '2026-12' } })).json().result.content[0].text);
    expect(s.livre_da_casa).toMatch(/R\$/);
    const c = JSON.parse((await rpc('tools/call', { name: 'sobra_simular_compra', arguments: { valor_reais: 100, quem: 'eu', mes: '2026-12' } })).json().result.content[0].text);
    expect(c.veredito).toBe('nao_cabe');
  });
  it('notificação (sem id) responde 202', async () => {
    const { app } = await montar(TOKEN);
    const r = await app.inject({ method: 'POST', url: `/mcp/${TOKEN}`, payload: { jsonrpc: '2.0', method: 'notifications/initialized' } });
    expect(r.statusCode).toBe(202);
  });
});

describe('relatórios do MCP', () => {
  async function com(rpc: any, db: Db) {
    const chamar = async (name: string, args: unknown = {}) => JSON.parse((await rpc('tools/call', { name, arguments: args })).json().result.content[0].text);
    const cat = (await db.query<any>(`insert into categories (nome, limite_mensal) values ('Mercado', 10000) returning id`)).rows[0].id;
    const ins = (v: number, nome: string, dono: string, data: string, comp: string, c: string | null) =>
      db.query(`insert into transactions (valor, estabelecimento, dono, data, competencia, origem, status, dedup_hash, category_id) values ($1,$2,$3,$4,$5,'manual','confirmada',$6,$7)`, [v, nome, dono, data, comp, nome + data, c]);
    await ins(15000, 'Mercado A', 'casa', '2026-11-05', '2026-11', cat);
    await ins(20000, 'Mercado B', 'casa', '2026-12-05', '2026-12', cat);
    await ins(3000, 'Cinema', 'eu', '2026-12-06', '2026-12', null);
    return chamar;
  }
  it('resumo, categorias e comparação', async () => {
    const { rpc, db } = await montar(TOKEN);
    const chamar = await com(rpc, db);
    const r = await chamar('sobra_resumo_mes', { mes: '2026-12' });
    expect(r.gastos_do_mes.casa).toMatch(/200,00/);
    expect(r.gastos_do_mes.seus).toMatch(/30,00/);
    expect(r.maiores_gastos[0].descricao).toBe('Mercado B');
    expect(r.categorias_acima_do_limite[0].categoria).toBe('Mercado');
    const c = await chamar('sobra_gastos_por_categoria', { mes: '2026-12' });
    expect(c.categorias[0]).toMatchObject({ categoria: 'Mercado', variacao_pct: 33, usou_do_limite_pct: 200 });
    expect(c.categorias.map((x: any) => x.categoria)).toContain('Sem categoria');
    const m = await chamar('sobra_comparar_meses', { mes: '2026-12', contra: '2026-11' });
    expect(m.linhas.gastos_casa.variacao_pct).toBe(33);
  });
  it('projeção e cofrinhos respondem', async () => {
    const { rpc, db } = await montar(TOKEN);
    const chamar = await com(rpc, db);
    const p = await chamar('sobra_projecao_mes');
    expect(['baixa', 'media', 'alta']).toContain(p.confianca);
    await db.query(`insert into goals (nome, alvo, prazo) values ('Viagem', 600000, '2099-12')`);
    const g = await chamar('sobra_cofrinhos');
    expect(g.cofrinhos[0]).toMatchObject({ nome: 'Viagem', prazo: '2099-12' });
    expect(g.cofrinhos[0].guardar_por_mes).toMatch(/R\$/);
  });
});

describe('relatorios (funções puras)', () => {
  it('projeção mantém o ritmo e avisa a confiança', () => {
    const p = projetarMes(100000, { eu: 50000, ela: 40000 }, { casa: 30000, eu: 3000, ela: 0 }, 10, 30);
    expect(p.ritmoDiario).toEqual({ casa: 3000, eu: 300, ela: 0 });
    expect(p.diasRestantes).toBe(20);
    expect(p.livreNoFim).toBe(100000 - 60000);
    expect(p.saldosNoFim).toEqual({ eu: 50000 - 6000, ela: 40000 });
    expect(p.confianca).toBe('media');
    expect(projetarMes(0, { eu: 0, ela: 0 }, { casa: 0, eu: 0, ela: 0 }, 3, 30).confianca).toBe('baixa');
  });
  it('categorias: ordena pelo maior gasto e calcula variação', () => {
    const l = compararCategorias(new Map([['A', { v: 100, limite: null }], ['B', { v: 300, limite: 200 }]]), new Map([['A', 50], ['C', 10]]));
    expect(l.map((x) => x.categoria)).toEqual(['B', 'A', 'C']);
    expect(variacaoPct(100, 50)).toBe(100);
    expect(variacaoPct(10, 0)).toBeNull();
  });
});

describe('simular', () => {
  const pote: any = { estado: 'normal', entradas: 1000000, contas: 0, comprometido: { total: 0 }, gastosCasa: 0, livreReal: 200000, saldosPessoais: { eu: 100000, ela: 50000 } };
  it('cabe, apertado e não cabe', () => {
    const d = disponivelDoMes(pote, null);
    expect(simularCompra(d, 'eu', 30000).veredito).toBe('cabe_folgado');
    expect(simularCompra(d, 'eu', 80000).veredito).toBe('apertado');
    expect(simularCompra(d, 'eu', 120000).veredito).toBe('nao_cabe');
    expect(simularCompra(d, 'casa', 200000).restante).toBe(0);
  });
  it('mês sem salário usa a estimativa e desconta o pessoal', () => {
    const vazio: any = { estado: 'vazio', entradas: 0, contas: 100000, comprometido: { total: 20000 }, gastosCasa: 0, livreReal: 0, saldosPessoais: { eu: -10000, ela: -5000 } };
    const ant: any = { entradas: 600000, gastosCasa: 50000 };
    const d = disponivelDoMes(vazio, ant);
    expect(d.estimado).toBe(true);
    expect(d.livre).toBe(430000);
    expect(d.saldos).toEqual({ eu: 215000 - 10000, ela: 215000 - 5000 });
  });
});
