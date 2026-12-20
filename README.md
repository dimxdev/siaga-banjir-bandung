# 🌧️ Siaga Banjir Bandung Raya

Web app peringatan dini **risiko banjir esok hari** untuk 27 kabupaten/kota di Jawa Barat, dengan fokus Bandung Raya (Dayeuhkolot, Bojongsoang, Baleendah, dan sekitarnya).

Capstone Project **Kelompok Dataforge**, DATASCAPE Academy 2026.

## Cara kerja
1. Mengambil cuaca harian terbaru (hujan, lama hujan, suhu, kelembapan udara, kelembapan tanah) dari Open-Meteo.
2. Menghitung fitur: akumulasi hujan 3/7/14 hari, hari hujan beruntun, perubahan kelembapan tanah, musim, kerawanan historis wilayah, dan laporan banjir terkini.
3. Model **Random Forest** memberi skor risiko, lalu skor diubah menjadi status Aman / Waspada / Siaga.
4. Hasilnya ditampilkan sebagai status per wilayah, peta 3D Jawa Barat, dan kartu status yang bisa dibagikan ke WhatsApp.

- Situs 3D interaktif: https://siaga-banjir-bandung.pages.dev/ (cadangan: https://dimxdev.github.io/siaga-banjir-bandung/)
- Aplikasi Streamlit: https://siaga-banjir-bandung.streamlit.app

## Situs 3D (folder `web/`)
Situs statis React + TypeScript + Tailwind CSS + React Three Fiber, diterbitkan ke Cloudflare Pages (cabang `situs-cloudflare`, diisi GitHub Actions) dan GitHub Pages.

- **Maket 3D Jawa Barat layar penuh** dari data elevasi asli: seluruh provinsi beresolusi ±650 m dengan Cekungan Bandung ±290 m di tengahnya, diwarnai status risiko besok. Kamera turun dari atas Jawa Barat ke wilayah pilihan, dan wilayah itu terangkat dari peta.
- **Hujan dan sungai yang hidup**: kerapatan butiran hujan mengikuti prakiraan hujan besok tiap kabupaten/kota; Citarum, Cimanuk, Citanduy, Ciliwung, dan Cisadane mengalir searah arus aslinya ke laut (data OpenStreetMap); empat waduk besar ikut ditampilkan. Animasi berhenti saat maket tidak terlihat atau bila perangkat meminta gerak dikurangi.
- **Cahaya mengikuti matahari di Bandung**: posisi matahari dihitung dari tanggal dan jam saat situs dibuka (selisih kurang dari 1° dengan NOAA Solar Calculator), lalu menentukan arah sinar, bayangan gunung, bayangan awan tipis yang bergeser ke timur searah angin muson barat, dan warna langit pagi, siang, sore, senja, sampai malam. Bayangan gunung dihitung di browser dengan menelusuri sinar dari tiap titik relief ke arah matahari, dibagi per bingkai supaya animasi tetap mulus (`web/src/components/scene/matahari.ts`, `bayangan.ts`). Tambahkan `?jam=17.30` di alamat situs untuk melihat suasana jam tertentu hari ini.
- **Simulasi genangan Cekungan Bandung**: penggeser muka air 658–725 m dpl menaikkan air di maket 3D dasar cekungan dan menunjukkan daerah yang terendam lebih dulu (Baleendah, Bojongsoang, dan Dayeuhkolot mulai 663–665 m). Genangan dihitung dengan *priority-flood* dari elevasi ±76 m, dengan celah Curug Jompong dianggap tertutup (`scripts/siapkan_genangan.py`). Batas atas 725 m adalah paras tertinggi Danau Bandung Purba. Ini ilustrasi ketinggian, bukan prakiraan genangan.
- **Simulator di browser**: Random Forest 400 pohon diekspor ke berkas biner 2,2 MB (`scripts/ekspor_model_web.py`) dan dijalankan dengan TypeScript. Tes Vitest memastikan skornya identik dengan scikit-learn pada 500 skenario acak (selisih < 0,000001).
- **Penjelasan skor**: kontribusi tiap faktor dihitung dari jalur keputusan pohon (metode Saabas), sehingga pengguna melihat faktor apa yang menaikkan atau menurunkan risiko.
- **Pembaruan otomatis**: GitHub Actions (`.github/workflows/situs.yml`) menjalankan `scripts/prediksi_batch.py` setiap 3 jam, menguji paritas model, membangun situs, lalu menerbitkannya.

## Hasil uji (data 2025 yang tidak pernah dilihat model)
| Model | Recall | F1 | PR-AUC |
|---|---|---|---|
| Logistic Regression | 0,13 | 0,12 | 0,079 |
| Gradient Boosting | 0,22 | 0,16 | 0,084 |
| Random Forest | 0,27 | 0,16 | 0,086 |
| **Random Forest + info banjir terkini** | 0,23 | **0,17** | **0,100** |

- Hari berstatus Siaga benar-benar banjir 13,8% kali, sekitar 4,6× rata-rata (3,0%).
- Status Waspada + Siaga menangkap 64% hari banjir, padahal hanya mencakup 26% hari.
- Kabupaten Bandung 2025: 20 dari 23 hari banjir sudah berstatus Waspada/Siaga sehari sebelumnya.

## Struktur
```
app.py                       aplikasi Streamlit
kartu_bagikan.py             pembuat kartu status (PNG) untuk dibagikan ke WhatsApp
assets/fonts/                font Plus Jakarta Sans (SIL Open Font License)
poster/                      poster pameran + skrip pembuatnya
models/                      model Random Forest + preprocessor (encoder, scaler)
notebooks/01_...ipynb        Day 1: eksplorasi awal
notebooks/02_...ipynb        Day 2: EDA, cleaning, encoding/scaling, feature engineering
notebooks/03_...ipynb        Day 3: training & evaluasi 3 model
scripts/ambil_hujan_openmeteo.py   pengambil data cuaca historis
siaga_inti.py                pipeline bersama: ambil cuaca, hitung fitur, prediksi
scripts/prediksi_batch.py    prakiraan 27 wilayah ke web/public/data/prediksi.json
scripts/ekspor_model_web.py  ekspor model ke biner untuk browser + kasus uji paritas
scripts/siapkan_peta_web.py  relief, batas wilayah, sungai, dan waduk untuk situs
scripts/siapkan_genangan.py  simulasi genangan Cekungan Bandung untuk situs
scripts/buat_og.py           gambar pratinjau tautan situs
web/                         situs 3D (React, Three.js, Tailwind)
data/raw/                    data mentah
docs/prompt_log.md           catatan prompt AI selama pengerjaan
```

## Menjalankan
Aplikasi Streamlit:
```bash
pip install -r requirements.txt
streamlit run app.py
```

Situs 3D (butuh Node.js 22 atau lebih baru):
```bash
cd web
npm install
npm run data    # ekspor model + prakiraan terbaru
npm test        # tes paritas model browser terhadap scikit-learn
npm run dev
```

## Sumber data
- Saputra dkk., *Flood Event and Daily Rainfall Data Records across West Java 2020–2025*, Mendeley Data (d7j3s64vvr, v4), CC BY 4.0. Data asli dari DIBI BNPB & BPBD Jawa Barat.
- Open-Meteo: Historical Weather API (ERA5) untuk pelatihan dan Forecast API untuk aplikasi, CC BY 4.0.
- Elevasi SRTM melalui Terrain Tiles (Mapzen, AWS Open Data); sungai, waduk, dan titik tempat © kontributor OpenStreetMap (ODbL); batas kabupaten/kota dari geoBoundaries (CC BY 3.0 IGO).
- Paras tertinggi Danau Bandung Purba (±725 m dpl): T. Bachtiar, majalah Geomagz, Badan Geologi (2011).
- Posisi matahari: rumus presisi rendah *The Astronomical Almanac* (U.S. Naval Observatory), dicek dengan NOAA Solar Calculator.

## Keterbatasan
Aplikasi ini adalah alat bantu kewaspadaan, bukan peringatan resmi. Ikuti selalu informasi BMKG dan BPBD. Model hanya memakai data cuaca, tanpa tinggi muka air sungai dan kondisi drainase, sehingga peringatan palsu masih cukup sering.

## Tim
Dimas Brotowali H (ketua) · Muhammad Fikrul Basya · Wafa Abdullah Nurbani Adam · Ahmad Hilman Alhafizh
