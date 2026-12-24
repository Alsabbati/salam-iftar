import { existsSync } from 'node:fs';
if (existsSync('.env')) process.loadEnvFile('.env');
const { pool } = await import('../src/server/db');
const { migrate } = await import('../src/server/migrate');
const cmd = process.argv[2];
try {
  if (cmd === 'e2e') { // قاعدة مستقلة لكل عامل اختبار، تُبنى من الصفر
    const url = new URL(process.env.DATABASE_URL!), name = url.pathname.slice(1);
    if (!/^iftar_e2e_\d+$/.test(name)) throw new Error('اسم قاعدة الاختبار غير متوقع');
    url.pathname = '/postgres';
    const { default: pg } = await import('pg');
    const c = new pg.Client({ connectionString: url.href }); await c.connect();
    await c.query(`drop database if exists ${name} with (force)`); await c.query(`create database ${name}`); await c.end();
    await migrate(); await (await import('../src/server/seed')).seedDemo();
  }
  if (cmd === 'migrate' || cmd === 'setup') console.log('migrations:', (await migrate()).join(', ') || 'محدّثة');
  if (cmd === 'seed' || cmd === 'setup') { await (await import('../src/server/seed')).seedDemo(); console.log('أُعدّت بيانات العرض التجريبية'); }
  if (cmd === 'create-admin') {
    const [, , , username, role, name] = process.argv;
    const password = process.env.ADMIN_PASSWORD ?? '';
    if (!username || !['manager', 'finance', 'field'].includes(role) || password.length < 12)
      throw new Error('الاستخدام: ADMIN_PASSWORD=<12 حرفًا فأكثر> npm run admin:create -- <username> <manager|finance|field> "<الاسم>"');
    const { hashPassword } = await import('../src/server/passwords');
    await pool().query('insert into admin_user (username, display_name, role, password_hash) values ($1,$2,$3,$4)', [username, name ?? username, role, hashPassword(password)]);
    console.log('أُنشئ المستخدم', username);
  }
  if (cmd === 'reconcile') {
    const { releaseExpired } = await import('../src/server/orders');
    const { reconcile } = await import('../src/server/payments');
    console.log({ settled: await reconcile(), released: await releaseExpired() });
  }
} catch (e) { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; }
await pool().end();
