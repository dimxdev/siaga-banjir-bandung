import { useState } from 'react'
import { angka, keTanggal, namaPendek, tanggalPendek } from '../lib/format'
import type { Prediksi, WilayahAktif } from '../lib/types'

const HARI = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab']

function langkahSumbu(maks: number) {
  for (const l of [5, 10, 20, 25, 50, 100]) if (maks / l <= 4) return l
  return 200
}

export function TabelData({ judul, kolom, baris }: { judul: string; kolom: string[]; baris: (string | number)[][] }) {
  const [buka, setBuka] = useState(false)
  return (
    <div className="mt-3">
      <button
        type="button"
        onClick={() => setBuka(!buka)}
        aria-expanded={buka}
        className="text-[13px] font-semibold text-sea-deep underline-offset-4 hover:underline"
      >
        {buka ? 'Sembunyikan tabel' : 'Lihat sebagai tabel'}
      </button>
      {buka && (
        <div className="mt-3 overflow-x-auto rounded-2xl border border-line">
          <table className="w-full min-w-[320px] text-left text-[13px]">
            <caption className="sr-only">{judul}</caption>
            <thead className="bg-mist text-muted">
              <tr>
                {kolom.map((k) => (
                  <th key={k} scope="col" className="px-3.5 py-2.5 font-semibold">
                    {k}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {baris.map((b, i) => (
                <tr key={i} className="border-t border-line">
                  {b.map((sel, j) => (
                    <td key={j} className={`px-3.5 py-2 ${j > 0 ? 'angka' : ''}`}>
                      {sel}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function GrafikHujan({ w, hariIni }: { w: WilayahAktif; hariIni: string }) {
  const [sorot, setSorot] = useState<number | null>(null)
  const hari = w.hujan.map(([t, mm]) => ({ t, mm: mm ?? 0, kosong: mm === null }))
  const iHariIni = hari.findIndex((h) => h.t === hariIni)
  const maks = Math.max(10, ...hari.map((h) => h.mm))
  const langkah = langkahSumbu(maks)
  const atas = Math.ceil(maks / langkah) * langkah
  const garis = Array.from({ length: atas / langkah + 1 }, (_, i) => i * langkah)
  const iMaks = hari.reduce((m, h, i) => (h.mm > hari[m].mm ? i : m), 0)
  const diLabel = new Set([iHariIni, iMaks, iHariIni + 1])
  const info = sorot !== null ? hari[sorot] : null

  return (
    <div>
      <div className="relative pt-6">
        <div className="relative ml-9 h-[220px] sm:h-[240px]">
          <span className="absolute -left-9 -top-6 text-[11.5px] text-muted">mm</span>
          {garis.map((g) => (
            <div key={g} className="absolute inset-x-0 border-t border-line" style={{ bottom: `${(g / atas) * 100}%` }}>
              <span className="angka absolute -left-9 -translate-y-1/2 text-[11.5px] text-muted">{g}</span>
            </div>
          ))}
          <div className="absolute inset-0 flex items-end gap-[3px] sm:gap-1.5">
            {hari.map((h, i) => {
              const nanti = i > iHariIni
              const kini = i === iHariIni
              const warna = kini ? '#07707A' : nanti ? '#A9D9DE' : '#4FB3BC'
              return (
                <button
                  key={h.t}
                  type="button"
                  className="group relative flex h-full flex-1 items-end justify-center focus-visible:outline-none"
                  onPointerEnter={() => setSorot(i)}
                  onPointerLeave={() => setSorot(null)}
                  onFocus={() => setSorot(i)}
                  onBlur={() => setSorot(null)}
                  aria-label={`${tanggalPendek(h.t)}: ${h.kosong ? 'tidak ada data' : `${angka(h.mm, 1)} mm`}${nanti ? ', prakiraan' : ''}`}
                >
                  <span
                    className={`block w-full max-w-[24px] rounded-t-[4px] transition-opacity ${sorot !== null && sorot !== i ? 'opacity-55' : ''} group-focus-visible:ring-2 group-focus-visible:ring-ink`}
                    style={{ height: `${Math.max((h.mm / atas) * 100, h.mm > 0 ? 1.2 : 0)}%`, background: warna }}
                  />
                  {diLabel.has(i) && h.mm > 0 && (
                    <span
                      className="angka pointer-events-none absolute -translate-y-1.5 text-[11.5px] font-semibold text-ink"
                      style={{ bottom: `${(h.mm / atas) * 100}%` }}
                    >
                      {angka(h.mm, h.mm < 10 ? 1 : 0)}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
          {info && sorot !== null && (
            <div
              className="pointer-events-none absolute -top-2 z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-xl bg-ink px-3 py-2 text-[12px] text-white shadow-lg"
              style={{ left: `${((sorot + 0.5) / hari.length) * 100}%` }}
            >
              <div className="angka text-[14px] font-bold">{info.kosong ? 'Tidak ada data' : `${angka(info.mm, 1)} mm`}</div>
              <div className="text-white/75">
                {HARI[keTanggal(info.t).getDay()]}, {tanggalPendek(info.t)}
                {sorot > iHariIni ? ' · prakiraan' : sorot === iHariIni ? ' · hari ini' : ''}
              </div>
            </div>
          )}
        </div>
        <div className="ml-9 mt-2 flex gap-[3px] sm:gap-1.5">
          {hari.map((h, i) => (
            <div key={h.t} className="flex flex-1 justify-center whitespace-nowrap text-[11px] text-muted">
              {i === iHariIni ? (
                <span className="font-bold text-ink">Hari ini</span>
              ) : i === iHariIni + 1 ? (
                <span className="font-semibold text-ink-2">Besok</span>
              ) : i % 3 === 0 && Math.abs(i - iHariIni) > 1 ? (
                <span className="hidden sm:inline">{tanggalPendek(h.t)}</span>
              ) : null}
            </div>
          ))}
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1.5 text-[12.5px] text-ink-2">
        <span className="flex items-center gap-2">
          <span className="h-3 w-3 rounded-[3px] bg-[#4FB3BC]" />
          Tercatat
        </span>
        <span className="flex items-center gap-2">
          <span className="h-3 w-3 rounded-[3px] bg-[#07707A]" />
          Hari ini
        </span>
        <span className="flex items-center gap-2">
          <span className="h-3 w-3 rounded-[3px] bg-[#A9D9DE]" />
          Prakiraan
        </span>
      </div>
      <TabelData
        judul={`Hujan harian di ${w.nama}`}
        kolom={['Tanggal', 'Hujan (mm)', 'Keterangan']}
        baris={hari.map((h, i) => [
          tanggalPendek(h.t),
          h.kosong ? '–' : angka(h.mm, 1),
          i === iHariIni ? 'Hari ini' : i > iHariIni ? 'Prakiraan' : 'Tercatat',
        ])}
      />
    </div>
  )
}

export function Detail({ data, w }: { data: Prediksi; w: WilayahAktif }) {
  const m = w.masukan
  const besok = w.hujan.find(([t]) => t === data.besok)?.[1]
  const angkaKunci: [string, string, string][] = [
    ['Hujan hari ini', `${angka(m.precipitation_sum, 1)} mm`, `${angka(m.precipitation_hours)} jam`],
    ['Hujan 3 hari terakhir', `${angka(m.hujan_3hari, 1)} mm`, 'termasuk hari ini'],
    ['Hujan 14 hari terakhir', `${angka(m.hujan_14hari)} mm`, `${angka(m.hujan_7hari)} mm dalam 7 hari`],
    ['Hari hujan beruntun', `${angka(m.hari_hujan_beruntun)} hari`, 'hujan minimal 1 mm per hari'],
    ['Kelembapan tanah', `${angka(m.soil_moisture_0_to_7cm_mean * 100)}%`, 'lapisan 0–7 cm, volume air'],
    ['Riwayat banjir', `${angka(w.riwayat * 100, 1)}%`, 'hari banjir 2020–2023'],
  ]

  return (
    <section id="detail" className="border-y border-line bg-white">
      <div className="mx-auto grid grid-cols-[minmax(0,1fr)] max-w-[1240px] gap-10 px-5 py-16 sm:px-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-14 lg:py-20">
        <div className="min-w-0">
          <h2 className="text-[28px] font-extrabold leading-tight text-ink sm:text-[34px]">
            Berapa banyak hujan turun di {namaPendek(w.nama)}?
          </h2>
          <p className="mt-3 max-w-[40rem] text-[15px] leading-relaxed text-ink-2">
            Hujan harian 15 hari terakhir dalam milimeter, ditambah prakiraan dua hari ke depan. Model menilai risiko
            besok dari kondisi sampai hari ini; prakiraan hujan besok
            {besok != null ? ` (${angka(besok, 1)} mm)` : ''} ditampilkan sebagai konteks.
          </p>
          <div className="mt-8">
            <GrafikHujan w={w} hariIni={data.hariIni} />
          </div>
        </div>
        <div>
          <h3 className="text-[15px] font-bold text-ink">Angka yang dibaca model hari ini</h3>
          <dl className="mt-4 grid grid-cols-[repeat(2,minmax(0,1fr))] gap-px overflow-hidden rounded-3xl border border-line bg-line">
            {angkaKunci.map(([k, v, ket]) => (
              <div key={k} className="bg-white p-4 sm:p-5">
                <dt className="text-[12.5px] font-semibold text-muted">{k}</dt>
                <dd className="mt-1.5 text-[22px] font-extrabold text-ink sm:text-[24px]">{v}</dd>
                <dd className="mt-0.5 text-[12px] text-muted">{ket}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-[13px] leading-relaxed text-muted">
            Riwayat banjir adalah persentase hari banjir di wilayah ini pada data latih. Wilayah dengan riwayat tinggi
            lebih cepat naik statusnya saat hujan deras.
          </p>
        </div>
      </div>
    </section>
  )
}
