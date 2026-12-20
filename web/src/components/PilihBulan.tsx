/**
 * Pilihan bulan untuk simulator, bergaya sama dengan PilihWilayah. Dua belas bulan tampil sebagai kisi 3 x 4;
 * bulan musim hujan (November sampai Maret) ditandai karena model membaca fitur musim_hujan.
 * Pola ARIA "select-only combobox": fokus tetap di tombol, panah memindahkan sorotan lewat aria-activedescendant.
 */
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { BULAN } from '../lib/format'
import { MUSIM_HUJAN } from '../lib/model'

const KOLOM = 3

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

export function PilihBulan({
  id,
  nilai,
  onUbah,
  label = 'Bulan',
}: {
  id: string
  nilai: number
  onUbah: (bulan: number) => void
  label?: string
}) {
  const uid = useId()
  const idLabel = `${uid}-label`
  const idDaftar = `${uid}-daftar`
  const idOpsi = (i: number) => `${uid}-bulan-${i}`

  const [buka, setBuka] = useState(false)
  const [aktif, setAktif] = useState(nilai - 1)
  const [keAtas, setKeAtas] = useState(false)
  const akar = useRef<HTMLDivElement>(null)
  const tombol = useRef<HTMLButtonElement>(null)
  const ketik = useRef({ huruf: '', waktu: 0 })

  const bukaDaftar = () => {
    const r = tombol.current?.getBoundingClientRect()
    if (r) {
      const bawah = window.innerHeight - r.bottom
      setKeAtas(bawah < 280 && r.top > bawah)
    }
    setAktif(nilai - 1)
    setBuka(true)
  }

  const tutup = () => setBuka(false)

  const pilih = (i: number) => {
    if (i + 1 !== nilai) onUbah(i + 1)
    tutup()
    tombol.current?.focus()
  }

  useEffect(() => {
    if (!buka) return
    const luar = (e: PointerEvent) => {
      if (!akar.current?.contains(e.target as Node)) tutup()
    }
    document.addEventListener('pointerdown', luar)
    return () => document.removeEventListener('pointerdown', luar)
  }, [buka])

  useLayoutEffect(() => {
    if (buka) document.getElementById(idOpsi(aktif))?.scrollIntoView({ block: 'nearest' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aktif, buka])

  /** Ketik huruf awal untuk melompat; huruf yang sama berulang bergiliran (J: Januari, Juni, Juli). */
  const lompatKeHuruf = (h: string) => {
    const sekarang = performance.now()
    const k = ketik.current
    k.huruf = sekarang - k.waktu < 700 && !(k.huruf.length === 1 && k.huruf === h) ? k.huruf + h : h
    k.waktu = sekarang
    const mulai = k.huruf.length === 1 ? aktif + 1 : aktif
    for (let n = 0; n < 12; n++) {
      const i = (mulai + n) % 12
      if (BULAN[i].toLowerCase().startsWith(k.huruf)) {
        setAktif(i)
        return
      }
    }
  }

  const onKey = (e: KeyboardEvent) => {
    if (!buka) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
        e.preventDefault()
        bukaDaftar()
      }
      return
    }
    const geser = (d: number) => {
      e.preventDefault()
      setAktif((a) => Math.min(11, Math.max(0, a + d)))
    }
    switch (e.key) {
      case 'ArrowRight':
        return geser(1)
      case 'ArrowLeft':
        return geser(-1)
      case 'ArrowDown':
        return geser(KOLOM)
      case 'ArrowUp':
        return geser(-KOLOM)
      case 'Home':
        e.preventDefault()
        return setAktif(0)
      case 'End':
        e.preventDefault()
        return setAktif(11)
      case 'Enter':
      case ' ':
        e.preventDefault()
        return pilih(aktif)
      case 'Escape':
        e.preventDefault()
        return tutup()
      case 'Tab':
        return tutup()
      default:
        if (e.key.length === 1 && /\p{L}/u.test(e.key)) lompatKeHuruf(e.key.toLowerCase())
    }
  }

  const hujan = MUSIM_HUJAN.includes(nilai)

  return (
    <div ref={akar} className={`relative ${buka ? 'z-30' : 'z-20'}`}>
      <span id={idLabel} className="label-kecil">
        {label}
      </span>
      <div className="relative mt-2">
        <button
          ref={tombol}
          id={id}
          type="button"
          role="combobox"
          aria-haspopup="listbox"
          aria-expanded={buka}
          aria-controls={idDaftar}
          aria-labelledby={`${idLabel} ${id}`}
          aria-activedescendant={buka ? idOpsi(aktif) : undefined}
          onClick={() => (buka ? tutup() : bukaDaftar())}
          onKeyDown={onKey}
          className={`flex h-12 w-full items-center gap-3 rounded-2xl border bg-white px-4 text-left transition hover:border-sea ${
            buka ? 'border-sea ring-[3px] ring-sea-soft' : 'border-line'
          }`}
        >
          <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-ink">{BULAN[nilai - 1]}</span>
          {hujan && (
            <span className="flex shrink-0 items-center gap-1.5 text-[12.5px] font-medium text-muted">
              <span className="h-2 w-2 rounded-full bg-river" aria-hidden />
              musim hujan
            </span>
          )}
          <Panah buka={buka} />
        </button>

        {buka && (
          <div
            className={`absolute inset-x-0 z-50 min-w-[260px] rounded-2xl border border-line bg-white p-2 shadow-[0_16px_40px_-12px_rgba(11,31,51,0.28)] ${
              keAtas ? 'bottom-full mb-2' : 'top-full mt-2'
            }`}
          >
            <ul id={idDaftar} role="listbox" aria-labelledby={idLabel} className="grid grid-cols-3 gap-1">
              {BULAN.map((b, i) => {
                const dipilih = i + 1 === nilai
                const sorot = i === aktif
                const musim = MUSIM_HUJAN.includes(i + 1)
                return (
                  <li
                    key={b}
                    id={idOpsi(i)}
                    role="option"
                    aria-selected={dipilih}
                    aria-description={musim ? 'musim hujan' : undefined}
                    onPointerMove={() => setAktif(i)}
                    onClick={() => pilih(i)}
                    className={`relative flex h-11 cursor-pointer items-center justify-center rounded-xl text-[14px] ${
                      dipilih
                        ? 'bg-ink font-bold text-white'
                        : sorot
                          ? 'bg-sea-soft/60 font-semibold text-ink'
                          : 'font-medium text-ink-2'
                    }`}
                  >
                    {b}
                    {musim && (
                      <span
                        className={`absolute right-2 top-2 h-1.5 w-1.5 rounded-full ${dipilih ? 'bg-accent' : 'bg-river'}`}
                        aria-hidden
                      />
                    )}
                  </li>
                )
              })}
            </ul>
            <p className="mt-2 flex items-start gap-1.5 border-t border-line px-2 pb-1 pt-2.5 leading-snug text-[12px] text-muted">
              <span className="mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full bg-river" aria-hidden />
              Musim hujan (November sampai Maret), salah satu fitur yang dibaca model.
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
