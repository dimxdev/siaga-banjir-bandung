import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { useDiLayar, useGerakDikurangi, useMedia } from '../lib/hooks'
import { adaWebGL } from '../lib/webgl'
import { jamWIB, namaPendek, skor, tanggalPanjang } from '../lib/format'
import INDEKS_KEC from '../data/kecamatan.json'
import { TINGGI_DILEBIHKAN } from './scene/konstanta'
import { muatKecamatan, type DataKecamatan, type ModePeta } from './scene/kecamatan'
import { suasanaPada, waktuUji, type Suasana } from './scene/matahari'
import { WARNA } from '../lib/status'
import type { Prediksi, WilayahAktif } from '../lib/types'
import type { Ruang } from './scene/Kamera'
import { Bagikan } from './Bagikan'
import { KartuKecamatan } from './KartuKecamatan'
import { PilihWilayah } from './PilihWilayah'
import { StatusCard } from './StatusCard'

const Diorama = lazy(() => import('./scene/Diorama'))

function Sakelar({
  aktif,
  onUbah,
  judul,
  keterangan,
}: {
  aktif: boolean
  onUbah: (v: boolean) => void
  judul: string
  keterangan: string
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3.5 rounded-2xl border border-line bg-white p-4 transition hover:border-sea/60">
      <input type="checkbox" className="peer sr-only" checked={aktif} onChange={(e) => onUbah(e.target.checked)} />
      <span
        aria-hidden
        className={`relative mt-0.5 h-6 w-10 shrink-0 rounded-full transition-colors peer-focus-visible:ring-[3px] peer-focus-visible:ring-sea-soft ${aktif ? 'bg-sea' : 'bg-line'}`}
      >
        <span
          className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-[left] ${aktif ? 'left-[18px]' : 'left-0.5'}`}
        />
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

/** Suasana langit Bandung saat ini, diperbarui tiap menit; ?jam=07.30 di alamat menahan waktu simulasi. */
function useSuasana() {
  const [suasana, setSuasana] = useState<Suasana>(() => {
    const uji = waktuUji()
    return suasanaPada(uji ?? new Date(), uji !== null)
  })
  useEffect(() => {
    if (suasana.uji) return
    const id = window.setInterval(() => setSuasana(suasanaPada(new Date())), 60_000)
    return () => window.clearInterval(id)
  }, [suasana.uji])
  return suasana
}

function teksCahaya(s: Suasana) {
  const fase = s.fase[0].toUpperCase() + s.fase.slice(1)
  const ket =
    s.kekuatan > 0.05
      ? 'bayangan mengikuti posisi matahari'
      : s.fase === 'fajar'
        ? 'matahari belum terbit'
        : 'matahari sudah terbenam'
  return `${fase} di Bandung, ${jamWIB(s.waktu.toISOString())} WIB${s.uji ? ' (simulasi)' : ''}: ${ket}`
}

function Legenda({
  hujan,
  kecamatan,
  petunjuk,
  cahaya,
}: {
  hujan: boolean
  kecamatan: boolean
  petunjuk: string | null
  cahaya: string | null
}) {
  return (
    <div className="rounded-2xl border border-line bg-white/92 px-3.5 py-2.5 text-[12px] text-ink-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
        {(['Aman', 'Waspada', 'Siaga'] as const).map((s) => (
          <span key={s} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: WARNA[s].isi }} />
            {s}
          </span>
        ))}
        <span className="flex items-center gap-1.5">
          <span className="h-[3px] w-4 rounded-full bg-river" />
          Sungai
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-[3px] bg-[#7EC4E2]" />
          Waduk
        </span>
        {kecamatan && (
          <span className="flex items-center gap-1.5">
            <span className="h-px w-4 bg-ink/60" />
            Batas kecamatan
          </span>
        )}
        {hujan && !kecamatan && (
          <span className="flex items-center gap-1.5">
            <svg width="14" height="12" viewBox="0 0 14 12" aria-hidden>
              <path d="M4 1.5 2 10.5M8.5 1.5l-2 9M13 1.5l-2 9" stroke="#3A74A3" strokeWidth="1.3" strokeLinecap="round" />
            </svg>
            Hujan besok
          </span>
        )}
      </div>
      <div className="mt-1.5 text-[11.5px] text-muted">
        Relief asli, tinggi dilebihkan {String(TINGGI_DILEBIHKAN).replace('.', ',')}×{petunjuk ? ` · ${petunjuk}` : ''}
      </div>
      {kecamatan && <div className="mt-0.5 text-[11.5px] text-muted">Batas kecamatan: BPS lewat OCHA HDX (CC BY-IGO)</div>}
      {cahaya && <div className="mt-0.5 text-[11.5px] text-muted">{cahaya}</div>}
    </div>
  )
}

const RUANG_AWAL: Ruang = { kiri: 0, kanan: 0, atas: 0, bawah: 0 }
const KAB_KEC = INDEKS_KEC.kab
const KEC = INDEKS_KEC.kec as [string, number][]

function Segmen<T extends string>({
  label,
  pilihan,
  nilai,
  onUbah,
}: {
  label: string
  pilihan: { nilai: T; teks: string }[]
  nilai: T
  onUbah: (v: T) => void
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="pointer-events-auto flex rounded-2xl border border-line bg-white/95 p-1 text-[13px] font-semibold"
    >
      {pilihan.map((p) => (
        <button
          key={p.nilai}
          type="button"
          aria-pressed={nilai === p.nilai}
          onClick={() => onUbah(p.nilai)}
          className={`h-9 whitespace-nowrap rounded-xl px-3.5 transition ${nilai === p.nilai ? 'bg-ink text-white' : 'text-ink-2 hover:bg-mist'}`}
        >
          {p.teks}
        </button>
      ))}
    </div>
  )
}

export function Hero({
  data,
  wilayah,
  terpilih,
  onPilih,
  laporan,
  onLaporan,
}: {
  data: Prediksi
  wilayah: WilayahAktif[]
  terpilih: WilayahAktif
  onPilih: (nama: string) => void
  laporan: boolean
  onLaporan: (v: boolean) => void
}) {
  const sentuh = useMedia('(pointer: coarse)')
  const sempit = useMedia('(max-width: 640px)')
  const lebar = useMedia('(min-width: 1024px)')
  const kurangiGerak = useGerakDikurangi()
  const suasana = useSuasana()
  const [webgl] = useState(adaWebGL)
  const [petaRef, diLayar] = useDiLayar<HTMLDivElement>('80px')
  const kolomRef = useRef<HTMLDivElement>(null)
  const bawahRef = useRef<HTMLDivElement>(null)
  const kompas = useRef<HTMLDivElement>(null)
  const [siap, setSiap] = useState(false)
  const [seluruhJabar, setSeluruhJabar] = useState(false)
  // Mode Kecamatan: batas dan nama kecamatan di wilayah terpilih, dimuat saat mode itu pertama kali dibuka.
  const [mode, setMode] = useState<ModePeta>('status')
  const [kec, setKec] = useState<number | null>(null)
  const [dataKec, setDataKec] = useState<DataKecamatan | null>(null)
  const [galatKec, setGalatKec] = useState(false)
  useEffect(() => {
    if (mode !== 'kecamatan' || dataKec) return
    let hidup = true
    setGalatKec(false)
    muatKecamatan()
      .then((d) => hidup && setDataKec(d))
      .catch(() => hidup && setGalatKec(true))
    return () => {
      hidup = false
    }
  }, [mode, dataKec])
  const [ruang, setRuang] = useState<Ruang>(RUANG_AWAL)
  const onArah = useCallback((sudut: number) => {
    if (kompas.current) kompas.current.style.transform = `rotate(${sudut}rad)`
  }, [])
  const onSiap = useCallback(() => setSiap(true), [])
  const pilih = useCallback(
    (nama: string) => {
      setSeluruhJabar(false)
      setKec(null)
      onPilih(nama)
    },
    [onPilih],
  )
  const kecAktif = kec !== null && KAB_KEC[KEC[kec][1]] === terpilih.nama ? kec : null
  const jumlahKec = useMemo(() => KEC.filter(([, k]) => KAB_KEC[k] === terpilih.nama).length, [terpilih.nama])
  const ubahMode = (m: ModePeta) => {
    setMode(m)
    if (m === 'kecamatan') setSeluruhJabar(false)
    else setKec(null)
  }
  const pilihKec = (i: number) => {
    const nama = KAB_KEC[KEC[i][1]]
    setSeluruhJabar(false)
    setMode('kecamatan')
    setKec(i)
    if (nama !== terpilih.nama) onPilih(nama)
    // Di ponsel pilihan wilayah ada di bawah maket; geser maket ke layar supaya kecamatannya terlihat.
    if (!lebar) petaRef.current?.scrollIntoView({ behavior: kurangiGerak ? 'auto' : 'smooth', block: 'center' })
  }
  const info = data.statusInfo[terpilih.tingkat]
  const br = useMemo(() => wilayah.filter((w) => w.bandungRaya), [wilayah])

  // Bagian maket yang tertutup teks dan kontrol; kamera membingkai wilayah di sisa ruang yang terbuka.
  useLayoutEffect(() => {
    const ukur = () => {
      const peta = petaRef.current?.getBoundingClientRect()
      if (!peta) return
      const kolom = lebar ? kolomRef.current?.getBoundingClientRect() : undefined
      const bawah = bawahRef.current?.getBoundingClientRect()
      const baru: Ruang = {
        kiri: kolom ? Math.max(0, Math.round(kolom.right - peta.left + 24)) : 0,
        kanan: lebar ? 40 : 8,
        atas: lebar ? 24 : 60,
        bawah: bawah ? Math.max(0, Math.round(peta.bottom - bawah.top + (lebar ? 12 : 4))) : 0,
      }
      setRuang((l) =>
        l.kiri === baru.kiri && l.kanan === baru.kanan && l.atas === baru.atas && l.bawah === baru.bawah ? l : baru,
      )
    }
    ukur()
    const ro = new ResizeObserver(ukur)
    for (const el of [petaRef.current, kolomRef.current, bawahRef.current]) if (el) ro.observe(el)
    return () => ro.disconnect()
  }, [lebar, petaRef])

  // Faktor yang sama dengan skor yang tampil: versi dengan laporan banjir bila pengguna melapor untuk wilayah ini.
  const faktor = terpilih.adaLaporan ? terpilih.faktorLaporan : terpilih.faktor
  const rincian = faktor && { faktor, masukan: terpilih.masukan, riwayat: terpilih.riwayat, adaLaporan: terpilih.adaLaporan }

  return (
    <section id="peta" aria-label="Status risiko banjir besok dan maket 3D Jawa Barat">
      <div className="relative grid grid-cols-[minmax(0,1fr)] lg:min-h-[max(660px,calc(100svh-64px))] lg:grid-cols-[minmax(32px,1fr)_minmax(0,1176px)_minmax(32px,1fr)] lg:grid-rows-[minmax(40px,1fr)_auto_auto_minmax(40px,1fr)]">
        {/* Maket 3D: latar penuh di layar lebar, blok penuh selebar layar di ponsel */}
        <div
          ref={petaRef}
          className="relative isolate h-[62svh] min-h-[420px] max-h-[680px] overflow-hidden [grid-row:2] lg:h-auto lg:max-h-none lg:min-h-0 lg:[grid-area:1/1/-1/-1]"
          style={{ background: webgl ? `linear-gradient(180deg, ${suasana.cakrawala} 0%, ${suasana.bawah} 100%)` : '#E6F0F2' }}
        >
          {webgl ? (
            <>
              <div
                className={`absolute inset-0 transition-opacity duration-700 motion-reduce:transition-none ${siap ? 'opacity-100' : 'opacity-0'}`}
              >
                <Suspense fallback={null}>
                  <Diorama
                    wilayah={wilayah}
                    terpilih={terpilih.nama}
                    besok={data.besok}
                    seluruhJabar={seluruhJabar}
                    onPilih={pilih}
                    interaktif={!sentuh}
                    ringan={sentuh || sempit}
                    kurangiGerak={kurangiGerak}
                    aktif={diLayar}
                    ruang={ruang}
                    suasana={suasana}
                    mode={mode}
                    kecamatan={kecAktif}
                    onKecamatan={setKec}
                    onArah={onArah}
                    onSiap={onSiap}
                  />
                </Suspense>
              </div>
              {!siap && (
                <div
                  className="absolute inset-0 flex items-center justify-center text-[13.5px] text-muted lg:pl-[40%]"
                  role="status"
                >
                  Memuat maket 3D Jawa Barat…
                </div>
              )}
            </>
          ) : (
            <div className="flex h-full items-center justify-center p-8 text-center text-[14px] leading-relaxed text-muted lg:pl-[45%]">
              Perangkat ini tidak mendukung WebGL, jadi maket 3D tidak bisa ditampilkan. Status tiap wilayah tetap ada di panel
              dan di peta Jawa Barat di bawah.
            </div>
          )}

          {/* Peralihan lembut ke latar halaman: kiri untuk teks di layar lebar, atas di ponsel */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-y-0 left-0 hidden lg:block"
            style={{
              width: ruang.kiri + 220,
              background:
                'linear-gradient(90deg, rgba(245,249,250,0.96) 0%, rgba(245,249,250,0.9) calc(100% - 300px), rgba(245,249,250,0) 100%)',
            }}
          />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 top-0 h-10 bg-gradient-to-b from-mist to-transparent lg:hidden"
          />

          <div className="pointer-events-none absolute right-0 top-0 z-10 flex items-start gap-2 p-3 sm:p-5">
            {webgl && (
              <Segmen
                label="Tampilan maket"
                nilai={mode}
                onUbah={ubahMode}
                pilihan={[
                  { nilai: 'status', teks: 'Status besok' },
                  { nilai: 'kecamatan', teks: 'Kecamatan' },
                ]}
              />
            )}
            <div className="pointer-events-auto">
              <Kompas kompasRef={kompas} />
            </div>
          </div>
          <div
            ref={bawahRef}
            className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex flex-col items-start gap-2 p-3 sm:p-5 lg:left-auto lg:items-end lg:p-6"
          >
            {webgl && mode === 'kecamatan' && (
              <KartuKecamatan
                data={dataKec}
                galat={galatKec}
                indeks={kecAktif}
                jumlah={jumlahKec}
                w={terpilih}
                sentuh={sentuh}
                onTutup={() => setKec(null)}
              />
            )}
            <Segmen
              label="Cakupan maket"
              nilai={seluruhJabar ? 'jabar' : 'wilayah'}
              onUbah={(v) => {
                setSeluruhJabar(v === 'jabar')
                if (v === 'jabar') ubahMode('status')
              }}
              pilihan={[
                { nilai: 'wilayah', teks: namaPendek(terpilih.nama) },
                { nilai: 'jabar', teks: 'Seluruh Jawa Barat' },
              ]}
            />
            <div className="pointer-events-auto hidden lg:block">
              <Legenda
                kecamatan={mode === 'kecamatan'}
                hujan={!kurangiGerak}
                petunjuk={
                  mode === 'kecamatan'
                    ? sentuh
                      ? 'Ketuk kecamatan untuk rinciannya'
                      : 'Seret untuk memutar, klik kecamatan untuk rinciannya'
                    : sentuh
                      ? 'Ketuk wilayah untuk memilih'
                      : 'Seret untuk memutar, klik wilayah untuk memilih'
                }
                cahaya={webgl ? teksCahaya(suasana) : null}
              />
            </div>
          </div>
        </div>

        {/* Di layar sempit legenda turun ke bawah maket supaya peta tidak tertutup */}
        <div className="px-5 pt-3 [grid-row:3] sm:px-8 lg:hidden">
          <Legenda
            kecamatan={mode === 'kecamatan'}
            hujan={!kurangiGerak}
            petunjuk={sempit ? null : mode === 'kecamatan' ? 'Ketuk kecamatan untuk rinciannya' : 'Ketuk wilayah untuk memilih'}
            cahaya={webgl ? teksCahaya(suasana) : null}
          />
        </div>

        {/* Judul */}
        <div className="relative z-10 px-5 pb-6 pt-7 [grid-row:1] sm:px-8 lg:pointer-events-none lg:px-0 lg:pb-0 lg:pt-0 lg:[grid-area:2/2]">
          <div ref={kolomRef} className="lg:pointer-events-auto lg:w-[440px] xl:w-[460px]">
            <p className="text-[14px] font-semibold text-sea-deep">Prakiraan untuk {tanggalPanjang(data.besok)}</p>
            <h1 className="mt-3 text-[34px] font-extrabold leading-[1.04] text-ink sm:text-[46px] lg:text-[50px]">
              Risiko banjir besok di Bandung Raya
            </h1>
            <p className="mt-4 max-w-[34rem] text-[15.5px] leading-relaxed text-ink-2 sm:text-[16px]">
              Skor dihitung dari hujan 14 hari terakhir, kelembapan tanah, dan riwayat banjir tiap kabupaten/kota di Jawa Barat.
              Diperbarui otomatis setiap 3 jam.
            </p>
          </div>
        </div>

        {/* Pilihan wilayah dan status */}
        <div className="relative z-10 px-5 pt-6 [grid-row:4] sm:px-8 lg:pointer-events-none lg:px-0 lg:pb-0 lg:pt-6 lg:[grid-area:3/2]">
          <div className="lg:pointer-events-auto lg:w-[440px] xl:w-[460px]">
            <PilihWilayah
              id="pilih-hero"
              wilayah={wilayah}
              nilai={terpilih.nama}
              onUbah={pilih}
              onPilihKecamatan={webgl ? pilihKec : undefined}
            />
            <div className="mt-4">
              <StatusCard
                ringkas={lebar}
                status={terpilih.tingkat}
                prob={terpilih.skor}
                ambang={data.ambang}
                label={`Status besok untuk ${terpilih.nama}`}
                judul={info.judul}
                saran={info.saran}
                rincian={rincian}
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
        </div>
      </div>

      <div className="mx-auto max-w-[1240px] px-5 pb-16 pt-6 sm:px-8 lg:pt-10">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div>
            <Sakelar
              aktif={laporan}
              onUbah={onLaporan}
              judul={`Hari ini sudah ada banjir di ${namaPendek(terpilih.nama)}`}
              keterangan="Model memakai laporan banjir terkini sebagai petunjuk kuat. Nyalakan hanya jika kamu melihat atau menerima kabar banjir hari ini."
            />
            <div className="mt-6">
              <Bagikan w={terpilih} data={data} />
            </div>
          </div>
          <div>
            <h2 className="text-[15px] font-bold text-ink">Bandung Raya besok</h2>
            <div className="mt-3 grid grid-cols-[repeat(2,minmax(0,1fr))] gap-2.5">
              {br.map((w) => {
                const aktif = w.nama === terpilih.nama
                return (
                  <button
                    key={w.nama}
                    type="button"
                    onClick={() => pilih(w.nama)}
                    aria-pressed={aktif}
                    className={`rounded-2xl border p-4 text-left transition ${aktif ? 'border-ink bg-white' : 'border-line bg-white hover:border-sea/60'}`}
                  >
                    <div className="text-[13.5px] font-semibold text-ink-2">{namaPendek(w.nama)}</div>
                    <div className="mt-2 flex items-baseline justify-between gap-2">
                      <span
                        className="flex items-center gap-2 text-[19px] font-extrabold"
                        style={{ color: WARNA[w.tingkat].tinta }}
                      >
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
        </div>
      </div>
    </section>
  )
}
