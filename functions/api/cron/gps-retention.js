import { query } from '../_lib/db.js';
import { secretsMatch } from '../_lib/auth.js';
import { HttpError, json, route } from '../_lib/http.js';

/**
 * POST /api/cron/gps-retention — internal cron endpoint (x-cron-secret).
 *
 * Keeps the free Neon tier from filling up and honours the retention promise
 * in the privacy notice:
 *   · gps_points older than GPS_RETENTION_DAYS (default 30, clamp 7–180)
 *   · alerts that were acknowledged and are older than 365 days
 *
 * Deletion runs in small batches so one request never holds a long
 * transaction on the free tier.
 */

const GPS_BATCH = 2000;
const GPS_MAX_BATCHES = 10;
const ALERT_BATCH = 1000;
const ALERT_MAX_BATCHES = 5;
const HEALTH_BATCH = 2000;
const HEALTH_MAX_BATCHES = 5;

function retentionDays(env) {
  const raw = Number(env.GPS_RETENTION_DAYS);
  if (!Number.isFinite(raw)) return 30;
  return Math.min(Math.max(Math.trunc(raw), 7), 180);
}

async function prune(env, table, where, params, batch, maxBatches) {
  let deleted = 0;
  let batches = 0;

  for (let i = 0; i < maxBatches; i += 1) {
    const rows = await query(
      env,
      `delete from ${table}
        where id in (
          select id from ${table}
           where ${where}
           order by id
           limit ${batch}
        )
        returning 1`,
      params,
    );
    const count = rows.length;
    deleted += count;
    batches += 1;
    if (count < batch) break;
  }

  return { deleted, batches };
}

export const onRequestPost = route(async ({ request, env }) => {
  if (!(await secretsMatch(request.headers.get('x-cron-secret'), env.CRON_SECRET))) {
    throw new HttpError(401, 'ไม่อนุญาต (cron secret ไม่ถูกต้อง)');
  }

  const days = retentionDays(env);

  const gps = await prune(
    env,
    'public.gps_points',
    `recorded_at < now() - ($1 || ' days')::interval`,
    [String(days)],
    GPS_BATCH,
    GPS_MAX_BATCHES,
  );

  const alerts = await prune(
    env,
    'public.alerts',
    `acknowledged_at is not null and occurred_at < now() - interval '365 days'`,
    [],
    ALERT_BATCH,
    ALERT_MAX_BATCHES,
  );

  // Health history: the privacy notice promises "not more than 2 years".
  const [hr, sleep, meds] = await Promise.all([
    prune(
      env,
      'public.hr_samples',
      `recorded_at < now() - interval '730 days'`,
      [],
      HEALTH_BATCH,
      HEALTH_MAX_BATCHES,
    ),
    prune(
      env,
      'public.sleep_nights',
      `night_date < current_date - 730`,
      [],
      HEALTH_BATCH,
      HEALTH_MAX_BATCHES,
    ),
    prune(
      env,
      'public.med_intakes',
      `taken_at < now() - interval '730 days'`,
      [],
      HEALTH_BATCH,
      HEALTH_MAX_BATCHES,
    ),
  ]);

  return json(200, {
    ok: true,
    retention_days: days,
    gps_points_deleted: gps.deleted,
    gps_batches: gps.batches,
    alerts_deleted: alerts.deleted,
    alert_batches: alerts.batches,
    hr_samples_deleted: hr.deleted,
    sleep_nights_deleted: sleep.deleted,
    med_intakes_deleted: meds.deleted,
  });
});
