/**
 * Rincian kecamatan di atas maket pada mode Kecamatan. Status besok tetap milik kab/kota: model memprakirakan per
 * kab/kota, jadi kartu ini menyebutnya terang-terangan supaya kecamatan tidak dikira punya prakiraan sendiri.
 */
import { angka, namaPendek } from '../lib/format'
import { WARNA } from '../lib/status'
import type { WilayahAktif } from '../lib/types'
import type { DataKecamatan } from './scene/kecamatan'

export function KartuKecamatan({
  data,
  galat,
  indeks,
  jumlah,
  w,
  sentuh,
  onTutup,
}: {
  data: DataKecamatan | null
  galat: boolean
  indeks: number | null
  /** banyaknya kecamatan di kab/kota terpilih */
  jumlah: number
  w: WilayahAktif
  sentuh: boolean
  onTutup: () => void
}) {
  const k = data && indeks !== null ? data.kec[indeks] : null
  const warna = WARNA[w.tingkat]
  return (
    <div
      aria-live="polite"
      className="pointer-events-auto w-[min(100%,330px)] rounded-2xl border border-line bg-white/95 p-3.5 text-[13px] text-ink-2 shadow-[0_10px_28px_-14px_rgba(11,31,51,0.3)] sm:p-4"
    >
      {galat ? (
        <p className="leading-relaxed">Batas kecamatan gagal dimuat. Periksa koneksi, lalu buka lagi mode Kecamatan.</p>
      ) : k ? (
        <>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[12px] font-semibold text-muted">Kecamatan di {w.nama}</p>
              <h3 className="mt-0.5 truncate text-[17px] font-bold leading-tight text-ink sm:text-[18px]">{k.nama}</h3>
            </div>
            <button
              type="button"
              onClick={onTutup}
              aria-label={`Tutup rincian Kecamatan ${k.nama}`}
              className="-mr-1.5 -mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted transition hover:bg-mist hover:text-ink"
            >
              <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden>
                <path d="m2 2 8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            </button>
          </div>
          <dl className="mt-2.5 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 border-t border-line pt-2.5 sm:mt-3 sm:gap-y-1.5 sm:pt-3">
            <dt className="text-muted">Luas</dt>
            <dd className="angka font-semibold text-ink">{angka(k.luas, k.luas < 10 ? 1 : 0)} km²</dd>
            <dt className="text-muted">Banjir tercatat</dt>
            <dd className="font-semibold text-ink">{k.hari ? `${angka(k.hari)} hari, 2020–2025` : 'belum ada, 2020–2025'}</dd>
            <dt className="text-muted">Status besok</dt>
            <dd className="flex items-center gap-1.5 font-semibold" style={{ color: warna.tinta }}>
              <span className="h-2 w-2 rounded-full" style={{ background: warna.isi }} aria-hidden />
              {w.tingkat}
              <span className="truncate font-normal text-muted sm:hidden">untuk seluruh {namaPendek(w.nama)}</span>
            </dd>
          </dl>
          <p className="mt-2.5 hidden text-[12px] leading-relaxed text-muted sm:block">
            Status besok berlaku untuk seluruh {namaPendek(w.nama)}. Model memprakirakan per kabupaten/kota, belum per kecamatan.
          </p>
        </>
      ) : (
        <>
          <p className="font-semibold text-ink">
            {jumlah} kecamatan di {w.nama}
          </p>
          <p className="mt-1 leading-relaxed text-muted">
            {sentuh
              ? 'Ketuk kecamatan di peta, atau cari namanya di pilihan wilayah.'
              : 'Klik kecamatan di peta untuk melihat rinciannya, atau ketik namanya di kolom cari wilayah.'}
          </p>
        </>
      )}
    </div>
  )
}
