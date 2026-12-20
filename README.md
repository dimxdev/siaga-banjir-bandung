# 🌧️ Siaga Banjir Bandung Raya

Web app peringatan dini **risiko banjir esok hari** untuk 27 kabupaten/kota di Jawa Barat, dengan fokus Bandung Raya (Dayeuhkolot, Bojongsoang, Baleendah, dan sekitarnya).

Capstone Project **Kelompok Dataforge**, DATASCAPE Academy 2026.

## Cara kerja
1. Mengambil cuaca harian terbaru (hujan, lama hujan, suhu, kelembapan udara, kelembapan tanah) dari Open-Meteo.
2. Menghitung fitur: akumulasi hujan 3/7/14 hari, hari hujan beruntun, perubahan kelembapan tanah, musim, kerawanan historis wilayah, dan laporan banjir terkini.
3. Model **Random Forest** memberi skor risiko, lalu skor diubah menjadi status Aman / Waspada / Siaga.
4. Hasilnya ditampilkan sebagai status per wilayah, peta 3D Jawa Barat, dan kartu status yang bisa dibagikan ke WhatsApp.

Aplikasi: https://siaga-banjir-bandung.streamlit.app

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
data/raw/                    data mentah
docs/prompt_log.md           catatan prompt AI selama pengerjaan
```

## Menjalankan
```bash
pip install -r requirements.txt
streamlit run app.py
```

## Sumber data
- Saputra dkk., *Flood Event and Daily Rainfall Data Records across West Java 2020–2025*, Mendeley Data (d7j3s64vvr, v4), CC BY 4.0. Data asli dari DIBI BNPB & BPBD Jawa Barat.
- Open-Meteo: Historical Weather API (ERA5) untuk pelatihan dan Forecast API untuk aplikasi, CC BY 4.0.

## Keterbatasan
Aplikasi ini adalah alat bantu kewaspadaan, bukan peringatan resmi. Ikuti selalu informasi BMKG dan BPBD. Model hanya memakai data cuaca, tanpa tinggi muka air sungai dan kondisi drainase, sehingga peringatan palsu masih cukup sering.

## Tim
Dimas Brotowali H (ketua) · Muhammad Fikrul Basya · Wafa Abdullah Nurbani Adam · Ahmad Hilman Alhafizh
