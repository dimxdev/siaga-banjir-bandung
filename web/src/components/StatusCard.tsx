import type { ReactNode } from 'react'
import { angka, BULAN, persen, skor } from '../lib/format'
import { MUSIM_HUJAN } from '../lib/model'
import { NAIK, TURUN, WARNA } from '../lib/status'
import type { Ambang, MasukanCuaca, Status } from '../lib/types'

/** Bahan untuk bagian "yang paling menggeser skor" di kartu status. */
export type Rincian = {
  faktor: [string, number][]
  masukan: MasukanCuaca
  riwayat: number
  adaLaporan: boolean
}

type Props = {
  status: Status
  prob: number
  ambang: Ambang
  label: string
  judul: string
  saran?: string
  rincian?: Rincian
  catatan?: ReactNode
  /** versi lebih padat untuk dipasang di samping maket 3D */
  ringkas?: boolean
}

/** Skala garis lurus, dipakai simulator. */
export function SkalaSkor({ prob, ambang }: { prob: number; ambang: Ambang }) {
  const w1 = ambang.waspada * 100
  const w2 = (ambang.siaga - ambang.waspada) * 100
  const pos = Math.min(Math.max(prob, 0), 1) * 100
  return (
    <div
      className="mt-6"
      role="meter"
      aria-label="Skor risiko banjir"
      aria-valuemin={0}
      aria-valuemax={1}
      aria-valuenow={Number(prob.toFixed(2))}
      aria-valuetext={`Skor ${skor(prob)}`}
    >
      <div className="relative">
        <div className="flex h-2.5 overflow-hidden rounded-full">
          <div style={{ width: `${w1}%`, background: WARNA.Aman.isi }} />
          <div style={{ width: `${w2}%`, background: WARNA.Waspada.isi }} />
          <div className="flex-1" style={{ background: WARNA.Siaga.isi }} />
        </div>
        <div
          className="absolute -top-2 h-[26px] w-[5px] -translate-x-1/2 rounded-full bg-ink ring-[3px] ring-white transition-[left] duration-500 ease-out"
          style={{ left: `${pos}%` }}
        />
      </div>
      <div className="mt-2.5 flex justify-between text-[12px] text-muted">
        <span>Aman</span>
        <span className="angka font-semibold text-ink">Skor model {skor(prob)}</span>
        <span>Siaga</span>
      </div>
    </div>
  )
}

/** Tanda "E" bergantian kiri-kanan seperti papan duga air di pos pantau sungai; satu tanda = 0,1 skor. */
const TANDA_E = Array.from({ length: 10 }, (_, k) => {
  const y = 200 - (k + 1) * 20
  const kiri = k % 2 === 0
  const tulang = kiri ? 6 : 26
  const gigi = kiri ? 6 : 16
  return (
    <g key={k} fill={kiri ? '#24394A' : '#4A6272'} fillOpacity={0.55}>
      <rect x={tulang} y={y} width={4} height={20} />
      <rect x={gigi} y={y} width={14} height={2.6} />
      <rect x={gigi} y={y + 8.7} width={14} height={2.6} />
      <rect x={gigi} y={y + 17.4} width={14} height={2.6} />
    </g>
  )
})

/** Skor model sebagai muka air pada papan duga, dengan zona Aman, Waspada, dan Siaga di sisi kanan. */
function PapanDuga({ prob, ambang, status, tinggi }: { prob: number; ambang: Ambang; status: Status; tinggi: number }) {
  const p = Math.min(Math.max(prob, 0), 1) * 100
  const zona: [Status, number, number][] = [
    ['Aman', 0, ambang.waspada],
    ['Waspada', ambang.waspada, ambang.siaga],
    ['Siaga', ambang.siaga, 1],
  ]
  const gerak = 'duration-700 ease-out motion-reduce:transition-none'
  return (
    <div
      role="meter"
      aria-label="Skor risiko banjir"
      aria-valuemin={0}
      aria-valuemax={1}
      aria-valuenow={Number(prob.toFixed(2))}
      aria-valuetext={`Skor ${skor(prob)}, status ${status}`}
      className="flex shrink-0"
      style={{ height: tinggi }}
    >
      <div className="relative w-[44px]">
        <span
          className={`angka absolute right-1.5 translate-y-1/2 rounded-full bg-ink px-[7px] py-[3px] text-[12px] font-bold leading-none text-white transition-[bottom] ${gerak}`}
          style={{ bottom: `${p}%` }}
        >
          {skor(prob)}
        </span>
      </div>
      <div className="relative w-[40px] overflow-hidden rounded-[7px] border border-ink/15 bg-white">
        <svg viewBox="0 0 40 200" preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden>
          {TANDA_E}
        </svg>
        <div className={`absolute inset-x-0 bottom-0 bg-river/25 transition-[height] ${gerak}`} style={{ height: `${p}%` }}>
          <div className="absolute inset-x-0 top-0 h-[2px] bg-river" />
        </div>
        {zona.map(([s, a, b]) => (
          <div key={s} className="absolute right-0 w-[4px]" style={{ bottom: `${a * 100}%`, height: `${(b - a) * 100}%`, background: WARNA[s].isi }} />
        ))}
        {[ambang.waspada, ambang.siaga].map((a) => (
          <div key={a} className="absolute inset-x-0 border-t border-dashed border-ink/45" style={{ bottom: `${a * 100}%` }} />
        ))}
      </div>
      <div className="relative w-[58px]" aria-hidden>
        {zona.map(([s, a, b]) => (
          <span
            key={s}
            className={`absolute left-2 translate-y-1/2 text-[11.5px] leading-none ${s === status ? 'font-bold' : 'font-semibold opacity-60'}`}
            style={{ bottom: `${((a + b) / 2) * 100}%`, color: WARNA[s].tinta }}
          >
            {s}
          </span>
        ))}
      </div>
    </div>
  )
}

const LOKASI = 'Riwayat banjir wilayah'

/** Keterangan singkat nilai yang dibaca model untuk satu kelompok faktor. */
function keterangan(label: string, r: Rincian): string | null {
  const m = r.masukan
  const mm = (x: number) => `${angka(x, x > 0 && x < 10 ? 1 : 0)} mm`
  switch (label) {
    case 'Hujan hari ini':
      return mm(m.precipitation_sum)
    case 'Lama hujan hari ini':
      return `${angka(m.precipitation_hours)} jam`
    case 'Hujan kemarin':
      return mm(m.hujan_kemarin)
    case 'Hujan 3 hari':
      return mm(m.hujan_3hari)
    case 'Hujan 7 hari':
      return mm(m.hujan_7hari)
    case 'Hujan 14 hari':
      return mm(m.hujan_14hari)
    case 'Hari hujan beruntun':
      return `${angka(m.hari_hujan_beruntun)} hari`
    case 'Kelembapan tanah':
      return `kadar air ${angka(m.soil_moisture_0_to_7cm_mean * 100)}%`
    case 'Perubahan kelembapan tanah': {
      const d = m.perubahan_tanah_3hari * 100
      return Math.abs(d) < 0.05 ? 'stabil, 3 hari' : `${d > 0 ? 'naik' : 'turun'} ${angka(Math.abs(d), 1)} poin, 3 hari`
    }
    case 'Suhu rata-rata':
      return `${angka(m.temperature_2m_mean, 1)} °C`
    case 'Kelembapan udara':
      return `${angka(m.relative_humidity_2m_mean)}%`
    case 'Musim dan bulan':
      return MUSIM_HUJAN.includes(m.bulan) ? `musim hujan` : BULAN[m.bulan - 1]
    case LOKASI:
      return `${persen(r.riwayat)} hari banjir`
    case 'Laporan banjir terkini':
      return r.adaLaporan ? 'ada hari ini' : 'belum ada hari ini'
    default:
      return null
  }
}

/** Tiga faktor terbesar. "Wilayah" (identitas kab/kota) digabung dengan riwayat banjirnya: bagi warga keduanya
 *  sama-sama berarti "tempat ini memang sering banjir". */
function FaktorUtama({ rincian }: { rincian: Rincian }) {
  const total = new Map<string, number>()
  for (const [label, nilai] of rincian.faktor) {
    const k = label === 'Wilayah' ? LOKASI : label
    total.set(k, (total.get(k) ?? 0) + nilai)
  }
  const utama = [...total].sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 3)
  return (
    <div className="mt-5 border-t border-ink/10 pt-4">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-[13.5px] font-bold text-ink">Yang paling menggeser skor</h3>
        <a href="#simulator" className="shrink-0 text-[12.5px] font-semibold text-sea-deep underline-offset-2 hover:underline">
          Semua faktor
        </a>
      </div>
      <ul className="mt-2.5 space-y-2">
        {utama.map(([label, nilai]) => {
          const ket = keterangan(label, rincian)
          return (
            <li key={label} className="flex items-baseline justify-between gap-3 text-[13.5px] leading-snug">
              <span className="min-w-0" title={label === LOKASI ? 'Bagian hari 2020–2023 yang tercatat banjir di wilayah ini' : undefined}>
                <span className="font-semibold text-ink">{label === LOKASI ? 'Riwayat banjir di sini' : label}</span>
                {ket && <span className="text-muted"> · {ket}</span>}
              </span>
              <span className="angka flex shrink-0 items-center gap-1.5 font-semibold text-ink-2">
                <span className="h-2 w-2 rounded-[2px]" style={{ background: nilai >= 0 ? NAIK : TURUN }} />
                {nilai >= 0 ? 'naik' : 'turun'} {skor(Math.abs(nilai))}
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** "A, b, dan c." menjadi daftar langkah. Saran yang berupa kalimat penjelasan (Aman) tetap paragraf. */
function pecahLangkah(saran: string): string[] | null {
  if (/\.\s/.test(saran)) return null
  const bagian = saran
    .replace(/\.$/, '')
    .split(/,\s*(?:dan\s+)?/)
    .map((t) => t.charAt(0).toUpperCase() + t.slice(1))
  return bagian.length > 1 ? bagian : null
}

export function StatusCard({ status, prob, ambang, label, judul, saran, rincian, catatan, ringkas = false }: Props) {
  const w = WARNA[status]
  const langkah = saran ? pecahLangkah(saran) : null
  return (
    <div
      className={`rounded-[28px] border ${ringkas ? 'p-5 sm:p-6' : 'p-6 sm:p-7'}`}
      style={{ background: w.lembut, borderColor: `${w.isi}59` }}
    >
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3">
        <div className="col-span-2 min-w-0 sm:col-span-1">
          <div className="text-[13px] font-semibold" style={{ color: w.tinta }}>
            {label}
          </div>
          <div
            className={`mt-1.5 font-extrabold leading-none tracking-[-0.045em] ${ringkas ? 'text-[46px] sm:text-[52px]' : 'text-[50px] sm:text-[60px]'}`}
            style={{ color: w.tinta }}
            aria-live="polite"
          >
            {status}
          </div>
        </div>
        <div className="col-start-1 min-w-0 self-center sm:self-start">
          <div className="mt-2 text-[17px] font-semibold text-ink">{judul}</div>
          <p className="mt-3 text-[12.5px] leading-relaxed text-ink-2">
            Skor model <span className="angka font-semibold text-ink">{skor(prob)}</span> dari 1. Status Siaga mulai{' '}
            <span className="angka">{skor(ambang.siaga)}</span>, Waspada mulai <span className="angka">{skor(ambang.waspada)}</span>.
          </p>
        </div>
        <div className="col-start-2 row-start-2 mt-3 sm:row-span-2 sm:row-start-1 sm:mt-0">
          <PapanDuga prob={prob} ambang={ambang} status={status} tinggi={ringkas ? 150 : 164} />
        </div>
      </div>

      {rincian && rincian.faktor.length > 0 && <FaktorUtama rincian={rincian} />}

      {saran &&
        (langkah ? (
          <div className="mt-4 border-t border-ink/10 pt-4">
            <h3 className="text-[13.5px] font-bold text-ink">Yang bisa disiapkan sekarang</h3>
            <ol className="mt-2.5 space-y-1.5">
              {langkah.map((l, i) => (
                <li key={l} className="flex gap-2.5 text-[13.5px] leading-snug text-ink-2">
                  <span
                    className="angka mt-px flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white"
                    style={{ background: w.tinta }}
                  >
                    {i + 1}
                  </span>
                  {l}
                </li>
              ))}
            </ol>
          </div>
        ) : (
          <p className={`${ringkas ? 'mt-4 text-[14px]' : 'mt-5 text-[15px]'} border-t border-ink/10 pt-4 leading-relaxed text-ink-2`}>
            {saran}
          </p>
        ))}
      {catatan}
    </div>
  )
}
