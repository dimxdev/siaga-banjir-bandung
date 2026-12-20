import { lazy, Suspense, useCallback, useMemo, useRef, useState, type RefObject } from 'react'
import { useGerakDikurangi, useMedia, useTerlihat } from '../lib/hooks'
import { namaPendek, skor, tanggalPanjang } from '../lib/format'
import { TINGGI_DILEBIHKAN } from './scene/konstanta'
import { WARNA } from '../lib/status'
import type { Prediksi, WilayahAktif } from '../lib/types'
import { Bagikan } from './Bagikan'
import { StatusCard } from './StatusCard'

const Diorama = lazy(() => import('./scene/Diorama'))

function adaWebGL() {
  try {
    return !!document.createElement('canvas').getContext('webgl2')
  } catch {
    return false
  }
}

export function PilihWilayah({ id, wilayah, nilai, onUbah, label = 'Pilih kabupaten/kota' }: {
  id: string
  wilayah: WilayahAktif[]
  nilai: string
  onUbah: (nama: string) => void
  label?: string
}) {
  const br = wilayah.filter((w) => w.bandungRaya)
  const lain = wilayah.filter((w) => !w.bandungRaya)
  return (
    <div>
      <label htmlFor={id} className="label-kecil">
        {label}
      </label>
      <div className="relative mt-2">
        <select
          id={id}
          value={nilai}
          onChange={(e) => onUbah(e.target.value)}
          className="h-12 w-full appearance-none rounded-2xl border border-line bg-white pl-4 pr-11 text-[15px] font-semibold text-ink transition hover:border-sea focus:border-sea"
        >
          <optgroup label="Bandung Raya">
            {br.map((w) => (
              <option key={w.nama} value={w.nama}>
                {w.nama}
              </option>
            ))}
          </optgroup>
          <optgroup label="Kabupaten/kota lain di Jawa Barat">
            {lain.map((w) => (
              <option key={w.nama} value={w.nama}>
                {w.nama}
              </option>
            ))}
          </optgroup>
        </select>
        <svg className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2" width="14" height="14" viewBox="0 0 14 14" aria-hidden>
          <path d="M3 5.5 7 9.5l4-4" fill="none" stroke="#4A6272" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
    </div>
  )
}

function Sakelar({ aktif, onUbah, judul, keterangan }: { aktif: boolean; onUbah: (v: boolean) => void; judul: string; keterangan: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-3.5 rounded-2xl border border-line bg-white p-4 transition hover:border-sea/60">
      <input type="checkbox" className="peer sr-only" checked={aktif} onChange={(e) => onUbah(e.target.checked)} />
      <span
        aria-hidden
        className={`relative mt-0.5 h-6 w-10 shrink-0 rounded-full transition-colors peer-focus-visible:ring-[3px] peer-focus-visible:ring-sea-soft ${aktif ? 'bg-sea' : 'bg-line'}`}
      >
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-[left] ${aktif ? 'left-[18px]' : 'left-0.5'}`} />
      </span>
      <span>
        <span className="block text-[14.5px] font-semibold text-ink">{judul}</span>
        <span className="mt-0.5 block text-[13px] leading-relaxed text-muted">{keterangan}</span>
      </span>
    </label>
  )
}

function Kompas({ kompasRef }: { kompasRef: RefObject<HTMLDivElement | null> }) {
  return (
    <div className="flex h-11 w-11 items-center justify-center rounded-full border border-line bg-white/90" title="Arah utara">
      <div ref={kompasRef} className="relative h-7 w-7">
        <svg viewBox="0 0 28 28" className="h-7 w-7" aria-hidden>
          <path d="M14 3.5 18 14h-8z" fill="#0B1F33" />
          <path d="M14 24.5 10 14h8z" fill="#C9D9DE" />
        </svg>
      </div>
      <span className="sr-only">Penunjuk arah utara</span>
    </div>
  )
}

function Legenda() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-2xl border border-line bg-white/92 px-3.5 py-2.5 text-[12px] text-ink-2">
      {(['Aman', 'Waspada', 'Siaga'] as const).map((s) => (
        <span key={s} className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: WARNA[s].isi }} />
          {s}
        </span>
      ))}
      <span className="flex items-center gap-1.5">
        <span className="h-[3px] w-4 rounded-full bg-river" />
        Sungai Citarum
      </span>
      <span className="flex items-center gap-1.5">
        <span className="h-2.5 w-2.5 rounded-[3px] bg-[#7EC4E2]" />
        Waduk
      </span>
    </div>
  )
}

export function Hero({ data, wilayah, terpilih, onPilih, laporan, onLaporan }: {
  data: Prediksi
  wilayah: WilayahAktif[]
  terpilih: WilayahAktif
  onPilih: (nama: string) => void
  laporan: boolean
  onLaporan: (v: boolean) => void
}) {
  const sentuh = useMedia('(pointer: coarse)')
  const sempit = useMedia('(max-width: 640px)')
  const kurangiGerak = useGerakDikurangi()
  const [webgl] = useState(adaWebGL)
  const [wadahRef, dekat] = useTerlihat<HTMLDivElement>('200px')
  const [wilayahRelief, setWilayahRelief] = useState<string[] | null>(null)
  const kompas = useRef<HTMLDivElement>(null)
  const onArah = useCallback((sudut: number) => {
    if (kompas.current) kompas.current.style.transform = `rotate(${sudut}rad)`
  }, [])
  const info = data.statusInfo[terpilih.tingkat]
  const br = useMemo(() => wilayah.filter((w) => w.bandungRaya), [wilayah])
  const diLuarRelief = wilayahRelief !== null && !wilayahRelief.includes(terpilih.nama)

  return (
    <section id="peta" className="mx-auto max-w-[1240px] px-5 pb-16 pt-8 sm:px-8 lg:pt-12">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-x-10 gap-y-6 [grid-template-areas:'kepala'_'pilih'_'peta'_'lanjut'] lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:grid-rows-[auto_auto_1fr] lg:[grid-template-areas:'kepala_peta'_'pilih_peta'_'lanjut_peta']">
        <div className="[grid-area:kepala]">
          <p className="text-[14px] font-semibold text-sea-deep">Prakiraan untuk {tanggalPanjang(data.besok)}</p>
          <h1 className="mt-3 text-[38px] font-extrabold leading-[1.04] text-ink sm:text-[50px]">
            Risiko banjir besok di Bandung Raya
          </h1>
          <p className="mt-4 max-w-[34rem] text-[16px] leading-relaxed text-ink-2">
            Skor dihitung dari hujan 14 hari terakhir, kelembapan tanah, dan riwayat banjir tiap kabupaten/kota di
            Jawa Barat. Diperbarui otomatis setiap 3 jam.
          </p>
        </div>
        <div className="[grid-area:pilih]">
          <div>
            <PilihWilayah id="pilih-hero" wilayah={wilayah} nilai={terpilih.nama} onUbah={onPilih} />
          </div>
          <div className="mt-4">
            <StatusCard
              status={terpilih.tingkat}
              prob={terpilih.skor}
              ambang={data.ambang}
              label={`Status besok untuk ${terpilih.nama}`}
              judul={info.judul}
              saran={info.saran}
              catatan={
                laporan ? (
                  <p className="mt-4 border-t border-ink/10 pt-4 text-[13px] leading-relaxed text-ink-2">
                    Skor sudah memperhitungkan laporanmu bahwa hari ini ada banjir. Tanpa laporan itu skornya{' '}
                    <span className="angka font-semibold">{skor(terpilih.prob)}</span> ({terpilih.status}).
                  </p>
                ) : null
              }
            />
          </div>
        </div>
        <div className="[grid-area:peta]">
          <div
            ref={wadahRef}
            className="relative h-[380px] overflow-hidden rounded-[28px] sm:rounded-[32px] border border-line bg-foam sm:h-[460px] lg:sticky lg:top-[88px] lg:h-[min(620px,calc(100svh-120px))]"
          >
            {webgl ? (
              dekat && (
                <Suspense fallback={<MemuatRelief />}>
                  <Diorama
                    wilayah={wilayah}
                    terpilih={terpilih.nama}
                    onPilih={onPilih}
                    interaktif={!sentuh}
                    ringan={sentuh || sempit}
                    kurangiGerak={kurangiGerak}
                    onArah={onArah}
                    onSiap={setWilayahRelief}
                  />
                </Suspense>
              )
            ) : (
              <div className="flex h-full items-center justify-center p-8 text-center text-[14px] leading-relaxed text-muted">
                Perangkat ini tidak mendukung WebGL, jadi maket 3D tidak bisa ditampilkan. Status tiap wilayah tetap
                ada di panel ini dan di peta Jawa Barat di bawah.
              </div>
            )}
            <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-3 sm:p-5">
              <div className="rounded-2xl bg-white/92 px-3.5 py-2.5">
                <div className="text-[14px] font-bold text-ink">Cekungan Bandung</div>
                <div className="text-[12px] text-muted">
                  <span className="hidden sm:inline">Relief asli dari data elevasi, tinggi</span>
                  <span className="sm:hidden">Relief asli, tinggi</span> dilebihkan {String(TINGGI_DILEBIHKAN).replace('.', ',')}×
                </div>
              </div>
              <div className="pointer-events-auto">
                <Kompas kompasRef={kompas} />
              </div>
            </div>
            <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-wrap items-end justify-between gap-2 p-3 sm:p-5">
              <Legenda />
              <div className="hidden rounded-xl bg-white/92 px-3 py-2 text-[12px] text-muted sm:block">
                {sentuh ? 'Ketuk wilayah untuk memilih' : 'Seret untuk memutar, klik wilayah untuk memilih'}
              </div>
            </div>
            {diLuarRelief && (
              <div className="pointer-events-none absolute inset-x-0 top-[84px] flex justify-center px-4">
                <div className="rounded-xl bg-ink px-3.5 py-2 text-center text-[12.5px] text-white">
                  {terpilih.nama} berada di luar maket ini. Lihat lokasinya di peta Jawa Barat.
                </div>
              </div>
            )}
          </div>
        </div>
        <div className="[grid-area:lanjut]">
          <div>
            <Sakelar
              aktif={laporan}
              onUbah={onLaporan}
              judul={`Hari ini sudah ada banjir di ${namaPendek(terpilih.nama)}`}
              keterangan="Model memakai laporan banjir terkini sebagai petunjuk kuat. Nyalakan hanya jika kamu melihat atau menerima kabar banjir hari ini."
            />
          </div>
          <div className="mt-6">
            <Bagikan w={terpilih} data={data} />
          </div>
        </div>
      </div>

      <div className="mt-10">
        <h2 className="text-[15px] font-bold text-ink">Bandung Raya besok</h2>
        <div className="mt-3 grid grid-cols-[repeat(2,minmax(0,1fr))] gap-2.5 lg:grid-cols-4">
          {br.map((w) => {
            const aktif = w.nama === terpilih.nama
            return (
              <button
                key={w.nama}
                type="button"
                onClick={() => onPilih(w.nama)}
                aria-pressed={aktif}
                className={`rounded-2xl border p-4 text-left transition ${aktif ? 'border-ink bg-white' : 'border-line bg-white hover:border-sea/60'}`}
              >
                <div className="text-[13.5px] font-semibold text-ink-2">{namaPendek(w.nama)}</div>
                <div className="mt-2 flex items-baseline justify-between gap-2">
                  <span className="flex items-center gap-2 text-[19px] font-extrabold" style={{ color: WARNA[w.tingkat].tinta }}>
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: WARNA[w.tingkat].isi }} />
                    {w.tingkat}
                  </span>
                  <span className="angka text-[13px] font-semibold text-muted">skor {skor(w.skor)}</span>
                </div>
              </button>
            )
          })}
        </div>
      </div>
    </section>
  )
}

function MemuatRelief() {
  return (
    <div className="flex h-full items-center justify-center text-[13.5px] text-muted" role="status">
      Memuat maket 3D Cekungan Bandung…
    </div>
  )
}
