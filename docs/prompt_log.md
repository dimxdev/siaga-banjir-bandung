# Prompt Log

**Siaga Banjir Bandung Raya**: klasifikasi risiko banjir harian per kabupaten/kota di Jawa Barat

| | |
|---|---|
| Kelompok | Dataforge, DATASCAPE Academy 2026 |
| Asisten AI | Claude (Anthropic) melalui Claude Code, ditambah ekstensi Claude in Chrome untuk pengisian formulir |
| Periode kerja | 7–20 Desember 2026 |
| Aplikasi | https://siaga-banjir-bandung.streamlit.app |
| Situs 3D | https://dimxdev.github.io/siaga-banjir-bandung/ |
| Repositori | https://github.com/dimxdev/siaga-banjir-bandung |

## Tentang dokumen ini

Dokumen ini mencatat cara kelompok kami memakai AI dari tahap ide sampai pengumpulan akhir. Setiap entri berisi **tujuan**, **prompt** yang diberikan, **keluaran** AI, serta **validasi dan keputusan** yang diambil tim.

Prompt ditulis ulang secara ringkas dalam bahasa baku supaya mudah dibaca. Inti permintaan dan urutannya tetap sama dengan sesi aslinya. Data pribadi anggota tidak dicantumkan.

**Pembagian peran.** AI membantu riset sumber data, menulis kode, dan menyusun draf dokumen. Tim menentukan topik, cakupan wilayah, metrik evaluasi, arah desain, dan isi akhir. Tim juga memeriksa setiap hasil sebelum dipakai atau dikumpulkan.

---

## Tahap 1. Perumusan masalah dan data

### P01: Memahami ketentuan tugas
**Tujuan:** memetakan kewajiban setiap tahap sebelum memilih topik.

> Baca guidebook penugasan DATASCAPE Academy 2026. Rangkum timeline, jenis proyek yang diperbolehkan, dan luaran wajib setiap tahap, termasuk formulir yang harus diisi.

- **Keluaran:** ringkasan 5 tahap (eksplorasi, preprocessing, pemodelan, deployment, final), empat jenis proyek (klasifikasi, regresi, clustering, time series), dan daftar luaran per tahap.
- **Validasi:** tenggat dan luaran dicocokkan langsung dengan dokumen asli.

### P02: Eksplorasi ide proyek
**Tujuan:** mendapatkan ide yang berguna bagi masyarakat, relevan dengan Bandung, dan tidak pasaran.

> Usulkan beberapa ide capstone berbasis machine learning yang menjawab masalah nyata di Bandung atau Jawa Barat dan layak dipamerkan. Untuk setiap ide, sebutkan sumber data terbuka, target prediksi, dan bentuk aplikasinya.

- **Keluaran:** beberapa putaran usulan ide. Ini termasuk dua ide seputar judi online (deteksi komentar promosi dan pemantauan tren pencarian) serta sistem peringatan dini banjir.
- **Keputusan tim:** ide deteksi komentar judi online ditunda. Komentar semacam itu umumnya bisa dikenali dengan aturan kata kunci sederhana, sehingga nilai tambah model ML-nya kecil. AI ikut mengakui kelemahan ini setelah kami tanyakan.

### P03: Studi kelayakan topik terpilih
**Tujuan:** memastikan topik banjir bisa dikerjakan dengan data yang tersedia.

> Lakukan studi kelayakan untuk sistem peringatan dini banjir Bandung Raya. Periksa ketersediaan data kejadian banjir dan cuaca harian, lisensi penggunaannya, dan cara merumuskan target prediksi yang realistis.

- **Keluaran:** dataset kejadian banjir Jawa Barat 2020–2025 (Mendeley Data, CC BY 4.0, bersumber dari DIBI BNPB dan BPBD Jabar) dan arsip cuaca ERA5 dari Open-Meteo. Usulan target: "apakah besok terjadi banjir" per kabupaten/kota.
- **Keputusan tim:** topik **Siaga Banjir Bandung Raya** ditetapkan. Cakupan model dibuat se-Jawa Barat (27 kabupaten/kota) supaya data latih cukup, dengan fokus tampilan Bandung Raya.

### P04: Akuisisi data dan eksplorasi awal
**Tujuan:** menyiapkan data mentah dan notebook Tugas 1.

> Unduh dataset kejadian banjir, ambil data cuaca harian 2020–2025 untuk 27 kabupaten/kota melalui API Open-Meteo, lalu buat notebook eksplorasi awal yang menjelaskan struktur data, sebaran kejadian, dan masalah kualitas data.

- **Keluaran:** skrip pengambilan cuaca, notebook `01_eksplorasi_awal.ipynb`, dan ringkasan temuan awal.
- **Validasi:** jumlah laporan dan rentang tanggal dicek ulang. Ketua memeriksa isian formulir sebelum dikirim.

## Tahap 2. Preprocessing dan feature engineering

### P05: Pembersihan data dan pembuatan fitur
**Tujuan:** menghasilkan tabel latih harian per wilayah yang bersih dan bebas kebocoran data.

> Bersihkan data kejadian banjir: duplikat, penulisan nama kecamatan yang tidak seragam, dan koordinat yang tidak valid. Gabungkan dengan data cuaca menjadi satu baris per wilayah per hari. Buat fitur akumulasi hujan dan kelembapan tanah. Lakukan encoding dan scaling yang hanya di-fit pada data latih, dan bagi data berdasarkan waktu.

- **Keluaran:**
    - 13 duplikat dihapus.
    - 530 variasi nama kecamatan dirapikan menjadi 502.
    - 182 koordinat placeholder diperbaiki.
    - 11 fitur baru dibuat, termasuk akumulasi hujan 3 dan 7 hari serta riwayat kerawanan wilayah.
    - One-Hot Encoding dan StandardScaler diterapkan.
    - Data dibagi menjadi latih 2020–2023, validasi 2024, dan uji 2025.
- **Keputusan tim:** outlier curah hujan ekstrem **dipertahankan**, karena justru menjadi sinyal utama banjir.

### P06: Tinjauan ulang klaim analisis
**Tujuan:** memastikan narasi notebook sesuai dengan hasil perhitungan.

> Periksa kembali setiap kesimpulan di notebook. Kalau ada klaim yang tidak didukung angka, koreksi narasinya sesuai hasil korelasi yang sebenarnya.

- **Keluaran:** satu klaim keliru ditemukan dan diperbaiki. Klaim itu menyebut semua fitur akumulasi berkorelasi lebih kuat daripada hujan harian, padahal hasil korelasinya tidak mendukung.
- **Keputusan tim:** sejak itu, setiap angka di laporan, aplikasi, dan poster wajib bisa ditelusuri ke hasil perhitungan.

## Tahap 3. Pemodelan dan evaluasi

### P07: Perbandingan model klasifikasi
**Tujuan:** memilih model terbaik untuk data yang sangat tidak seimbang.

> Latih dan bandingkan Logistic Regression, Random Forest, dan Gradient Boosting untuk memprediksi banjir esok hari. Proporsi kelas positif sekitar 3%. Gunakan penanganan ketidakseimbangan kelas, pilih threshold pada data validasi 2024, laporkan recall, F1, dan PR-AUC pada data uji 2025, lalu tampilkan perbandingannya dalam grafik.

- **Keluaran:**
    - Notebook `03_model_training_evaluasi.ipynb` dengan tiga model.
    - Satu eksperimen tambahan memakai fitur kejadian banjir terkini.
    - Model terbaik, Random Forest dengan fitur tersebut, mencapai PR-AUC 0,100 dan F1 0,17 pada data uji 2025.
- **Keputusan tim:** akurasi **tidak dipakai** sebagai metrik utama. Pada data dengan 3% kelas positif, model yang selalu menebak "tidak banjir" sudah mendapat akurasi 97%.

### P08: Merumuskan luaran yang jujur bagi pengguna
**Tujuan:** menyajikan hasil model secara bertanggung jawab, karena precision masih rendah.

> Ubah keluaran biner menjadi tingkat risiko yang bermakna bagi warga, dan tentukan batas tiap tingkat berdasarkan data validasi.

- **Keluaran:** tiga status, yaitu Aman, Waspada, dan Siaga. Pada data uji 2025:
    - Status Siaga memiliki tingkat banjir aktual 13,8%, dibanding rata-rata 3,0%.
    - Status Waspada dan Siaga bersama-sama menangkap 64% hari banjir.
- **Keputusan tim:** aplikasi menampilkan **tingkat risiko, bukan kepastian**, dan selalu merujuk ke BMKG/BPBD untuk peringatan resmi.

## Tahap 4. Deployment

### P09: Pembangunan aplikasi web
**Tujuan:** membuat model bisa dipakai langsung oleh warga.

> Bangun aplikasi Streamlit yang mengambil prakiraan cuaca terbaru dari Open-Meteo, menghitung fitur yang sama persis dengan saat pelatihan, dan menampilkan status risiko besok untuk setiap kabupaten/kota. Sertakan mode simulasi input manual dan halaman metodologi beserta keterbatasannya.

- **Keluaran:** `app.py` dengan tiga tab (Prakiraan besok, Simulasi, Metodologi), lalu dideploy ke Streamlit Community Cloud.
- **Validasi:** fitur di aplikasi dicocokkan dengan fitur di notebook. Aplikasi diuji di lokal dan versi online sebelum tautannya dikumpulkan.

### P10: Penyempurnaan desain antarmuka
**Tujuan:** tampilan yang bersih, segar, dan tidak terlihat seperti template generik.

> Rancang ulang antarmuka agar terlihat modern dan profesional. Pakai warna cerah dan segar (bukan cokelat), tanpa emoji dekoratif, dan pakai warna hanya untuk menandai tingkat risiko.

- **Keluaran:**
    - Tema terang berwarna teal dengan font Plus Jakarta Sans.
    - Panel status dengan skala skor Aman–Waspada–Siaga.
    - Grafik curah hujan dan kartu faktor pendorong risiko.
- **Keputusan tim:** arah visual dan palet warna ditentukan tim. Beberapa ide visual, seperti ilustrasi buatan AI generatif, dipertimbangkan lalu tidak dipakai.

### P11: Fitur peta 3D dan kartu bagikan
**Tujuan:** membuat informasi risiko mudah dipahami sekilas dan mudah disebarkan.

> Tambahkan peta 3D Jawa Barat dengan tiang per wilayah yang tingginya mengikuti skor risiko. Tambahkan juga tombol untuk membagikan status ke WhatsApp beserta kartu gambar yang bisa diunduh.

- **Keluaran:** peta 3D berbasis pydeck dan kartu status 1080×1350 piksel yang dibuat otomatis. Kartu berisi status, skor, tiga faktor utama, dan saran tindakan.
- **Iterasi:** saat diuji, tiang di peta yang di-zoom terkesan menandai satu kecamatan saja. Kami lalu meminta perbaikan: tiang dibuat lebih ramping, zoom dibatasi, dan keterangan diperjelas bahwa satu tiang mewakili satu kabupaten/kota.

## Tahap 5. Poster dan pengumpulan akhir

### P12: Poster pameran
**Tujuan:** menyampaikan proyek dalam satu halaman A3 yang bisa dipahami pengunjung dalam satu menit.

> Susun poster A3 yang menjelaskan masalah banjir di Jawa Barat dengan data, cara kerja sistem, hasil evaluasi, tangkapan layar aplikasi, QR code menuju aplikasi, serta keterbatasan dan sumber data.

- **Keluaran:** poster dalam format PNG dan PDF, dibuat dari templat HTML sehingga mudah diperbarui.
- **Validasi:** setiap angka di poster dicocokkan dengan notebook. Contohnya 4.224 laporan dan kenaikan 2,6 kali dari 2020 ke 2025. QR code juga diuji agar mengarah ke aplikasi.

### P13: Dokumentasi dan paket kode sumber
**Tujuan:** memastikan proyek bisa dijalankan ulang oleh orang lain.

> Siapkan README yang menjelaskan cara kerja, cara menjalankan, sumber data, dan keterbatasan. Unggah kode ke repositori GitHub publik, lalu buat arsip .zip kode sumber yang tidak memuat data pribadi anggota.

- **Keluaran:** README, repositori GitHub, dan arsip kode sumber sekitar 10 MB. Ukuran model dikompres dari 25,5 MB menjadi 7,4 MB.
- **Validasi:** isi arsip diperiksa satu per satu. Tidak ada file berisi data pribadi.

## Tahap 6. Situs 3D interaktif

### P14: Situs kustom yang memadukan front-end dan machine learning
**Tujuan:** menampilkan hasil model dengan antarmuka yang lebih kaya daripada Streamlit, tanpa mengubah model yang sudah dievaluasi.

> Bangun situs statis dengan React, TypeScript, Tailwind, dan React Three Fiber. Tampilkan maket 3D Cekungan Bandung dari data elevasi asli yang diwarnai status risiko besok. Jalankan model Random Forest yang sama langsung di browser untuk simulator, tampilkan faktor yang menaikkan atau menurunkan skor, dan perbarui prakiraan otomatis setiap 3 jam lewat GitHub Actions.

- **Keluaran:** situs di GitHub Pages dengan maket 3D (elevasi SRTM, Sungai Citarum, Waduk Saguling dan Cirata), peta 27 kabupaten/kota, simulator di browser dengan penjelasan faktor (metode Saabas), penampang cekungan utara–selatan, dan bagian evaluasi model. Model 400 pohon diekspor ke berkas biner 2,2 MB. Aplikasi Streamlit tetap berjalan dan diberi tautan ke situs ini.
- **Validasi:** tes otomatis membandingkan skor browser dengan scikit-learn pada 500 skenario acak; selisih terbesar di bawah 0,000001 dan semua status sama. Tes ini dijalankan ulang setiap kali situs diterbitkan. Tampilan diperiksa di layar desktop dan ponsel.

### P15: Poster versi kedua
**Tujuan:** membuat poster pameran lebih menarik dilihat dari jauh tanpa mengurangi isi datanya.

> Buat ulang poster A3 dengan visual utama dari situs 3D: maket Bandung Raya yang diwarnai status risiko besok dan maket cekungan dengan simulasi muka air. Pertahankan angka, cara kerja, dan hasil evaluasi, lalu tambahkan QR code ke situs 3D dan ke aplikasi Streamlit.

- **Keluaran:** poster A3 (PNG dan PDF) dengan render maket yang ditangkap otomatis dari situs memakai Playwright, serta motif garis kontur dari data elevasi yang sama dengan maket.
- **Iterasi:** render pertama terlalu panjang sehingga bagian bawah terpotong, dan label di maket terlalu kecil untuk dicetak. Tata letak kami padatkan, lalu maket ditangkap ulang tanpa label dan labelnya digambar ulang dengan huruf yang lebih besar.
- **Validasi:** angka di poster sama dengan versi pertama yang sudah dicocokkan dengan notebook. Tata letak diukur otomatis agar tidak ada bagian yang terpotong. Gambar simulasi muka air diberi keterangan sebagai ilustrasi bentuk cekungan, bukan prakiraan.

---

## Refleksi penggunaan AI

**Yang paling membantu**

- Riset sumber data terbuka dan lisensinya dalam waktu singkat.
- Penulisan kode yang berulang: pengambilan data API, pipeline fitur, dan tata letak aplikasi.
- Pemeriksaan ulang konsistensi antara notebook, aplikasi, dan poster.

**Yang perlu kami kendalikan**

- AI sempat menulis klaim yang tidak didukung data (P06). Karena itu, semua angka kami cek ulang.
- Rekomendasi AI tidak otomatis kami terima. Pemilihan metrik, perlakuan outlier, dan bentuk luaran tiga status adalah keputusan yang kami pertimbangkan sendiri.
- Hasil yang terlihat rapi belum tentu mudah dipahami pengguna. Kasus peta 3D (P11) baru ketahuan setelah dicoba langsung.

**Prinsip yang kami pegang**

- **Tanpa kebocoran data:** encoder, scaler, dan riwayat kerawanan wilayah hanya dihitung dari data latih 2020–2023.
- **Jujur soal keterbatasan:** precision model masih rendah, sehingga aplikasi menyajikan tingkat risiko, bukan kepastian.
- **Privasi:** data pribadi anggota tidak diunggah ke Colab, GitHub, arsip kode, maupun poster.
