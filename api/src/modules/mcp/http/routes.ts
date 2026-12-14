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
import { planoCofrinho, simularMeta } from '../../metas/domain/cofrinho';
import { carregarParcelados } from '../../parcelados/http/repo';
import { cartoesDoMes } from '../../cartoes/http/routes';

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
  categoria: z.string().min(1).max(40).optional(),
  cartao: z.string().min(1).max(40).optional(),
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
    name: 'sobra_listar_gastos',
    description: 'Lista o que pesa no mês, separado por dono: casa, eu (Sidney), ela (namorada) ou todos. Traz compras do dia a dia, contas, parcelas e dívidas, cada uma com nome e valor, e o subtotal de cada dono.',
    inputSchema: {
      type: 'object',
      properties: {
        mes: { type: 'string', description: 'AAAA-MM. Padrão: mês atual.' },
        quem: { type: 'string', enum: ['casa', 'eu', 'ela', 'todos'], description: 'De quem listar. Padrão: todos.' },
        so_compras: { type: 'boolean', description: 'true = só as compras lançadas (sem contas, parcelas e dívidas).' },
      },
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'sobra_composicao_livre',
    description: 'Mostra, passo a passo, o que foi descontado para chegar ao Livre da casa e ao saldo de cada um (eu = Sidney, ela = namorada): as linhas somam exatamente o valor final. Use para explicar "por que meu saldo é esse?".',
    inputSchema: {
      type: 'object',
      properties: {
        mes: { type: 'string', description: 'AAAA-MM. Padrão: mês atual.' },
        quem: { type: 'string', enum: ['casa', 'eu', 'ela', 'todos'], description: 'casa = Livre da casa; eu/ela = saldo pessoal. Padrão: todos.' },
      },
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'sobra_categorias',
    description: 'Lista as categorias de gasto (Mercado, Transporte...) com o limite mensal e quanto já foi gasto em cada uma no mês.',
    inputSchema: { type: 'object', properties: { mes: { type: 'string', description: 'AAAA-MM. Padrão: mês atual.' } } },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'sobra_criar_categoria',
    description: 'Cria uma categoria de gasto, com limite mensal opcional. Se já existir uma com o mesmo nome (sem diferenciar maiúsculas), não duplica: só atualiza o limite quando ele for informado.',
    inputSchema: {
      type: 'object',
      properties: {
        nome: { type: 'string', description: 'Nome da categoria, ex.: Mercado.' },
        limite_reais: { type: 'number', description: 'Limite mensal em reais (opcional).' },
      },
      required: ['nome'],
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
  },
  {
    name: 'sobra_simular_meta',
    description: 'Simula um cofrinho sem criar nada. Dois jeitos: (1) informe valor_total_reais e ate_mes e ele diz quanto guardar por mês; (2) informe valor_total_reais e por_mes_reais e ele diz em quantos meses e até que mês você chega lá. Também mostra se a parcela cabe no saldo de quem vai guardar (padrão: eu).',
    inputSchema: {
      type: 'object',
      properties: {
        valor_total_reais: { type: 'number', description: 'Quanto quer juntar no total, em reais.' },
        ate_mes: { type: 'string', description: 'AAAA-MM: mês em que quer ter o valor (conta o mês atual como o primeiro).' },
        por_mes_reais: { type: 'number', description: 'Quanto consegue guardar por mês, em reais.' },
        ja_guardado_reais: { type: 'number', description: 'Quanto já tem guardado para essa meta (opcional).' },
        quem: { type: 'string', enum: ['eu', 'ela'], description: 'De quem sai o dinheiro. Padrão: eu.' },
      },
      required: ['valor_total_reais'],
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'sobra_criar_meta',
    description: 'Cria um cofrinho (meta) com valor total e, se quiser, prazo. Primeiro chame com confirmar=false para mostrar a prévia (inclui quanto guardar por mês); só chame com confirmar=true depois que o usuário aprovar. Não faz depósito.',
    inputSchema: {
      type: 'object',
      properties: {
        nome: { type: 'string' },
        valor_total_reais: { type: 'number' },
        ate_mes: { type: 'string', description: 'AAAA-MM (opcional).' },
        confirmar: { type: 'boolean', description: 'false = prévia (padrão). true = cria de verdade.' },
      },
      required: ['nome', 'valor_total_reais'],
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
  },
  {
    name: 'sobra_cartoes',
    description: 'Cartões cadastrados (nossos e dos pais): limite, quanto está usado, quanto sobra de limite, a fatura do mês e a parte de cada cartão no total. Também mostra quanto de cartão ainda está sem cartão definido.',
    inputSchema: { type: 'object', properties: { mes: { type: 'string', description: 'AAAA-MM da fatura. Padrão: mês atual.' } } },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'sobra_criar_cartao',
    description: 'Cadastra um cartão. titular: eu, ela ou outro (cartão de um parente; use "quem" para dizer de quem, ex.: Mãe dela). Limite opcional. Se já existir um com o mesmo nome, só atualiza o limite quando informado.',
    inputSchema: {
      type: 'object',
      properties: {
        nome: { type: 'string', description: 'Ex.: Nubank da Ana.' },
        titular: { type: 'string', enum: ['eu', 'ela', 'outro'] },
        quem: { type: 'string', description: 'Só para titular "outro": de quem é o cartão.' },
        limite_reais: { type: 'number', description: 'Limite do cartão em reais (opcional).' },
      },
      required: ['nome'],
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
  },
  {
    name: 'sobra_editar_cartao',
    description: 'Edita um cartão existente: renomear, trocar o dono (titular: eu, ela ou outro), dizer de quem é quando for "outro" (quem) ou mudar o limite. Só muda o que for informado. Use para corrigir quem é o dono do cartão.',
    inputSchema: {
      type: 'object',
      properties: {
        cartao: { type: 'string', description: 'Nome atual do cartão.' },
        novo_nome: { type: 'string' },
        titular: { type: 'string', enum: ['eu', 'ela', 'outro'] },
        quem: { type: 'string', description: 'De quem é, quando titular = outro (ex.: Mãe dela).' },
        limite_reais: { type: 'number', description: 'Novo limite em reais. 0 remove o limite.' },
      },
      required: ['cartao'],
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
  },
  {
    name: 'sobra_remover_gasto',
    description: 'Remove gastos lançados (apaga da lista; não é permanente no banco, mas some dos cálculos). Filtra por mês, trecho da descrição e/ou valor exato. Sempre chame primeiro com confirmar=false, mostre ao usuário o que será removido e só use confirmar=true depois que ele aprovar.',
    inputSchema: {
      type: 'object',
      properties: {
        mes: { type: 'string', description: 'AAAA-MM (competência do gasto). Padrão: mês atual.' },
        busca: { type: 'string', description: 'Trecho da descrição (ex.: Uber).' },
        valor_reais: { type: 'number', description: 'Valor exato do gasto, para não pegar outros parecidos.' },
        confirmar: { type: 'boolean', description: 'false (padrão) só mostra; true remove.' },
      },
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
  },
  {
    name: 'sobra_alocar_cartao',
    description: 'Põe gastos e dívidas de cartão que JÁ existem em um cartão cadastrado (ou tira, com cartao vazio). Filtra pelo mês (fatura) e, opcionalmente, por um trecho da descrição; por padrão só pega os que estão sem cartão. Primeiro chame com confirmar=false para mostrar o que será alterado; só use confirmar=true depois de o usuário aprovar.',
    inputSchema: {
      type: 'object',
      properties: {
        cartao: { type: 'string', description: 'Nome do cartão cadastrado. Vazio ou ausente = tirar do cartão.' },
        mes: { type: 'string', description: 'AAAA-MM da fatura. Padrão: mês atual.' },
        busca: { type: 'string', description: 'Trecho da descrição (ex.: Uber). Sem isso, pega todos do mês.' },
        incluir_ja_alocados: { type: 'boolean', description: 'Também mexe nos que já têm cartão. Padrão: false.' },
        confirmar: { type: 'boolean', description: 'false (padrão) só mostra; true grava.' },
      },
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
  },
  {
    name: 'sobra_lancar_gastos',
    description: 'Lança vários gastos de uma vez. Sempre chame primeiro com confirmar=false para mostrar a prévia ao usuário; só chame de novo com confirmar=true depois que ele aprovar a lista. Cada item: valor_reais, descricao, dono (casa/eu/ela), data (AAAA-MM-DD, padrão hoje) e vencimento (só cartão que cai em outro mês) categoria (nome de uma categoria que já existe; crie antes com sobra_criar_categoria) e cartao (nome de um cartão cadastrado; use junto com vencimento quando a fatura cai em outro mês).',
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
              data: { type: 'string' }, vencimento: { type: 'string' }, categoria: { type: 'string' }, cartao: { type: 'string' },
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

type Dono3 = 'casa' | 'eu' | 'ela';
interface Item { descricao: string; tipo: 'compra' | 'conta' | 'parcela' | 'divida'; dono: Dono3; valor: number; detalhe?: string; cartao?: boolean; pendente?: boolean }

/** Tudo que pesa no mês, no mesmo critério do Pote (competência do mês). */
async function itensDoMes(db: Db, mes: string): Promise<Item[]> {
  const itens: Item[] = [];
  const compras = await db.query<any>(
    `select t.estabelecimento, t.valor, t.dono, to_char(t.data,'DD/MM') as dia, to_char(t.data,'YYYY-MM') as mes_compra, t.status, c.nome as categoria
       from transactions t left join categories c on c.id = t.category_id
      where t.competencia = $1 and t.deleted_at is null order by t.data, t.estabelecimento`, [mes]);
  for (const t of compras.rows) {
    const cartao = t.mes_compra < mes ? ' · cartão (compra de ' + t.mes_compra + ')' : '';
    itens.push({ descricao: t.estabelecimento, tipo: 'compra', dono: t.dono, valor: Number(t.valor), cartao: t.mes_compra < mes, pendente: t.status !== 'confirmada',
      detalhe: `${t.dia}${t.categoria ? ' · ' + t.categoria : ''}${cartao}${t.status === 'a_classificar' ? ' · ainda não confirmada (não entra no cálculo)' : ''}` });
  }
  const contas = await db.query<any>(
    `select b.nome, b.dono, bi.valor, bi.status, bi.estimada from bill_instances bi join bills b on b.id = bi.bill_id
      where bi.competencia = $1 and b.deleted_at is null order by b.dia_venc, b.nome`, [mes]);
  for (const c of contas.rows) itens.push({ descricao: c.nome, tipo: 'conta', dono: c.dono, valor: Number(c.valor), detalhe: `${c.status}${c.estimada ? ' · valor estimado' : ''}` });
  const { planos, parcelas } = await carregarParcelados(db);
  const porPlano = new Map(planos.map((p) => [p.id, p]));
  for (const p of parcelas.filter((x) => x.competencia === mes && porPlano.has(x.planoId))) {
    const pl = porPlano.get(p.planoId)!;
    itens.push({ descricao: pl.descricao, tipo: 'parcela', dono: (pl.dono ?? 'casa') as Dono3, valor: Number(p.valor), detalhe: `${p.numero}/${pl.nParcelas}` });
  }
  const dividas = await db.query<any>(
    `select d.descricao, p.nome as pessoa, d.dono, d.total from debts d join people p on p.id = d.person_id
      where d.deleted_at is null and coalesce(d.vence, d.origem) = $1 order by p.nome`, [mes]);
  for (const d of dividas.rows) itens.push({ descricao: `${d.pessoa}${d.descricao ? ' (' + d.descricao + ')' : ''}`, tipo: 'divida', dono: d.dono, valor: Number(d.total), detalhe: 'dívida' });
  return itens;
}

type Linha = { descricao: string; valor: number };
/** Fecha a conta: se as linhas não explicam o valor final, mostra a diferença em vez de esconder. */
function fechar(inicial: Linha, descontos: Linha[], final: number, rotuloFinal: string, rotuloOutros: string) {
  const somaDesc = descontos.reduce((a, l) => a + l.valor, 0);
  const resto = inicial.valor - somaDesc - final;
  const linhas = [{ descricao: inicial.descricao, valor: reais(inicial.valor) },
    ...descontos.map((l) => ({ descricao: `− ${l.descricao}`, valor: reais(-l.valor) }))];
  if (resto !== 0) linhas.push({ descricao: `− ${rotuloOutros}`, valor: reais(-resto) });
  return { linhas, [rotuloFinal]: reais(final) };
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
  if (nome === 'sobra_listar_gastos') {
    const a = z.object({ mes: competenciaSchema.optional(), quem: z.enum(['casa', 'eu', 'ela', 'todos']).default('todos'), so_compras: z.boolean().default(false) }).parse(args ?? {});
    const mes = a.mes ?? hoje().slice(0, 7);
    const todos = (await itensDoMes(db, mes)).filter((i) => !a.so_compras || i.tipo === 'compra');
    const donos: Dono3[] = a.quem === 'todos' ? ['casa', 'eu', 'ela'] : [a.quem];
    const nomeDono = { casa: 'casa', eu: 'seus (Sidney)', ela: 'dela' } as const;
    const out: Record<string, unknown> = {};
    for (const d of donos) {
      const lista = todos.filter((i) => i.dono === d);
      out[nomeDono[d]] = { subtotal: reais(lista.reduce((s, i) => s + i.valor, 0)), itens: lista.map((i) => ({ descricao: i.descricao, tipo: i.tipo, valor: reais(i.valor), ...(i.detalhe ? { detalhe: i.detalhe } : {}) })) };
    }
    return JSON.stringify({ mes, ...out });
  }
  if (nome === 'sobra_composicao_livre') {
    const a = z.object({ mes: competenciaSchema.optional(), quem: z.enum(['casa', 'eu', 'ela', 'todos']).default('todos') }).parse(args ?? {});
    const mes = a.mes ?? hoje().slice(0, 7);
    const [pote, ant] = await Promise.all([carregarPote(db, mes), carregarPote(db, mesAnterior(mes))]);
    const d = disponivelDoMes(pote, ant);
    const itens = await itensDoMes(db, mes);
    const resp: Record<string, unknown> = { mes, ...(d.estimado ? { aviso: 'Mês sem salário lançado: o ponto de partida é uma estimativa pelo mês anterior.' } : {}) };
    if (a.quem === 'casa' || a.quem === 'todos') {
      const casa = itens.filter((i) => i.dono === 'casa');
      const confirmadas = casa.filter((i) => !i.pendente);
      const fixas = confirmadas.filter((i) => i.tipo === 'conta' || i.tipo === 'parcela');
      const cartoes = confirmadas.filter((i) => i.tipo === 'compra' && i.cartao);
      const diaADia = confirmadas.filter((i) => i.tipo === 'compra' && !i.cartao);
      const descontos: Linha[] = fixas.map((i) => ({ descricao: `${i.descricao}${i.detalhe && i.tipo === 'parcela' ? ' (' + i.detalhe + ')' : ''}`, valor: i.valor }));
      if (d.estimado) {
        for (const c of cartoes) descontos.push({ descricao: `${c.descricao} (cartão)`, valor: c.valor });
        if (pote.comprometido.deficit > 0) descontos.push({ descricao: 'Déficit do mês anterior', valor: pote.comprometido.deficit });
        descontos.push({ descricao: 'Gastos da casa do mês anterior (estimativa)', valor: ant.gastosCasa });
        resp.livre_da_casa = fechar({ descricao: 'Salários do mês anterior (estimativa)', valor: ant.entradas }, descontos, d.livre, 'livre_da_casa', 'Outros ajustes');
      } else {
        for (const g of diaADia) descontos.push({ descricao: g.descricao, valor: g.valor });
        for (const c of cartoes) descontos.push({ descricao: `${c.descricao} (cartão)`, valor: c.valor });
        if (pote.comprometido.deficit > 0) descontos.push({ descricao: 'Déficit do mês anterior', valor: pote.comprometido.deficit });
        resp.livre_da_casa = fechar({ descricao: 'Entradas (salários)', valor: pote.entradas }, descontos, d.livre, 'livre_da_casa', 'Outros ajustes');
      }
    }
    for (const q of ['eu', 'ela'] as const) {
      if (a.quem !== q && a.quem !== 'todos') continue;
      const meus = itens.filter((i) => i.dono === q && !i.pendente);
      const descontos: Linha[] = meus.map((i) => ({ descricao: `${i.descricao}${i.detalhe && i.tipo === 'parcela' ? ' (' + i.detalhe + ')' : ''}`, valor: i.valor }));
      if (q === 'eu') {
        const m = await db.query<{ s: number | null }>(`select coalesce(sum(valor),0) as s from goal_deposits where competencia = $1 and deleted_at is null`, [mes]);
        const guardado = Number(m.rows[0]?.s ?? 0);
        if (guardado > 0) descontos.push({ descricao: 'Guardado em metas neste mês', valor: guardado });
      }
      const metade = d.estimado ? (q === 'ela' ? Math.floor(d.livre / 2) : d.livre - Math.floor(d.livre / 2)) : pote.saldos[q];
      resp[q === 'eu' ? 'seu_saldo' : 'saldo_dela'] = fechar({ descricao: 'Sua metade do Livre'.replace('Sua', q === 'eu' ? 'Sua' : 'A dela'), valor: metade }, descontos, d.saldos[q], q === 'eu' ? 'seu_saldo' : 'saldo_dela', 'Outros ajustes');
    }
    return JSON.stringify(resp);
  }
  if (nome === 'sobra_categorias') {
    const { mes = hoje().slice(0, 7) } = mesOpc.parse(args ?? {});
    const atual = await categoriasDoMes(db, mes);
    const todas = await db.query<any>(`select nome, limite_mensal from categories where deleted_at is null order by nome`);
    return JSON.stringify({ mes, categorias: todas.rows.map((c) => ({
      nome: c.nome, limite_mensal: c.limite_mensal === null ? 'sem limite' : reais(Number(c.limite_mensal)), gasto_no_mes: reais(atual.get(c.nome)?.v ?? 0),
    })) });
  }
  if (nome === 'sobra_criar_categoria') {
    const a = z.object({ nome: z.string().trim().min(1).max(40), limite_reais: z.number().positive().max(10_000_000).optional() }).parse(args ?? {});
    const limite = a.limite_reais === undefined ? null : paraCentavos(a.limite_reais);
    const ja = await db.query<any>(`select id, nome from categories where lower(nome) = lower($1) and deleted_at is null`, [a.nome]);
    if (ja.rows.length) {
      if (limite !== null) await db.query(`update categories set limite_mensal = $2 where id = $1`, [ja.rows[0].id, limite]);
      return JSON.stringify({ criada: false, nome: ja.rows[0].nome, mensagem: limite !== null ? 'Já existia; limite atualizado.' : 'Já existia; nada mudou.' });
    }
    await db.query(`insert into categories (nome, limite_mensal) values ($1,$2)`, [a.nome, limite]);
    await auditar(db, 'mcp_criou_categoria', { detalhe: { nome: a.nome } });
    return JSON.stringify({ criada: true, nome: a.nome, limite_mensal: limite === null ? 'sem limite' : reais(limite) });
  }
  if (nome === 'sobra_simular_meta') {
    const a = z.object({
      valor_total_reais: z.number().positive().max(100_000_000), ate_mes: competenciaSchema.optional(),
      por_mes_reais: z.number().positive().max(100_000_000).optional(), ja_guardado_reais: z.number().min(0).max(100_000_000).default(0),
      quem: z.enum(['eu', 'ela']).default('eu'),
    }).parse(args ?? {});
    if (!a.ate_mes && !a.por_mes_reais) throw Object.assign(new Error('Informe ate_mes (para saber quanto guardar por mês) ou por_mes_reais (para saber quando chega lá).'), { issues: [{ path: ['ate_mes'], message: 'falta ate_mes ou por_mes_reais' }] });
    const mes = hoje().slice(0, 7);
    const falta = Math.max(0, paraCentavos(a.valor_total_reais) - paraCentavos(a.ja_guardado_reais));
    const sim = simularMeta(falta, mes, { ate: a.ate_mes, porMes: a.por_mes_reais === undefined ? undefined : paraCentavos(a.por_mes_reais) });
    if (!sim) return JSON.stringify({ possivel: false, mensagem: 'Esse mês já passou. Escolha um mês a partir de agora.' });
    const [pote, ant] = await Promise.all([carregarPote(db, mes), carregarPote(db, mesAnterior(mes))]);
    const disp = disponivelDoMes(pote, ant);
    const c = simularCompra(disp, a.quem, sim.mensal);
    return JSON.stringify({
      falta_guardar: reais(falta), meses: sim.meses, ultimo_mes_de_deposito: sim.terminaEm,
      guardar_por_mes: reais(sim.mensal),
      cabe_no_saldo_deste_mes: { quem: a.quem, veredito: c.veredito, saldo_hoje: reais(c.disponivel), sobraria_depois_da_parcela: reais(c.restante), estimado: c.estimado },
      observacao: 'O saldo de hoje já desconta contas, parcelas e gastos do mês. Depósitos em metas saem do saldo de "eu". A parcela é arredondada para cima.',
    });
  }
  if (nome === 'sobra_criar_meta') {
    const a = z.object({ nome: z.string().trim().min(1).max(60), valor_total_reais: z.number().positive().max(100_000_000), ate_mes: competenciaSchema.optional(), confirmar: z.boolean().default(false) }).parse(args ?? {});
    const alvo = paraCentavos(a.valor_total_reais); centavosSchema.parse(alvo);
    const mes = hoje().slice(0, 7);
    const sim = a.ate_mes ? simularMeta(alvo, mes, { ate: a.ate_mes }) : null;
    if (a.ate_mes && !sim) return JSON.stringify({ criada: false, mensagem: 'Esse mês já passou. Escolha um mês a partir de agora.' });
    const resumo = { nome: a.nome, alvo: reais(alvo), prazo: a.ate_mes ?? 'sem prazo', ...(sim ? { guardar_por_mes: reais(sim.mensal), meses: sim.meses } : {}) };
    if (!a.confirmar) return JSON.stringify({ criada: false, mensagem: 'Prévia. Mostre ao usuário e chame de novo com confirmar=true se ele aprovar.', meta: resumo });
    const ja = await db.query(`select 1 from goals where lower(nome) = lower($1) and deleted_at is null limit 1`, [a.nome]);
    if (ja.rows.length) return JSON.stringify({ criada: false, mensagem: 'Já existe uma meta com esse nome. Escolha outro nome.' });
    await db.query(`insert into goals (nome, alvo, prazo) values ($1,$2,$3)`, [a.nome, alvo, a.ate_mes ?? null]);
    await auditar(db, 'mcp_criou_meta', { detalhe: { nome: a.nome } });
    return JSON.stringify({ criada: true, meta: resumo });
  }
  if (nome === 'sobra_cartoes') {
    const { mes = hoje().slice(0, 7) } = mesOpc.parse(args ?? {});
    const r = await cartoesDoMes(db, mes);
    const titular = (c: any) => (c.titular === 'eu' ? 'seu' : c.titular === 'ela' ? 'dela' : c.quem ?? 'de outra pessoa');
    return JSON.stringify({
      mes, total_das_faturas: reais(r.totalFaturas), compras_no_cartao_sem_cartao_definido: reais(r.semCartaoDefinido),
      cartoes: r.cartoes.map((c) => ({
        nome: c.nome, de_quem: titular(c), fatura_do_mes: reais(c.fatura), parte_do_total_pct: c.participacaoPct,
        limite: c.limite === null ? 'sem limite' : reais(c.limite), limite_usado: reais(c.usado),
        ...(c.disponivel === null ? {} : { limite_disponivel: reais(c.disponivel), usou_do_limite_pct: c.usoPct }),
      })),
      observacao: 'Limite usado = compras de agora em diante + dívidas ainda não pagas no cartão (aproximação: o app não sabe quando a fatura é paga).',
    });
  }
  if (nome === 'sobra_editar_cartao') {
    const a = z.object({ cartao: z.string().trim().min(1), novo_nome: z.string().trim().min(1).max(40).optional(), titular: z.enum(['eu', 'ela', 'outro']).optional(), quem: z.string().trim().max(40).optional(), limite_reais: z.number().min(0).max(10_000_000).optional() }).parse(args ?? {});
    const c = await db.query<any>(`select id, nome, titular, quem from cards where lower(nome) = lower($1) and deleted_at is null`, [a.cartao]);
    if (!c.rows.length) throw Object.assign(new Error(`Cartão inexistente: ${a.cartao}.`), { issues: [{ path: ['cartao'], message: 'não existe' }] });
    const atual = c.rows[0];
    const titular = a.titular ?? atual.titular;
    const quem = titular === 'outro' ? (a.quem ?? atual.quem ?? null) : null;
    await db.query(
      `update cards set nome = $2, titular = $3, quem = $4, limite = case when $5::boolean then $6 else limite end where id = $1`,
      [atual.id, a.novo_nome ?? atual.nome, titular, quem, a.limite_reais !== undefined, a.limite_reais ? paraCentavos(a.limite_reais) : null]);
    await auditar(db, 'mcp_editou_cartao', { detalhe: { nome: atual.nome } });
    return JSON.stringify({ editado: true, nome: a.novo_nome ?? atual.nome, titular, quem });
  }
  if (nome === 'sobra_remover_gasto') {
    const a = z.object({ mes: competenciaSchema.optional(), busca: z.string().trim().max(60).optional(), valor_reais: z.number().positive().optional(), confirmar: z.boolean().default(false) }).parse(args ?? {});
    if (!a.busca && a.valor_reais === undefined) throw Object.assign(new Error('Informe busca ou valor_reais para saber qual gasto remover.'), { issues: [{ path: ['busca'], message: 'obrigatório' }] });
    const mes = a.mes ?? hoje().slice(0, 7);
    const like = a.busca ? `%${a.busca.replace(/[%_\\]/g, '\\$&')}%` : '%';
    const v = a.valor_reais === undefined ? null : paraCentavos(a.valor_reais);
    const r = await db.query<any>(
      `select id, estabelecimento as descricao, valor, dono, data from transactions
       where deleted_at is null and competencia = $1 and estabelecimento ilike $2 and ($3::bigint is null or valor = $3::bigint) order by data`, [mes, like, v]);
    if (a.confirmar && r.rows.length) {
      await db.query(`update transactions set deleted_at = now() where id = any($1::uuid[])`, [r.rows.map((x) => x.id)]);
      await auditar(db, 'mcp_removeu_gasto', { detalhe: { mes, qtde: r.rows.length } });
    }
    return JSON.stringify({
      removido: a.confirmar && r.rows.length > 0, mes, quantidade: r.rows.length, total: reais(r.rows.reduce((t, x) => t + Number(x.valor), 0)),
      itens: r.rows.map((x) => ({ descricao: x.descricao, valor: reais(Number(x.valor)), dono: x.dono, data: x.data })),
      ...(a.confirmar ? {} : { proximo_passo: r.rows.length ? 'Mostre ao usuário e, se ele aprovar, chame de novo com confirmar=true.' : 'Nada encontrado com esse filtro.' }),
    });
  }
  if (nome === 'sobra_alocar_cartao') {
    const a = z.object({
      cartao: z.string().trim().max(40).optional(), mes: competenciaSchema.optional(), busca: z.string().trim().max(60).optional(),
      incluir_ja_alocados: z.boolean().default(false), confirmar: z.boolean().default(false),
    }).parse(args ?? {});
    const mes = a.mes ?? hoje().slice(0, 7);
    let alvo: { id: string; nome: string } | null = null;
    if (a.cartao) {
      const c = await db.query<any>(`select id, nome from cards where lower(nome) = lower($1) and deleted_at is null`, [a.cartao]);
      if (!c.rows.length) throw Object.assign(new Error(`Cartão inexistente: ${a.cartao}. Crie antes com sobra_criar_cartao.`), { issues: [{ path: ['cartao'], message: 'não existe' }] });
      alvo = c.rows[0];
    }
    const like = a.busca ? `%${a.busca.replace(/[%_\\]/g, '\\$&')}%` : '%';
    const filtroCartao = a.incluir_ja_alocados ? '' : 'and card_id is null';
    const gs = await db.query<any>(
      `select id, estabelecimento as descricao, valor, dono from transactions
       where deleted_at is null and status = 'confirmada' and competencia = $1 and estabelecimento ilike $2 ${filtroCartao} order by data`, [mes, like]);
    const ds = await db.query<any>(
      `select id, coalesce(descricao, 'Dívida') as descricao, saldo as valor, dono from debts
       where deleted_at is null and forma = 'cartao' and coalesce(vence, origem) = $1 and coalesce(descricao, 'Dívida') ilike $2 ${filtroCartao} order by created_at`, [mes, like]);
    const itens = [...gs.rows.map((r) => ({ tipo: 'gasto', ...r })), ...ds.rows.map((r) => ({ tipo: 'divida', ...r }))];
    if (a.confirmar && itens.length) {
      await db.query(`update transactions set card_id = $1 where id = any($2::uuid[])`, [alvo?.id ?? null, gs.rows.map((r) => r.id)]);
      await db.query(`update debts set card_id = $1 where id = any($2::uuid[])`, [alvo?.id ?? null, ds.rows.map((r) => r.id)]);
      await auditar(db, 'mcp_alocou_cartao', { detalhe: { cartao: alvo?.nome ?? null, mes, qtde: itens.length } });
    }
    return JSON.stringify({
      gravado: a.confirmar && itens.length > 0, cartao: alvo?.nome ?? 'nenhum (tirar do cartão)', mes,
      quantidade: itens.length, total: reais(itens.reduce((t, i) => t + Number(i.valor), 0)),
      itens: itens.map((i) => ({ tipo: i.tipo, descricao: i.descricao, valor: reais(Number(i.valor)), dono: i.dono })),
      ...(a.confirmar ? {} : { proximo_passo: itens.length ? 'Mostre ao usuário e, se ele aprovar, chame de novo com confirmar=true.' : 'Nada encontrado com esse filtro.' }),
    });
  }
  if (nome === 'sobra_criar_cartao') {
    const a = z.object({ nome: z.string().trim().min(1).max(40), titular: z.enum(['eu', 'ela', 'outro']).default('eu'), quem: z.string().trim().max(40).optional(), limite_reais: z.number().positive().max(10_000_000).optional() }).parse(args ?? {});
    const limite = a.limite_reais === undefined ? null : paraCentavos(a.limite_reais);
    const ja = await db.query<any>(`select id, nome from cards where lower(nome) = lower($1) and deleted_at is null`, [a.nome]);
    if (ja.rows.length) {
      if (limite !== null) await db.query(`update cards set limite = $2 where id = $1`, [ja.rows[0].id, limite]);
      return JSON.stringify({ criado: false, nome: ja.rows[0].nome, mensagem: limite !== null ? 'Já existia; limite atualizado.' : 'Já existia; nada mudou.' });
    }
    await db.query(`insert into cards (nome, titular, quem, limite) values ($1,$2,$3,$4)`, [a.nome, a.titular, a.titular === 'outro' ? a.quem ?? null : null, limite]);
    await auditar(db, 'mcp_criou_cartao', { detalhe: { nome: a.nome } });
    return JSON.stringify({ criado: true, nome: a.nome, titular: a.titular, limite: limite === null ? 'sem limite' : reais(limite) });
  }
  if (nome === 'sobra_lancar_gastos') {
    const a = lancarArgs.parse(args);
    const cartoes = new Map((await db.query<any>(`select id, nome from cards where deleted_at is null`)).rows.map((c) => [String(c.nome).toLowerCase(), c.id as string]));
    const semCartao = [...new Set(a.itens.map((i) => i.cartao).filter((c): c is string => !!c && !cartoes.has(c.toLowerCase())))];
    if (a.confirmar && semCartao.length) throw Object.assign(new Error(`Cartão inexistente: ${semCartao.join(', ')}. Crie antes com sobra_criar_cartao e nada foi lançado.`), { issues: [{ path: ['cartao'], message: `não existe: ${semCartao.join(', ')}` }] });
    const cats = new Map((await db.query<any>(`select id, nome from categories where deleted_at is null`)).rows.map((c) => [String(c.nome).toLowerCase(), c.id as string]));
    const semCategoria = [...new Set(a.itens.map((i) => i.categoria).filter((c): c is string => !!c && !cats.has(c.toLowerCase())))];
    if (a.confirmar && semCategoria.length) throw Object.assign(new Error(`Categoria inexistente: ${semCategoria.join(', ')}. Crie antes com sobra_criar_categoria e nada foi lançado.`), { issues: [{ path: ['categoria'], message: `não existe: ${semCategoria.join(', ')}` }] });
    const linhas = a.itens.map((i) => {
      const valor = paraCentavos(i.valor_reais);
      centavosSchema.parse(valor);
      const dia = i.data ?? hoje();
      const comp = (i.vencimento ?? dia).slice(0, 7);
      const hash = createHash('sha1').update(`${valor}|${i.descricao.trim().toLowerCase()}|${dia}`).digest('hex');
      return { valor, descricao: i.descricao.trim(), dono: i.dono, data: dia, vencimento: i.vencimento ?? null, competencia: comp, hash, cartao: i.cartao ?? null, cardId: i.cartao ? cartoes.get(i.cartao.toLowerCase()) ?? null : null, categoria: i.categoria ?? null, categoriaId: i.categoria ? cats.get(i.categoria.toLowerCase()) ?? null : null };
    });
    const duplicadas = new Set<string>();
    for (const l of linhas) {
      const r = await db.query(`select 1 from transactions where dedup_hash = $1 and deleted_at is null limit 1`, [l.hash]);
      if (r.rows.length) duplicadas.add(l.hash);
    }
    const resumo = linhas.map((l) => ({
      descricao: l.descricao, valor: reais(l.valor), dono: l.dono, data: l.data, pesa_no_mes: l.competencia,
      ...(l.categoria ? { categoria: l.categoria } : {}),
      ...(l.cartao ? { cartao: l.cartao, ...(l.cardId ? {} : { cartao_inexistente: 'crie antes com sobra_criar_cartao' }) } : {}),
      ...(duplicadas.has(l.hash) ? { atencao: 'parece já lançado (mesmo valor, nome e dia)' } : {}),
      ...(l.categoria && !l.categoriaId ? { categoria_inexistente: 'crie antes com sobra_criar_categoria' } : {}),
    }));
    if (!a.confirmar) return JSON.stringify({ gravado: false, mensagem: 'Prévia. Mostre ao usuário e chame de novo com confirmar=true se ele aprovar.', total: reais(linhas.reduce((s, l) => s + l.valor, 0)), itens: resumo });
    await db.tx(async (t) => {
      for (const l of linhas) {
        await t.query(
          `insert into transactions (valor, estabelecimento, dono, data, vencimento, competencia, origem, status, dedup_hash, category_id, card_id)
           values ($1,$2,$3,$4,$5,$6,'manual','confirmada',$7,$8,$9)`,
          [l.valor, l.descricao, l.dono, l.data, l.vencimento, l.competencia, l.hash, l.categoriaId, l.cardId]);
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
