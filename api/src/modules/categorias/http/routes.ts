import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { n, type Db } from '../../../shared/db';
import { centavos, idParams, mesParams } from '../../../shared/schemas';
import { ErroApp, naoEncontrado } from '../../../shared/erros';
import { rotaApagar } from '../../../shared/rotas';
import { nivelLimite } from '../../pote/domain/pote';

const corpo = z.object({ nome: z.string().min(1).max(40), limiteMensal: centavos.nullable().optional(), alerta80: z.boolean().optional(), alerta100: z.boolean().optional() });

export const categoriasRoutes = (db: Db): FastifyPluginAsync => async (app) => {
  // Gasto do mês por categoria, com o nível do limite (ok, 80% ou estourou).
  app.get('/months/:mes/categories', async (req) => {
    const { mes } = mesParams.parse(req.params);
    const r = await db.query<any>(
      `select c.id, c.nome, c.limite_mensal as "limiteMensal", c.alerta_80 as "alerta80", c.alerta_100 as "alerta100",
              coalesce(sum(t.valor) filter (where t.status = 'confirmada'), 0) as gasto
       from categories c left join transactions t on t.category_id = c.id and t.competencia = $1 and t.deleted_at is null
       where c.deleted_at is null group by c.id order by c.nome`, [mes]);
    return r.rows.map((c) => {
      const limite = c.limiteMensal === null ? null : n(c.limiteMensal);
      return { ...c, limiteMensal: limite, gasto: n(c.gasto), nivel: nivelLimite(n(c.gasto), limite) };
    });
  });
  app.post('/categories', async (req, rep) => {
    const b = corpo.parse(req.body);
    try {
      const r = await db.query(`insert into categories (nome, limite_mensal, alerta_80, alerta_100) values ($1,$2,coalesce($3,true),coalesce($4,true)) returning id`,
        [b.nome, b.limiteMensal ?? null, b.alerta80 ?? null, b.alerta100 ?? null]);
      return rep.code(201).send(r.rows[0]);
    } catch (e: any) { if (e?.code === '23505') throw new ErroApp(409, 'Já existe uma categoria com esse nome'); throw e; }
  });
  app.patch('/categories/:id', async (req) => {
    const { id } = idParams.parse(req.params);
    const b = corpo.partial().parse(req.body);
    const r = await db.query(
      `update categories set nome = coalesce($2,nome), limite_mensal = case when $3::boolean then $4 else limite_mensal end,
         alerta_80 = coalesce($5,alerta_80), alerta_100 = coalesce($6,alerta_100) where id = $1 and deleted_at is null returning id`,
      [id, b.nome ?? null, b.limiteMensal !== undefined, b.limiteMensal ?? null, b.alerta80 ?? null, b.alerta100 ?? null]);
    if (!r.rows.length) throw naoEncontrado('Categoria');
    return { id };
  });
  rotaApagar(app, db, '/categories', 'categories', 'Categoria');
};
