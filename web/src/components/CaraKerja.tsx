import { useEffect, useState } from 'react'
import { angka, jamWIB, persen, tanggalPendek } from '../lib/format'
import type { Meta } from '../lib/model'
import type { Prediksi } from '../lib/types'
import { TabelData } from './Detail'

const LANGKAH: { judul: string; isi: string; detail: string }[] = [
  {
    judul: 'Ambil cuaca',
    isi: 'Hujan, lama hujan, suhu, kelembapan udara, dan kelembapan tanah untuk 27 titik di Jawa Barat.',
    detail: 'Open-Meteo, 15 hari ke belakang dan 3 hari ke depan, satu permintaan untuk semua titik.',
  },
  {
    judul: 'Hitung fitur',
    isi: 'Python mengubah data mentah menjadi 45 fitur: akumulasi hujan, hari hujan beruntun, musim, riwayat banjir wilayah.',
    detail: 'Rumusnya sama persis dengan notebook pelatihan, jadi model menerima data dalam bentuk yang dikenalnya.',
  },
  {
    judul: 'Nilai risiko',
    isi: 'Random Forest 400 pohon keputusan memberi skor 0 sampai 1 untuk tiap wilayah, lalu ambang mengubahnya menjadi status.',
    detail: 'Waspada mulai skor 0,24 dan Siaga mulai 0,47, dipilih dari data validasi 2024.',
  },
  {
    judul: 'Terbit otomatis',
    isi: 'GitHub Actions menjalankan semua langkah ini setiap 3 jam dan menerbitkan hasilnya sebagai berkas JSON.',
    detail: 'Tidak ada server yang harus menyala terus; situs ini halaman statis di Cloudflare Pages, dengan salinan cadangan di GitHub Pages.',
  },
  {
    judul: 'Jalan di browser',
    isi: 'Simulator memakai model yang sama, diekspor ke berkas biner 2,2 MB dan dijalankan langsung dengan TypeScript.',
    detail: 'Tes otomatis memastikan skornya identik dengan scikit-learn pada 500 skenario acak sebelum situs terbit.',
  },
]

function Pentingnya() {
  const [meta, setMeta] = useState<Meta | null>(null)
  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}model/meta.json`)
      .then((r) => (r.ok ? r.json() : null))
      .then(setMeta)
      .catch(() => setMeta(null))
  }, [])
  if (!meta) return <div className="h-[320px]" />
  const daftar = meta.pentingnya.slice(0, 8)
  const maks = daftar[0].nilai
  return (
    <div>
      <h3 className="text-[15px] font-bold text-ink">Apa yang paling diperhatikan model?</h3>
      <p className="mt-1.5 text-[13px] text-muted">Bagian dari seluruh keputusan 400 pohon, dikelompokkan per faktor</p>
      <ul className="mt-5 space-y-3">
        {daftar.map((d) => (
          <li key={d.label} className="grid grid-cols-[minmax(0,44%)_minmax(0,1fr)_48px] items-center gap-3">
            <span className="truncate text-[13.5px] text-ink-2">{d.label}</span>
            <span className="h-3">
              <span className="block h-3 rounded-r-[4px] bg-sea" style={{ width: `${(d.nilai / maks) * 100}%` }} />
            </span>
            <span className="angka text-right text-[13px] font-semibold text-ink">{persen(d.nilai)}</span>
          </li>
        ))}
      </ul>
      <TabelData
        judul="Kepentingan faktor dalam model"
        kolom={['Faktor', 'Bagian keputusan']}
        baris={meta.pentingnya.map((d) => [d.label, persen(d.nilai)])}
      />
      <p className="mt-4 text-[13px] leading-relaxed text-muted">
        Fitur buatan tim, seperti akumulasi hujan, hari hujan beruntun, dan riwayat banjir wilayah, menyumbang 64% dari
        keputusan model. Data cuaca mentah menyumbang sekitar 29%, sisanya identitas wilayah.
      </p>
    </div>
  )
}

export function CaraKerja({ data }: { data: Prediksi }) {
  return (
    <section id="cara-kerja" className="border-t border-line bg-white">
      <div className="mx-auto max-w-[1240px] px-5 py-16 sm:px-8 lg:py-24">
        <div className="max-w-[46rem]">
          <h2 className="text-[28px] font-extrabold leading-tight text-ink sm:text-[34px]">Dari data cuaca ke status di layarmu</h2>
          <p className="mt-3 text-[15px] leading-relaxed text-ink-2">
            Prakiraan terakhir dibuat {tanggalPendek(data.dibuat.slice(0, 10))} pukul {jamWIB(data.dibuat)} WIB. Begini
            alurnya setiap kali berjalan.
          </p>
        </div>

        <ol className="mt-10 grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-5">
          {LANGKAH.map((l, i) => (
            <li key={l.judul} className="relative rounded-3xl border border-line bg-mist p-5">
              <div className="angka text-[13px] font-bold text-sea-deep">{String(i + 1).padStart(2, '0')}</div>
              <h3 className="mt-2 text-[16px] font-bold text-ink">{l.judul}</h3>
              <p className="mt-2 text-[13.5px] leading-relaxed text-ink-2">{l.isi}</p>
              <p className="mt-3 border-t border-line pt-3 text-[12.5px] leading-relaxed text-muted">{l.detail}</p>
            </li>
          ))}
        </ol>

        <div className="mt-14 grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-2 lg:gap-14">
          <Pentingnya />
          <div>
            <h3 className="text-[15px] font-bold text-ink">Data yang dipakai</h3>
            <dl className="mt-4 space-y-4 text-[14px] leading-relaxed">
              <div>
                <dt className="font-semibold text-ink">Kejadian banjir 2020–2025</dt>
                <dd className="text-ink-2">
                  {angka(4224)} laporan banjir kabupaten/kota di Jawa Barat dari Data Informasi Bencana Indonesia (BNPB) dan
                  BPBD, dataset Mendeley d7j3s64vvr versi 4, lisensi CC BY 4.0.
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-ink">Cuaca harian</dt>
                <dd className="text-ink-2">Open-Meteo, data historis untuk pelatihan dan API prakiraan untuk prediksi harian, lisensi CC BY 4.0.</dd>
              </div>
              <div>
                <dt className="font-semibold text-ink">Relief, sungai, dan batas wilayah</dt>
                <dd className="text-ink-2">
                  Elevasi SRTM melalui Terrain Tiles di AWS, sungai dan waduk dari OpenStreetMap (ODbL), batas kabupaten/kota
                  dari geoBoundaries (CC BY 3.0 IGO), dan batas kecamatan dari BPS melalui OCHA HDX (CC BY-IGO).
                  Hari banjir per kecamatan dihitung dari koordinat laporan DIBI/BPBD.
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </div>
    </section>
  )
}
