import { authenticate, getClerkUser } from './_lib/auth.js';
import { query } from './_lib/db.js';
import { route } from './_lib/http.js';

/**
 * GET /api/export — "right of access" download (PDPA ม.30 / GDPR Art.15).
 *
 * Returns everything the signed-in caregiver owns or co-manages as one JSON
 * file. Raw GPS points are deliberately NOT included: they are the patient's
 * location history and the privacy notice caps them at GPS_RETENTION_DAYS
 * (see /api/cron/gps-retention). Aggregated counts are included instead.
 *
 * Patient scope always comes from caregiver_links (the authoritative table),
 * never from a client-supplied id.
 */
const MY_PATIENTS = `select patient_id from public.caregiver_links where user_id = $1`;

export const onRequestGet = route(async ({ request, env }) => {
  const { userId } = await authenticate(request, env);
  const me = await getClerkUser(userId, env).catch(() => null);

  const [profile, prefs, memberships, appointments, medSchedules, files, gpsSummary] = await Promise.all([
    query(env, `select full_name, phone, relationship_to_patient, created_at, updated_at
                  from public.caregiver_profiles where user_id = $1 limit 1`, [userId]),
    query(env, `select prefs, updated_at from public.user_prefs where user_id = $1 limit 1`, [userId]),
    query(
      env,
      `select cl.patient_id, cl.role, cl.created_at, p.display_name, p.is_archived
         from public.caregiver_links cl
         join public.patients p on p.id = cl.patient_id
        where cl.user_id = $1
        order by cl.created_at`,
      [userId],
    ),
    query(
      env,
      `select patient_id, title, place, detail, occurs_at, status, created_at
         from public.patient_appointments
        where patient_id in (${MY_PATIENTS})
        order by occurs_at desc limit 2000`,
      [userId],
    ),
    query(
      env,
      `select patient_id, label, time_of_day, compart_no, days, is_active, created_at
         from public.med_schedules
        where patient_id in (${MY_PATIENTS})
        order by created_at desc limit 2000`,
      [userId],
    ),
    query(
      env,
      `select patient_id, file_name, content_type, size_bytes::int as size_bytes, created_at
         from public.patient_files
        where patient_id in (${MY_PATIENTS})
        order by created_at desc limit 2000`,
      [userId],
    ),
    query(
      env,
      `select patient_id, count(*)::int as points, min(recorded_at) as first_at, max(recorded_at) as last_at
         from public.gps_points
        where patient_id in (${MY_PATIENTS})
        group by patient_id`,
      [userId],
    ),
  ]);

  const invites = await query(
    env,
    `select patient_id, email, status, created_at, expires_at, accepted_by
       from public.caregiver_invites
      where created_by = $1 or lower(email) = lower($2)
      order by created_at desc limit 500`,
    [userId, me?.email || ''],
  );

  const payload = {
    format: 'geowrisx-account-export',
    version: 1,
    exported_at: new Date().toISOString(),
    account: {
      user_id: userId,
      email: me?.email || null,
      first_name: me?.firstName || null,
      last_name: me?.lastName || null,
    },
    profile: profile[0] || null,
    preferences: prefs[0] || null,
    patients: memberships,
    appointments,
    medication_schedules: medSchedules,
    files,
    gps_history_summary: gpsSummary,
    invites,
  };

  const filename = `geowrisx-account-${new Date().toISOString().slice(0, 10)}.json`;

  return new Response(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    },
  });
});
