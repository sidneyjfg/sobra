import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { n, type Db } from '../../../shared/db';
import { centavos, idParams, mesParams } from '../../../shared/schemas';
import { ErroApp, naoEncontrado } from '../../../shared/erros';
import { rotaApagar } from '../../../shared/rotas';
import { resumirCartoes } from '../domain/cartoes';

const mesAtual = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date()).slice(0, 7);

const corpo = z.object({
  nome: z.string().trim().min(1).max(40),
  titular: z.enum(['eu', 'ela', 'outro']).default('eu'),
  quem: z.string().trim().max(40).nullable().optional(),
  limite: centavos.nullable().optional(),
});

/** Cartões do mês: fatura, limite usado e quanto cada um pesa no total. */
export async function cartoesDoMes(db: Db, mes: string) {
  const hoje = mesAtual();
  const cartoes = await db.query<any>(`select id, nome, titular, quem, limite from cards where deleted_at is null order by nome`);
  const fatTx = await db.query<any>(
    `select card_id, sum(valor) as s from transactions where card_id is not null and competencia = $1 and status = 'confirmada' and deleted_at is null group by card_id`, [mes]);
  const fatDiv = await db.query<any>(
    `select card_id, sum(total) as s from debts where card_id is not null and coalesce(vence, origem) = $1 and deleted_at is null group by card_id`, [mes]);
  const usoTx = await db.query<any>(
    `select card_id, sum(valor) as s from transactions where card_id is not null and competencia >= $1 and status = 'confirmada' and deleted_at is null group by card_id`, [hoje]);
  const usoDiv = await db.query<any>(`select card_id, sum(saldo) as s from debts where card_id is not null and deleted_at is null group by card_id`);
  const soma = (r: any, id: string) => n(r.rows.find((x: any) => x.card_id === id)?.s ?? 0);
  const base = cartoes.rows.map((c) => ({
    id: c.id as string, nome: c.nome as string, titular: c.titular, quem: c.quem ?? null, limite: c.limite === null ? null : n(c.limite),
    fatura: soma(fatTx, c.id) + soma(fatDiv, c.id), usado: soma(usoTx, c.id) + soma(usoDiv, c.id),
  }));
  const semTx = await db.query<any>(`select coalesce(sum(valor),0) as s from transactions where card_id is null and vencimento is not null and competencia = $1 and status = 'confirmada' and deleted_at is null`, [mes]);
  const semDiv = await db.query<any>(`select coalesce(sum(total),0) as s from debts where card_id is null and forma = 'cartao' and coalesce(vence, origem) = $1 and deleted_at is null`, [mes]);
  const lista = resumirCartoes(base);
  return { competencia: mes, cartoes: lista, totalFaturas: lista.reduce((s, c) => s + c.fatura, 0), semCartaoDefinido: n(semTx.rows[0].s) + n(semDiv.rows[0].s) };
}

export const cartoesRoutes = (db: Db): FastifyPluginAsync => async (app) => {
  app.get('/months/:mes/cards', async (req) => cartoesDoMes(db, mesParams.parse(req.params).mes));

  app.get('/cards', async () => (await db.query<any>(`select id, nome, titular, quem, limite from cards where deleted_at is null order by nome`)).rows
    .map((c) => ({ ...c, limite: c.limite === null ? null : n(c.limite) })));

  app.post('/cards', async (req, rep) => {
    const b = corpo.parse(req.body);
    try {
      const r = await db.query(`insert into cards (nome, titular, quem, limite) values ($1,$2,$3,$4) returning id`,
        [b.nome, b.titular, b.titular === 'outro' ? b.quem ?? null : null, b.limite ?? null]);
      return rep.code(201).send(r.rows[0]);
    } catch (e: any) { if (e?.code === '23505') throw new ErroApp(409, 'Já existe um cartão com esse nome'); throw e; }
  });

  app.patch('/cards/:id', async (req) => {
    const { id } = idParams.parse(req.params);
    const b = corpo.partial().extend({ titular: z.enum(['eu', 'ela', 'outro']).optional() }).parse(req.body);
    const r = await db.query(
      `update cards set nome = coalesce($2,nome), titular = coalesce($3,titular),
         quem = case when $4::boolean then $5 else quem end, limite = case when $6::boolean then $7 else limite end
       where id = $1 and deleted_at is null returning id`,
      [id, b.nome ?? null, b.titular ?? null, b.quem !== undefined, b.quem ?? null, b.limite !== undefined, b.limite ?? null]);
    if (!r.rows.length) throw naoEncontrado('Cartão');
    return { id };
  });

  rotaApagar(app, db, '/cards', 'cards', 'Cartão');
};
