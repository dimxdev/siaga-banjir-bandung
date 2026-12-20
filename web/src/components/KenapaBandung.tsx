import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from 'react'
import genangan from '../data/genangan.json'
import penampang from '../data/penampang.json'
import { angka } from '../lib/format'
import { useGerakDikurangi, useLebar, useMedia, useTerlihat } from '../lib/hooks'
import { adaWebGL } from '../lib/webgl'
import { TabelData } from './Detail'
import { TINGGI_DILEBIHKAN } from './scene/konstanta'
import type { Ruang } from './scene/Kamera'
import { Motif } from './Motif'

const Genangan = lazy(() => import('./scene/Genangan'))

const LAPORAN_PER_TAHUN: [number, number][] = [
  [2020, 427], [2021, 477], [2022, 710], [2023, 700], [2024, 794], [2025, 1116],
]

/** Titik terendah Citarum di dasar cekungan dan paras tertinggi Danau Bandung Purba, batas penggeser. */
const DASAR = genangan.dasar
const PUNCAK = genangan.puncak
/** Muka air setelah animasi pembuka: daerah langganan banjir di selatan mulai terendam. */
const MUKA_PEMBUKA = 665
const LUAS_KOTA_BANDUNG = 167.31
const RUANG_NOL: Ruang = { kiri: 0, kanan: 0, atas: 0, bawah: 0 }
// Rona air sama dengan shader maket: biru muda (dangkal) ke biru tua (30 m atau lebih), skala log.
const RONA_AIR = 'linear-gradient(90deg, #9ED4ED 0%, #3D94CC 50%, #12548C 100%)'

function luasPada(m: number) {
  const f = (m - genangan.dasar) / genangan.langkah
  const n = genangan.luas.length
  const i = Math.min(Math.max(Math.floor(f), 0), n - 1)
  const j = Math.min(i + 1, n - 1)
  const t = Math.min(Math.max(f - i, 0), 1)
  return genangan.luas[i] * (1 - t) + genangan.luas[j] * t
}

function banding(luas: number) {
  const r = luas / LUAS_KOTA_BANDUNG
  if (r < 0.05) return null
  return r < 0.95 ? `sekitar ${angka(Math.round(r * 20) * 5)}% luas Kota Bandung` : `sekitar ${angka(r, 1)}× luas Kota Bandung`
}

/** Muka air simulasi dengan animasi singkat ke nilai sasaran; langsung melompat bila pengguna memilih gerak dikurangi. */
function useMukaAir(kurangiGerak: boolean) {
  const [muka, setMuka] = useState(kurangiGerak ? MUKA_PEMBUKA : DASAR)
  const [berjalan, setBerjalan] = useState(false)
  const kini = useRef(muka)
  kini.current = muka
  const bingkai = useRef(0)

  const henti = useCallback(() => {
    cancelAnimationFrame(bingkai.current)
    bingkai.current = 0
    setBerjalan(false)
  }, [])

  const ke = useCallback(
    (sasaran: number, opsi: { dari?: number; detik?: number; rata?: boolean } = {}) => {
      henti()
      const dari = opsi.dari ?? kini.current
      if (kurangiGerak || Math.abs(sasaran - dari) < 0.01) {
        setMuka(sasaran)
        return
      }
      const lama = (opsi.detik ?? Math.min(Math.max(0.6 + Math.abs(sasaran - dari) / 24, 0.7), 2.6)) * 1000
      const mulai = performance.now()
      setBerjalan(true)
      const langkah = (t: number) => {
        const p = Math.min((t - mulai) / lama, 1)
        const e = opsi.rata ? p : p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2
        setMuka(dari + (sasaran - dari) * e)
        if (p < 1) bingkai.current = requestAnimationFrame(langkah)
        else {
          bingkai.current = 0
          setBerjalan(false)
        }
      }
      bingkai.current = requestAnimationFrame(langkah)
    },
    [kurangiGerak, henti],
  )
  useEffect(() => () => cancelAnimationFrame(bingkai.current), [])

  const atur = useCallback(
    (v: number) => {
      henti()
      setMuka(v)
    },
    [henti],
  )
  return { muka, atur, ke, henti, berjalan }
}

// ----------------------------------------------------------------------------- penampang
type Penanda = { nama: string; sub: string; km: number; elev: number; baris: 0 | 1; jangkar: 'start' | 'middle' | 'end'; kecil?: boolean }

function susunPenanda(): Penanda[] {
  const cari = (nama: string) => penampang.penanda.find((p) => p.nama === nama)
  const daftar: Penanda[] = []
  const tambah = (nama: string, label: string, sub: (e: number) => string, baris: 0 | 1, jangkar: Penanda['jangkar'], kecil = false) => {
    const p = cari(nama)
    if (p) daftar.push({ nama: label, sub: sub(p.elev), km: p.km, elev: p.elev, baris, jangkar, kecil })
  }
  const m = (e: number) => `${angka(e)} m`
  tambah('Tangkuban Parahu', 'Tangkuban Parahu', m, 0, 'start')
  tambah('Lembang', 'Lembang', m, 1, 'middle', true)
  tambah('Kota Bandung', 'Kota Bandung', m, 0, 'middle')
  tambah('Dayeuhkolot', 'Dayeuhkolot', (e) => `Sungai Citarum · ${angka(e)} m`, 1, 'middle')
  tambah('Gunung Malabar', 'Gunung Malabar', m, 0, 'end')
  return daftar
}

function Penampang({ muka }: { muka: number }) {
  const [ref, lebar] = useLebar<HTMLDivElement>(900)
  const W = Math.max(lebar, 300)
  const sempit = W < 560
  const H = sempit ? 300 : 340
  const pad = { l: 46, r: 14, t: 86, b: 30 }
  const yMin = 500
  const yMaks = 2400
  const pw = W - pad.l - pad.r
  const ph = H - pad.t - pad.b
  const x = (km: number) => pad.l + (km / penampang.panjangKm) * pw
  const y = (e: number) => pad.t + (1 - (e - yMin) / (yMaks - yMin)) * ph
  const pts = penampang.titik as [number, number][]

  const { garis, isi } = useMemo(() => {
    const g = pts.map(([k, e], i) => `${i ? 'L' : 'M'}${x(k).toFixed(1)} ${y(e).toFixed(1)}`).join('')
    const bawah = y(yMin)
    return { garis: g, isi: `${g}L${x(pts[pts.length - 1][0]).toFixed(1)} ${bawah}L${x(pts[0][0]).toFixed(1)} ${bawah}Z` }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [W, H])

  // Air mengisi lintasan dari titik terendah dasar cekungan ke kedua sisi sampai bertemu tanah yang lebih tinggi.
  const air = useMemo(() => {
    let iMin = -1
    pts.forEach(([k, e], i) => {
      if (k > 10 && k < 35 && (iMin < 0 || e < pts[iMin][1])) iMin = i
    })
    if (iMin < 0 || muka <= pts[iMin][1]) return null
    let a = iMin
    let b = iMin
    while (a > 0 && pts[a - 1][1] < muka) a--
    while (b < pts.length - 1 && pts[b + 1][1] < muka) b++
    const temu = (i: number, j: number) => pts[i][0] + ((muka - pts[i][1]) / (pts[j][1] - pts[i][1])) * (pts[j][0] - pts[i][0])
    const kA = a > 0 ? temu(a, a - 1) : pts[0][0]
    const kB = b < pts.length - 1 ? temu(b, b + 1) : pts[pts.length - 1][0]
    const d =
      `M${x(kA).toFixed(1)} ${y(muka).toFixed(1)}` +
      pts.slice(a, b + 1).map(([k, e]) => `L${x(k).toFixed(1)} ${y(e).toFixed(1)}`).join('') +
      `L${x(kB).toFixed(1)} ${y(muka).toFixed(1)}Z`
    return { d, x0: x(kA), x1: x(kB), y: y(muka), km: kB - kA }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [muka, W, H])

  const lebihkan = (ph / ((yMaks - yMin) / 1000)) / (pw / penampang.panjangKm)
  const penanda = susunPenanda().filter((p) => !(sempit && p.kecil))
  const barisY = [18, 56]
  const m = Math.round(muka)

  return (
    <div ref={ref}>
      <svg
        width={W}
        height={H}
        className="block"
        role="img"
        aria-label={`Penampang ketinggian dari Tangkuban Parahu di utara ke Gunung Malabar di selatan. Titik terendah di Dayeuhkolot, tempat Sungai Citarum mengalir. ${
          air ? `Air setinggi ${angka(m)} m mengisi dasar cekungan sepanjang ${angka(air.km, 1)} km di lintasan ini.` : ''
        }`}
      >
        {[1000, 1500, 2000].map((e) => (
          <g key={e}>
            <line x1={pad.l} x2={W - pad.r} y1={y(e)} y2={y(e)} stroke="#DDE8EC" />
            <text x={pad.l - 8} y={y(e)} textAnchor="end" dominantBaseline="middle" className="angka" fontSize={11.5} fill="#4A6272">
              {angka(e)}
            </text>
          </g>
        ))}
        <text x={pad.l - 8} y={y(yMin) - 4} textAnchor="end" fontSize={11.5} fill="#4A6272">m</text>
        <path d={isi} fill="#E3EFEF" />
        {air && (
          <>
            <path d={air.d} fill="#3D94CC" fillOpacity={0.6} />
            <line x1={air.x0} x2={air.x1} y1={air.y} y2={air.y} stroke="#1D7FB8" strokeWidth={2.5} strokeLinecap="round" />
          </>
        )}
        <path d={garis} fill="none" stroke="#24394A" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {[0, 10, 20, 30, 40].map((k) => (
          <text key={k} x={x(k)} y={H - 8} textAnchor={k === 0 ? 'start' : 'middle'} fontSize={11.5} fill="#4A6272" className="angka">
            {k} km
          </text>
        ))}
        {penanda.map((p) => {
          const px = x(p.km)
          const py = y(p.elev)
          const ly = barisY[p.baris]
          const tx = p.jangkar === 'start' ? Math.max(px, pad.l) : p.jangkar === 'end' ? Math.min(px, W - pad.r) : px
          return (
            <g key={p.nama}>
              <line x1={px} x2={px} y1={ly + 22} y2={py - 6} stroke="#4A6272" strokeOpacity={0.5} />
              <circle cx={px} cy={py} r={4.5} fill="#0B1F33" stroke="#FFFFFF" strokeWidth={2} />
              <text x={tx} y={ly} textAnchor={p.jangkar} fontSize={12.5} fontWeight={700} fill="#0B1F33">
                {p.nama}
              </text>
              <text x={tx} y={ly + 15} textAnchor={p.jangkar} fontSize={11.5} fill="#4A6272" className="angka">
                {p.sub}
              </text>
            </g>
          )
        })}
      </svg>
      <p className="mt-2 text-[12px] leading-relaxed text-muted">
        Lintasan lurus utara ke selatan sepanjang {angka(penampang.panjangKm, 1)} km dari data elevasi SRTM. Skala tegak
        dilebihkan sekitar {angka(lebihkan)}× agar bentuk cekungannya terlihat. Bagian biru mengikuti penggeser muka air.
      </p>
    </div>
  )
}

// ----------------------------------------------------------------------------- simulasi genangan
function Kompas({ kompasRef }: { kompasRef: RefObject<HTMLDivElement | null> }) {
  return (
    <div className="flex h-10 w-10 items-center justify-center rounded-full border border-line bg-white/90" title="Arah utara">
      <div ref={kompasRef} className="h-6 w-6">
        <svg viewBox="0 0 28 28" className="h-6 w-6" aria-hidden>
          <path d="M14 3.5 18 14h-8z" fill="#0B1F33" />
          <path d="M14 24.5 10 14h8z" fill="#C9D9DE" />
        </svg>
      </div>
      <span className="sr-only">Penunjuk arah utara</span>
    </div>
  )
}

function Legenda({ petunjuk }: { petunjuk: string | null }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 text-[12px] text-ink-2">
      <div>
        <div className="font-semibold text-ink">Kedalaman air</div>
        <div className="mt-1.5 h-2.5 w-[168px] rounded-full" style={{ background: RONA_AIR }} />
        {/* Rona memakai skala log: 5 m jatuh di 52% lebar. */}
        <div className="angka relative mt-1 h-4 w-[168px] text-[11.5px] text-muted">
          <span className="absolute left-0">0</span>
          <span className="absolute left-[52%] -translate-x-1/2">5</span>
          <span className="absolute right-0">30+ m</span>
        </div>
      </div>
      <div className="text-[11.5px] text-muted">
        Tinggi dilebihkan {String(TINGGI_DILEBIHKAN).replace('.', ',')}×{petunjuk ? ` · ${petunjuk}` : ''}
      </div>
    </div>
  )
}

function Panel({ muka, atur, ke, henti, berjalan, bisaPutar }: ReturnType<typeof useMukaAir> & { bisaPutar: boolean }) {
  const m = Math.round(muka)
  const luas = luasPada(muka)
  const pembanding = banding(luas)
  const isi = ((muka - DASAR) / (PUNCAK - DASAR)) * 100
  const danau = muka >= PUNCAK - 0.5

  return (
    <div className="rounded-[28px] border border-line bg-white p-5 sm:p-6">
      <h3 className="text-[17px] font-bold text-ink">Kalau airnya tidak bisa keluar</h3>

      <div className="mt-4">
        <div className="label-kecil">Muka air</div>
        <div className="mt-1 flex items-baseline gap-2">
          <span className="angka text-[46px] font-extrabold leading-none tracking-tight text-ink">{angka(m)}</span>
          <span className="text-[17px] font-bold text-ink-2">m dpl</span>
        </div>
        <p className="mt-1.5 text-[13.5px] text-ink-2">
          {m <= DASAR ? `Titik terendah Citarum di cekungan` : `+${angka(m - DASAR)} m dari titik terendah Citarum (${angka(DASAR)} m)`}
        </p>
      </div>

      <div className="mt-4">
        <label htmlFor="geser-muka-air" className="sr-only">
          Muka air simulasi
        </label>
        <input
          id="geser-muka-air"
          type="range"
          className="geser geser-air"
          min={DASAR}
          max={PUNCAK}
          step={1}
          value={m}
          aria-valuetext={`${angka(m)} meter di atas permukaan laut, ${angka(luas)} kilometer persegi terendam`}
          style={{ '--isi': `${Math.min(Math.max(isi, 0), 100)}%` } as CSSProperties}
          onChange={(e) => atur(Number(e.target.value))}
        />
        <div className="angka flex justify-between text-[12px] text-muted">
          <span>{angka(DASAR)} m</span>
          <span>{angka(PUNCAK)} m</span>
        </div>
      </div>

      <div className="mt-4 rounded-2xl bg-mist px-4 py-3">
        <div className="text-[15px] text-ink">
          <span className="angka text-[22px] font-extrabold">{luas < 1 ? '< 1' : angka(luas)}</span>
          <span className="font-semibold"> km² terendam</span>
        </div>
        {pembanding && <div className="mt-0.5 text-[13px] text-ink-2">{pembanding}</div>}
        {danau && (
          <p className="mt-2 text-[13px] leading-relaxed text-ink-2">
            Setinggi paras tertinggi Danau Bandung Purba: dulu seluruh dasar cekungan ini memang danau.
          </p>
        )}
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {bisaPutar && (
          <button
            type="button"
            onClick={() => (berjalan ? henti() : ke(PUNCAK, { dari: DASAR, detik: 9, rata: true }))}
            className="rounded-full border border-ink bg-ink px-4 py-2 text-[13.5px] font-semibold text-white transition hover:bg-ink-2"
          >
            {berjalan ? 'Hentikan' : 'Putar dari kering'}
          </button>
        )}
        <button
          type="button"
          onClick={() => ke(PUNCAK)}
          className="rounded-full border border-line bg-white px-4 py-2 text-[13.5px] font-semibold text-ink transition hover:border-ink"
        >
          Danau Bandung Purba · {angka(PUNCAK)} m
        </button>
      </div>

      <div className="mt-6">
        <h4 className="text-[14px] font-bold text-ink">Urutan terendam</h4>
        <p className="mt-0.5 text-[12.5px] text-muted">Pilih tempat untuk menaikkan air sampai ke sana.</p>
        <div className="mt-3 flex items-end gap-2.5 border-b border-line pb-1.5 text-[11.5px] font-semibold leading-tight text-muted" aria-hidden>
          <span className="w-3 shrink-0" />
          <span className="flex-1">Tempat</span>
          <span className="w-[64px] shrink-0 text-right">Mulai terendam</span>
          <span className="w-[64px] shrink-0 text-right">Sekarang</span>
        </div>
        <ol className="-mx-2 mt-1">
          {genangan.tempat.map((t) => {
            const basah = t.muka !== null && muka >= t.muka
            const dalam = t.muka !== null ? muka - t.muka : 0
            return (
              <li key={t.nama}>
                <button
                  type="button"
                  onClick={() => ke(t.muka ?? PUNCAK)}
                  aria-label={`${t.nama}, ${t.wilayah}. ${
                    t.muka === null ? `Tetap kering sampai ${angka(PUNCAK)} meter.` : `Mulai terendam di ${angka(t.muka)} meter.`
                  } ${basah ? `Sekarang terendam sekitar ${angka(Math.max(Math.round(dalam), 0))} meter.` : 'Sekarang kering.'}`}
                  className="flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left text-[13.5px] transition hover:bg-mist"
                >
                  <span
                    className="h-3 w-3 shrink-0 rounded-[3px] border-[1.5px]"
                    style={basah ? { background: '#1D7FB8', borderColor: '#1D7FB8' } : { borderColor: '#9FB3BD' }}
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1 truncate font-semibold text-ink">{t.nama}</span>
                  <span className="angka w-[64px] shrink-0 text-right text-[12.5px] text-muted">
                    {t.muka === null ? `> ${angka(PUNCAK)} m` : `${angka(t.muka)} m`}
                  </span>
                  <span className={`angka w-[64px] shrink-0 whitespace-nowrap text-right text-[12.5px] font-semibold ${basah ? 'text-[#1D6B96]' : 'text-muted'}`}>
                    {basah ? (dalam < 1 ? '< 1 m' : `${angka(Math.round(dalam))} m`) : 'kering'}
                  </span>
                </button>
              </li>
            )
          })}
        </ol>
      </div>

      <p className="mt-5 border-t border-line pt-4 text-[12.5px] leading-relaxed text-muted">
        Ini ilustrasi dari data ketinggian (resolusi ±76 m), bukan prakiraan genangan. Air dianggap naik rata seperti mengisi
        bak, dan celah Curug Jompong dianggap tertutup. Banjir sungguhan juga ditentukan lama hujan, tanggul, drainase, dan
        aliran sungai.
      </p>
    </div>
  )
}

function SimulasiGenangan() {
  const kurangiGerak = useGerakDikurangi()
  const sentuh = useMedia('(pointer: coarse)')
  const sempit = useMedia('(max-width: 640px)')
  const [webgl] = useState(adaWebGL)
  const [dekatRef, dekat] = useTerlihat<HTMLDivElement>('400px')
  const [tampakRef, tampak] = useTerlihat<HTMLDivElement>('0px 0px -35% 0px')
  const [siap, setSiap] = useState(false)
  const air = useMukaAir(kurangiGerak)
  const kompas = useRef<HTMLDivElement>(null)
  const onArah = useCallback((sudut: number) => {
    if (kompas.current) kompas.current.style.transform = `rotate(${sudut}rad)`
  }, [])
  const onSiap = useCallback(() => setSiap(true), [])

  // Sekali saja saat bagian ini pertama terlihat: air naik sampai daerah langganan banjir mulai terendam.
  const sudahDibuka = useRef(kurangiGerak)
  const { ke } = air
  useEffect(() => {
    if (sudahDibuka.current || !tampak || (webgl && !siap)) return
    sudahDibuka.current = true
    const t = window.setTimeout(() => ke(MUKA_PEMBUKA, { detik: 2.8 }), 350)
    return () => window.clearTimeout(t)
  }, [tampak, siap, webgl, ke])
  const atur = useCallback(
    (v: number) => {
      sudahDibuka.current = true
      air.atur(v)
    },
    [air],
  )
  const keManual = useCallback(
    (v: number, opsi?: Parameters<typeof air.ke>[1]) => {
      sudahDibuka.current = true
      air.ke(v, opsi)
    },
    [air],
  )

  return (
    <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start xl:grid-cols-[minmax(0,1fr)_380px]">
      <div ref={dekatRef} className="overflow-hidden rounded-[28px] border border-line bg-white">
        <div ref={tampakRef} className="relative h-[340px] bg-gradient-to-b from-[#F5F9FA] to-[#E6F0F2] sm:h-[440px] lg:h-[520px]">
          {webgl ? (
            <>
              <div className={`absolute inset-0 transition-opacity duration-700 motion-reduce:transition-none ${siap ? 'opacity-100' : 'opacity-0'}`}>
                {dekat && (
                  <Suspense fallback={null}>
                    <Genangan
                      muka={air.muka}
                      ringan={sentuh || sempit}
                      interaktif
                      sentuh={sentuh}
                      ruang={RUANG_NOL}
                      onSiap={onSiap}
                      onArah={onArah}
                    />
                  </Suspense>
                )}
              </div>
              {!siap && (
                <div className="absolute inset-0 flex items-center justify-center text-[13.5px] text-muted" role="status">
                  Memuat maket Cekungan Bandung…
                </div>
              )}
              <div className="absolute right-4 top-4">
                <Kompas kompasRef={kompas} />
              </div>
            </>
          ) : (
            <div className="flex h-full items-center justify-center p-8 text-center text-[14px] text-muted">
              Peramban ini belum bisa menampilkan maket 3D. Penggeser, daftar tempat, dan penampang di bawah tetap mengikuti
              muka air.
            </div>
          )}
        </div>
        <div className="border-t border-line px-5 py-3.5">
          <Legenda petunjuk={sentuh ? 'Usap ke samping untuk memutar' : 'Seret untuk memutar'} />
        </div>
      </div>

      <aside className="lg:sticky lg:top-[88px] lg:[grid-column:2] lg:[grid-row:1/span_2]">
        <Panel {...air} atur={atur} ke={keManual} bisaPutar={!kurangiGerak} />
      </aside>

      <div className="rounded-[28px] border border-line bg-white p-4 sm:p-6 lg:[grid-column:1] lg:[grid-row:2]">
        <Penampang muka={air.muka} />
      </div>
    </div>
  )
}

// ----------------------------------------------------------------------------- grafik tahunan
function GrafikTahunan() {
  const [sorot, setSorot] = useState<number | null>(null)
  const atas = 1200
  return (
    <div>
      <h3 className="text-[15px] font-bold text-ink">Laporan banjir di Jawa Barat per tahun</h3>
      <div className="relative ml-11 mt-8 h-[200px]">
        {[0, 400, 800, 1200].map((g) => (
          <div key={g} className="absolute inset-x-0 border-t border-line" style={{ bottom: `${(g / atas) * 100}%` }}>
            <span className="angka absolute -left-11 -translate-y-1/2 text-[11.5px] text-muted">{angka(g)}</span>
          </div>
        ))}
        <div className="absolute inset-0 flex items-end gap-2">
          {LAPORAN_PER_TAHUN.map(([th, n], i) => (
            <div
              key={th}
              className="relative flex h-full flex-1 items-end justify-center"
              onPointerEnter={() => setSorot(i)}
              onPointerLeave={() => setSorot(null)}
            >
              <span
                className="block w-full max-w-[24px] rounded-t-[4px] transition-opacity"
                style={{
                  height: `${(n / atas) * 100}%`,
                  background: th === 2025 ? '#07707A' : '#4FB3BC',
                  opacity: sorot !== null && sorot !== i ? 0.55 : 1,
                }}
              />
              <span className="angka absolute -translate-y-1.5 text-[12px] font-semibold text-ink" style={{ bottom: `${(n / atas) * 100}%` }}>
                {angka(n)}
              </span>
            </div>
          ))}
        </div>
      </div>
      <div className="ml-11 mt-2 flex gap-2">
        {LAPORAN_PER_TAHUN.map(([th]) => (
          <div key={th} className="angka flex-1 text-center text-[12px] text-muted">
            {th}
          </div>
        ))}
      </div>
      <TabelData judul="Laporan banjir di Jawa Barat per tahun" kolom={['Tahun', 'Laporan']} baris={LAPORAN_PER_TAHUN.map(([t, n]) => [t, angka(n)])} />
    </div>
  )
}

export function KenapaBandung() {
  return (
    <section id="kenapa" className="relative isolate mx-auto max-w-[1240px] px-5 py-16 sm:px-8 lg:py-24">
      <Motif letak="kepala" />
      <div className="max-w-[46rem]">
        <h2 className="text-[28px] font-extrabold leading-tight text-ink sm:text-[34px]">Kenapa Bandung mudah banjir?</h2>
        <p className="mt-3 text-[15px] leading-relaxed text-ink-2">
          Bandung Raya berada di dasar cekungan yang dikelilingi gunung. Air hujan dari lereng di sekelilingnya berkumpul di
          dasar yang landai, lalu keluar hanya lewat satu celah sempit di barat. Naikkan airnya dan lihat daerah mana yang
          terendam lebih dulu.
        </p>
      </div>

      <SimulasiGenangan />
      <p className="mt-3 text-[12px] leading-relaxed text-muted">
        Data ketinggian: AWS Terrain Tiles (SRTM), diolah tim. Titik tempat: © kontributor OpenStreetMap. Paras Danau Bandung
        Purba: T. Bachtiar, Geomagz (2011).
      </p>

      <div className="mt-12 grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-2 lg:gap-14">
        <div className="space-y-5 text-[15px] leading-relaxed text-ink-2">
          <p>
            <b className="text-ink">Cekungan ini dulunya danau purba.</b> Paras tertingginya sekitar {angka(PUNCAK)} m dpl,
            batas atas simulasi di atas. Dasarnya landai, sehingga Sungai Citarum mengalir pelan di bagian selatan, sekitar
            Dayeuhkolot, Baleendah, dan Bojongsoang. Anak sungai seperti Cikapundung dari utara dan Cisangkuy dari selatan
            bermuara di sana.
          </p>
          <p>
            <b className="text-ink">Jalan keluar airnya sempit.</b> Semua air cekungan keluar lewat Citarum di sisi barat,
            melalui celah berbatu di Curug Jompong. Celah ini menahan aliran sampai ke Dayeuhkolot, sehingga pemerintah
            membangun dua Terowongan Nanjung sepanjang 230 m (diresmikan Januari 2020) untuk mempercepat air keluar. Saat
            hujan turun berhari-hari, air tetap bisa datang lebih cepat daripada yang bisa keluar.
          </p>
          <p>
            <b className="text-ink">Karena itu model tidak hanya melihat hujan hari ini.</b> Tim menambahkan akumulasi hujan
            3, 7, dan 14 hari, jumlah hari hujan beruntun, perubahan kelembapan tanah, dan riwayat banjir tiap wilayah.
          </p>
          <div className="rounded-3xl border border-line bg-white p-5">
            <div className="text-[40px] font-extrabold leading-none text-ink">137 hari</div>
            <p className="mt-2 text-[14px] leading-relaxed text-ink-2">
              banjir tercatat di Kabupaten Bandung pada 2020–2025, terbanyak kedua di Jawa Barat setelah Kabupaten Bogor
              (161 hari).
            </p>
          </div>
        </div>
        <div>
          <GrafikTahunan />
          <p className="mt-4 text-[13px] leading-relaxed text-muted">
            Jumlah laporan 2025 sekitar 2,6 kali lipat 2020. Sebagian kenaikan bisa berasal dari pencatatan yang makin
            lengkap, bukan hanya banjir yang makin sering. Sumber: Data Informasi Bencana Indonesia (BNPB) dan BPBD,
            dihimpun dalam dataset Mendeley.
          </p>
        </div>
      </div>
    </section>
  )
}
