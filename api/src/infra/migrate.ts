import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Db } from '../shared/db';

/** Cria as tabelas na primeira vez. Se já existem, não mexe em nada. */
export async function iniciarBanco(db: Db): Promise<'criado' | 'ja-existia'> {
  const r = await db.query(`select to_regclass('public.users') as t`);
  if (r.rows[0]?.t) return 'ja-existia';
  const sql = readFileSync(fileURLToPath(new URL('../../db/schema.sql', import.meta.url)), 'utf8');
  await db.query(sql);
  await db.query('insert into settings (id) values (1) on conflict do nothing');
  return 'criado';
}
