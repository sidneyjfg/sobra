import { randomUUID } from 'node:crypto';
import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Db } from '../../../shared/db';
import { ErroApp } from '../../../shared/erros';
import { auditar } from '../../../shared/auditoria';
import { sha256, tokenAleatorio } from '../../../shared/cripto';
import type { VerificadorGoogle } from '../../../infra/google';

export const ACCESS_SEGUNDOS = 15 * 60; // token de acesso: 15 minutos
const REFRESH_DIAS = 30;

declare module '@fastify/jwt' {
  interface FastifyJWT { payload: { sub: string; sid: string }; user: { sub: string; sid: string } }
}

const limiteAuth = { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } };

export const authRoutes = (db: Db, verificar: VerificadorGoogle, permitidos: string[]): FastifyPluginAsync => async (app) => {
  const meta = (req: FastifyRequest) => ({ ip: req.ip, ua: String(req.headers['user-agent'] ?? '').slice(0, 200) });

  async function abrirSessao(userId: string, familyId: string, req: FastifyRequest) {
    const refresh = tokenAleatorio();
    const id = randomUUID();
    const m = meta(req);
    await db.query(
      `insert into sessions (id, family_id, user_id, refresh_hash, expires_at, ip, user_agent)
       values ($1,$2,$3,$4, now() + ($5 || ' days')::interval, $6, $7)`,
      [id, familyId, userId, sha256(refresh), String(REFRESH_DIAS), m.ip, m.ua]);
    const accessToken = app.jwt.sign({ sub: userId, sid: id });
    return { accessToken, refreshToken: refresh, expiresIn: ACCESS_SEGUNDOS };
  }

  app.post('/auth/google', limiteAuth, async (req) => {
    const { idToken } = z.object({ idToken: z.string().min(10).max(4096) }).parse(req.body);
    let perfil;
    try { perfil = await verificar(idToken); } catch {
      await auditar(db, 'login_invalido', { ip: req.ip });
      throw new ErroApp(401, 'Login do Google inválido');
    }
    if (!permitidos.includes(perfil.email)) {
      await auditar(db, 'login_negado', { ip: req.ip, detalhe: { email: perfil.email } });
      throw new ErroApp(403, 'Este e-mail não tem acesso');
    }
    const u = await db.query<{ id: string }>(
      `insert into users (email, google_sub, nome) values ($1,$2,$3)
       on conflict (google_sub) do update set nome = excluded.nome returning id`,
      [perfil.email, perfil.sub, perfil.nome]);
    const userId = u.rows[0]!.id;
    await auditar(db, 'login', { userId, ip: req.ip });
    return { ...(await abrirSessao(userId, randomUUID(), req)), usuario: { email: perfil.email, nome: perfil.nome } };
  });

  // Troca o refresh por um novo par. O refresh antigo morre na hora.
  // Se um refresh já usado aparecer de novo, alguém copiou o token: derruba a sessão inteira.
  app.post('/auth/refresh', limiteAuth, async (req) => {
    const { refreshToken } = z.object({ refreshToken: z.string().min(20).max(200) }).parse(req.body);
    const r = await db.query<any>(
      `select id, family_id, user_id, expires_at < now() as expirado, rotated_at, revoked_at from sessions where refresh_hash = $1`,
      [sha256(refreshToken)]);
    const s = r.rows[0];
    if (!s) throw new ErroApp(401, 'Sessão inválida');
    if (s.rotated_at || s.revoked_at) {
      await db.query(`update sessions set revoked_at = now() where family_id = $1 and revoked_at is null`, [s.family_id]);
      await auditar(db, 'refresh_reuso', { userId: s.user_id, ip: req.ip });
      throw new ErroApp(401, 'Sessão encerrada por segurança. Entre de novo.');
    }
    if (s.expirado) throw new ErroApp(401, 'Sessão expirada');
    const novo = await db.tx(async (t) => {
      const marcou = await t.query(`update sessions set rotated_at = now() where id = $1 and rotated_at is null returning id`, [s.id]);
      if (!marcou.rows.length) return null; // dois pedidos ao mesmo tempo: só um passa
      return true;
    });
    if (!novo) throw new ErroApp(401, 'Sessão inválida');
    await auditar(db, 'refresh', { userId: s.user_id, ip: req.ip });
    return abrirSessao(s.user_id, s.family_id, req);
  });
};

/** Rotas que exigem estar logado. */
export const sessaoRoutes = (db: Db): FastifyPluginAsync => async (app) => {
  app.post('/auth/logout', async (req, rep) => {
    await db.query(
      `update sessions set revoked_at = now() where family_id = (select family_id from sessions where id = $1) and revoked_at is null`, [req.user.sid]);
    await auditar(db, 'logout', { userId: req.user.sub, ip: req.ip });
    return rep.code(204).send();
  });
  // "Sair de todos os aparelhos": use se achar que um token vazou.
  app.post('/auth/logout-all', async (req, rep) => {
    await db.query(`update sessions set revoked_at = now() where user_id = $1 and revoked_at is null`, [req.user.sub]);
    await auditar(db, 'logout_todos', { userId: req.user.sub, ip: req.ip });
    return rep.code(204).send();
  });
  app.get('/auth/sessions', async (req) => (await db.query(
    `select id, ip, user_agent as "userAgent", created_at as "criadaEm", id = $2 as atual from sessions
     where user_id = $1 and revoked_at is null and rotated_at is null and expires_at > now() order by created_at desc`,
    [req.user.sub, req.user.sid])).rows);
};
