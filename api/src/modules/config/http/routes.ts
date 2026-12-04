import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import type { Db } from '../../../shared/db';

export const configRoutes = (db: Db): FastifyPluginAsync => async (app) => {
  app.get('/settings', async () => (await db.query(`select divisao, tema, to_char(hora_padrao,'HH24:MI') as "horaPadrao" from settings where id = 1`)).rows[0]);
  app.patch('/settings', async (req) => {
    const b = z.object({ divisao: z.enum(['meio', 'proporcional']).optional(), tema: z.enum(['claro', 'escuro', 'sistema']).optional(),
      horaPadrao: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional() }).parse(req.body);
    await db.query(`update settings set divisao = coalesce($1,divisao), tema = coalesce($2,tema), hora_padrao = coalesce($3::time,hora_padrao) where id = 1`,
      [b.divisao ?? null, b.tema ?? null, b.horaPadrao ?? null]);
    return (await db.query(`select divisao, tema, to_char(hora_padrao,'HH24:MI') as "horaPadrao" from settings where id = 1`)).rows[0];
  });
  // Cadastra o aparelho para receber avisos (FCM).
  app.post('/devices', async (req, rep) => {
    const b = z.object({ fcmToken: z.string().min(20).max(500) }).parse(req.body);
    await db.query(`insert into devices (user_id, fcm_token) values ($1,$2) on conflict (fcm_token) do update set user_id = excluded.user_id, deleted_at = null`, [req.user.sub, b.fcmToken]);
    return rep.code(204).send();
  });
  app.delete('/devices', async (req, rep) => {
    const b = z.object({ fcmToken: z.string().min(20).max(500) }).parse(req.body);
    await db.query(`update devices set deleted_at = now() where fcm_token = $1 and user_id = $2`, [b.fcmToken, req.user.sub]);
    return rep.code(204).send();
  });
};
