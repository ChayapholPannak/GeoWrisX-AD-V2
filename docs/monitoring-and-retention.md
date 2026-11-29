# Monitoring & data retention (free-tier setup)

Everything here runs on the free plan: no domain, no credit card.

## 1. Health endpoint

`GET https://geowrisx-ad-v2.pages.dev/api/health`

Returns `200` only when auth, database and storage are reachable; otherwise
`503`. Booleans only — no keys or connection strings.

```json
{
  "ok": true,
  "service": "geowrisx-ad-v2",
  "time": "2026-11-29T03:17:00.000Z",
  "checks": { "auth": true, "database": true, "storage": true, "email": true, "deviceGateway": true }
}
```

`email` / `deviceGateway` are informational and do **not** make `ok` false.
`emailWarning: "resend-sandbox-owner-only"` means the app still uses Resend's
shared `onboarding@resend.dev` sender, which only delivers to the Resend
account owner — switch to Brevo (no domain needed, see README §5.4) or verify a
domain.

## 2. Uptime monitoring without paying

UptimeRobot free plan: 50 monitors, 5-minute checks, no card.

1. Sign in at <https://uptimerobot.com> → **Add New Monitor**.
2. Type **HTTP(s)**, friendly name `GeoWrisX AD health`.
3. URL: `https://geowrisx-ad-v2.pages.dev/api/health`
4. Interval 5 minutes.
5. Enable **Alert contacts** (email) — free plan includes email alerts.
6. Optional but recommended: **Keyword** monitor instead of plain HTTP —
   keyword `"ok":true`, type *exists*. This catches a `200` page that is not
   actually healthy.

A second monitor on `https://geowrisx-ad-v2.pages.dev/` (HTTP 200) covers the
static app shell.

### What the alert means

- `/api/health` → 503 with `database: false`: Neon is asleep or unreachable.
  The app retries GETs automatically (`src/lib/api.js`); check the Neon console
  for project `billowing-moon-71234098` (compute hours / quota).
- 503 with `auth: false` or `storage: false`: a secret or KV binding is missing
  in Cloudflare Pages → Settings → Variables and Secrets.
- Timeout / no response: Cloudflare Pages incident — check
  <https://www.cloudflarestatus.com>.

## 3. Cron worker

`workers/med-cron` has two triggers:

| Cron | Job |
| --- | --- |
| `*/15 * * * *` | `missed-meds` + `appointment-reminders` |
| `17 3 * * *` | `gps-retention` (daily, 03:17 UTC = 10:17 Asia/Bangkok) |

Logs: Cloudflare dashboard → Workers & Pages → `geowrisx-med-cron` → Logs.
Each run logs `HTTP <status>` plus a short body.

Deploy after changing the worker:

```powershell
cd workers\med-cron
npx wrangler deploy
```

## 4. Data retention

`POST /api/cron/gps-retention` (header `x-cron-secret`) deletes, in small batches:

| Data | Rule |
| --- | --- |
| `gps_points` | older than `GPS_RETENTION_DAYS` (default **30**, clamp 7–180) |
| `alerts` | acknowledged and older than **365 days** |
| `hr_samples` | older than **730 days** |
| `sleep_nights` | older than **730 days** |
| `med_intakes` | older than **730 days** |

Indexes for these time-only deletes are in `db/schema.sql`
(`gps_points_recorded_idx`, `hr_samples_recorded_idx`,
`sleep_nights_date_idx`, `med_intakes_taken_idx`). Apply with:

```powershell
node --env-file=.dev.vars scripts/run-schema.mjs
```

Manual run (PowerShell, secret is never echoed):

```powershell
$headers = @{ 'x-cron-secret' = (Get-Content .dev.vars | Select-String '^CRON_SECRET=').Line.Split('=',2)[1] }
Invoke-RestMethod -Method Post -Uri 'https://geowrisx-ad-v2.pages.dev/api/cron/gps-retention' -Headers $headers | ConvertTo-Json
```

Expected response:

```json
{ "ok": true, "retention_days": 30, "gps_points_deleted": 0, "alerts_deleted": 0, "hr_samples_deleted": 0, "sleep_nights_deleted": 0, "med_intakes_deleted": 0 }
```

## 5. Privacy notice & data export

- Public notice: `https://geowrisx-ad-v2.pages.dev/privacy`
  (source `public/privacy.html`, noindex, no JavaScript; Pages redirects `.html` → clean URL).
- In-app: **ตั้งค่า → ความเป็นส่วนตัวและข้อมูล → ดาวน์โหลดข้อมูลของฉัน (JSON)**
  calls `GET /api/export` (authenticated) and downloads profile, preferences,
  patients, appointments, medication schedules, file metadata, invites and GPS
  summary counts. Raw GPS traces are intentionally excluded.

## 6. Monthly free-tier checklist

- [ ] Neon: storage under 0.5 GB, compute hours under ~192
- [ ] Cloudflare KV `FILES`: under 1 GB
- [ ] UptimeRobot: no downtime events
- [ ] `gps-retention` ran in the last 24 h (worker logs)
- [ ] Clerk dev instance still under 100 users (see `docs/clerk-production-migration.md`)
