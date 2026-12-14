import { createHash } from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { n, type Db } from '../../../shared/db';
import { centavos, data, dono, idParams, mesParams, uuid } from '../../../shared/schemas';
import { ErroApp, naoEncontrado } from '../../../shared/erros';

const SEL = `select id, valor, estabelecimento, category_id as "categoriaId", card_id as "cardId", dono, to_char(data,'YYYY-MM-DD') as data,
  to_char(vencimento,'YYYY-MM-DD') as vencimento, competencia, origem, status from transactions`;
const fmt = (r: any) => ({ ...r, valor: n(r.valor) });

async function cartaoExiste(db: Db, id: string) {
  const r = await db.query(`select 1 from cards where id = $1 and deleted_at is null`, [id]);
  if (!r.rows.length) throw new ErroApp(400, 'Cartão não existe');
}

async function categoriaExiste(db: Db, id: string) {
  const r = await db.query(`select 1 from categories where id = $1 and deleted_at is null`, [id]);
  if (!r.rows.length) throw new ErroApp(400, 'Categoria não existe');
}

export const transacoesRoutes = (db: Db): FastifyPluginAsync => async (app) => {
  app.get('/months/:mes/transactions', async (req) => {
    const { mes } = mesParams.parse(req.params);
    return (await db.query(`${SEL} where competencia = $1 and deleted_at is null order by data desc, created_at desc`, [mes])).rows.map(fmt);
  });

  app.post('/transactions', async (req, rep) => {
    const b = z.object({
      valor: centavos, estabelecimento: z.string().min(1).max(80), dono: dono.default('casa'),
      data, vencimento: data.optional(), clientId: uuid.optional(), categoriaId: uuid.optional(), cardId: uuid.optional(),
      status: z.enum(['confirmada', 'a_classificar']).default('confirmada'),
    }).parse(req.body);
    // Cartão pesa no mês do vencimento; compra normal, no mês da compra.
    const comp = (b.vencimento ?? b.data).slice(0, 7);
    const hash = createHash('sha1').update(`${b.valor}|${b.estabelecimento.trim().toLowerCase()}|${b.data}`).digest('hex');
    if (b.categoriaId) await categoriaExiste(db, b.categoriaId);
    if (b.cardId) await cartaoExiste(db, b.cardId);
    const dup = await db.query(`select 1 from transactions where dedup_hash = $1 and deleted_at is null limit 1`, [hash]);
    const r = await db.query<{ id: string }>(
      `insert into transactions (valor, estabelecimento, dono, data, vencimento, competencia, origem, status, dedup_hash, client_id, category_id, card_id)
       values ($1,$2,$3,$4,$5,$6,'manual',$7,$8,$9,$10,$11)
       on conflict (client_id) do update set client_id = excluded.client_id returning id`,
      [b.valor, b.estabelecimento, b.dono, b.data, b.vencimento ?? null, comp, b.status, hash, b.clientId ?? null, b.categoriaId ?? null, b.cardId ?? null]);
    const t = fmt((await db.query(`${SEL} where id = $1`, [r.rows[0]!.id])).rows[0]);
    return rep.code(201).send({ ...t, possivelDuplicada: dup.rows.length > 0 });
  });

  app.patch('/transactions/:id', async (req) => {
    const { id } = idParams.parse(req.params);
    const b = z.object({ dono: dono.optional(), status: z.enum(['confirmada', 'a_classificar']).optional(),
      valor: centavos.optional(), estabelecimento: z.string().min(1).max(80).optional(), categoriaId: uuid.nullable().optional(), cardId: uuid.nullable().optional() }).parse(req.body);
    if (b.categoriaId) await categoriaExiste(db, b.categoriaId);
    if (b.cardId) await cartaoExiste(db, b.cardId);
    const r = await db.query(
      `update transactions set dono = coalesce($2, dono), status = coalesce($3, status),
         valor = coalesce($4, valor), estabelecimento = coalesce($5, estabelecimento),
         category_id = case when $6::boolean then $7 else category_id end,
         card_id = case when $8::boolean then $9 else card_id end
       where id = $1 and deleted_at is null returning id`,
      [id, b.dono ?? null, b.status ?? null, b.valor ?? null, b.estabelecimento ?? null, b.categoriaId !== undefined, b.categoriaId ?? null, b.cardId !== undefined, b.cardId ?? null]);
    if (!r.rows.length) throw naoEncontrado('Compra');
    return fmt((await db.query(`${SEL} where id = $1`, [id])).rows[0]);
  });

  app.delete('/transactions/:id', async (req, rep) => {
    const { id } = idParams.parse(req.params);
    const r = await db.query(`update transactions set deleted_at = now() where id = $1 and deleted_at is null returning id`, [id]);
    if (!r.rows.length) throw naoEncontrado('Compra');
    return rep.code(204).send();
  });
};
