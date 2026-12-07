import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import type { Db } from '../../../shared/db';
import { idParams } from '../../../shared/schemas';
import { ErroApp, naoEncontrado } from '../../../shared/erros';

export const pessoasRoutes = (db: Db): FastifyPluginAsync => async (app) => {
  app.get('/people', async () => (await db.query(`select id, nome, tipo from people where deleted_at is null order by tipo, nome`)).rows);
  app.post('/people', async (req, rep) => {
    const b = z.object({ nome: z.string().min(1).max(60), tipo: z.enum(['eu', 'ela', 'terceiro']) }).parse(req.body);
    try {
      const r = await db.query(`insert into people (nome, tipo) values ($1,$2) returning id, nome, tipo`, [b.nome, b.tipo]);
      return rep.code(201).send(r.rows[0]);
    } catch (e: any) {
      if (e?.code === '23505') throw new ErroApp(409, `Já existe uma pessoa "${b.tipo}" ativa`);
      throw e;
    }
  });
  app.delete('/people/:id', async (req, rep) => {
    const { id } = idParams.parse(req.params);
    const r = await db.query(`update people set deleted_at = now() where id = $1 and deleted_at is null returning id`, [id]);
    if (!r.rows.length) throw naoEncontrado('Pessoa');
    return rep.code(204).send();
  });
};
