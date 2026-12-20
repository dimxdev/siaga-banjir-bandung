import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { angka, BULAN, namaPendek, skor } from '../lib/format'
import { useTerlihat } from '../lib/hooks'
import { kelompokkan, muatModel, susunFitur, type Masukan, type ModelSiap } from '../lib/model'
import { statusDari, WARNA } from '../lib/status'
import type { MasukanCuaca, Prediksi, WilayahAktif } from '../lib/types'
import { PilihWilayah } from './Hero'
import { SkalaSkor } from './StatusCard'

type Nilai = Omit<Masukan, 'kabupaten_kota'>
type KunciAngka = Exclude<keyof Nilai, 'bulan' | 'banjir_hari_ini' | 'banjir_7hari_terakhir'>

type Geser = { k: KunciAngka; label: string; min: number; maks: number; langkah: number; tampil: (v: number) => string }

const mm = (v: number) => `${angka(v, v % 1 ? 1 : 0)} mm`
const HUJAN: Geser[] = [
  { k: 'precipitation_sum', label: 'Hujan hari ini', min: 0, maks: 150, langkah: 0.5, tampil: mm },
  { k: 'precipitation_hours', label: 'Lama hujan hari ini', min: 0, maks: 24, langkah: 1, tampil: (v) => `${angka(v)} jam` },
  { k: 'hujan_kemarin', label: 'Hujan kemarin', min: 0, maks: 150, langkah: 0.5, tampil: mm },
  { k: 'hujan_3hari', label: 'Total hujan 3 hari', min: 0, maks: 350, langkah: 0.5, tampil: mm },
  { k: 'hujan_7hari', label: 'Total hujan 7 hari', min: 0, maks: 500, langkah: 0.5, tampil: mm },
  { k: 'hujan_14hari', label: 'Total hujan 14 hari', min: 0, maks: 800, langkah: 0.5, tampil: mm },
  { k: 'hari_hujan_beruntun', label: 'Hari hujan beruntun', min: 0, maks: 45, langkah: 1, tampil: (v) => `${angka(v)} hari` },
]
const TANAH: Geser[] = [
  { k: 'soil_moisture_0_to_7cm_mean', label: 'Kelembapan tanah', min: 0.05, maks: 0.6, langkah: 0.005, tampil: (v) => `${angka(v * 100)}%` },
  {
    k: 'perubahan_tanah_3hari', label: 'Perubahan kelembapan tanah dalam 3 hari', min: -0.15, maks: 0.15, langkah: 0.005,
    tampil: (v) => `${v > 0.0005 ? '+' : ''}${angka(v * 100)} poin`,
  },
  { k: 'temperature_2m_mean', label: 'Suhu rata-rata', min: 16, maks: 32, langkah: 0.1, tampil: (v) => `${angka(v, 1)} °C` },
  { k: 'relative_humidity_2m_mean', label: 'Kelembapan udara', min: 45, maks: 100, langkah: 1, tampil: (v) => `${angka(v)}%` },
]

const bulat = (v: number) => Math.round(v * 10) / 10

/** Menjaga isian tetap masuk akal: total 3/7/14 hari tidak lebih kecil dari bagian-bagiannya. */
function rapikan(n: Nilai): Nilai {
  const r = { ...n }
  if (r.precipitation_sum === 0) r.precipitation_hours = 0
  else if (r.precipitation_hours === 0) r.precipitation_hours = 1
  r.hujan_3hari = Math.max(r.hujan_3hari, bulat(r.precipitation_sum + r.hujan_kemarin))
  r.hujan_7hari = Math.max(r.hujan_7hari, r.hujan_3hari)
  r.hujan_14hari = Math.max(r.hujan_14hari, r.hujan_7hari)
  const [bawah, atas] = batasBeruntun(r)
  r.hari_hujan_beruntun = Math.min(Math.max(r.hari_hujan_beruntun, bawah), atas)
  if (r.banjir_hari_ini) r.banjir_7hari_terakhir = 1
  return r
}

function batasBeruntun(n: Nilai): [number, number] {
  if (n.precipitation_sum < 1) return [0, 0]
  if (n.hujan_kemarin < 1) return [1, 1]
  return [2, 45]
}

/** Penjelasan bila sebuah total tertahan di batas bawahnya. */
function catatanBatas(n: Nilai, k: KunciAngka): string | undefined {
  if (k === 'hujan_3hari' && n.hujan_3hari === bulat(n.precipitation_sum + n.hujan_kemarin) && n.hujan_3hari > 0)
    return 'Paling sedikit hujan hari ini ditambah kemarin.'
  if (k === 'hujan_7hari' && n.hujan_7hari === n.hujan_3hari && n.hujan_7hari > 0) return 'Paling sedikit sama dengan total 3 hari.'
  if (k === 'hujan_14hari' && n.hujan_14hari === n.hujan_7hari && n.hujan_14hari > 0) return 'Paling sedikit sama dengan total 7 hari.'
  if (k === 'hari_hujan_beruntun') {
    const [bawah, atas] = batasBeruntun(n)
    if (bawah === atas) return bawah === 0 ? 'Otomatis 0 karena hujan hari ini di bawah 1 mm.' : 'Otomatis 1 karena kemarin tidak hujan.'
    if (n.hari_hujan_beruntun === bawah) return 'Paling sedikit 2 karena kemarin juga hujan.'
  }
  return undefined
}

const dariCuaca = (m: MasukanCuaca): Nilai => ({ ...m, banjir_hari_ini: 0, banjir_7hari_terakhir: 0 })

const SKENARIO: { nama: string; nilai: Omit<Nilai, 'bulan'> }[] = [
  {
    nama: 'Hujan deras mendadak',
    nilai: {
      precipitation_sum: 85, precipitation_hours: 9, hujan_kemarin: 2, hujan_3hari: 90, hujan_7hari: 112, hujan_14hari: 150,
      hari_hujan_beruntun: 2, soil_moisture_0_to_7cm_mean: 0.42, perubahan_tanah_3hari: 0.06, temperature_2m_mean: 23.5,
      relative_humidity_2m_mean: 90, banjir_hari_ini: 0, banjir_7hari_terakhir: 0,
    },
  },
  {
    nama: 'Hujan berhari-hari',
    nilai: {
      precipitation_sum: 28, precipitation_hours: 16, hujan_kemarin: 31, hujan_3hari: 85, hujan_7hari: 190, hujan_14hari: 330,
      hari_hujan_beruntun: 18, soil_moisture_0_to_7cm_mean: 0.47, perubahan_tanah_3hari: 0.02, temperature_2m_mean: 23.8,
      relative_humidity_2m_mean: 92, banjir_hari_ini: 0, banjir_7hari_terakhir: 0,
    },
  },
  {
    nama: 'Kemarau',
    nilai: {
      precipitation_sum: 0, precipitation_hours: 0, hujan_kemarin: 0, hujan_3hari: 0, hujan_7hari: 3, hujan_14hari: 8,
      hari_hujan_beruntun: 0, soil_moisture_0_to_7cm_mean: 0.22, perubahan_tanah_3hari: -0.03, temperature_2m_mean: 26.5,
      relative_humidity_2m_mean: 72, banjir_hari_ini: 0, banjir_7hari_terakhir: 0,
    },
  },
]

const NAIK = '#D9480F'
const TURUN = '#1D7FB8'

function Penggeser({ g, nilai, onUbah, catatan, terkunci = false }: {
  g: Geser
  nilai: number
  onUbah: (v: number) => void
  catatan?: string
  terkunci?: boolean
}) {
  const id = `geser-${g.k}`
  const isi = ((nilai - g.min) / (g.maks - g.min)) * 100
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-[13.5px] font-semibold text-ink-2">
          {g.label}
        </label>
        <output htmlFor={id} className="angka text-[14px] font-bold text-ink">
          {g.tampil(nilai)}
        </output>
      </div>
      <input
        id={id}
        type="range"
        className="geser mt-1 disabled:cursor-not-allowed disabled:opacity-50"
        min={g.min}
        max={g.maks}
        step={g.langkah}
        value={nilai}
        disabled={terkunci}
        aria-valuetext={g.tampil(nilai)}
        style={{ '--isi': `${Math.min(Math.max(isi, 0), 100)}%` } as CSSProperties}
        onChange={(e) => onUbah(Number(e.target.value))}
      />
      {catatan && <p className="text-[12px] text-muted">{catatan}</p>}
    </div>
  )
}

function Kontribusi({ daftar, bias, prob }: { daftar: { label: string; nilai: number }[]; bias: number; prob: number }) {
  const utama = daftar.slice(0, 6)
  const sisa = daftar.slice(6)
  const baris = sisa.length
    ? [...utama, { label: `Faktor lain (${sisa.length})`, nilai: sisa.reduce((a, b) => a + b.nilai, 0) }]
    : utama
  const maks = Math.max(0.05, ...baris.map((b) => Math.abs(b.nilai)))
  const tanda = (v: number) => `${v >= 0 ? '+' : '−'}${skor(Math.abs(v))}`
  return (
    <div>
      <h3 className="text-[15px] font-bold text-ink">Kenapa skornya segini?</h3>
      <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
        Model mulai dari titik netral <span className="angka font-semibold text-ink-2">{skor(bias)}</span>, karena saat
        dilatih hari banjir dan hari tidak banjir diberi bobot seimbang. Tiap faktor lalu menggeser skor naik atau turun.
      </p>
      <div className="mt-4 flex gap-4 text-[12px] text-ink-2">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: NAIK }} />
          Menaikkan risiko
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: TURUN }} />
          Menurunkan risiko
        </span>
      </div>
      <ul className="mt-3 space-y-2.5">
        {baris.map((b) => {
          const lebar = (Math.abs(b.nilai) / maks) * 50
          return (
            <li key={b.label} className="grid grid-cols-[minmax(0,42%)_minmax(0,1fr)_52px] items-center gap-3">
              <span className="truncate text-[13px] text-ink-2" title={b.label}>
                {b.label}
              </span>
              <span className="relative h-3">
                <span className="absolute inset-y-[-4px] left-1/2 w-px bg-line" />
                <span
                  className="absolute top-0 h-3 transition-[width,left] duration-300"
                  style={{
                    width: `${lebar}%`,
                    left: b.nilai >= 0 ? '50%' : `${50 - lebar}%`,
                    background: b.nilai >= 0 ? NAIK : TURUN,
                    borderRadius: b.nilai >= 0 ? '0 4px 4px 0' : '4px 0 0 4px',
                  }}
                />
              </span>
              <span className="angka text-right text-[13px] font-semibold text-ink">{tanda(b.nilai)}</span>
            </li>
          )
        })}
      </ul>
      <p className="angka mt-4 rounded-2xl bg-mist px-4 py-3 text-[13px] text-ink-2">
        {skor(bias)} titik awal {tanda(prob - bias)} total geseran = <b className="text-ink">{skor(prob)}</b>
      </p>
    </div>
  )
}

export function Simulator({ data, wilayah, terpilih }: { data: Prediksi; wilayah: WilayahAktif[]; terpilih: WilayahAktif }) {
  const [ref, dekat] = useTerlihat<HTMLElement>('900px')
  const [model, setModel] = useState<ModelSiap | null>(null)
  const [galat, setGalat] = useState(false)
  const [coba, setCoba] = useState(0)
  const [diubah, setDiubah] = useState(false)
  const [kab, setKab] = useState(terpilih.nama)
  const [n, setN] = useState<Nilai>(() => dariCuaca(terpilih.masukan))
  const [lainnya, setLainnya] = useState(false)
  const [isian, setIsian] = useState<string | null>('asli')

  useEffect(() => {
    if (!dekat) return
    let hidup = true
    setGalat(false)
    muatModel().then((m) => hidup && setModel(m)).catch(() => hidup && setGalat(true))
    return () => {
      hidup = false
    }
  }, [dekat, coba])

  // Selama pengguna belum mengubah apa pun, simulator mengikuti wilayah yang dipilih di atas.
  useEffect(() => {
    if (diubah) return
    setKab(terpilih.nama)
    setN(dariCuaca(terpilih.masukan))
  }, [terpilih, diubah])

  const ubah = (sebagian: Partial<Nilai>) => {
    setDiubah(true)
    setIsian(null)
    setN((lama) => rapikan({ ...lama, ...sebagian }))
  }
  const gayaIsian = (aktif: boolean) =>
    `h-10 rounded-full border px-4 text-[13.5px] font-semibold transition ${
      aktif ? 'border-sea bg-sea-soft/60 text-sea-deep' : 'border-line bg-white text-ink-2 hover:border-ink/40'
    }`

  const hasil = useMemo(() => {
    if (!model) return null
    const x = susunFitur(model.meta, { ...n, kabupaten_kota: kab })
    const t0 = performance.now()
    const j = model.hutan.jelaskan(x)
    const ms = performance.now() - t0
    return { ...j, ms, kelompok: kelompokkan(model.meta, j.kontribusi) }
  }, [model, n, kab])

  const wKab = wilayah.find((w) => w.nama === kab)
  const sesuaiResmi =
    hasil && wKab && !n.banjir_hari_ini && !n.banjir_7hari_terakhir && Math.abs(hasil.prob - wKab.prob) < 1e-6
  const status = hasil ? statusDari(hasil.prob, data.ambang) : null

  return (
    <section ref={ref} id="simulator" className="border-y border-line bg-white">
      <div className="mx-auto max-w-[1240px] px-5 py-16 sm:px-8 lg:py-24">
        <div className="max-w-[46rem]">
          <h2 className="text-[28px] font-extrabold leading-tight text-ink sm:text-[34px]">
            Coba sendiri: hujan seperti apa yang membuat status naik?
          </h2>
          <p className="mt-3 text-[15px] leading-relaxed text-ink-2">
            Geser angkanya dan lihat skornya berubah seketika. Model Random Forest yang sama dengan prakiraan di atas
            berjalan langsung di perangkatmu, tanpa server.
          </p>
        </div>

        <div className="mt-10 grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] lg:gap-12">
          <div>
            <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2">
              <PilihWilayah
                id="pilih-simulator"
                label="Wilayah"
                wilayah={wilayah}
                nilai={kab}
                onUbah={(v) => {
                  setDiubah(true)
                  setIsian(null)
                  setKab(v)
                }}
              />
              <div>
                <label htmlFor="pilih-bulan" className="label-kecil">
                  Bulan
                </label>
                <div className="relative mt-2">
                  <select
                    id="pilih-bulan"
                    value={n.bulan}
                    onChange={(e) => ubah({ bulan: Number(e.target.value) })}
                    className="h-12 w-full appearance-none rounded-2xl border border-line bg-white pl-4 pr-11 text-[15px] font-semibold text-ink transition hover:border-sea focus:border-sea"
                  >
                    {BULAN.map((b, i) => (
                      <option key={b} value={i + 1}>
                        {b}
                      </option>
                    ))}
                  </select>
                  <svg className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2" width="14" height="14" viewBox="0 0 14 14" aria-hidden>
                    <path d="M3 5.5 7 9.5l4-4" fill="none" stroke="#4A6272" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </div>
              </div>
            </div>

            <div className="mt-6">
              <div className="label-kecil">Isi dengan</div>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const w = wilayah.find((x) => x.nama === kab) ?? terpilih
                    setDiubah(true)
                    setIsian('asli')
                    setN(dariCuaca(w.masukan))
                  }}
                  aria-pressed={isian === 'asli'}
                  className={gayaIsian(isian === 'asli')}
                >
                  Cuaca asli hari ini di {namaPendek(kab)}
                </button>
                {SKENARIO.map((s) => (
                  <button
                    key={s.nama}
                    type="button"
                    onClick={() => {
                      setDiubah(true)
                      setIsian(s.nama)
                      setN(rapikan({ ...s.nilai, bulan: s.nama === 'Kemarau' ? 8 : n.bulan }))
                    }}
                    aria-pressed={isian === s.nama}
                    className={gayaIsian(isian === s.nama)}
                  >
                    {s.nama}
                  </button>
                ))}
              </div>
            </div>

            {hasil && status && (
              <div className="sticky top-[72px] z-20 mt-6 rounded-2xl border border-line bg-white/95 px-4 py-3 shadow-[0_6px_20px_rgba(11,31,51,0.08)] backdrop-blur lg:hidden">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-[13px] font-semibold text-muted">Skor {namaPendek(kab)}</span>
                  <span className="flex items-baseline gap-2">
                    <span className="angka text-[22px] font-extrabold text-ink">{skor(hasil.prob)}</span>
                    <span className="text-[15px] font-extrabold" style={{ color: WARNA[status].tinta }}>
                      {status}
                    </span>
                  </span>
                </div>
                <div className="mt-2 flex h-1.5 overflow-hidden rounded-full" aria-hidden>
                  <div style={{ width: `${data.ambang.waspada * 100}%`, background: WARNA.Aman.isi }} />
                  <div style={{ width: `${(data.ambang.siaga - data.ambang.waspada) * 100}%`, background: WARNA.Waspada.isi }} />
                  <div className="flex-1" style={{ background: WARNA.Siaga.isi }} />
                </div>
                <div className="relative h-0">
                  <span
                    className="absolute -top-[9px] h-3 w-[3px] -translate-x-1/2 rounded-full bg-ink ring-2 ring-white transition-[left] duration-300"
                    style={{ left: `${Math.min(hasil.prob, 1) * 100}%` }}
                  />
                </div>
              </div>
            )}

            <fieldset className="mt-8">
              <legend className="text-[15px] font-bold text-ink">Hujan</legend>
              <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-x-8 gap-y-5 sm:grid-cols-2">
                {HUJAN.map((g) => {
                  const [bawah, atas] = batasBeruntun(n)
                  return (
                    <Penggeser
                      key={g.k}
                      g={g}
                      nilai={n[g.k]}
                      catatan={catatanBatas(n, g.k)}
                      terkunci={g.k === 'hari_hujan_beruntun' && bawah === atas}
                      onUbah={(v) => ubah({ [g.k]: v })}
                    />
                  )
                })}
              </div>
            </fieldset>

            <div className="mt-8">
              <button
                type="button"
                onClick={() => setLainnya(!lainnya)}
                aria-expanded={lainnya}
                className="flex items-center gap-2 text-[14px] font-bold text-ink"
              >
                <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden className={`transition-transform ${lainnya ? 'rotate-90' : ''}`}>
                  <path d="M4 2.5 7.5 6 4 9.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                Tanah, suhu, dan kelembapan udara
              </button>
              {lainnya && (
                <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-x-8 gap-y-5 sm:grid-cols-2">
                  {TANAH.map((g) => (
                    <Penggeser key={g.k} g={g} nilai={n[g.k]} onUbah={(v) => ubah({ [g.k]: v })} />
                  ))}
                </div>
              )}
            </div>

            <fieldset className="mt-8 space-y-2.5">
              <legend className="text-[15px] font-bold text-ink">Laporan banjir terkini</legend>
              {(
                [
                  ['banjir_hari_ini', 'Ada banjir hari ini di wilayah ini'],
                  ['banjir_7hari_terakhir', 'Ada banjir dalam 7 hari terakhir'],
                ] as const
              ).map(([k, teks]) => {
                const mati = k === 'banjir_7hari_terakhir' && n.banjir_hari_ini === 1
                return (
                  <label key={k} className={`mt-3 flex items-center gap-3 text-[14px] text-ink-2 ${mati ? 'opacity-60' : 'cursor-pointer'}`}>
                    <input
                      type="checkbox"
                      className="h-5 w-5 rounded accent-[#0A8F9C]"
                      checked={n[k] === 1}
                      disabled={mati}
                      onChange={(e) => ubah({ [k]: e.target.checked ? 1 : 0 })}
                    />
                    {teks}
                  </label>
                )
              })}
            </fieldset>
          </div>

          <div className="lg:sticky lg:top-[88px] lg:self-start">
            <div className="rounded-[28px] border border-line bg-mist p-6 sm:p-7" aria-live="polite">
              {galat ? (
                <div className="py-10 text-center">
                  <p className="text-[14px] text-ink-2">Model gagal dimuat. Periksa koneksi internet, lalu coba lagi.</p>
                  <button
                    type="button"
                    onClick={() => setCoba((c) => c + 1)}
                    className="mt-4 h-11 rounded-2xl bg-ink px-5 text-[14px] font-semibold text-white"
                  >
                    Coba lagi
                  </button>
                </div>
              ) : !hasil || !status ? (
                <div className="py-14 text-center text-[14px] text-muted" role="status">
                  Memuat model Random Forest (400 pohon keputusan, sekitar 1,3 MB)…
                </div>
              ) : (
                <>
                  <div className="text-[13px] font-semibold text-muted">Skor model untuk {namaPendek(kab)}</div>
                  <div className="mt-1 flex flex-wrap items-baseline gap-x-4">
                    <span className="text-[64px] font-extrabold leading-none tracking-[-0.04em] text-ink">{skor(hasil.prob)}</span>
                    <span className="text-[26px] font-extrabold" style={{ color: WARNA[status].tinta }}>
                      {status}
                    </span>
                  </div>
                  <SkalaSkor prob={hasil.prob} ambang={data.ambang} />
                  <p className="mt-4 text-[12.5px] leading-relaxed text-muted">
                    {sesuaiResmi
                      ? `Sama persis dengan prakiraan resmi untuk ${namaPendek(kab)} yang dihitung server dengan Python. `
                      : ''}
                    Dihitung di perangkatmu dalam{' '}
                    {hasil.ms < 1 ? 'kurang dari 1 milidetik' : `${angka(hasil.ms, 1)} milidetik`}.
                  </p>
                  <div className="mt-6 border-t border-line pt-6">
                    <Kontribusi daftar={hasil.kelompok} bias={hasil.bias} prob={hasil.prob} />
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
