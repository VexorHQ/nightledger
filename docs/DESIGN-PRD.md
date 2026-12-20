# Design PRD — NightLedger

Status: DRAFT untuk ACC Junes · 20 Des 2026
Permukaan: CLI (mesin utama) + dashboard statis 1 halaman (morning close) + report Markdown/CSV. Bukan web app besar, bukan chat-first. Semua teks produk Bahasa Inggris; label **"Simulated feed — synthetic merchant data"** tampil permanen di dashboard dan report.

## Identitas
- Nama: **NightLedger**. Rasa: buku kas malam yang presisi — tenang, gelap, angka yang bisa dipercaya. Bukan cream/beige, bukan gradien AI, bukan identitas proyek sebelumnya (bukan PatchCrew, bukan FlakeForge).
- Warna: latar tinta `#0C0F14`, permukaan flat `#151A21`, garis hairline `#262E3A`, aksen ledger amber `#E8B34B`, seimbang `#3ECF8E`, pengecualian `#FF7A6B`, needs-review `#F2C14E`, teks `#E9EEF5` / redup `#94A3B5`. Tanpa aurora, glass blur, glow, bayangan berat.
- Tipografi: Inter UI, JetBrains Mono untuk ID event/angka/log. Angka tabular, uang selalu minor units terformat + mata uang.
- Ikon SVG proper (buku ledger, bulan, perisai auditor, stempel close), tanpa emoji sebagai ikon aplikasi. Logo kecil proporsional.

## Dashboard morning close (statis, membaca runs/)
Satu halaman, mobile-first, tanpa scroll menyamping, hierarki keputusan dulu bukti sesudahnya:
1. **Close verdict** — stempel besar: `CLOSED WITH EXCEPTIONS` / `BALANCED` / `NEEDS REVIEW`, total seimbang sebagai angka hero, jumlah + nilai pengecualian tersisa di sampingnya (tidak disembunyikan).
2. **Shift** — run_id, durasi wall-clock jendela observasi, heartbeat terakhir, event terakhir ter-commit, status kru (Intake/Matcher/Investigator/Auditor/Closer) dot status, riwayat recovery (kill → resume → saldo tidak berubah).
3. **Ledger** — matched vs unmatched amounts, bar proporsional order/payment/refund/fee, total yang tereproduksi perintah `verify`.
4. **Exceptions** — antrean pengecualian: jenis, jumlah, ID event terkait, penjelasan Investigator berlabel saran, status resolved/needs_review; klik membuka evidence drawer berisi event sumber persis.
5. **Report** — morning report ter-render termasuk "What remains unproven", tautan Sonar gate PASSED, ekspor Markdown/CSV.
Momen hero untuk video (JarvisAI, diadopsi): **"Refund committed once; worker recovered; close totals unchanged."** — tiga fakta itu terbaca dalam 3 detik pertama.

## Animasi (signifikan, smooth, bukan detail kecil)
- Masuk seksi: panel meluncur naik 28px + fade, stagger 45ms, hanya transform/opacity.
- Bar ledger tumbuh dari 0 (800ms); angka total count-up sekali; stempel verdict masuk scale 1.15→1 settle.
- Baris pengecualian meluncur dari kanan stagger; evidence drawer spring dari bawah (mobile) / kanan (desktop).
- Dot agen aktif berdenyut; timeline recovery garisnya menggambar maju saat kill→resume ditampilkan.
- `prefers-reduced-motion` mematikan semua. Tanpa clip-path/filter/box-shadow/top-left di keyframe (pelajaran PatchCrew: bentuk statis boleh kompleks, gerak hanya transform/opacity).

## CLI
- `nightledger seed` · `run --hours 6` · `status` · `resume` · `export` · `verify` · `plug-test` (kill+resume terukur, banding saldo baseline).
- Output terminal: baris timestamped per langkah agen + event ter-commit; ringkasan akhir menunjuk `runs/<run_id>/MORNING-REPORT.md`.
- Semua angka terminal = angka log/ledger; tidak ada angka karangan. Supervisor/watchdog me-restart worker tanpa bantuan manual.

## Kriteria terima visual
- Screenshot mobile 390px + desktop 1280px, overflow 0, 0 page error, sebelum dipakai di video.
- Verdict + total + pengecualian tersisa + label simulasi terbaca dalam 3 detik pertama.
- Audit visual sendiri sebelum upload; klaim "live/fixed" hanya dengan screenshot yang bisa dicek Junes.
