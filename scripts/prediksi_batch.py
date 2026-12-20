"""Pipeline batch situs web: prediksi risiko banjir besok untuk 27 kab/kota, disimpan sebagai JSON.

GitHub Actions menjalankan skrip ini setiap 3 jam sebelum membangun situs
(.github/workflows/situs.yml). Hasilnya dibaca langsung oleh browser, sehingga situs
tidak butuh server dan selalu memakai fitur serta model yang sama dengan aplikasi Streamlit.

    python scripts/prediksi_batch.py [--out web/public/data/prediksi.json]
"""
import argparse
import json
import math
import sys
from datetime import timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import siaga_inti as inti  # noqa: E402

# Masukan mentah yang dipakai simulator di browser untuk menyusun ulang 45 fitur model.
MASUKAN = ["precipitation_sum", "precipitation_hours", "temperature_2m_mean", "relative_humidity_2m_mean",
           "soil_moisture_0_to_7cm_mean", "hujan_3hari", "hujan_7hari", "hujan_14hari",
           "hari_hujan_beruntun", "hujan_kemarin", "perubahan_tanah_3hari"]


def slug(nama):
    return nama.lower().replace(" ", "-")


def angka(x):
    x = float(x)
    return None if math.isnan(x) else x


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(ROOT / "web" / "public" / "data" / "prediksi.json"))
    args = ap.parse_args()

    pre, mdl = inti.muat_artefak()
    cuaca, waktu = inti.ambil_cuaca()
    hari_ini = waktu.date()
    besok = hari_ini + timedelta(days=1)

    fitur = inti.hitung_fitur(cuaca)
    hari = inti.fitur_hari_ini(fitur, hari_ini).reset_index(drop=True)
    tanpa = hari.assign(banjir_hari_ini=0, banjir_7hari_terakhir=0)
    dengan = hari.assign(banjir_hari_ini=1, banjir_7hari_terakhir=1)
    p0, s0 = inti.prediksi(tanpa, pre, mdl)
    p1, s1 = inti.prediksi(dengan, pre, mdl)

    wilayah = []
    for i, r in hari.iterrows():
        nama = r.kabupaten_kota
        seri = fitur[fitur.kabupaten_kota == nama].sort_values("tanggal")
        wilayah.append({
            "nama": nama,
            "slug": slug(nama),
            "lat": inti.KABKOTA[nama][0],
            "lon": inti.KABKOTA[nama][1],
            "bandungRaya": nama in inti.BANDUNG_RAYA,
            "prob": float(p0[i]),
            "status": str(s0[i]),
            "probLaporan": float(p1[i]),
            "statusLaporan": str(s1[i]),
            "riwayat": float(pre["rawan_historis"].get(nama, pre["rawan_historis"].mean())),
            "masukan": {k: angka(r[k]) for k in MASUKAN} | {"bulan": int(r.tanggal.month)},
            "hujan": [[t.strftime("%Y-%m-%d"), angka(v)]
                      for t, v in zip(seri.tanggal, seri.precipitation_sum)],
        })

    data = {
        "dibuat": waktu.isoformat(timespec="minutes"),
        "hariIni": hari_ini.isoformat(),
        "besok": besok.isoformat(),
        "ambang": {"waspada": float(mdl["thr_waspada"]), "siaga": float(mdl["thr_siaga"])},
        "statusInfo": {k: {"judul": v["judul"], "saran": v["saran"]} for k, v in inti.STATUS.items()},
        "wilayah": wilayah,
    }
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    tmp = out.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    tmp.replace(out)
    jml = {s: int((s0 == s).sum()) for s in ("Siaga", "Waspada", "Aman")}
    print(f"{out.relative_to(ROOT)}: {len(wilayah)} wilayah untuk {besok} {jml}")


if __name__ == "__main__":
    main()
