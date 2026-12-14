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
    `select d.id, p.id as "pessoaId", p.nome as pessoa, d.forma, d.total, d.saldo, d.descricao, d.parcelas, d.dono, d.origem, d.vence, d.card_id as "cardId"
     from debts d join people p on p.id = d.person_id where d.deleted_at is null order by p.nome, d.created_at`)).rows.map(fmt));
  app.post('/debts', async (req, rep) => {
    const b = z.object({ pessoaId: uuid, forma: z.enum(['cartao', 'pix']), total: centavos, descricao: z.string().max(100).optional(), parcelas: z.number().int().min(1).max(120).optional(),
      dono: z.enum(['eu', 'ela']).default('eu'), origem: competencia.optional(), vence: competencia.optional(), cardId: uuid.optional() }).parse(req.body);
    if (b.cardId && !(await db.query(`select 1 from cards where id = $1 and deleted_at is null`, [b.cardId])).rows.length) throw naoEncontrado('Cartão');
    const p = await db.query(`select 1 from people where id = $1 and deleted_at is null`, [b.pessoaId]);
    if (!p.rows.length) throw naoEncontrado('Pessoa');
    return rep.code(201).send((await db.query(
      `insert into debts (person_id, forma, total, saldo, descricao, parcelas, dono, origem, vence, card_id) values ($1,$2,$3,$3,$4,$5,$6,$7,$8,$9) returning id`,
      [b.pessoaId, b.forma, b.total, b.descricao ?? null, b.parcelas ?? null, b.dono, b.origem ?? null, b.vence ?? null, b.cardId ?? null])).rows[0]);
  });
  // Edita a dívida (inclusive paga): valor, forma, descrição, quem paga e meses. O saldo é recalculado pelos pagamentos que existem.
  app.patch('/debts/:id', async (req) => {
    const { id } = idParams.parse(req.params);
    const b = z.object({
      dono: z.enum(['eu', 'ela']).optional(), origem: competencia.nullable().optional(), vence: competencia.nullable().optional(),
      descricao: z.string().max(100).nullable().optional(), total: centavos.optional(), forma: z.enum(['cartao', 'pix']).optional(),
      cardId: uuid.nullable().optional(),
    }).parse(req.body);
    if (b.cardId && !(await db.query(`select 1 from cards where id = $1 and deleted_at is null`, [b.cardId])).rows.length) throw naoEncontrado('Cartão');
    await db.tx(async (t) => {
      const d = await t.query<any>(`select total from debts where id = $1 and deleted_at is null for update`, [id]);
      if (!d.rows.length) throw naoEncontrado('Dívida');
      const pago = n((await t.query<any>(`select coalesce(sum(valor),0) as s from debt_payments where debt_id = $1 and deleted_at is null`, [id])).rows[0].s);
      const total = b.total ?? n(d.rows[0].total);
      if (total < pago) throw new ErroApp(409, 'O valor total não pode ser menor que o que já foi pago. Reabra a dívida antes.');
      await t.query(
        `update debts set dono = coalesce($2::text, dono), origem = case when $3::boolean then $4::text::competencia else origem end,
           vence = case when $5::boolean then $6::text::competencia else vence end, descricao = case when $7::boolean then $8::text else descricao end,
           forma = coalesce($9::text, forma), total = $10::bigint, saldo = $10::bigint - $11::bigint,
           card_id = case when $12::boolean then $13::uuid else card_id end where id = $1`,
        [id, b.dono ?? null, b.origem !== undefined, b.origem ?? null, b.vence !== undefined, b.vence ?? null,
          b.descricao !== undefined, b.descricao ?? null, b.forma ?? null, total, pago, b.cardId !== undefined, b.cardId ?? null]);
    });
    return { id };
  });
  // Desfaz todos os pagamentos: a dívida volta a ficar em aberto, sem criar nada novo.
  app.post('/debts/:id/reopen', async (req) => {
    const { id } = idParams.parse(req.params);
    await db.tx(async (t) => {
      const d = await t.query(`select 1 from debts where id = $1 and deleted_at is null for update`, [id]);
      if (!d.rows.length) throw naoEncontrado('Dívida');
      await t.query(`update debt_payments set deleted_at = now() where debt_id = $1 and deleted_at is null`, [id]);
      await t.query(`update debts set saldo = total where id = $1`, [id]);
    });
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
