import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { pool, rows, tx } from './db';
export async function migrate(dir = path.join(process.cwd(), 'db/migrations')): Promise<string[]> {
  await pool().query('create table if not exists schema_migration (name text primary key, at timestamptz not null default now())');
  const done = new Set((await rows(pool(), 'select name from schema_migration')).map((r) => r.name));
  const applied: string[] = [];
  for (const f of (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort()) {
    if (done.has(f)) continue;
    const sql = await readFile(path.join(dir, f), 'utf8');
    await tx(async (db) => { await db.query(sql); await db.query('insert into schema_migration (name) values ($1)', [f]); });
    applied.push(f);
  }
  return applied;
}
