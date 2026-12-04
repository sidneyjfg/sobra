import type { Db } from './db';

/** Registra eventos de segurança. Nunca guarda tokens nem senhas. */
export async function auditar(db: Db, evento: string, o: { userId?: string | null; ip?: string; detalhe?: Record<string, unknown> } = {}) {
  try {
    await db.query(`insert into audit_log (user_id, evento, ip, detalhe) values ($1,$2,$3,$4)`,
      [o.userId ?? null, evento, o.ip ?? null, JSON.stringify(o.detalhe ?? {})]);
  } catch { /* auditoria não pode derrubar a requisição */ }
}
