import pg from 'pg';

/** Acesso ao banco. Pequeno de propósito: a API roda com pouca memória. */
export interface Db {
  query<T = Record<string, any>>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
  tx<R>(fn: (d: Db) => Promise<R>): Promise<R>;
}

// BIGINT (centavos) chega como texto no driver; aqui vira número.
pg.types.setTypeParser(20, (v) => Number(v));

export function pgDb(url: string, ssl: boolean): Db & { close(): Promise<void> } {
  const pool = new pg.Pool({
    connectionString: url,
    max: 4, // poucas conexões: o banco tem 1 GB e a API roda junto com pouca memória
    idleTimeoutMillis: 10_000,
    ssl: ssl ? { rejectUnauthorized: false } : undefined, // ShardCloud: só TLS
  });
  const wrap = (c: pg.Pool | pg.PoolClient): Db => ({
    query: (sql, params) => c.query(sql, params as any[]).then((r) => ({ rows: r.rows })),
    tx: async (fn) => {
      const client = 'release' in c ? (c as pg.PoolClient) : await (c as pg.Pool).connect();
      try {
        await client.query('BEGIN');
        const out = await fn(wrap(client));
        await client.query('COMMIT');
        return out;
      } catch (e) {
        await client.query('ROLLBACK');
        throw e;
      } finally {
        if (client !== c) client.release();
      }
    },
  });
  return { ...wrap(pool), close: () => pool.end() };
}

export const n = (x: unknown): number => Number(x);
