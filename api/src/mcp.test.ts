import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { buildApp } from './app';
import type { Db } from './shared/db';
import { criarCofre } from './shared/cripto';
import { disponivelDoMes, simularCompra } from './modules/mcp/domain/simular';
import { somarMeses } from './modules/metas/domain/cofrinho';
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
    expect(l.result.tools.map((t: any) => t.name)).toEqual(['sobra_saldo', 'sobra_simular_compra', 'sobra_resumo_mes', 'sobra_gastos_por_categoria', 'sobra_comparar_meses', 'sobra_projecao_mes', 'sobra_cofrinhos', 'sobra_listar_gastos', 'sobra_composicao_livre', 'sobra_categorias', 'sobra_criar_categoria', 'sobra_simular_meta', 'sobra_criar_meta', 'sobra_cartoes', 'sobra_criar_cartao', 'sobra_editar_cartao', 'sobra_remover_gasto', 'sobra_alocar_cartao', 'sobra_lancar_gastos']);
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

describe('cartões pelo MCP', () => {
  it('cria, lança no cartão e mostra a fatura e o limite', async () => {
    const { rpc, db } = await montar(TOKEN);
    const chamar = async (name: string, args: unknown = {}) => (await rpc('tools/call', { name, arguments: args })).json().result;
    const txt = (r: any) => JSON.parse(r.content[0].text);
    expect(txt(await chamar('sobra_criar_cartao', { nome: 'Nubank dela', titular: 'ela', limite_reais: 5000 })).criado).toBe(true);
    expect(txt(await chamar('sobra_criar_cartao', { nome: 'nubank dela', limite_reais: 6000 })).criado).toBe(false);
    expect(Number((await db.query<any>(`select limite from cards`)).rows[0].limite)).toBe(600000);
    const mes = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date()).slice(0, 7);
    const ok = await chamar('sobra_lancar_gastos', { confirmar: true, itens: [{ valor_reais: 400, descricao: 'Roupa', dono: 'ela', data: `${mes}-02`, vencimento: `${mes}-10`, cartao: 'NUBANK DELA' }] });
    expect(txt(ok).gravado).toBe(true);
    const c = txt(await chamar('sobra_cartoes', { mes }));
    expect(c.cartoes[0]).toMatchObject({ nome: 'Nubank dela', de_quem: 'dela', parte_do_total_pct: 100 });
    expect(c.cartoes[0].fatura_do_mes).toMatch(/400,00/);
    expect(c.cartoes[0].limite_disponivel).toMatch(/5\.600,00/);
    expect(txt(await chamar('sobra_editar_cartao', { cartao: 'nubank dela', titular: 'outro', quem: 'Mãe dela' }))).toMatchObject({ editado: true, titular: 'outro', quem: 'Mãe dela' });
    expect((await db.query<any>(`select titular, quem from cards`)).rows[0]).toMatchObject({ titular: 'outro', quem: 'Mãe dela' });
    await chamar('sobra_editar_cartao', { cartao: 'Nubank dela', titular: 'ela' });
    expect((await db.query<any>(`select titular, quem from cards`)).rows[0]).toMatchObject({ titular: 'ela', quem: null });
    // aloca gasto existente (sem cartão) por busca
    await db.query(`insert into transactions (valor, estabelecimento, dono, data, vencimento, competencia, origem, status, dedup_hash) values (2500,'Uber viagem','eu',$1,$1,$2,'manual','confirmada','h-uber')`, [`${mes}-04`, mes]);
    const prev = txt(await chamar('sobra_alocar_cartao', { cartao: 'Nubank dela', mes, busca: 'uber' }));
    expect(prev).toMatchObject({ gravado: false, quantidade: 1 });
    expect((await db.query<any>(`select card_id from transactions where estabelecimento = 'Uber viagem'`)).rows[0].card_id).toBeNull();
    expect(txt(await chamar('sobra_alocar_cartao', { cartao: 'Nubank dela', mes, busca: 'uber', confirmar: true })).gravado).toBe(true);
    expect((await db.query<any>(`select card_id from transactions where estabelecimento = 'Uber viagem'`)).rows[0].card_id).not.toBeNull();
    expect(txt(await chamar('sobra_alocar_cartao', { cartao: 'Nubank dela', mes, busca: 'uber' })).quantidade).toBe(0);
    expect((await chamar('sobra_alocar_cartao', { cartao: 'Fantasma', mes })).isError).toBe(true);
    const ver = txt(await chamar('sobra_remover_gasto', { mes, busca: 'uber', valor_reais: 25 }));
    expect(ver).toMatchObject({ removido: false, quantidade: 1 });
    expect(txt(await chamar('sobra_remover_gasto', { mes, busca: 'uber', valor_reais: 99 })).quantidade).toBe(0);
    expect((await chamar('sobra_remover_gasto', { mes })).isError).toBe(true);
    expect(txt(await chamar('sobra_remover_gasto', { mes, busca: 'uber', confirmar: true })).removido).toBe(true);
    expect((await db.query<any>(`select count(*)::int n from transactions where deleted_at is null`)).rows[0].n).toBe(1);
    const ruim = await chamar('sobra_lancar_gastos', { confirmar: true, itens: [{ valor_reais: 5, descricao: 'X', cartao: 'Fantasma' }] });
    expect(ruim.isError).toBe(true);
    expect((await db.query<any>(`select count(*)::int n from transactions where deleted_at is null`)).rows[0].n).toBe(1);
  });
});

describe('metas pelo MCP', () => {
  it('simula nos dois sentidos e cria só depois de confirmar', async () => {
    const { rpc, db } = await montar(TOKEN);
    const chamar = async (name: string, args: unknown = {}) => (await rpc('tools/call', { name, arguments: args })).json().result;
    const txt = (r: any) => JSON.parse(r.content[0].text);
    const hojeSP = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date()).slice(0, 7);
    const mais = (k: number) => somarMeses(hojeSP, k);
    const a = txt(await chamar('sobra_simular_meta', { valor_total_reais: 6000, ate_mes: mais(5) }));
    expect(a).toMatchObject({ meses: 6, ultimo_mes_de_deposito: mais(5) });
    expect(a.guardar_por_mes).toMatch(/1\.000,00/);
    const b = txt(await chamar('sobra_simular_meta', { valor_total_reais: 6000, por_mes_reais: 800, ja_guardado_reais: 400 }));
    expect(b.meses).toBe(7); // faltam 5600 / 800
    expect(b.ultimo_mes_de_deposito).toBe(mais(6));
    expect((await chamar('sobra_simular_meta', { valor_total_reais: 100 })).isError).toBe(true);
    expect(txt(await chamar('sobra_simular_meta', { valor_total_reais: 100, ate_mes: '2020-01' })).possivel).toBe(false);
    const previa = txt(await chamar('sobra_criar_meta', { nome: 'Viagem', valor_total_reais: 6000, ate_mes: mais(5) }));
    expect(previa.criada).toBe(false);
    expect((await db.query<any>(`select count(*)::int n from goals`)).rows[0].n).toBe(0);
    expect(txt(await chamar('sobra_criar_meta', { nome: 'Viagem', valor_total_reais: 6000, ate_mes: mais(5), confirmar: true })).criada).toBe(true);
    const g = (await db.query<any>(`select alvo, prazo from goals`)).rows[0];
    expect([Number(g.alvo), g.prazo]).toEqual([600000, mais(5)]);
    expect(txt(await chamar('sobra_criar_meta', { nome: 'viagem', valor_total_reais: 1, confirmar: true })).criada).toBe(false);
    const lista = txt(await chamar('sobra_cofrinhos'));
    expect(lista.cofrinhos[0].guardar_por_mes).toMatch(/1\.000,00/);
  });
});

describe('categorias pelo MCP', () => {
  it('cria sem duplicar, atualiza o limite, lista e usa ao lançar', async () => {
    const { rpc, db } = await montar(TOKEN);
    const chamar = async (name: string, args: unknown = {}) => (await rpc('tools/call', { name, arguments: args })).json().result;
    const txt = (r: any) => JSON.parse(r.content[0].text);
    expect(txt(await chamar('sobra_criar_categoria', { nome: 'Mercado', limite_reais: 800 }))).toMatchObject({ criada: true, nome: 'Mercado' });
    expect(txt(await chamar('sobra_criar_categoria', { nome: 'mercado', limite_reais: 900 }))).toMatchObject({ criada: false, nome: 'Mercado' });
    expect(Number((await db.query<any>(`select limite_mensal from categories`)).rows[0].limite_mensal)).toBe(90000);
    expect((await db.query<any>(`select count(*)::int n from categories`)).rows[0].n).toBe(1);
    const itens = [{ valor_reais: 50, descricao: 'Feira', data: '2026-12-02', categoria: 'MERCADO' }];
    await chamar('sobra_lancar_gastos', { itens, confirmar: true });
    expect((await db.query<any>(`select c.nome from transactions t join categories c on c.id = t.category_id`)).rows[0].nome).toBe('Mercado');
    const lista = txt(await chamar('sobra_categorias', { mes: '2026-12' }));
    expect(lista.categorias[0]).toMatchObject({ nome: 'Mercado', gasto_no_mes: expect.stringMatching(/50,00/) });
    const ruim = await chamar('sobra_lancar_gastos', { itens: [{ valor_reais: 5, descricao: 'X', categoria: 'Inexistente' }], confirmar: true });
    expect(ruim.isError).toBe(true);
    expect((await db.query<any>(`select count(*)::int n from transactions`)).rows[0].n).toBe(1);
    const previa = txt(await chamar('sobra_lancar_gastos', { itens: [{ valor_reais: 5, descricao: 'X', categoria: 'Inexistente' }] }));
    expect(previa.itens[0].categoria_inexistente).toBeTruthy();
  });
});

describe('listar e compor', () => {
  it('as linhas somam exatamente o Livre e os saldos (mês com salário)', async () => {
    const { rpc, db } = await montar(TOKEN);
    const chamar = async (name: string, args: unknown = {}) => JSON.parse((await rpc('tools/call', { name, arguments: args })).json().result.content[0].text);
    const eu = (await db.query<any>(`insert into people (nome, tipo) values ('Sid','eu') returning id`)).rows[0].id;
    const ela = (await db.query<any>(`insert into people (nome, tipo) values ('Ana','ela') returning id`)).rows[0].id;
    const mae = (await db.query<any>(`insert into people (nome, tipo) values ('Mae','terceiro') returning id`)).rows[0].id;
    await db.query(`insert into incomes (person_id, tipo, valor, competencia, recebido_em) values ($1,'salario',500000,'2026-12','2026-12-05'),($2,'salario',500000,'2026-12','2026-12-05')`, [eu, ela]);
    const b = (await db.query<any>(`insert into bills (nome, valor_padrao, tipo, variavel, dia_venc, dono, inicio) values ('Aluguel',200000,'fixa',false,5,'casa','2026-12'),('Academia',11000,'fixa',false,10,'eu','2026-12') returning id`)).rows;
    for (const x of b) await db.query(`insert into bill_instances (bill_id, competencia, valor, estimada, status) values ($1,'2026-12',(select valor_padrao from bills where id=$1),false,'aberta')`, [x.id]);
    const ins = (v: number, n: string, dono: string, data: string, comp: string) =>
      db.query(`insert into transactions (valor, estabelecimento, dono, data, competencia, origem, status, dedup_hash) values ($1,$2,$3,$4,$5,'manual','confirmada',$6)`, [v, n, dono, data, comp, n]);
    await ins(30000, 'Mercado', 'casa', '2026-12-04', '2026-12');
    await ins(40000, 'Nubank nov', 'casa', '2026-11-20', '2026-12');
    await ins(5000, 'Uber', 'eu', '2026-12-06', '2026-12');
    await db.query(`insert into debts (person_id, forma, total, saldo, descricao, dono, origem, vence) values ($1,'pix',20000,20000,'Emprestimo','eu','2026-11','2026-12')`, [mae]);
    const l = await chamar('sobra_listar_gastos', { mes: '2026-12', quem: 'eu' });
    expect(l['seus (Sidney)'].itens.map((i: any) => i.descricao)).toEqual(expect.arrayContaining(['Uber', 'Academia']));
    const c = await chamar('sobra_composicao_livre', { mes: '2026-12' });
    const soma = (linhas: any[]) => linhas.reduce((s, x) => s + Number(String(x.valor).replace(/[^\d,-]/g, '').replace(',', '.')), 0);
    for (const k of ['livre_da_casa', 'seu_saldo', 'saldo_dela']) {
      expect(c[k].linhas.some((x: any) => /Outros ajustes/.test(x.descricao)), `${k} não deve ter resto`).toBe(false);
      expect(Math.abs(soma(c[k].linhas) - Number(String(c[k][k]).replace(/[^\d,-]/g, '').replace(',', '.')))).toBeLessThan(0.01);
    }
    expect(c.livre_da_casa.linhas.map((x: any) => x.descricao).join('|')).toMatch(/Aluguel.*Mercado.*Nubank nov/);
    expect(c.seu_saldo.linhas.map((x: any) => x.descricao).join('|')).toMatch(/Uber/);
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
