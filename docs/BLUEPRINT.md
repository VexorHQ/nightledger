# Blueprint — NightLedger

Status: DRAFT untuk ACC Junes · 20 Des 2026 · Belum ada kode, belum install apa pun

## Arsitektur
```
Tirion (membangun NightLedger; sesi/trace = bukti)     SonarQube Cloud (gate main, sejak hari 1)
        ▲ tirion --prompt                                        ▲ analisis + status gate
        │                                                        │
Omega workflow: Intake → Matcher → Investigator(LLM) → Auditor → Closer
        │ checkpoint atomik tiap superstep · idempotency key tiap efek
        ▼
SQLite (events immutable · ledger append-only · exceptions · evidence · checkpoints · runs)
        ▼
runs/<run_id>/  log.jsonl · checkpoint.json · MORNING-REPORT.md · evidence.csv · dashboard statis
        ▲
Watchdog cron (resume bila proses mati / VM replacement; bukti tidak hilang)
```
- Stack: Node.js ≥22.18 (syarat Omega), TypeScript, paket `@future-agi/omega-core` + `-sdk` + `-memory` 1.7.0 (terverifikasi di npm 20 Des 2026; jangan pakai scope `@omega`). Satu bahasa backend saja.
- Pola Omega: cookbook 39 crash-safe workflow (`defineWorkflow`, `AgentWorkflowRunner`, checkpoint saver tmp+rename) + 41 nightly scheduled agent untuk mode jadwal. **API Omega tidak dikarang** — diverifikasi dari versi terinstall saat gate install; bila persistence/restart Omega berbeda, desain checkpoint SQLite di bawah tetap jadi sumber kebenaran finansial.
- Uang: integer minor units, satu mata uang, aturan fee/refund tertulis. LLM tidak pernah menulis ledger.

## Data (SQLite, transaksi adalah gerbang)
- `events(provider, event_id, arrival_seq, business_ts, type, payload_json, provenance)` — immutable, PK `(provider, event_id)`.
- `ledger(id, business_id UNIQUE per efek, kind, amount_minor, order_id, payment_id, event_ref, posted_at)` — append-only; refund parsial = business_id refund sendiri-sendiri.
- `exceptions(id, kind, amount_minor, status[open|resolved|needs_review], explanation, citations_json, created_at, updated_at)`.
- `evidence(exception_id, event_id, rule_output)` — tautan klaim→sumber.
- `checkpoints(run_id, feed_cursor_arrival_seq, processed_marker, omega_state_ref, updated_at)` — marker terproses + efek ledger + checkpoint dalam **satu transaksi**; ack ingestion hanya setelah commit durabel.
- `runs(run_id, started_at, heartbeat_at, recoveries_json, verdict)`.
- `runs/<run_id>/log.jsonl`: {ts, run_id, agent, step, event, data} append-only, timestamp wall-clock.
- Expected-results fixture (seed tetap) disimpan terpisah dari kode matcher dan dipakai `verify` + tes.

## Run 6 jam yang jujur
Jendela observasi, bukan komputasi: jadwal kedatangan event tersebar ≥6 jam (gelombang settlement, refund telat, fee menyusul), kru memproses tiap gelombang, heartbeat + checkpoint berkala, pengecualian diinvestigasi saat muncul. Log membuktikan event tiba bertahap dan tidak ada sentuhan manusia. Pull-the-plug dilakukan terencana di tengah run (kill worker, watchdog resume, saldo dibandingkan) — kematian tak terencana diperlakukan sama dan dicatat apa adanya.

## Video ≤3 menit (naskah dikunci di sini agar tidak dirancang ulang)
0:00–0:30 Tirion membangun NightLedger (sesi nyata, dipercepat) → 0:30–1:15 kru Omega semalaman (log timestamp, gelombang event, pengecualian muncul) → 1:15–2:00 pull-the-plug: kill di tengah refund, resume, "committed once, totals unchanged" → 2:00–2:40 morning close packet + evidence drawer + label simulasi → 2:40–3:00 Sonar gate PASSED + repo + penutup. Narasi TTS Inggris + caption; tidak ada klaim bank/uang asli.

## Jadwal menuju deadline (24 Des 01:29 WIB)
- **20 Des:** ACC 3 PRD + blueprint → gate model Tirion (bukti interaksi berhasil) → yes install Tirion + Omega → register WeMakeDevs + SonarQube Cloud → repo publik + Sonar analisis pertama → Tirion membangun kerangka + F1/F2.
- **21 Des:** F3/F4/F5, plug-test lolos (sebelum/sesudah commit refund), dashboard, gate Sonar hijau di main. **Run 6 jam dimulai paling lambat malam 21 Des** (watchdog cron) agar selesai dengan buffer besar.
- **22 Des:** morning report dari run asli, audit bug + keamanan, video ≤3 menit, form feedback.
- **23 Des:** submit dengan buffer ≥12 jam; posting sosial opsional hanya atas ACC Junes. Tidak ada fitur baru setelah 22 Des kecuali perbaikan cacat.

## Keamanan & kejujuran
- API key model hanya env lokal, tidak masuk repo/log/report/dashboard.
- Feed diperlakukan tak tepercaya: validasi skema, cap ukuran payload, escape semua teks event di dashboard (anti-XSS), tidak ada eksekusi kode dari payload.
- Data sintetis + simulasi kedatangan diungkapkan di README, dashboard, report, video. Tools lain (asisten/JarvisAI) didaftarkan di README sesuai aturan resmi.
- Sonar bermakna: permukaan correctness nyata (parsing feed, aritmetika uang, idempotensi, state persisten) — gate hijau dijaga, temuan diperbaiki bukan di-suppress diam-diam.

## Skill → Perubahan
- prd-before-build: 3 PRD (proyek, fitur maks 5 wajib, design) + blueprint sebelum kode; build menunggu ACC Junes.
- JarvisAI `gpt-6.1-sol` (2 konsultasi nyata 20 Des 2026; stream terpotong batas helper, inti terambil): pitch refund-unplugged, lingkup satu merchant/provider/currency, 6 jam = jendela observasi bukan komputasi, uang di luar LLM, keunikan efek finansial selain delivery ID, satu transaksi marker+ledger+checkpoint, urutan kedatangan terpisah dari timestamp bisnis, hero video "committed once / recovered / totals unchanged", repo+Sonar sejak hari pertama. Penyimpangan sadar: JarvisAI sempat menyebut agen Tirion mengklasifikasi pengecualian — dikoreksi: Tirion membangun, agen Omega yang menginvestigasi.
