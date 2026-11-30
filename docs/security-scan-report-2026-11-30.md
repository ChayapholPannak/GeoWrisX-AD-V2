# รายงานผลตรวจความปลอดภัย — GeoWrisX AD V2

| | |
|---|---|
| **เป้าหมาย** | `https://geowrisx-ad-v2.pages.dev/` |
| **วันที่รายงาน** | 30 พฤศจิกายน 2026 |
| **ผู้จัดทำ** | ทีมพัฒนา GeoWrisX AD V2 (AI assistant) |
| **แหล่งข้อมูล** | ผลสแกน Bologu Deep scan (ผู้ใช้ส่งมา) + การตรวจสอบ production ด้วยตัวเอง |
| **สถานะเอกสาร** | รายงานภายในสำหรับโครงการ R&D / OCOP |

> เอกสารนี้สรุปผลสแกนที่ผู้ใช้ได้รับ ร่วมกับหลักฐานที่ตรวจสอบได้จากโค้ดและ production
> **ไม่ได้** เป็นการยืนยันรายละเอียดจาก Bologu โดยตรง เพราะรายละเอียด finding เป็น paywall (฿35)
> ข้อสรุปเรื่องสาเหตุจึงเป็นการวิเคราะห์จากหลักฐาน ไม่ใช่คำตอบอย่างเป็นทางการของสแกนเมอร์

---

## 1. ข้อมูลการสแกน

| รายการ | ค่า |
|---|---|
| เครื่องมือ | Bologu — Deep scan |
| เกรด | **D** |
| คะแนนความเสี่ยง | **70 / 100** |
| ระดับปัญหาที่พบ | **สูง (high) 1 จุด** |
| เทคโนโลยีที่ตรวจพบ | Vite (React SPA) / Cloudflare Pages / Clerk |
| หน้าที่ตรวจ | 1 หน้า (หน้าแรก) |
| ไฟล์ JavaScript ที่ตรวจ | 2 ไฟล์ |
| เวลาที่ใช้ | 4.8 วินาที |
| ชุดกฎ | 2026.11.28.6 |
| ข้อจำกัด | ตรวจเฉพาะฝั่ง client — ไม่ครอบคลุม API/Functions ฝั่งเซิร์ฟเวอร์ |

---

## 2. สรุปผู้บริหาร

ผลสแกนให้เกรด **D (70/100)** จากปัญหาความเสี่ยงสูง 1 จุด ซึ่งหลักฐานที่ตรวจสอบได้ชี้ไปที่
**การใช้งาน Clerk development instance บน production** (`pk_test_…` → `funny-fowl-8793.clerk.accounts.dev`)

- ไม่ใช่ช่องโหว่ที่ทำให้ข้อมูลผู้ป่วยรั่วโดยตรง และ **ไม่ใช่ secret รั่ว** — publishable key ของ Clerk เปิดเผยได้ตามการออกแบบ
- แต่เป็น auth แบบทดสอบที่ไม่เหมาะกับข้อมูลจริง: จำกัด 100 ผู้ใช้, มี badge "Development mode", อยู่บนโดเมน dev ที่ Clerk ควบคุม
- การแก้ให้หมดต้องมี **โดเมนที่เราควบคุม DNS** เพื่อสร้าง Clerk production instance — ยังไม่มีงบโดเมนในขณะนี้

ระหว่างนี้ได้ปิดช่องที่แก้ได้ฟรีและลด false positive ของสแกนเมอร์แล้ว (404 fallback, CORP, security.txt)
และยืนยันด้วยการตรวจ production ซ้ำ

---

## 3. วิเคราะห์ Finding ระดับสูง

### 3.1 หลักฐานที่พบ

| หลักฐาน | ที่มา |
|---|---|
| bundle มี `pk_test_…` 2 จุด | `dist/assets/index-*.js` |
| decode แล้วได้ `funny-fowl-8793.clerk.accounts.dev` | ถอด base64 จาก publishable key |
| หน้าเว็บแสดง badge "Development mode" | Clerk development instance |
| runbook บันทึกความเสี่ยงไว้แล้ว | `docs/clerk-production-migration.md` |

### 3.2 ทำไมสแกนเมอร์จัดเป็น "สูง"

- production ใช้ **test/dev credentials** — สแกนเมอร์จัดเป็น "development instance in production"
- ไม่มีการรับประกัน SLA/ความมั่นคงระดับ production จาก Clerk สำหรับ dev instance
- เพดาน 100 ผู้ใช้ และ Clerk อาจเปลี่ยนแปลง/จำกัด dev instance ได้
- สอดคล้องกับผลสแกนก่อนหน้า (1 high + 1 medium) โดย medium คือไม่มี CSP ซึ่งแก้ไปแล้ว

### 3.3 สิ่งที่ *ไม่ใช่* ปัญหา

- `pk_test_…` ไม่ใช่ความลับ — เป็น publishable key ที่ต้องส่งให้ browser อยู่แล้ว
- ไม่พบ `sk_test_`, `sk_live_`, `NEON_DATABASE_URL`, `DEVICE_INGEST_SECRET`, `RESEND_API_KEY` ใน bundle
- ไม่มี source map ถูก deploy (`*.js.map` → 404)
- ไม่มี `dangerouslySetInnerHTML`/`innerHTML` ที่รับข้อมูลผู้ใช้ในโค้ดเรา (ที่พบใน bundle เป็น internals ของ React)

> หมายเหตุ: หากต้องการยืนยัน 100% ต้องปลดล็อกรายงาน Bologu (฿35)
> หรือย้าย Clerk เป็น production แล้วสแกนซ้ำ — ถ้ายังเหลือ high แสดงว่าเป็นสาเหตุอื่น

---

## 4. สิ่งที่แก้ไขแล้ว

### 4.1 รอบล่าสุด (30 พ.ย. 2026) — commit `5e7094f`

| ปัญหา | การแก้ไข | ไฟล์ |
|---|---|---|
| SPA fallback ตอบ `200` ให้ path ที่ไม่มีจริง เช่น `/.env`, `/.dev.vars`, `/.git/config` (สแกนเมอร์มักตีเป็น sensitive file exposed) | เพิ่มหน้า 404 จริง ทำให้ path ที่ไม่มีตอบ `404` | `public/404.html` |
| ไม่มี Cross-Origin-Resource-Policy | เพิ่ม `Cross-Origin-Resource-Policy: same-origin` | `public/_headers` |
| ไม่มีช่องทางรายงานช่องโหว่ | เพิ่ม `security.txt` | `public/.well-known/security.txt` |

### 4.2 รอบก่อนหน้า (ปิดช่องที่ทำได้ฟรี)

| รายการ | สถานะ | commit |
|---|---|---|
| CSP เข้ม (ไม่มี `unsafe-inline` ฝั่ง script), COOP, nosniff, frame-ancestors | deploy แล้ว | `2a6e0e5` |
| API security headers (`default-src 'none'`, CORP same-origin, no-store) | deploy แล้ว | `2a6e0e5` |
| Escape tooltip ของ Leaflet (กัน HTML injection จากชื่อ geofence) | deploy แล้ว | `3f989fc` |
| PDPA: ประกาศความเป็นส่วนตัว + ดาวน์โหลดข้อมูลบัญชี (JSON) | deploy แล้ว | `3f989fc` |
| Retention อัตโนมัติ (GPS 30 วัน, alerts 365 วัน, สุขภาพ 2 ปี) | deploy แล้ว | `3f989fc` |
| แจ้งเตือนอีเมลแบบไม่ต้องมีโดเมน (Brevo) + เตือน Resend sandbox | deploy แล้ว | `3f989fc`, `14efd62` |
| ไฟล์ยืนยันโดเมน Bologu | deploy แล้ว | `ccd4bdf` |

---

## 5. ผลตรวจซ้ำหลังแก้ไข (production)

ตรวจเมื่อ 30 พ.ย. 2026:

| Path | ผลที่ต้องการ | ผลจริง |
|---|---|---|
| `/` | 200 | ✅ 200 |
| `/privacy` | 200 | ✅ 200 |
| `/.well-known/bologu-verify.txt` | 200 | ✅ 200 |
| `/.well-known/security.txt` | 200 | ✅ 200 |
| `/.env` | 404 | ✅ 404 |
| `/.dev.vars` | 404 | ✅ 404 |
| `/.git/config` | 404 | ✅ 404 |
| `/package.json` | 404 | ✅ 404 |
| `/assets/*.js.map` | 404 | ✅ 404 |
| `/api/export` ไม่มี token | 401 | ✅ 401 |
| `/api/cron/gps-retention` ไม่มี secret | 401 | ✅ 401 |
| `/api/health` | 200 + `ok:true` | ✅ 200 |

### Security headers ที่ตอบจริง

| Header | ค่า |
|---|---|
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains` |
| `Content-Security-Policy` | `default-src 'self'; object-src 'none'; frame-ancestors 'none'; script-src 'self' …clerk… challenges.cloudflare.com; …` |
| `X-Frame-Options` | `DENY` |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `no-referrer` |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=(), payment=()` |
| `Cross-Origin-Opener-Policy` | `same-origin-allow-popups` |
| `Cross-Origin-Resource-Policy` | `same-origin` |
| `X-Permitted-Cross-Domain-Policies` | `none` |

---

## 6. ความเสี่ยงที่เหลือ

| รายการ | ระดับ | ต้องใช้อะไร | หมายเหตุ |
|---|---|---|---|
| Clerk development instance บน production | **สูง** | โดเมนที่คุม DNS | ต้นเหตุของเกรด D |
| ผู้ส่งอีเมล Resend sandbox (`onboarding@resend.dev`) | กลาง (operational) | Brevo ฟรี หรือโดเมน | ส่งได้เฉพาะเจ้าของบัญชี Resend |
| CSP อนุญาต `https://*.clerk.accounts.dev` | ต่ำ | — | จำเป็นต่อ Clerk dev instance |
| `style-src 'unsafe-inline'` | ต่ำ | refactor ครั้งใหญ่ | ไม่คุ้มกับความเสี่ยง |
| โดเมนฟรี (ถ้าเลือกใช้) อาจถูกระงับ | operational | โดเมนเสียเงิน | ไม่แนะนำกับข้อมูลจริง |

---

## 7. ทางเลือกในการแก้ High

### ทางเลือก A — โดเมนฟรี + Cloudflare (0 บาท)

1. สมัคร DigitalPlat FreeDomain → ได้ subdomain เช่น `ชื่อคุณ.dpdns.org`
2. ตั้ง NS ไป Cloudflare (free plan)
3. เพิ่ม CNAME ตามหน้า **Domains** ของ Clerk (`clerk.`, `accounts.`, `clkmail.`)
4. สร้าง Clerk production instance (โคลน settings จาก dev)
5. อัปเดต key + ย้ายผู้ใช้ด้วย `scripts/clerk-migration.mjs` + deploy

**ข้อดี:** ไม่มีค่าใช้จ่าย · **ข้อเสีย:** โดเมนฟรีอาจถูกระงับ, `.us.kg`/`.xx.kg` เคยหยุดรับสมัคร, ไม่เหมาะระยะยาว

### ทางเลือก B — ซื้อโดเมน (~300–500 บาท/ปี) ✅ แนะนำ

ทำขั้นตอนเดียวกับ A แต่ใช้โดเมนที่ซื้อเอง — จบปัญหาถาวร ได้ URL ที่จำง่าย และปลดล็อก Resend domain ด้วย

### ทางเลือก C — คงสถานะเดิม (accepted risk)

เหมาะเฉพาะช่วงต้นแบบ: จำกัดผู้ใช้ต่ำกว่า 100, ใช้ข้อมูลทดสอบ, ไม่เปิดให้บุคคลภายนอกใช้จริง
บันทึกไว้แล้วที่ `docs/clerk-production-migration.md`

---

## 8. แผนดำเนินการถัดไป

| ลำดับ | งาน | ต้นทุน | ผู้รับผิดชอบ |
|---|---|---|---|
| 1 | เลือกทางเลือก A หรือ B แล้วเตรียมโดเมน + DNS | 0 / ~300–500 บาท | เจ้าของโปรเจกต์ |
| 2 | สร้าง Clerk production instance และ verify โดเมน | ฟรี | เจ้าของโปรเจกต์ |
| 3 | อัปเดต `VITE_CLERK_PUBLISHABLE_KEY` (build-time) และ `CLERK_SECRET_KEY` (runtime) | ฟรี | ทีมพัฒนา |
| 4 | ย้ายผู้ใช้ 8 คนด้วย `scripts/clerk-migration.mjs` | ฟรี | ทีมพัฒนา |
| 5 | Deploy + ตรวจ `/api/health` + สแกนซ้ำ | ฟรี | ทีมพัฒนา |
| 6 | ตั้ง UptimeRobot ตาม `docs/monitoring-and-retention.md` | ฟรี | เจ้าของโปรเจกต์ |
| 7 | สแกนซ้ำทุกเดือนและทุกครั้งที่ deploy | ฟรี | ทีมพัฒนา |

---

## 9. ข้อจำกัดของรายงาน

- Bologu ตรวจเพียง 1 หน้า และ 2 ไฟล์ JS — **ไม่ครอบคลุม** Pages Functions, ฐานข้อมูล หรือ API
- รายละเอียด finding เป็น paywall จึงวิเคราะห์สาเหตุจากหลักฐานในโค้ด/bundle
- ผลสแกนมีอายุ 6 ชั่วโมงและใช้ได้เฉพาะ browser ที่สแกน — ต้องสแกนใหม่หลัง deploy
- รายงานนี้ไม่ใช่การรับรองความปลอดภัย และไม่ใช่เครื่องมือแพทย์

---

## ภาคผนวก A — คำสั่งที่ใช้ตรวจ

```powershell
# สถานะหน้าและไฟล์สำคัญ
foreach ($p in '/','/privacy','/.env','/.dev.vars','/.git/config','/.well-known/bologu-verify.txt') {
  $code = curl.exe -s -o NUL -w "%{http_code}" "https://geowrisx-ad-v2.pages.dev$p"
  "$p => $code"
}

# ตรวจ header
$h = Invoke-WebRequest 'https://geowrisx-ad-v2.pages.dev/' -UseBasicParsing
$h.Headers['Content-Security-Policy']

# ตรวจว่า bundle ไม่มี secret
Select-String -Path dist/assets/index-*.js -Pattern 'sk_live|sk_test|postgresql://|DEVICE_INGEST'
```

## ภาคผนวก B — ไฟล์ที่เปลี่ยนแปลงในรอบนี้

```
public/404.html                      (ใหม่)
public/.well-known/security.txt      (ใหม่)
public/_headers                      (+ Cross-Origin-Resource-Policy)
```

## ภาคผนวก C — ประวัติ commit ที่เกี่ยวข้อง

```
5e7094f  add 404 fallback, resource policy and security.txt
ccd4bdf  update bologu domain verification token
14efd62  warn when resend sandbox sender is still active
df44cbb  link privacy notice from sign in and correct retention wording
be22922  report email provider in health and link privacy clean url
3f989fc  add privacy notice, data export, retention cron, brevo email and track downsampling
2a6e0e5  harden CSP headers, retry Neon cold starts, add track history window
```

---

*จัดทำเมื่อ 30 พฤศจิกายน 2026 · GeoWrisX AD V2 · Research prototype (R&D / OCOP)*
