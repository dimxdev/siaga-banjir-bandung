import { useMemo, useState } from 'react'
import penampang from '../data/penampang.json'
import { angka } from '../lib/format'
import { useLebar } from '../lib/hooks'
import { TabelData } from './Detail'

const LAPORAN_PER_TAHUN: [number, number][] = [
  [2020, 427], [2021, 477], [2022, 710], [2023, 700], [2024, 794], [2025, 1116],
]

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

function Penampang() {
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

  const { garis, isi, dasar } = useMemo(() => {
    const g = pts.map(([k, e], i) => `${i ? 'L' : 'M'}${x(k).toFixed(1)} ${y(e).toFixed(1)}`).join('')
    const bawah = y(yMin)
    const isiPath = `${g}L${x(pts[pts.length - 1][0]).toFixed(1)} ${bawah}L${x(pts[0][0]).toFixed(1)} ${bawah}Z`
    // Dasar cekungan: bagian lintasan di bawah 700 m, tempat air dari kedua sisi berkumpul.
    const batas = 700
    const bawahIdx = pts.map(([, e], i) => (e < batas ? i : -1)).filter((i) => i >= 0)
    let d = ''
    if (bawahIdx.length > 1) {
      const a = bawahIdx[0]
      const b = bawahIdx[bawahIdx.length - 1]
      const potong = pts.slice(a, b + 1)
      d = `M${x(potong[0][0]).toFixed(1)} ${y(batas).toFixed(1)}` +
        potong.map(([k, e]) => `L${x(k).toFixed(1)} ${y(Math.min(e, batas)).toFixed(1)}`).join('') +
        `L${x(potong[potong.length - 1][0]).toFixed(1)} ${y(batas).toFixed(1)}Z`
    }
    return { garis: g, isi: isiPath, dasar: { d, km: bawahIdx.length ? (pts[bawahIdx[0]][0] + pts[bawahIdx[bawahIdx.length - 1]][0]) / 2 : 0 } }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [W, H])

  const lebihkan = (ph / ((yMaks - yMin) / 1000)) / (pw / penampang.panjangKm)
  const penanda = susunPenanda().filter((p) => !(sempit && p.kecil))
  const barisY = [18, 56]

  return (
    <div ref={ref}>
      <svg width={W} height={H} className="block" role="img" aria-label="Penampang ketinggian dari Tangkuban Parahu di utara ke Gunung Malabar di selatan. Titik terendah di Dayeuhkolot, tempat Sungai Citarum mengalir.">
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
        {dasar.d && <path d={dasar.d} fill="#BFE1F0" />}
        <path d={garis} fill="none" stroke="#24394A" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {dasar.d && (
          <text x={x(dasar.km)} y={y(700) - 8} textAnchor="middle" fontSize={11.5} fontWeight={600} fill="#1D6B96">
            dasar cekungan, di bawah 700 m
          </text>
        )}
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
      <p className="mt-2 text-[12px] text-muted">
        Lintasan lurus utara ke selatan sepanjang {angka(penampang.panjangKm, 1)} km dari data elevasi SRTM. Skala tegak
        dilebihkan sekitar {angka(lebihkan)}× agar bentuk cekungannya terlihat.
      </p>
    </div>
  )
}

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
    <section id="kenapa" className="mx-auto max-w-[1240px] px-5 py-16 sm:px-8 lg:py-24">
      <div className="max-w-[46rem]">
        <h2 className="text-[28px] font-extrabold leading-tight text-ink sm:text-[34px]">Kenapa Bandung mudah banjir?</h2>
        <p className="mt-3 text-[15px] leading-relaxed text-ink-2">
          Bandung Raya berada di dasar cekungan yang dikelilingi gunung. Penampang dari utara ke selatan ini memperlihatkan
          bentuknya: air hujan dari kedua sisi turun ke tempat yang sama.
        </p>
      </div>

      <div className="mt-8 rounded-[28px] border border-line bg-white p-4 sm:p-6">
        <Penampang />
      </div>

      <div className="mt-12 grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-2 lg:gap-14">
        <div className="space-y-5 text-[15px] leading-relaxed text-ink-2">
          <p>
            <b className="text-ink">Cekungan ini dulunya danau purba.</b> Dasarnya landai, sehingga Sungai Citarum mengalir
            pelan di bagian selatan, sekitar Dayeuhkolot, Baleendah, dan Bojongsoang. Anak sungai seperti Cikapundung dari
            utara dan Cisangkuy dari selatan bermuara di sana.
          </p>
          <p>
            <b className="text-ink">Jalan keluar airnya sempit.</b> Air meninggalkan cekungan lewat Citarum di sisi barat,
            melalui celah sempit di Curug Jompong. Saat hujan turun berhari-hari, air datang lebih cepat daripada yang bisa
            keluar.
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
