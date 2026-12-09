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
