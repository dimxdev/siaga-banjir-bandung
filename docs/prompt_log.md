# Prompt Log: Siaga Banjir Bandung Raya

- **Kelompok:** Dataforge, DATASCAPE Academy 2026
- **AI yang dipakai:** Claude (Anthropic), lewat Claude Code di aplikasi desktop Claude
- **Periode:** 7–20 Desember 2026

Catatan ini merangkum prompt yang kami berikan ke AI, apa yang dihasilkan, dan keputusan yang kami ambil sendiri. Data pribadi anggota (nomor HP, NIM) sengaja dihapus dari log ini.

---

## Tahap 1: Mencari ide (Day 1)

| # | Prompt (diringkas, bahasa asli) | Hasil dari AI | Keputusan tim |
|---|---|---|---|
| 1 | "ini kan aku ada kelompok sebuah seminar … disuruh ngerjain tugas … kita diskusi dulu aja" | AI mengajukan pertanyaan soal anggota, minat, dan tingkat kemampuan | – |
| 2 | "baca dulu itu pdf nya" | Ringkasan guidebook: timeline 5 hari, jenis project (klasifikasi/regresi/clustering/time-series), output tiap tahap | – |
| 3 | "bebas sih bisa sebagus mungkin dan seunik mungkin soalnya nanti bisa jadi pameran" | Beberapa ide project awal | Diminta lebih unik |
| 4 | "masih kurang menarik dan unik, btw kami di Bandung … cari yang lebih menarik yang gak pasaran" | Ide-ide berbasis masalah lokal Bandung/Jabar | – |
| 5 | "yg kita bikin nih ujung2nya jadi software atau gmn?" | Penjelasan: hasil akhirnya web app berisi model ML | – |
| 6 | "coba yg lebih menarik lagi temanya … yang berguna juga untuk orang2 … boleh cari sumber dari mana aja (ATM)" | Ide dengan riset sumber data terbuka | – |
| 7 | "kalo yg berhubungan dengan judi online ada ga? kan Jawa Barat judi online tertinggi se-Indo" | Ide Sapu Judol (deteksi komentar promosi judol) dan Radar Judol Jabar (tren pencarian) | Disimpan sebagai cadangan |
| 8 | "biasanya komen judol gampang diketahui tanpa mesin … kenapa harus dibuat mesin" | AI mengakui kelemahan ide tersebut dan menawarkan alternatif | – |
| 9 | "aku paling tertarik siaga banjir … coba cari tau dulu lebih dalam kita bisa ga bikin itu?" | Riset ketersediaan data: dataset kejadian banjir Jabar 2020–2025 (Mendeley, CC BY 4.0) + cuaca Open-Meteo | **Topik dipilih: Siaga Banjir Bandung Raya** |
| 10 | "Boleh, unduh" | Dataset diunduh, cuaca 27 kab/kota 2020–2025 diambil lewat API | – |
| 11 | "kamu bisa pake extension Claude di Chrome buat bantu aku kumpulin tugas 1?" | Notebook eksplorasi awal dibuat, diunggah ke Colab, spreadsheet & form diisi | Dicek tim sebelum dikirim |

## Tahap 2: Preprocessing & Feature Engineering (Day 2)

| # | Prompt | Hasil dari AI | Keputusan tim |
|---|---|---|---|
| 12 | "lanjut kerjain tugas 2" | Notebook Day 2: EDA, hapus 13 duplikat, rapikan 530 → 502 nama kecamatan, perbaiki 182 koordinat placeholder, analisis outlier, 11 fitur baru, One-Hot Encoding + StandardScaler, split berdasarkan waktu | Outlier hujan ekstrem **dipertahankan** karena justru sinyal banjir |
| – | (koreksi saat review) | AI menemukan klaim di notebook yang tidak didukung data ("semua fitur akumulasi berkorelasi lebih kuat"), lalu memperbaikinya sesuai hasil korelasi | Kami minta semua klaim dicek ke data |
| 13 | "minta chat buat group" | Ringkasan progress untuk grup WhatsApp | – |

## Tahap 3: Machine Learning (Day 3)

| # | Prompt | Hasil dari AI | Keputusan tim |
|---|---|---|---|
| 14 | "kerjain tugas selanjutnya" | Perbandingan Logistic Regression, Random Forest, Gradient Boosting dengan `class_weight="balanced"`; threshold dipilih di data validasi 2024; uji pada 2025; eksperimen fitur "banjir terkini" | Akurasi **tidak dipakai** (menyesatkan pada data 3% positif); dipakai recall, F1, PR-AUC |
| – | – | Output diubah dari ya/tidak menjadi 3 status Aman/Waspada/Siaga | Dipilih karena precision masih rendah; lebih jujur bagi pengguna |
| 15 | "mau aku chat ke group dan bagikan" | Akses Colab diubah jadi "Pelihat", teks ringkasan untuk grup | – |

## Tahap 4–5: Deployment & Final

| # | Prompt | Hasil dari AI | Keputusan tim |
|---|---|---|---|
| 16 | "tolong kamu selesaikan semua lah tugasnya" | Web app Streamlit (`app.py`): status risiko besok tiap wilayah dari prakiraan cuaca langsung, peta 27 kab/kota, simulasi input manual, halaman metodologi & keterbatasan; README; prompt log ini | Dicek dan diuji tim |
| 17 | "ui nya bisa gak bikin lebih mewah & modern, jangan keliatan AI slop, jangan banyak emoji … temanya jangan coklat, warna-warna cerah & keliatan fresh" | Desain ulang: tema terang teal segar, font Plus Jakarta Sans, emoji dihapus, warna hanya untuk status risiko, skala skor Aman–Waspada–Siaga | Arah visual ditentukan tim |
| 18 | (lanjutan permintaan #16) | Poster A3 untuk pameran: masalah, cara kerja, hasil uji, tangkapan layar aplikasi, QR code | Dicek tim sebelum dikumpulkan |

---

## Prinsip yang kami pegang saat memakai AI
- **Semua angka dicek ke data.** Klaim yang tidak didukung hasil perhitungan dihapus atau diperbaiki.
- **Tidak ada kebocoran data:** encoder, scaler, dan `rawan_historis` hanya dihitung dari data latih (2020–2023).
- **Jujur soal keterbatasan:** precision model masih rendah; aplikasi menampilkan tingkat risiko, bukan kepastian, dan selalu merujuk ke BMKG/BPBD.
- **Data pribadi anggota tidak diunggah** ke Colab, GitHub, maupun poster.
