import { defineConfig } from '@playwright/test';
const WORKERS = 4, BASE = 3100;
const db = (i: number) => (process.env.E2E_DATABASE_URL ?? 'postgres://iftar:iftar@localhost:5433/iftar_e2e_') + i;
export default defineConfig({
  testDir: 'tests/e2e', workers: WORKERS, fullyParallel: true, timeout: 40_000, reporter: 'list',
  use: { locale: 'ar-SA', timezoneId: 'Asia/Riyadh', viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' } as never,
  // كل عامل له خادم وقاعدة بيانات، فلا تتداخل الاختبارات. يلزم npm run build قبلها
  webServer: Array.from({ length: WORKERS }, (_, i) => ({
    command: `npx tsx scripts/db.ts e2e && npx next start -p ${BASE + i}`, url: `http://localhost:${BASE + i}/iftar`, reuseExistingServer: false, timeout: 60_000,
    env: { APP_ENV: 'demo', APP_URL: `http://localhost:${BASE + i}`, DATABASE_URL: db(i), ALLOW_DEMO_RESET: 'true', EMBED_ALLOWED_ORIGINS: 'http://127.0.0.1:3199', INTERNAL_TASK_SECRET: 'e2e-internal-task-secret-000' },
  })),
});
