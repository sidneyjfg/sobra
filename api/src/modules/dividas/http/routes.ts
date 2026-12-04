import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { n, type Db } from '../../../shared/db';
import { centavos, competencia, data, idParams, uuid } from '../../../shared/schemas';
import { ErroApp, naoEncontrado } from '../../../shared/erros';
import { rotaApagar } from '../../../shared/rotas';

const fmt = (d: any) => ({ ...d, total: n(d.total), saldo: n(d.saldo) });

export const dividasRoutes = (db: Db): FastifyPluginAsync => async (app) => {
  // Dívidas por pessoa (quem te deve ou a quem você deve: terceiros cadastrados em /people).
  app.get('/debts', async () => (await db.query(
    `select d.id, p.id as "pessoaId", p.nome as pessoa, d.forma, d.total, d.saldo, d.descricao, d.parcelas, d.dono, d.origem, d.vence
     from debts d join people p on p.id = d.person_id where d.deleted_at is null order by p.nome, d.created_at`)).rows.map(fmt));
  app.post('/debts', async (req, rep) => {
    const b = z.object({ pessoaId: uuid, forma: z.enum(['cartao', 'pix']), total: centavos, descricao: z.string().max(100).optional(), parcelas: z.number().int().min(1).max(120).optional(),
      dono: z.enum(['eu', 'ela']).default('eu'), origem: competencia.optional(), vence: competencia.optional() }).parse(req.body);
    const p = await db.query(`select 1 from people where id = $1 and deleted_at is null`, [b.pessoaId]);
    if (!p.rows.length) throw naoEncontrado('Pessoa');
    return rep.code(201).send((await db.query(
      `insert into debts (person_id, forma, total, saldo, descricao, parcelas, dono, origem, vence) values ($1,$2,$3,$3,$4,$5,$6,$7,$8) returning id`,
      [b.pessoaId, b.forma, b.total, b.descricao ?? null, b.parcelas ?? null, b.dono, b.origem ?? null, b.vence ?? null])).rows[0]);
  });
  // Ajusta quem paga e os meses (para dívidas criadas antes desses campos existirem).
  app.patch('/debts/:id', async (req) => {
    const { id } = idParams.parse(req.params);
    const b = z.object({ dono: z.enum(['eu', 'ela']).optional(), origem: competencia.nullable().optional(), vence: competencia.nullable().optional(), descricao: z.string().max(100).optional() }).parse(req.body);
    const r = await db.query(
      `update debts set dono = coalesce($2, dono), origem = case when $3::boolean then $4 else origem end,
         vence = case when $5::boolean then $6 else vence end, descricao = coalesce($7, descricao)
       where id = $1 and deleted_at is null returning id`,
      [id, b.dono ?? null, b.origem !== undefined, b.origem ?? null, b.vence !== undefined, b.vence ?? null, b.descricao ?? null]);
    if (!r.rows.length) throw naoEncontrado('Dívida');
    return { id };
  });
  rotaApagar(app, db, '/debts', 'debts', 'Dívida');
  app.post('/debts/:id/payments', async (req, rep) => {
    const { id } = idParams.parse(req.params);
    const b = z.object({ valor: centavos, data, clientId: uuid.optional() }).parse(req.body);
    const out = await db.tx(async (t) => {
      const d = await t.query<any>(`select saldo from debts where id = $1 and deleted_at is null for update`, [id]);
      if (!d.rows.length) throw naoEncontrado('Dívida');
      if (b.valor > n(d.rows[0].saldo)) throw new ErroApp(409, 'O pagamento é maior que o saldo da dívida');
      const r = await t.query<{ id: string }>(`insert into debt_payments (debt_id, valor, data, client_id) values ($1,$2,$3,$4) on conflict (client_id) do nothing returning id`, [id, b.valor, b.data, b.clientId ?? null]);
      if (r.rows.length) await t.query(`update debts set saldo = saldo - $2 where id = $1`, [id, b.valor]);
      return r.rows[0]?.id ?? null;
    });
    return rep.code(201).send({ id: out, repetido: out === null });
  });
  app.delete('/debt-payments/:id', async (req, rep) => {
    const { id } = idParams.parse(req.params);
    await db.tx(async (t) => {
      const r = await t.query<any>(`update debt_payments set deleted_at = now() where id = $1 and deleted_at is null returning debt_id, valor`, [id]);
      if (!r.rows.length) throw naoEncontrado('Pagamento');
      await t.query(`update debts set saldo = least(saldo + $2, total) where id = $1`, [r.rows[0].debt_id, r.rows[0].valor]);
    });
    return rep.code(204).send();
  });
};
