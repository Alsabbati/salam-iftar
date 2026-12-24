import pg from 'pg';

export type Db = pg.Pool | pg.PoolClient;
pg.types.setTypeParser(1082, (v) => v); // date كنص حتى لا تزيحه المنطقة الزمنية
pg.types.setTypeParser(20, (v) => Number(v));

const g = globalThis as unknown as { __iftarPool?: pg.Pool };
export function pool(): pg.Pool {
  g.__iftarPool ??= new pg.Pool({
    connectionString: process.env.DATABASE_URL ?? 'postgres://iftar:iftar@localhost:5433/iftar', max: 12,
  });
  return g.__iftarPool;
}
export async function tx<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await pool().connect();
  try {
    await c.query('begin');
    const r = await fn(c);
    await c.query('commit');
    return r;
  } catch (e) {
    await c.query('rollback').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
export async function rows<T = any>(db: Db, sql: string, params: unknown[] = []): Promise<T[]> {
  return (await db.query(sql, params)).rows as T[];
}
export async function one<T = any>(db: Db, sql: string, params: unknown[] = []): Promise<T | undefined> {
  return (await rows<T>(db, sql, params))[0];
}
