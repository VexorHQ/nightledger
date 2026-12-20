# Feature PRD — NightLedger

Status: DRAFT untuk ACC Junes · 20 Des 2026 · Maksimal 5 fitur wajib (aturan prd-before-build)
Prinsip yang mengikat semua fitur (JarvisAI, diadopsi): **uang tidak pernah disentuh LLM.** Ingestion, validasi, matching, aritmetika, dedup, posting, recovery, dan total packet adalah layanan deterministik. LLM hanya menjelaskan pengecualian dari bukti yang diberikan dan menyarankan klasifikasi/tindakan berikutnya.

## Kru agen Omega (peran dikunci)
- **Intake** (deterministik) — menerima event feed, validasi skema, simpan immutable, tandai provenance + urutan kedatangan.
- **Matcher** (deterministik) — rekonsiliasi referensi persis, posting ledger append-only, hitung selisih.
- **Investigator** (LLM via Omega) — menjelaskan satu pengecualian dari bukti terpilih, output terstruktur: klasifikasi saran, sitasi ID event, tindakan berikutnya. Timeout + kegagalan model → `needs_review`, rekonsiliasi tetap jalan.
- **Auditor** (deterministik + LLM reviewer pelengkap) — memeriksa sitasi ada dan mendukung klaim; klaim tak berdasar diturunkan ke `needs_review`. Reviewer LLM bukan gerbang kebenaran; gerbangnya aturan sitasi deterministik.
- **Closer** (deterministik) — menyusun morning close packet dari ledger; narasi agen dilabeli terpisah dari fakta finansial.

## F1. Stream event sintetis terjadwal
Satu merchant, satu provider sintetis, satu mata uang. Event: order, payment, refund parsial, fee. Sengaja ditanam: duplikat (delivery ID beda, refund bisnis sama), kedatangan tidak urut, late arrival, selisih fee, payment tanpa order, refund melebihi payment. Seed tetap; jadwal kedatangan tersebar sepanjang jendela run ≥6 jam dan dilabeli **simulasi** di semua permukaan.
Terima: seed yang sama menghasilkan ledger akhir + himpunan pengecualian yang diketahui persis (expected-results fixture disiapkan independen dari kode matcher); event benar-benar tiba bertahap sepanjang run kualifikasi, bukan sekaligus di awal.

## F2. Rekonsiliasi deterministik
Integer minor units di mana-mana, tidak ada float uang. Matching berbasis identifier eksplisit (order_id, payment_id, refund business ID, fee reference) dengan aturan fee/refund tertulis di README. Refund parsial ganda terhadap satu payment diperbolehkan selama total tidak melebihi payment; kelebihan jadi pengecualian, bukan posting paksa.
Terima: hasil cocok persis dengan expected-results fixture; eksekusi ulang menghasilkan hasil finansial identik; tidak ada saldo yang berubah karena output LLM.

## F3. Investigasi pengecualian berbukti
Tiap pengecualian (duplikat, selisih fee, late arrival, unmatched, over-refund) masuk antrean. Investigator menerima hanya bukti relevan (event terkait + output aturan) dan wajib mengembalikan klasifikasi + sitasi ID event + saran tindakan dalam skema terstruktur. Auditor menolak klaim tanpa sitasi valid.
Terima: bukti hilang → status tidak bisa "resolved", tetap `needs_review`; output agen yang tidak berdasar tidak dapat mengubah saldo maupun menutup pengecualian; tiap penjelasan yang tampil menunjuk ID event yang bisa dibuka.

## F4. Recovery tahan crash (inti pull-the-plug)
Event immutable; ledger append-only; kunci ingestion unik `(provider, event_id)` **dan** keunikan efek finansial per business ID (delivery ID beda untuk refund yang sama tetap satu posting). Marker event terproses + efek ledger + checkpoint diproses dalam **satu transaksi database**; ingestion hanya diakui setelah tersimpan durabel. Urutan kedatangan dicatat terpisah dari timestamp bisnis agar late event tidak tertinggal di belakang cursor timestamp. Checkpoint Omega ditulis atomik (tmp + rename) tiap superstep; watchdog cron me-resume run yang mati dengan run_id sama.
Terima: crash tepat sebelum dan tepat sesudah commit refund → recovery menghasilkan tepat satu posting refund dan saldo akhir identik baseline tanpa crash; kerja selesai tidak diulang (dibuktikan hitungan posting, bukan klaim log).

## F5. Morning close packet
Dashboard + ekspor (Markdown + CSV bukti) berisi: total seimbang, status rekonsiliasi, pengecualian belum selesai beserta jumlahnya, tautan bukti per klaim, riwayat run + recovery, dan bagian jujur "belum terbukti / needs review". Report terbaca manusia dalam 2 menit.
Terima: total packet tereproduksi dari ledger oleh perintah `verify` independen; jumlah belum selesai tetap terlihat, tidak hilang ke dalam close yang tampak bersih; semua klaim menunjuk log/event.

## Should-have (hanya bila 5 wajib + run 6 jam sudah aman)
- Posting sosial X + LinkedIn untuk bonus keyboard (Junes posting sekali).
- Star Omega untuk undian HomeView.
- Mode jadwal nightly selain run sekali.

## Won't-have
Lihat PRD.md — multi-merchant/provider/currency, bank asli, uang bergerak, chat-first, auth, klaim sertifikasi. Dipotong tanpa negosiasi demi jadwal 3 hari solo.
