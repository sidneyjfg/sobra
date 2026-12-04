import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { n, type Db } from '../../../shared/db';
import { centavos, data, idParams, uuid } from '../../../shared/schemas';
import { naoEncontrado } from '../../../shared/erros';
import { rotaApagar } from '../../../shared/rotas';

const fmt = (g: any) => ({ ...g, alvo: n(g.alvo), guardado: n(g.guardado), falta: Math.max(0, n(g.alvo) - n(g.guardado)) });

export const metasRoutes = (db: Db): FastifyPluginAsync => async (app) => {
  app.get('/goals', async () => (await db.query(`select id, nome, alvo, guardado from goals where deleted_at is null order by nome`)).rows.map(fmt));
  app.post('/goals', async (req, rep) => {
    const b = z.object({ nome: z.string().min(1).max(60), alvo: centavos }).parse(req.body);
    return rep.code(201).send((await db.query(`insert into goals (nome, alvo) values ($1,$2) returning id`, [b.nome, b.alvo])).rows[0]);
  });
  app.patch('/goals/:id', async (req) => {
    const { id } = idParams.parse(req.params);
    const b = z.object({ nome: z.string().min(1).max(60).optional(), alvo: centavos.optional() }).parse(req.body);
    const r = await db.query(`update goals set nome = coalesce($2,nome), alvo = coalesce($3,alvo) where id = $1 and deleted_at is null returning id`, [id, b.nome ?? null, b.alvo ?? null]);
    if (!r.rows.length) throw naoEncontrado('Meta');
    return { id };
  });
  rotaApagar(app, db, '/goals', 'goals', 'Meta');

  // Depósito sai do saldo de "eu" no mês (o Pote soma os depósitos da competência).
  app.post('/goals/:id/deposits', async (req, rep) => {
    const { id } = idParams.parse(req.params);
    const b = z.object({ valor: centavos, data, clientId: uuid.optional() }).parse(req.body);
    const out = await db.tx(async (t) => {
      const g = await t.query(`select id from goals where id = $1 and deleted_at is null for update`, [id]);
      if (!g.rows.length) throw naoEncontrado('Meta');
      const r = await t.query<{ id: string }>(
        `insert into goal_deposits (goal_id, valor, data, competencia, client_id) values ($1,$2,$3,$4,$5)
         on conflict (client_id) do nothing returning id`, [id, b.valor, b.data, b.data.slice(0, 7), b.clientId ?? null]);
      if (r.rows.length) await t.query(`update goals set guardado = guardado + $2 where id = $1`, [id, b.valor]);
      return r.rows[0]?.id ?? null; // repetido (mesmo clientId): não soma de novo
    });
    return rep.code(201).send({ id: out, repetido: out === null });
  });
  app.delete('/goal-deposits/:id', async (req, rep) => {
    const { id } = idParams.parse(req.params);
    await db.tx(async (t) => {
      const r = await t.query<any>(`update goal_deposits set deleted_at = now() where id = $1 and deleted_at is null returning goal_id, valor`, [id]);
      if (!r.rows.length) throw naoEncontrado('Depósito');
      await t.query(`update goals set guardado = greatest(guardado - $2, 0) where id = $1`, [r.rows[0].goal_id, r.rows[0].valor]);
    });
    return rep.code(204).send();
  });
};
