# PRD — NightLedger (Night Shift Hackathon, WeMakeDevs)

Status: DRAFT untuk ACC Junes · 20 Des 2026 · Belum ada kode, belum install apa pun
Deadline submit: 23 Des 2026 23:59 IST = **24 Des 2026 01:29 WIB**
Hadiah: Best use of both tools $1.500 · Best Tirion $1.000 · Best Omega $1.000 · Bonus Best Morning Report (AirPods) · Best social post (keyboard, opsional)
Tagline: **Close the books while you sleep.**
Pitch (diskusi JarvisAI `gpt-6.1-sol`, 20 Des 2026): *NightLedger turns overnight payment exceptions into an evidence-backed morning close — and survives being unplugged halfway through a refund.*

## Gate Junes di awal (sebelum build — kalimat pertama ke Junes)
1. **Model untuk Tirion** — Tirion gratis beta, tapi model bayar sendiri: API key provider, sign-in ChatGPT/GitHub Copilot, atau Ollama lokal. Tanpa ini Tirion tidak bisa membangun apa pun dan syarat "dibangun dengan Tirion" gugur. Gate terbesar; buktikan dengan satu interaksi coding Tirion yang berhasil + kuota cukup, bukan sekadar terinstall.
2. **Yes install** — Tirion via script resmi `curl … install.sh | sh`, Omega via npm `@future-agi/omega*` 1.7.0 (terverifikasi ada, Node VM 24.22.1 ≥ 22.18). Keduanya menjalankan kode eksternal; butuh yes eksplisit Junes setelah peringatan flag. Setelah install, starter resmi Omega harus jalan lokal dan satu run agen minimal harus jalan unattended tanpa prompt interaktif sebelum fitur apa pun dibangun.
3. **Register** WeMakeDevs + SonarQube Cloud (GitHub VexorHQ, gratis repo publik) — jalur browser asisten; Junes hanya bila ada verifikasi yang hanya bisa dia.
4. **ACC 3 PRD + blueprint ini** sebelum kode. Submit final + posting sosial (opsional) hanya setelah ACC Junes.
Tidak ada modal lain, tidak ada KYC di depan, tidak ada narasi suara Junes yang diwajibkan aturan.

## Masalah
Merchant kecil menerima order, pembayaran, refund, dan fee provider di waktu berbeda-beda semalaman. Pagi harinya seseorang harus mencocokkan semuanya manual: mana yang seimbang, mana yang selisih, dan buktinya apa. Agen AI yang "menghitung uang" dengan LLM berbahaya — satu refund terhitung dua kali setelah restart saja sudah merusak kepercayaan. Yang dibutuhkan bukan akuntan otonom, tapi penutupan pagi yang berbukti dan tahan mati di tengah jalan.

## Produk
**NightLedger** — kru agen Omega yang semalaman mengawasi feed pembayaran satu merchant (satu provider sintetis, satu mata uang), merekonsiliasi order/pembayaran/refund/fee secara **deterministik** (match referensi persis, integer minor units — LLM tidak pernah menyentuh angka), menginvestigasi pengecualian (duplikat, selisih fee, late arrival, refund parsial) dengan bukti per record, dan menyerahkan **morning close packet**: total seimbang, pengecualian tersisa yang tetap terlihat (tidak disembunyikan agar terlihat bersih), dan tautan bukti untuk setiap klaim. Klaim tanpa bukti = `needs_review`, tidak pernah "resolved".

Dibangun **dengan Tirion** (syarat wajib, ditunjukkan di video), berjalan **di Omega** (workflow checkpoint + resume). SonarQube quality gate passing di main adalah gerbang kualitas kode, bukan hiasan.

**Kejujuran lingkup (dikunci):** data merchant sintetis milik sendiri, kedatangan feed terjadwal dilabeli **simulasi** secara eksplisit di README, dashboard, dan video. Bukan koneksi bank, bukan uang bergerak, bukan general ledger, bukan sertifikasi akuntansi. Run ≥6 jam adalah **jendela observasi** karena event datang bertahap — bukan klaim komputasi 6 jam. Perbedaan ini ditulis apa adanya di semua permukaan; juri menilai morning report yang jujur.

## Pengguna
- **Persona 1 — Operator merchant kecil:** pagi hari sebelum kerja ingin jawaban tiga hal: apa yang seimbang, apa yang masih butuh perhatian, record sumber mana yang mendukung tiap kesimpulan.
- **Persona 2 — Juri Night Shift** (Sonar 25, Future AGI/Omega 25, integrasi 20, utility 20, demo 10): menilai apakah Tirion benar membangun, Omega benar menjalankan semalaman, Sonar gate benar hijau, dan pull-the-plug benar pulih.

## User stories
1. Sebagai operator, saya ingin total pagi yang bisa direproduksi dari ledger, supaya saya percaya angkanya.
2. Sebagai operator, saya ingin pengecualian yang belum selesai tetap terlihat dengan jumlahnya, supaya tidak ada selisih yang hilang diam-diam.
3. Sebagai operator, saya ingin tiap penjelasan pengecualian menunjuk ID event sumber, supaya saya bisa memeriksa sendiri.
4. Sebagai operator, saya ingin restart di tengah refund tidak menghitung refund dua kali, supaya mati lampu tidak merusak buku.
5. Sebagai operator, saya ingin event duplikat dan terlambat ditangani eksplisit, supaya feed provider yang berantakan tidak jadi selisih misterius.
6. Sebagai juri, saya ingin melihat Tirion membangun proyek dan Omega menjalankan kru semalaman, supaya integrasi terbukti bukan klaim.
7. Sebagai juri, saya ingin bukti pull-the-plug terukur (saldo sebelum = sesudah), supaya resume bukan sekadar log.
8. Sebagai juri, saya ingin Sonar gate passing di main dengan tautan publik, supaya kualitas kode terverifikasi pihak ketiga.

## Syarat kualifikasi resmi (terverifikasi 20 Des 2026, halaman WeMakeDevs)
- Repo GitHub publik, dimulai selama hackathon, README cara menjalankan.
- Link SonarQube Cloud, quality gate **passing** di branch main.
- Run log agen bekerja sendiri **≥6 jam** selama hackathon (timestamp).
- Demo video ≤3 menit: Tirion membangun proyek + agen bekerja + pull-the-plug test.
- Form feedback Tirion + Omega.
- Solo boleh, worldwide, gratis (model bayar sendiri / Ollama).
- Kode dari pekerjaan kantor dilarang; repo sendiri/sample boleh. Tools lain yang dipakai didaftarkan di README.

## Lingkup MVP (5 fitur wajib — detail di FEATURE-PRD.md)
1. Stream event sintetis terjadwal (seed tetap, hasil akhir diketahui).
2. Rekonsiliasi deterministik integer minor units.
3. Investigasi pengecualian berbukti (agen Omega; LLM hanya menjelaskan, tidak mengubah saldo).
4. Recovery tahan crash (idempoten, satu transaksi DB per posting).
5. Morning close packet (dashboard + ekspor).

## Di luar lingkup (won't-have, dikunci)
Multi-merchant, multi-provider, multi-currency, koneksi bank/provider asli, uang bergerak, auto-posting ke akuntansi eksternal, chat-first UI, klaim compliance/sertifikasi, dashboard realtime multi-user, auth/role. Menambah salah satu ini sebelum submit = scope creep yang membunuh jadwal 3 hari.

## Risiko fatal + mitigasi
- **Omega ternyata tidak mendukung persistence/restart yang dibutuhkan** → dibuktikan di gate awal dengan starter + run minimal unattended sebelum fitur; jangan mengarang API Omega, verifikasi dari versi terinstall.
- **Tirion tidak bisa jalan** (model/install/kuota) → gate pertama, sebelum build; tidak ada pengganti yang memenuhi syarat.
- **Run 6 jam mati di tengah** (VM replacement) → checkpoint + watchdog cron resume; kematian proses jadi bukti pull-the-plug asal log wall-clock ≥6 jam utuh dan saldo akhir sama dengan baseline tanpa crash.
- **Sonar gate merah di main** → repo publik + analisis Sonar sejak hari pertama, bukan hari submit; kode dijaga bersih sejak commit pertama.
- **LLM mengarang penjelasan** → output terstruktur, wajib sitasi ID event; tanpa bukti status turun ke `needs_review`; output agen tidak pernah mengubah saldo.
- **6 jam terasa dipaksakan** → dibingkai jujur sebagai jendela observasi event bertahap; event benar-benar tiba tersebar sepanjang run, bukan tidur kosong.
- **Data sintetis dituduh mainan** → diungkapkan di muka, seed tetap dengan expected-results fixture independen; yang dinilai mekanik rekonsiliasi + recovery, bukan data.

## Kriteria terima
- [ ] Tirion terbukti membangun proyek (sesi/trace + potongan video).
- [ ] Omega run log ≥6 jam wall-clock, timestamp, tanpa sentuhan manusia, event tiba tersebar sepanjang jendela.
- [ ] Pull-the-plug: kill sebelum dan sesudah commit refund → tepat satu posting refund, saldo akhir identik baseline tanpa crash.
- [ ] SonarQube Cloud gate PASSED di main, tautan publik.
- [ ] Close packet: total tereproduksi dari ledger, pengecualian tersisa terlihat, tiap klaim ber-ID bukti atau `needs_review`.
- [ ] Morning report + video ≤3 menit + form feedback + submit sebelum 24 Des 01:29 WIB dengan buffer.
