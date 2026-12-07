import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { buildApp } from '../app';
import type { Db } from '../shared/db';
import { criarCofre } from '../shared/cripto';

const envolver = (p: { query: PGlite['query'] }): Db => ({
  query: async (sql, params) => ({ rows: (await p.query(sql, params as any[])).rows as any[] }),
  tx: async (fn) => (p as PGlite).transaction((t) => fn(envolver(t as any))),
});

export async function criarApp(emails = ['sidney@teste.com']) {
  const pg = new PGlite();
  await pg.exec(readFileSync(new URL('../../db/schema.sql', import.meta.url), 'utf8'));
  const db = envolver(pg);
  const app = await buildApp({
    db,
    jwtSecret: 'x'.repeat(40),
    emailsPermitidos: emails,
    cofre: criarCofre(Buffer.alloc(32, 9).toString('base64')),
    verificarGoogle: async (t) => {
      if (!t.startsWith('ok:')) throw new Error('invalido');
      const email = t.slice(3);
      return { sub: `sub-${email}`, email, nome: 'Teste' };
    },
  });
  const pedir = (method: string, url: string, token?: string, payload?: unknown) =>
    app.inject({ method: method as any, url, payload: payload as any, headers: token ? { authorization: `Bearer ${token}` } : {} });
  const entrar = async (email = 'sidney@teste.com') => {
    const r = await pedir('POST', '/auth/google', undefined, { idToken: `ok:${email}` });
    return r.json() as { accessToken: string; refreshToken: string };
  };
  return { app, db, pedir, entrar };
}
