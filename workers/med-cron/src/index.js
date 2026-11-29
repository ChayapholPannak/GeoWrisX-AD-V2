/**
 * Med-cron worker — pings the Pages function every 15 minutes to raise
 * PILL_NOT_TAKEN alerts for overdue medication schedules.
 *
 * Config: wrangler.toml (cron trigger) + CRON_SECRET via `wrangler secret put`.
 */
export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(run(env, event.cron));
  },
  async fetch() {
    return new Response('geowrisx med-cron: ok (cron only; use scheduled handler)');
  },
};

async function run(env, cron) {
  if (!env.CRON_SECRET) {
    console.error('[med-cron] CRON_SECRET missing');
    return;
  }

  // Daily trigger: prune old GPS points / acknowledged alerts instead of the
  // reminder jobs. Keeps the free Neon tier inside its storage quota.
  const daily = cron === '17 3 * * *';
  const jobs = daily
    ? ['gps-retention']
    : [
        // ยิงสองงาน: ยาที่เลยเวลา (PILL_NOT_TAKEN) และเตือนนัดหมายล่วงหน้า 1 วัน / 3 ชม.
        'missed-meds',
        'appointment-reminders',
      ];

  await Promise.allSettled(jobs.map(async (job) => {
    const url = `https://geowrisx-ad-v2.pages.dev/api/cron/${job}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'x-cron-secret': env.CRON_SECRET },
    });
    const body = await response.text();
    console.log(`[med-cron] ${job}: HTTP ${response.status} ${(body || '').slice(0, 200)}`);
  }));
}
