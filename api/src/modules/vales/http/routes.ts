import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { n, type Db } from '../../../shared/db';
import { centavos, data, idParams, uuid } from '../../../shared/schemas';
import { ErroApp, naoEncontrado } from '../../../shared/erros';
import { rotaApagar } from '../../../shared/rotas';

// Vales ficam fora do Pote: têm saldo próprio.
export const valesRoutes = (db: Db): FastifyPluginAsync => async (app) => {
  app.get('/vouchers', async () => (await db.query<any>(`select id, nome, saldo from vouchers where deleted_at is null order by nome`)).rows.map((v) => ({ ...v, saldo: n(v.saldo) })));
  app.post('/vouchers', async (req, rep) => {
    const b = z.object({ nome: z.string().min(1).max(40) }).parse(req.body);
    return rep.code(201).send((await db.query(`insert into vouchers (nome) values ($1) returning id`, [b.nome])).rows[0]);
  });
  rotaApagar(app, db, '/vouchers', 'vouchers', 'Vale');
  app.get('/vouchers/:id/moves', async (req) => {
    const { id } = idParams.parse(req.params);
    return (await db.query<any>(`select id, tipo, valor, onde, to_char(data,'YYYY-MM-DD') as data from voucher_moves where voucher_id = $1 and deleted_at is null order by data desc, created_at desc limit 200`, [id]))
      .rows.map((m) => ({ ...m, valor: n(m.valor) }));
  });
  app.post('/vouchers/:id/moves', async (req, rep) => {
    const { id } = idParams.parse(req.params);
    const b = z.object({ tipo: z.enum(['caiu', 'usei']), valor: centavos, onde: z.string().max(80).optional(), data, clientId: uuid.optional() }).parse(req.body);
    const out = await db.tx(async (t) => {
      const v = await t.query<any>(`select saldo from vouchers where id = $1 and deleted_at is null for update`, [id]);
      if (!v.rows.length) throw naoEncontrado('Vale');
      if (b.tipo === 'usei' && n(v.rows[0].saldo) < b.valor) throw new ErroApp(409, 'Saldo do vale insuficiente');
      const r = await t.query<{ id: string }>(
        `insert into voucher_moves (voucher_id, tipo, valor, onde, data, client_id) values ($1,$2,$3,$4,$5,$6) on conflict (client_id) do nothing returning id`,
        [id, b.tipo, b.valor, b.onde ?? null, b.data, b.clientId ?? null]);
      if (r.rows.length) await t.query(`update vouchers set saldo = saldo + $2 where id = $1`, [id, b.tipo === 'caiu' ? b.valor : -b.valor]);
      return r.rows[0]?.id ?? null;
    });
    return rep.code(201).send({ id: out, repetido: out === null });
  });
  app.delete('/voucher-moves/:id', async (req, rep) => {
    const { id } = idParams.parse(req.params);
    await db.tx(async (t) => {
      const r = await t.query<any>(`update voucher_moves set deleted_at = now() where id = $1 and deleted_at is null returning voucher_id, tipo, valor`, [id]);
      if (!r.rows.length) throw naoEncontrado('Movimento');
      const m = r.rows[0];
      await t.query(`update vouchers set saldo = greatest(saldo + $2, 0) where id = $1`, [m.voucher_id, m.tipo === 'caiu' ? -n(m.valor) : n(m.valor)]);
    });
    return rep.code(204).send();
  });
};
