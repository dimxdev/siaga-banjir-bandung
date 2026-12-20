import { useMemo, useRef, useState } from 'react'
import jabar from '../data/jabar.json'
import { namaPendek, skor } from '../lib/format'
import { useLebar } from '../lib/hooks'
import { WARNA } from '../lib/status'
import type { Ambang, Status, WilayahAktif } from '../lib/types'
import { Motif } from './Motif'

// Isian peta: campuran warna status dengan putih agar blok besar tidak terlalu menyala.
const ISI: Record<Status, string> = { Aman: '#7DD7AD', Waspada: '#FBC278', Siaga: '#F79892' }
const URUTAN: Status[] = ['Aman', 'Waspada', 'Siaga']

export function PetaJabar({ wilayah, terpilih, onPilih, ambang }: {
  wilayah: WilayahAktif[]
  terpilih: string
  onPilih: (nama: string) => void
  ambang: Ambang
}) {
  const [sorot, setSorot] = useState<string | null>(null)
  const [semua, setSemua] = useState(false)
  const [posisi, setPosisi] = useState<{ x: number; y: number } | null>(null)
  const wadah = useRef<HTMLDivElement>(null)
  const [svgRef, lebarSvg] = useLebar<HTMLDivElement>(640)
  const peta = useMemo(() => new Map(wilayah.map((w) => [w.nama, w])), [wilayah])
  const urut = useMemo(() => [...wilayah].sort((a, b) => b.skor - a.skor), [wilayah])
  const jumlah = useMemo(() => {
    const j: Record<Status, number> = { Aman: 0, Waspada: 0, Siaga: 0 }
    for (const w of wilayah) j[w.tingkat]++
    return j
  }, [wilayah])
  const tampil = semua ? urut : urut.slice(0, 10)
  const vbW = Number(jabar.viewBox.split(' ')[2])
  const info = sorot ? peta.get(sorot) : undefined
  const label = jabar.wilayah.filter((g) => g.nama === terpilih || g.nama === sorot)
  const skala = (p: number) => `${Math.min(Math.max(p, 0), 1) * 100}%`

  return (
    <section id="jabar" className="relative isolate mx-auto max-w-[1240px] px-5 py-16 sm:px-8 lg:py-24">
      <Motif letak="kepala" />
      <div className="max-w-[44rem]">
        <h2 className="text-[28px] font-extrabold leading-tight text-ink sm:text-[34px]">27 kabupaten/kota di Jawa Barat, besok</h2>
        <p className="mt-3 text-[15px] leading-relaxed text-ink-2">
          Model yang sama menilai seluruh Jawa Barat sekaligus. Pilih wilayah di peta atau di daftar untuk melihat
          detailnya di atas.
        </p>
      </div>

      <div className="mt-8 max-w-[560px]">
        <div className="flex h-2 gap-[2px] overflow-hidden rounded-full" aria-hidden>
          {URUTAN.filter((s) => jumlah[s] > 0).map((s) => (
            <div key={s} style={{ flexGrow: jumlah[s], background: WARNA[s].isi }} />
          ))}
        </div>
        <div className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-ink-2">
          {URUTAN.map((s) => (
            <span key={s} className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: WARNA[s].isi }} />
              {s} <span className="angka font-bold text-ink">{jumlah[s]}</span>
            </span>
          ))}
        </div>
      </div>

      <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-12">
        <div
          ref={wadah}
          className="relative self-start rounded-[28px] border border-line bg-white p-3 sm:p-5"
          onPointerLeave={() => {
            setSorot(null)
            setPosisi(null)
          }}
        >
          <div ref={svgRef}>
          <svg viewBox={jabar.viewBox} className="block h-auto w-full" aria-hidden>
            {jabar.wilayah.map((g) => {
              const w = peta.get(g.nama)
              const pilih = g.nama === terpilih
              const disorot = g.nama === sorot
              return (
                <path
                  key={g.nama}
                  d={g.d}
                  fill={w ? (pilih ? WARNA[w.tingkat].isi : ISI[w.tingkat]) : '#E5EEF1'}
                  stroke="#FFFFFF"
                  strokeWidth={1.4}
                  strokeLinejoin="round"
                  className="cursor-pointer transition-[filter] duration-150"
                  style={{ filter: disorot && !pilih ? 'brightness(0.94)' : undefined }}
                  onPointerMove={(e) => {
                    const r = wadah.current?.getBoundingClientRect()
                    if (r) setPosisi({ x: e.clientX - r.left, y: e.clientY - r.top })
                    if (sorot !== g.nama) setSorot(g.nama)
                  }}
                  onClick={() => w && onPilih(g.nama)}
                />
              )
            })}
            {jabar.waduk.map((d) => (
              <path key={d.nama} d={d.d} fill="#7EC4E2" pointerEvents="none" />
            ))}
            {jabar.wilayah
              .filter((g) => g.nama === terpilih)
              .map((g) => (
                <path key={`garis-${g.nama}`} d={g.d} fill="none" stroke="#0B1F33" strokeWidth={2.4} strokeLinejoin="round" pointerEvents="none" />
              ))}
            {label.map((g) => (
              <text
                key={`label-${g.nama}`}
                x={g.cx}
                y={g.cy}
                textAnchor="middle"
                dominantBaseline="middle"
                className="pointer-events-none"
                style={{ font: `700 ${(13 * vbW) / Math.max(lebarSvg, 200)}px "Plus Jakarta Sans Variable", sans-serif`, paintOrder: 'stroke' }}
                fill="#0B1F33"
                stroke="#FFFFFF"
                strokeWidth={(4 * vbW) / Math.max(lebarSvg, 200)}
                strokeLinejoin="round"
              >
                {namaPendek(g.nama)}
              </text>
            ))}
          </svg>
          </div>
          {info && posisi && (
            <div
              className="pointer-events-none absolute z-10 -translate-x-1/2 whitespace-nowrap rounded-xl bg-ink px-3 py-2 text-[12px] text-white shadow-lg"
              style={{ left: posisi.x, top: posisi.y + 18 }}
            >
              <div className="angka text-[14px] font-bold">
                {info.tingkat} · {skor(info.skor)}
              </div>
              <div className="text-white/75">{info.nama}</div>
            </div>
          )}
          <p className="mt-2 px-1 text-[12px] text-muted">
            Batas wilayah disederhanakan dari geoBoundaries. Bidang biru adalah Waduk Saguling dan Cirata.
          </p>
        </div>

        <div>
          <h3 className="text-[15px] font-bold text-ink">{semua ? 'Semua wilayah, dari skor tertinggi' : '10 skor tertinggi'}</h3>
          <div className="relative mt-4">
            <div className="pointer-events-none absolute inset-y-0 left-[calc(48%+22px)] right-[66px] hidden sm:block" aria-hidden>
              {(['waspada', 'siaga'] as const).map((k) => (
                <div key={k} className="absolute inset-y-0 border-l-[1.5px] border-dashed border-muted/60" style={{ left: skala(ambang[k]) }}>
                  <span
                    className={`angka absolute -top-5 whitespace-nowrap text-[11px] text-muted ${k === 'waspada' ? '-translate-x-full pr-1.5' : 'pl-1.5'}`}
                  >
                    {k === 'waspada' ? 'Waspada' : 'Siaga'} {skor(ambang[k])}
                  </span>
                </div>
              ))}
            </div>
            <ol className="space-y-1 sm:pt-5">
              {tampil.map((w, i) => {
                const pilih = w.nama === terpilih
                return (
                  <li key={w.nama}>
                    <button
                      type="button"
                      onClick={() => onPilih(w.nama)}
                      aria-pressed={pilih}
                      className={`grid w-full grid-cols-[22px_minmax(0,1fr)_44px] items-center gap-x-3 rounded-xl px-2.5 py-2 text-left transition sm:grid-cols-[22px_calc(48%-34px)_minmax(0,1fr)_44px] ${pilih ? 'bg-ink/[0.05] ring-1 ring-ink/20' : 'hover:bg-white'}`}
                    >
                      <span className="angka text-[12px] text-muted">{i + 1}</span>
                      <span className="min-w-0">
                        <span className="block truncate text-[14px] font-semibold text-ink">{namaPendek(w.nama)}</span>
                        <span className="flex items-center gap-1.5 text-[12px] text-muted">
                          <span className="h-2 w-2 rounded-full" style={{ background: WARNA[w.tingkat].isi }} />
                          {w.tingkat}
                          {w.adaLaporan && ' · ada laporan'}
                        </span>
                      </span>
                      <span className="hidden h-2 rounded-full bg-line sm:block">
                        <span className="block h-2 rounded-full" style={{ width: skala(w.skor), background: WARNA[w.tingkat].isi }} />
                      </span>
                      <span className="angka text-right text-[14px] font-bold text-ink">{skor(w.skor)}</span>
                    </button>
                  </li>
                )
              })}
            </ol>
          </div>
          <button
            type="button"
            onClick={() => setSemua(!semua)}
            className="mt-4 h-11 rounded-2xl border border-line bg-white px-4 text-[14px] font-semibold text-ink transition hover:border-sea hover:text-sea-deep"
          >
            {semua ? 'Tampilkan 10 teratas saja' : `Tampilkan semua ${wilayah.length} wilayah`}
          </button>
        </div>
      </div>
    </section>
  )
}
