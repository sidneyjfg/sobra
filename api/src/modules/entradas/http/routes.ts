import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { n, type Db } from '../../../shared/db';
import { centavos, competencia, data, idParams, mesParams } from '../../../shared/schemas';
import { ErroApp, naoEncontrado } from '../../../shared/erros';

const corpo = z.object({
  pessoa: z.enum(['eu', 'ela']),
  tipo: z.enum(['salario', 'extra', 'freela', '13o', 'outro']),
  valor: centavos,
  competencia,
  recebidoEm: data,
});
const SEL = `select i.id, p.tipo as pessoa, i.tipo, i.valor, i.competencia, to_char(i.recebido_em,'YYYY-MM-DD') as "recebidoEm"
  from incomes i join people p on p.id = i.person_id`;
const fmt = (r: any) => ({ ...r, valor: n(r.valor) });

export const entradasRoutes = (db: Db): FastifyPluginAsync => async (app) => {
  async function pessoaId(tipo: string) {
    const r = await db.query<{ id: string }>(`select id from people where tipo = $1 and deleted_at is null`, [tipo]);
    if (!r.rows[0]) throw new ErroApp(409, `Cadastre primeiro a pessoa "${tipo}" em /people`);
    return r.rows[0].id;
  }
  app.get('/months/:mes/incomes', async (req) => {
    const { mes } = mesParams.parse(req.params);
    return (await db.query(`${SEL} where i.competencia = $1 and i.deleted_at is null order by i.recebido_em`, [mes])).rows.map(fmt);
  });
  app.post('/incomes', async (req, rep) => {
    const b = corpo.parse(req.body);
    const r = await db.query<{ id: string }>(
      `insert into incomes (person_id, tipo, valor, competencia, recebido_em) values ($1,$2,$3,$4,$5) returning id`,
      [await pessoaId(b.pessoa), b.tipo, b.valor, b.competencia, b.recebidoEm]);
    return rep.code(201).send(fmt((await db.query(`${SEL} where i.id = $1`, [r.rows[0]!.id])).rows[0]));
  });
  app.patch('/incomes/:id', async (req) => {
    const { id } = idParams.parse(req.params);
    const b = corpo.partial().parse(req.body);
    const pid = b.pessoa ? await pessoaId(b.pessoa) : null;
    const r = await db.query(
      `update incomes set person_id = coalesce($2, person_id), tipo = coalesce($3, tipo), valor = coalesce($4, valor),
         competencia = coalesce($5, competencia), recebido_em = coalesce($6, recebido_em)
       where id = $1 and deleted_at is null returning id`,
      [id, pid, b.tipo ?? null, b.valor ?? null, b.competencia ?? null, b.recebidoEm ?? null]);
    if (!r.rows.length) throw naoEncontrado('Entrada');
    return fmt((await db.query(`${SEL} where i.id = $1`, [id])).rows[0]);
  });
  app.delete('/incomes/:id', async (req, rep) => {
    const { id } = idParams.parse(req.params);
    const r = await db.query(`update incomes set deleted_at = now() where id = $1 and deleted_at is null returning id`, [id]);
    if (!r.rows.length) throw naoEncontrado('Entrada');
    return rep.code(204).send();
  });
};
