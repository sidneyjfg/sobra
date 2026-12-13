import { createHash } from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import type { Db } from '../../../shared/db';
import { iguais } from '../../../shared/cripto';
import { auditar } from '../../../shared/auditoria';
import { centavos as centavosSchema, data as dataSchema, dono as donoSchema, competencia as competenciaSchema } from '../../../shared/schemas';
import { carregarPote } from '../../pote/http/routes';
import { mesAnterior } from '../../contas/domain/copiar-fixos';
import { disponivelDoMes, simularCompra } from '../domain/simular';
import { compararCategorias, projetarMes, variacaoPct } from '../domain/relatorios';
import { planoCofrinho } from '../../metas/domain/cofrinho';

const reais = (c: number) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const hoje = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date());
const paraCentavos = (r: number) => Math.round(r * 100);

const mesOpc = z.object({ mes: competenciaSchema.optional() });
const simularArgs = z.object({ valor_reais: z.number().positive().max(10_000_000), quem: donoSchema.default('casa'), mes: competenciaSchema.optional() });
const item = z.object({
  valor_reais: z.number().positive().max(10_000_000),
  descricao: z.string().min(1).max(80),
  dono: donoSchema.default('casa'),
  data: dataSchema.optional(),
  vencimento: dataSchema.optional(),
});
const lancarArgs = z.object({ itens: z.array(item).min(1).max(100), confirmar: z.boolean().default(false) });

const FERRAMENTAS = [
  {
    name: 'sobra_saldo',
    description: 'Mostra como está o mês no Sobra: Livre da casa, saldo de cada pessoa (eu = Sidney, ela = namorada) e o que ainda falta pagar. Valores em reais.',
    inputSchema: { type: 'object', properties: { mes: { type: 'string', description: 'AAAA-MM. Padrão: mês atual.' } } },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'sobra_simular_compra',
    description: 'Simula uma compra sem lançar nada: diz se cabe ou se fica apertado. quem = casa (Livre da casa), eu ou ela (saldo pessoal). Para compra no cartão que vence só no mês seguinte, passe esse mês em "mes".',
    inputSchema: {
      type: 'object',
      properties: {
        valor_reais: { type: 'number', description: 'Valor em reais, ex.: 800 ou 59.9' },
        quem: { type: 'string', enum: ['casa', 'eu', 'ela'], description: 'De quem sai o gasto. Padrão: casa.' },
        mes: { type: 'string', description: 'AAAA-MM em que o gasto pesa. Padrão: mês atual.' },
      },
      required: ['valor_reais'],
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'sobra_resumo_mes',
    description: 'Relatório do mês: quanto entrou, contas da casa, gastos da casa e de cada um, dívidas, metas guardadas, Livre e saldos, os maiores gastos e categorias que passaram do limite. Base para relatórios e recomendações.',
    inputSchema: { type: 'object', properties: { mes: { type: 'string', description: 'AAAA-MM. Padrão: mês atual.' } } },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'sobra_gastos_por_categoria',
    description: 'Gastos confirmados por categoria no mês, comparados com o mês anterior (variação em %) e com o limite mensal da categoria, se existir.',
    inputSchema: { type: 'object', properties: { mes: { type: 'string', description: 'AAAA-MM. Padrão: mês atual.' } } },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'sobra_comparar_meses',
    description: 'Compara dois meses lado a lado (entradas, contas, gastos, dívidas, Livre, saldos) com a diferença. Padrão: mês atual contra o anterior.',
    inputSchema: { type: 'object', properties: { mes: { type: 'string', description: 'AAAA-MM. Padrão: mês atual.' }, contra: { type: 'string', description: 'AAAA-MM. Padrão: mês anterior a "mes".' } } },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'sobra_projecao_mes',
    description: 'Projeta como o mês fecha se o ritmo de gastos do dia a dia continuar (Livre da casa e saldo de cada um no fim). Só faz sentido para o mês em andamento; informa a confiança da projeção.',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'sobra_cofrinhos',
    description: 'Lista as metas/cofrinhos: quanto já foi guardado, quanto falta, o prazo e quanto guardar por mês (e neste mês) para chegar lá.',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'sobra_lancar_gastos',
    description: 'Lança vários gastos de uma vez. Sempre chame primeiro com confirmar=false para mostrar a prévia ao usuário; só chame de novo com confirmar=true depois que ele aprovar a lista. Cada item: valor_reais, descricao, dono (casa/eu/ela), data (AAAA-MM-DD, padrão hoje) e vencimento (só cartão que cai em outro mês).',
    inputSchema: {
      type: 'object',
      properties: {
        itens: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              valor_reais: { type: 'number' }, descricao: { type: 'string' },
              dono: { type: 'string', enum: ['casa', 'eu', 'ela'] },
              data: { type: 'string' }, vencimento: { type: 'string' },
            },
            required: ['valor_reais', 'descricao'],
          },
        },
        confirmar: { type: 'boolean', description: 'false = só prévia (padrão). true = grava de verdade.' },
      },
      required: ['itens'],
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
  },
];

async function aPagar(db: Db, mes: string) {
  const r = await db.query<{ s: number | null }>(
    `select coalesce(sum(valor),0) as s from bill_instances bi join bills b on b.id = bi.bill_id
     where bi.competencia = $1 and bi.status <> 'paga' and b.deleted_at is null`, [mes]);
  return Number(r.rows[0]?.s ?? 0);
}

/** Gastos confirmados do mês por dono. diaADia = só compras feitas no próprio mês (sem fatura de cartão que vence nele). */
async function gastosPorDono(db: Db, mes: string, diaADia = false) {
  const r = await db.query<{ dono: string; s: number }>(
    `select dono, coalesce(sum(valor),0) as s from transactions
      where competencia = $1 and status = 'confirmada' and deleted_at is null ${diaADia ? `and to_char(data,'YYYY-MM') = $1` : ''} group by dono`, [mes]);
  const o = { casa: 0, eu: 0, ela: 0 } as Record<string, number>;
  for (const l of r.rows) o[l.dono] = Number(l.s);
  return o as { casa: number; eu: number; ela: number };
}

/** Gasto por categoria no mês, com o limite mensal quando existe. Sem categoria vira "Sem categoria". */
async function categoriasDoMes(db: Db, mes: string) {
  const r = await db.query<any>(
    `select coalesce(c.nome,'Sem categoria') as nome, c.limite_mensal, sum(t.valor) as s
       from transactions t left join categories c on c.id = t.category_id and c.deleted_at is null
      where t.competencia = $1 and t.status = 'confirmada' and t.deleted_at is null group by 1, 2`, [mes]);
  return new Map<string, { v: number; limite: number | null }>(r.rows.map((l) => [l.nome as string, { v: Number(l.s), limite: l.limite_mensal === null ? null : Number(l.limite_mensal) }]));
}

async function executar(db: Db, nome: string, args: unknown): Promise<string> {
  if (nome === 'sobra_saldo') {
    const { mes = hoje().slice(0, 7) } = mesOpc.parse(args ?? {});
    const [pote, ant] = await Promise.all([carregarPote(db, mes), carregarPote(db, mesAnterior(mes))]);
    const d = disponivelDoMes(pote, ant);
    return JSON.stringify({
      mes, estimado: d.estimado, aviso: d.estimado ? 'Mês sem salário lançado: valores estimados pelo mês anterior.' : undefined,
      livre_da_casa: reais(d.livre), seu_saldo: reais(d.saldos.eu), saldo_dela: reais(d.saldos.ela),
      contas_da_casa: reais(pote.contas), comprometido_cartoes_e_deficit: reais(pote.comprometido.total),
      contas_em_aberto: reais(await aPagar(db, mes)),
    });
  }
  if (nome === 'sobra_simular_compra') {
    const a = simularArgs.parse(args);
    const mes = a.mes ?? hoje().slice(0, 7);
    const [pote, ant] = await Promise.all([carregarPote(db, mes), carregarPote(db, mesAnterior(mes))]);
    const s = simularCompra(disponivelDoMes(pote, ant), a.quem, paraCentavos(a.valor_reais));
    return JSON.stringify({
      mes, quem: a.quem, veredito: s.veredito, estimado: s.estimado,
      disponivel_antes: reais(s.disponivel), compra: reais(s.valor), sobraria: reais(s.restante),
      regra: 'apertado = sobraria menos de 25% do que há disponível',
    });
  }
  if (nome === 'sobra_resumo_mes') {
    const { mes = hoje().slice(0, 7) } = mesOpc.parse(args ?? {});
    const [pote, ant] = await Promise.all([carregarPote(db, mes), carregarPote(db, mesAnterior(mes))]);
    const d = disponivelDoMes(pote, ant);
    const porDono = await gastosPorDono(db, mes);
    const maiores = (await db.query<any>(
      `select estabelecimento, valor, dono, data from transactions
        where competencia = $1 and status = 'confirmada' and deleted_at is null order by valor desc limit 5`, [mes])).rows;
    const cats = await categoriasDoMes(db, mes);
    const metas = await db.query<{ s: number | null }>(`select coalesce(sum(valor),0) as s from goal_deposits where competencia = $1 and deleted_at is null`, [mes]);
    return JSON.stringify({
      mes, estimado: d.estimado, aviso: d.estimado ? 'Mês sem salário lançado: Livre e saldos são estimativa.' : undefined,
      entradas: reais(pote.entradas), contas_da_casa: reais(pote.contas), contas_em_aberto: reais(await aPagar(db, mes)),
      gastos_do_mes: { casa: reais(porDono.casa), seus: reais(porDono.eu), dela: reais(porDono.ela) },
      comprometido_cartoes_e_deficit: reais(pote.comprometido.total),
      dividas_do_mes: { suas: reais(pote.dividasDoMes.eu), dela: reais(pote.dividasDoMes.ela) },
      guardado_em_metas_no_mes: reais(Number(metas.rows[0]?.s ?? 0)),
      livre_da_casa: reais(d.livre), seu_saldo: reais(d.saldos.eu), saldo_dela: reais(d.saldos.ela),
      maiores_gastos: maiores.map((m) => ({ descricao: m.estabelecimento, valor: reais(Number(m.valor)), dono: m.dono, data: String(m.data).slice(0, 10) })),
      categorias_acima_do_limite: [...cats.entries()].filter(([, c]) => c.limite !== null && c.v > c.limite).map(([nome, c]) => ({ categoria: nome, gasto: reais(c.v), limite: reais(c.limite!) })),
    });
  }
  if (nome === 'sobra_gastos_por_categoria') {
    const { mes = hoje().slice(0, 7) } = mesOpc.parse(args ?? {});
    const atual = await categoriasDoMes(db, mes);
    const anterior = new Map([...(await categoriasDoMes(db, mesAnterior(mes))).entries()].map(([k, v]) => [k, v.v]));
    const linhas = compararCategorias(atual, anterior);
    return JSON.stringify({
      mes, contra: mesAnterior(mes),
      categorias: linhas.map((l) => ({
        categoria: l.categoria, gasto: reais(l.atual), mes_anterior: reais(l.anterior), variacao_pct: variacaoPct(l.atual, l.anterior),
        ...(l.limite ? { limite: reais(l.limite), usou_do_limite_pct: Math.round((l.atual / l.limite) * 100) } : {}),
      })),
      total: reais(linhas.reduce((x, l) => x + l.atual, 0)),
    });
  }
  if (nome === 'sobra_comparar_meses') {
    const { mes = hoje().slice(0, 7), contra } = z.object({ mes: competenciaSchema.optional(), contra: competenciaSchema.optional() }).parse(args ?? {});
    const outro = contra ?? mesAnterior(mes);
    const ler = async (m: string) => {
      const [p, a] = await Promise.all([carregarPote(db, m), carregarPote(db, mesAnterior(m))]);
      const d = disponivelDoMes(p, a); const g = await gastosPorDono(db, m);
      return { entradas: p.entradas, contas_da_casa: p.contas, gastos_casa: g.casa, gastos_seus: g.eu, gastos_dela: g.ela,
        dividas_suas: p.dividasDoMes.eu, dividas_dela: p.dividasDoMes.ela, livre_da_casa: d.livre, seu_saldo: d.saldos.eu, saldo_dela: d.saldos.ela };
    };
    const [x, y] = await Promise.all([ler(mes), ler(outro)]);
    const linhas = Object.fromEntries(Object.keys(x).map((k) => {
      const a = (x as any)[k] as number, b = (y as any)[k] as number;
      return [k, { [mes]: reais(a), [outro]: reais(b), diferenca: reais(a - b), variacao_pct: variacaoPct(a, b) }];
    }));
    return JSON.stringify({ mes, contra: outro, linhas });
  }
  if (nome === 'sobra_projecao_mes') {
    const hojeStr = hoje(); const mes = hojeStr.slice(0, 7);
    const [ano, m] = mes.split('-').map(Number) as [number, number];
    const diasNoMes = new Date(ano, m, 0).getDate();
    const [pote, ant] = await Promise.all([carregarPote(db, mes), carregarPote(db, mesAnterior(mes))]);
    const d = disponivelDoMes(pote, ant);
    const g = await gastosPorDono(db, mes, true);
    const p = projetarMes(d.livre, d.saldos, g, Number(hojeStr.slice(8, 10)), diasNoMes);
    return JSON.stringify({
      mes, estimado: d.estimado, confianca: p.confianca, dias_passados: p.diasPassados, dias_restantes: p.diasRestantes,
      gasto_do_dia_a_dia_ate_agora: { casa: reais(g.casa), seus: reais(g.eu), dela: reais(g.ela) },
      ritmo_por_dia: { casa: reais(p.ritmoDiario.casa), seu: reais(p.ritmoDiario.eu), dela: reais(p.ritmoDiario.ela) },
      livre_da_casa_hoje: reais(d.livre), livre_da_casa_no_fim: reais(p.livreNoFim),
      seu_saldo_hoje: reais(d.saldos.eu), seu_saldo_no_fim: reais(p.saldosNoFim.eu),
      saldo_dela_hoje: reais(d.saldos.ela), saldo_dela_no_fim: reais(p.saldosNoFim.ela),
      aviso: 'Projeção simples: mantém o ritmo dos gastos lançados este mês. Contas fixas e parcelas já estão descontadas do saldo.',
    });
  }
  if (nome === 'sobra_cofrinhos') {
    const mes = hoje().slice(0, 7);
    const r = await db.query<any>(
      `select g.nome, g.alvo, g.guardado, g.prazo,
              coalesce((select sum(d.valor) from goal_deposits d where d.goal_id = g.id and d.deleted_at is null and d.competencia = $1),0) as no_mes
         from goals g where g.deleted_at is null order by g.nome`, [mes]);
    return JSON.stringify({ cofrinhos: r.rows.map((g) => {
      const alvo = Number(g.alvo), guardado = Number(g.guardado), p = planoCofrinho(alvo, guardado, Number(g.no_mes), g.prazo ?? null, mes);
      return { nome: g.nome, alvo: reais(alvo), guardado: reais(guardado), falta: reais(Math.max(0, alvo - guardado)), prazo: g.prazo ?? 'sem prazo',
        ...(p ? { guardar_por_mes: reais(p.mensal), meses_restantes: p.mesesRestantes, falta_guardar_neste_mes: reais(p.faltaNoMes), prazo_vencido: p.atrasada } : {}) };
    }) });
  }
  if (nome === 'sobra_lancar_gastos') {
    const a = lancarArgs.parse(args);
    const linhas = a.itens.map((i) => {
      const valor = paraCentavos(i.valor_reais);
      centavosSchema.parse(valor);
      const dia = i.data ?? hoje();
      const comp = (i.vencimento ?? dia).slice(0, 7);
      const hash = createHash('sha1').update(`${valor}|${i.descricao.trim().toLowerCase()}|${dia}`).digest('hex');
      return { valor, descricao: i.descricao.trim(), dono: i.dono, data: dia, vencimento: i.vencimento ?? null, competencia: comp, hash };
    });
    const duplicadas = new Set<string>();
    for (const l of linhas) {
      const r = await db.query(`select 1 from transactions where dedup_hash = $1 and deleted_at is null limit 1`, [l.hash]);
      if (r.rows.length) duplicadas.add(l.hash);
    }
    const resumo = linhas.map((l) => ({
      descricao: l.descricao, valor: reais(l.valor), dono: l.dono, data: l.data, pesa_no_mes: l.competencia,
      ...(duplicadas.has(l.hash) ? { atencao: 'parece já lançado (mesmo valor, nome e dia)' } : {}),
    }));
    if (!a.confirmar) return JSON.stringify({ gravado: false, mensagem: 'Prévia. Mostre ao usuário e chame de novo com confirmar=true se ele aprovar.', total: reais(linhas.reduce((s, l) => s + l.valor, 0)), itens: resumo });
    await db.tx(async (t) => {
      for (const l of linhas) {
        await t.query(
          `insert into transactions (valor, estabelecimento, dono, data, vencimento, competencia, origem, status, dedup_hash)
           values ($1,$2,$3,$4,$5,$6,'manual','confirmada',$7)`,
          [l.valor, l.descricao, l.dono, l.data, l.vencimento, l.competencia, l.hash]);
      }
    });
    await auditar(db, 'mcp_lancou_gastos', { detalhe: { quantidade: linhas.length } });
    return JSON.stringify({ gravado: true, quantidade: linhas.length, total: reais(linhas.reduce((s, l) => s + l.valor, 0)), itens: resumo });
  }
  throw Object.assign(new Error(`Ferramenta desconhecida: ${nome}`), { codigo: -32602 });
}

const ok = (id: unknown, result: unknown) => ({ jsonrpc: '2.0', id, result });
const erro = (id: unknown, code: number, message: string) => ({ jsonrpc: '2.0', id, error: { code, message } });

/**
 * Servidor MCP (Streamable HTTP, JSON). O segredo vai no endereço (/mcp/<segredo>) porque o conector
 * do Claude.ai não manda cabeçalho próprio. Sem MCP_TOKEN configurado a rota nem existe.
 */
export const mcpRoutes = (db: Db, segredo: string): FastifyPluginAsync => async (app) => {
  app.post('/mcp/:token', { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (req, rep) => {
    const { token } = req.params as { token: string };
    if (!iguais(token, segredo)) return rep.code(404).send({ erro: 'Não encontrado' });
    const m = req.body as any;
    if (Array.isArray(m) || !m || typeof m !== 'object' || m.jsonrpc !== '2.0') return rep.code(400).send(erro(null, -32600, 'Requisição inválida'));
    if (m.id === undefined) return rep.code(202).send(); // notificação (ex.: notifications/initialized)
    try {
      switch (m.method) {
        case 'initialize':
          return ok(m.id, { protocolVersion: m.params?.protocolVersion ?? '2025-03-26', capabilities: { tools: {} }, serverInfo: { name: 'sobra', version: '1.0.0' } });
        case 'ping': return ok(m.id, {});
        case 'tools/list': return ok(m.id, { tools: FERRAMENTAS });
        case 'tools/call': {
          try {
            const texto = await executar(db, String(m.params?.name), m.params?.arguments);
            return ok(m.id, { content: [{ type: 'text', text: texto }] });
          } catch (e: any) {
            if (e?.codigo) return erro(m.id, e.codigo, e.message);
            const msg = e?.issues ? e.issues.map((i: any) => `${i.path.join('.')}: ${i.message}`).join('; ') : 'Não consegui executar';
            return ok(m.id, { isError: true, content: [{ type: 'text', text: msg }] });
          }
        }
        default: return erro(m.id, -32601, 'Método não suportado');
      }
    } catch { return erro(m.id, -32603, 'Erro interno'); }
  });
  // O conector pode tentar abrir um fluxo SSE; esta versão só responde por POST.
  app.get('/mcp/:token', async (_req, rep) => rep.code(405).header('allow', 'POST').send({ erro: 'Use POST' }));
};
