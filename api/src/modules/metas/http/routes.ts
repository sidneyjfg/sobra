import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { n, type Db } from '../../../shared/db';
import { centavos, competencia, data, idParams, uuid } from '../../../shared/schemas';
import { planoCofrinho } from '../domain/cofrinho';
import { naoEncontrado } from '../../../shared/erros';
import { rotaApagar } from '../../../shared/rotas';

const mesAtual = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date()).slice(0, 7);

const fmt = (g: any, mes: string) => {
  const alvo = n(g.alvo), guardado = n(g.guardado), prazo: string | null = g.prazo ?? null;
  const plano = planoCofrinho(alvo, guardado, n(g.no_mes ?? 0), prazo, mes);
  return { id: g.id, nome: g.nome, alvo, guardado, falta: Math.max(0, alvo - guardado), prazo, ...(plano ?? {}) };
};

export const metasRoutes = (db: Db): FastifyPluginAsync => async (app) => {
  app.get('/goals', async () => {
    const mes = mesAtual();
    const r = await db.query(
      `select g.id, g.nome, g.alvo, g.guardado, g.prazo,
              coalesce((select sum(d.valor) from goal_deposits d where d.goal_id = g.id and d.deleted_at is null and d.competencia = $1), 0) as no_mes
         from goals g where g.deleted_at is null order by g.nome`, [mes]);
    return r.rows.map((g) => fmt(g, mes));
  });
  app.post('/goals', async (req, rep) => {
    const b = z.object({ nome: z.string().min(1).max(60), alvo: centavos, prazo: competencia.nullable().optional() }).parse(req.body);
    return rep.code(201).send((await db.query(`insert into goals (nome, alvo, prazo) values ($1,$2,$3) returning id`, [b.nome, b.alvo, b.prazo ?? null])).rows[0]);
  });
  app.patch('/goals/:id', async (req) => {
    const { id } = idParams.parse(req.params);
    const b = z.object({ nome: z.string().min(1).max(60).optional(), alvo: centavos.optional(), prazo: competencia.nullable().optional() }).parse(req.body);
    // prazo: ausente = não mexe; null = tira o prazo; AAAA-MM = define
    const r = await db.query(
      `update goals set nome = coalesce($2,nome), alvo = coalesce($3,alvo), prazo = case when $4::boolean then $5::competencia else prazo end
        where id = $1 and deleted_at is null returning id`,
      [id, b.nome ?? null, b.alvo ?? null, b.prazo !== undefined, b.prazo ?? null]);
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
