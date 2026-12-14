import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Db } from '../shared/db';

/** Cria as tabelas na primeira vez. Se já existem, não mexe em nada. */
export async function iniciarBanco(db: Db): Promise<'criado' | 'ja-existia'> {
  const r = await db.query(`select to_regclass('public.users') as t`);
  if (r.rows[0]?.t) {
    // bancos criados antes: acrescenta o que foi surgindo (idempotente)
    await db.query(`alter table debts
      add column if not exists dono text not null default 'eu' check (dono in ('eu','ela')),
      add column if not exists origem competencia,
      add column if not exists vence competencia`);
    await db.query(`alter table goals add column if not exists prazo competencia`);
    await db.query(`create table if not exists cards (
      id uuid primary key default gen_random_uuid(), nome text not null,
      titular text not null default 'eu' check (titular in ('eu','ela','outro')), quem text,
      limite centavos check (limite is null or limite > 0),
      created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz)`);
    await db.query(`create unique index if not exists cards_nome on cards (lower(nome)) where deleted_at is null`);
    await db.query(`alter table transactions add column if not exists card_id uuid references cards(id)`);
    await db.query(`alter table debts add column if not exists card_id uuid references cards(id)`);
    return 'ja-existia';
  }
  const sql = readFileSync(fileURLToPath(new URL('../../db/schema.sql', import.meta.url)), 'utf8');
  await db.query(sql);
  await db.query('insert into settings (id) values (1) on conflict do nothing');
  return 'criado';
}
