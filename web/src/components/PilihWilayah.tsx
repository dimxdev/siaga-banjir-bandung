/**
 * Pilihan kabupaten/kota: tombol yang membuka daftar dengan kolom cari, status besok, dan skor tiap wilayah.
 * Bila onPilihKecamatan diberikan, kolom cari juga menemukan kecamatan (misalnya "Coblong" di Kota Bandung).
 * Pola ARIA: tombol (aria-haspopup="listbox") + kolom cari role="combobox" + role="listbox" dengan
 * aria-activedescendant, jadi fokus tetap di kolom cari sementara panah atas/bawah memindahkan pilihan.
 */
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import INDEKS_KEC from '../data/kecamatan.json'
import { namaPendek, skor } from '../lib/format'
import { WARNA } from '../lib/status'
import type { WilayahAktif } from '../lib/types'

const GRUP = [
  { judul: 'Bandung Raya', cocok: (w: WilayahAktif) => w.bandungRaya },
  {
    judul: 'Kabupaten/kota lain di Jawa Barat',
    cocok: (w: WilayahAktif) => !w.bandungRaya,
  },
]

const rapikan = (t: string) => t.toLowerCase().replace(/\s+/g, ' ').trim()
const KEC = (INDEKS_KEC.kec as [string, number][]).map(([nama, k], i) => ({
  i,
  nama,
  kab: INDEKS_KEC.kab[k],
  kunci: rapikan(nama),
}))
const MAKS_KEC = 8

type Opsi = { jenis: 'kab'; w: WilayahAktif } | { jenis: 'kec'; i: number; nama: string; kab: string }
const kunciOpsi = (o: Opsi) => (o.jenis === 'kab' ? o.w.nama : `kec-${o.i}`)

function Panah({ buka }: { buka: boolean }) {
  return (
    <svg
      className={`shrink-0 transition-transform duration-200 ${buka ? 'rotate-180' : ''}`}
      width="14"
      height="14"
      viewBox="0 0 14 14"
      aria-hidden
    >
      <path d="M3 5.5 7 9.5l4-4" fill="none" stroke="#4A6272" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function PilihWilayah({
  id,
  wilayah,
  nilai,
  onUbah,
  onPilihKecamatan,
  label = 'Pilih kabupaten/kota',
}: {
  id: string
  wilayah: WilayahAktif[]
  nilai: string
  onUbah: (nama: string) => void
  /** indeks kecamatan di web/src/data/kecamatan.json */
  onPilihKecamatan?: (i: number) => void
  label?: string
}) {
  const uid = useId()
  const idLabel = `${uid}-label`
  const idDaftar = `${uid}-daftar`
  const idOpsi = (i: number) => `${uid}-opsi-${i}`

  const [buka, setBuka] = useState(false)
  const [cari, setCari] = useState('')
  const [aktif, setAktif] = useState(0)
  const [keAtas, setKeAtas] = useState(false)
  // Dibuka lewat sentuhan: kolom cari tidak langsung difokuskan supaya keyboard ponsel tidak menutupi daftar.
  const sentuh = useRef(false)
  const akar = useRef<HTMLDivElement>(null)
  const tombol = useRef<HTMLButtonElement>(null)
  const kolom = useRef<HTMLInputElement>(null)
  const daftar = useRef<HTMLUListElement>(null)

  const terpilih = wilayah.find((w) => w.nama === nilai)

  // Daftar rata (untuk navigasi panah) beserta judul grup yang tetap tampil saat menyaring.
  const { rata, grup } = useMemo(() => {
    const q = rapikan(cari)
    const rata: Opsi[] = []
    const grup = GRUP.map((g) => {
      const isi: Opsi[] = wilayah
        .filter((w) => g.cocok(w) && (!q || rapikan(w.nama).includes(q)))
        .map((w) => ({ jenis: 'kab', w }))
      const awal = rata.length
      rata.push(...isi)
      return { judul: g.judul, isi, awal }
    })
    // Kecamatan ikut dicari mulai huruf kedua; yang namanya diawali kata kunci tampil lebih dulu.
    if (onPilihKecamatan && q.length >= 2) {
      const isi: Opsi[] = KEC.filter((k) => k.kunci.includes(q))
        .sort((a, b) => Number(!a.kunci.startsWith(q)) - Number(!b.kunci.startsWith(q)) || a.kunci.localeCompare(b.kunci))
        .slice(0, MAKS_KEC)
        .map((k) => ({ jenis: 'kec', i: k.i, nama: k.nama, kab: k.kab }))
      grup.push({ judul: 'Kecamatan', isi, awal: rata.length })
      rata.push(...isi)
    }
    return { rata, grup: grup.filter((g) => g.isi.length > 0) }
  }, [wilayah, cari, onPilihKecamatan])
  const posisiTerpilih = () =>
    Math.max(
      0,
      rata.findIndex((o) => o.jenis === 'kab' && o.w.nama === nilai),
    )
  const teksCari = onPilihKecamatan ? 'Cari kabupaten/kota atau kecamatan' : 'Cari kabupaten/kota'

  const tutup = (kembalikanFokus: boolean) => {
    setBuka(false)
    setCari('')
    if (kembalikanFokus) tombol.current?.focus()
  }

  const pilih = (o: Opsi) => {
    if (o.jenis === 'kec') onPilihKecamatan?.(o.i)
    else if (o.w.nama !== nilai) onUbah(o.w.nama)
    tutup(true)
  }

  const bukaDaftar = () => {
    // Buka ke atas hanya bila ruang di bawah sempit dan di atas lebih lega.
    const r = tombol.current?.getBoundingClientRect()
    if (r) {
      const bawah = window.innerHeight - r.bottom
      setKeAtas(bawah < 340 && r.top > bawah)
    }
    setAktif(posisiTerpilih())
    setBuka(true)
  }

  // Saat menyaring, sorot hasil pertama; saat daftar baru dibuka, tetap pada wilayah yang terpilih.
  useEffect(() => {
    if (!buka) return
    setAktif(cari ? 0 : posisiTerpilih())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cari])

  useLayoutEffect(() => {
    if (buka && !sentuh.current) kolom.current?.focus({ preventScroll: true })
  }, [buka])

  useLayoutEffect(() => {
    if (!buka) return
    daftar.current?.querySelector(`#${CSS.escape(idOpsi(aktif))}`)?.scrollIntoView({ block: 'nearest' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aktif, buka])

  // Klik di luar menutup daftar.
  useEffect(() => {
    if (!buka) return
    const luar = (e: PointerEvent) => {
      if (!akar.current?.contains(e.target as Node)) tutup(false)
    }
    document.addEventListener('pointerdown', luar)
    return () => document.removeEventListener('pointerdown', luar)
  }, [buka])

  const tombolKey = (e: KeyboardEvent) => {
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
      e.preventDefault()
      sentuh.current = false
      bukaDaftar()
    }
  }

  const kolomKey = (e: KeyboardEvent) => {
    const n = rata.length
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault()
        if (n) setAktif((a) => (a + 1) % n)
        break
      case 'ArrowUp':
        e.preventDefault()
        if (n) setAktif((a) => (a - 1 + n) % n)
        break
      case 'Home':
        if (!cari) {
          e.preventDefault()
          setAktif(0)
        }
        break
      case 'End':
        if (!cari) {
          e.preventDefault()
          setAktif(n - 1)
        }
        break
      case 'Enter':
        e.preventDefault()
        if (rata[aktif]) pilih(rata[aktif])
        break
      case 'Escape':
        e.preventDefault()
        tutup(true)
        break
      case 'Tab':
        tutup(false)
        break
    }
  }

  const w = terpilih ? WARNA[terpilih.tingkat] : null

  return (
    <div ref={akar} className={`@container relative ${buka ? 'z-30' : 'z-20'}`}>
      <span id={idLabel} className="label-kecil">
        {label}
      </span>
      <div className="relative mt-2">
        <button
          ref={tombol}
          id={id}
          type="button"
          aria-haspopup="listbox"
          aria-expanded={buka}
          aria-labelledby={`${idLabel} ${id}`}
          onPointerDown={(e) => (sentuh.current = e.pointerType === 'touch')}
          onClick={() => (buka ? tutup(true) : bukaDaftar())}
          onKeyDown={tombolKey}
          className={`flex h-12 w-full items-center gap-3 rounded-2xl border bg-white pl-4 pr-4 text-left transition hover:border-sea ${
            buka ? 'border-sea ring-[3px] ring-sea-soft' : 'border-line'
          }`}
        >
          {terpilih && w && <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: w.isi }} aria-hidden />}
          <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-ink">
            <span className="@min-[420px]:hidden">{namaPendek(nilai)}</span>
            <span className="hidden @min-[420px]:inline">{nilai}</span>
          </span>
          {terpilih && w && (
            <span className="angka shrink-0 text-[12.5px] font-semibold" style={{ color: w.tinta }}>
              {terpilih.tingkat}
              <span className="ml-1.5 font-medium text-muted">{skor(terpilih.skor)}</span>
            </span>
          )}
          <Panah buka={buka} />
        </button>

        {buka && (
          <div
            className={`absolute inset-x-0 z-50 overflow-hidden rounded-2xl border border-line bg-white shadow-[0_16px_40px_-12px_rgba(11,31,51,0.28)] ${
              keAtas ? 'bottom-full mb-2' : 'top-full mt-2'
            }`}
          >
            <div className="border-b border-line p-2">
              <div className="flex h-10 items-center gap-2 rounded-xl bg-mist px-3">
                <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden className="shrink-0">
                  <circle cx="7" cy="7" r="4.8" fill="none" stroke="#4A6272" strokeWidth="1.7" />
                  <path d="m10.6 10.6 3.4 3.4" stroke="#4A6272" strokeWidth="1.7" strokeLinecap="round" />
                </svg>
                <input
                  ref={kolom}
                  role="combobox"
                  aria-expanded
                  aria-controls={idDaftar}
                  aria-autocomplete="list"
                  aria-activedescendant={rata[aktif] ? idOpsi(aktif) : undefined}
                  aria-label={teksCari}
                  value={cari}
                  onChange={(e) => setCari(e.target.value)}
                  onKeyDown={kolomKey}
                  placeholder={teksCari}
                  className="h-full min-w-0 flex-1 bg-transparent text-[14.5px] text-ink outline-none placeholder:text-muted"
                />
              </div>
            </div>

            <ul
              ref={daftar}
              id={idDaftar}
              role="listbox"
              aria-labelledby={idLabel}
              className="max-h-[min(340px,55vh)] overflow-y-auto overscroll-contain p-1.5"
            >
              {grup.map((g) => (
                <li key={g.judul} role="presentation">
                  <div role="presentation" className="px-3 pb-1 pt-2.5 text-[12px] font-semibold text-muted">
                    {g.judul}
                  </div>
                  <ul role="group" aria-label={g.judul}>
                    {g.isi.map((o, j) => {
                      const i = g.awal + j
                      const sorot = i === aktif
                      if (o.jenis === 'kec')
                        return (
                          <li
                            key={kunciOpsi(o)}
                            id={idOpsi(i)}
                            role="option"
                            aria-selected={false}
                            onPointerMove={() => setAktif(i)}
                            onClick={() => pilih(o)}
                            className={`flex h-10 cursor-pointer items-center gap-3 rounded-xl px-3 ${sorot ? 'bg-sea-soft/60' : ''}`}
                          >
                            <span className="h-2.5 w-2.5 shrink-0 rounded-full border-[1.5px] border-muted/70" aria-hidden />
                            <span className="min-w-0 flex-1 truncate text-[14.5px] font-medium text-ink-2">{o.nama}</span>
                            <span className="shrink-0 truncate text-[12.5px] text-muted">{namaPendek(o.kab)}</span>
                          </li>
                        )
                      const x = o.w
                      const dipilih = x.nama === nilai
                      const wx = WARNA[x.tingkat]
                      return (
                        <li
                          key={kunciOpsi(o)}
                          id={idOpsi(i)}
                          role="option"
                          aria-selected={dipilih}
                          onPointerMove={() => setAktif(i)}
                          onClick={() => pilih(o)}
                          className={`flex h-10 cursor-pointer items-center gap-3 rounded-xl px-3 ${sorot ? 'bg-sea-soft/60' : ''}`}
                        >
                          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: wx.isi }} aria-hidden />
                          <span
                            className={`min-w-0 flex-1 truncate text-[14.5px] ${dipilih ? 'font-bold text-ink' : 'font-medium text-ink-2'}`}
                          >
                            <span className="@min-[420px]:hidden">{namaPendek(x.nama)}</span>
                            <span className="hidden @min-[420px]:inline">{x.nama}</span>
                          </span>
                          <span className="angka shrink-0 text-[12.5px] font-semibold" style={{ color: wx.tinta }}>
                            {x.tingkat}
                            <span className="ml-1.5 inline-block w-[30px] text-right font-medium text-muted">{skor(x.skor)}</span>
                          </span>
                          <svg
                            width="14"
                            height="14"
                            viewBox="0 0 14 14"
                            aria-hidden
                            className={`shrink-0 ${dipilih ? '' : 'invisible'}`}
                          >
                            <path
                              d="m3 7.4 2.6 2.6L11 4.6"
                              fill="none"
                              stroke="#07707A"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                        </li>
                      )
                    })}
                  </ul>
                </li>
              ))}
              {rata.length === 0 && (
                <li role="presentation" className="px-3 py-6 text-center text-[13.5px] text-muted">
                  Tidak ada {onPilihKecamatan ? 'kabupaten/kota atau kecamatan' : 'kabupaten/kota'} bernama “{cari}”. Coba ketik
                  sebagian nama, misalnya “Bandung”.
                </li>
              )}
            </ul>
          </div>
        )}
      </div>
    </div>
  )
}
