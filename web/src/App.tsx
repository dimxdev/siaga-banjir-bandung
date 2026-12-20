import { useCallback, useEffect, useMemo, useState } from 'react'
import { Akurasi } from './components/Akurasi'
import { Footer, Topbar } from './components/Bingkai'
import { CaraKerja } from './components/CaraKerja'
import { Detail } from './components/Detail'
import { Hero } from './components/Hero'
import { KenapaBandung } from './components/KenapaBandung'
import { PetaJabar } from './components/PetaJabar'
import { Simulator } from './components/Simulator'
import { usePrediksi } from './lib/data'
import type { Prediksi, WilayahAktif } from './lib/types'

const KUNCI_SIMPAN = 'siaga-banjir:wilayah'

function wilayahAwal(data: Prediksi) {
  const slug = new URLSearchParams(location.search).get('w')
  const dariUrl = data.wilayah.find((w) => w.slug === slug)
  if (dariUrl) return dariUrl.nama
  try {
    const simpan = localStorage.getItem(KUNCI_SIMPAN)
    if (simpan && data.wilayah.some((w) => w.nama === simpan)) return simpan
  } catch {
    /* penyimpanan tidak tersedia */
  }
  const br = data.wilayah.filter((w) => w.bandungRaya)
  return [...br].sort((a, b) => b.prob - a.prob)[0]?.nama ?? data.wilayah[0].nama
}

function Halaman({ data }: { data: Prediksi }) {
  const [terpilih, setTerpilih] = useState(() => wilayahAwal(data))
  const [laporan, setLaporan] = useState<Set<string>>(() => new Set())

  const wilayah: WilayahAktif[] = useMemo(
    () =>
      data.wilayah.map((w) => {
        const ada = laporan.has(w.nama)
        return { ...w, adaLaporan: ada, skor: ada ? w.probLaporan : w.prob, tingkat: ada ? w.statusLaporan : w.status }
      }),
    [data, laporan],
  )
  const aktif = wilayah.find((w) => w.nama === terpilih) ?? wilayah[0]

  const pilih = useCallback(
    (nama: string) => {
      const w = data.wilayah.find((x) => x.nama === nama)
      if (!w) return
      setTerpilih(nama)
      try {
        localStorage.setItem(KUNCI_SIMPAN, nama)
      } catch {
        /* abaikan */
      }
      const url = new URL(location.href)
      url.searchParams.set('w', w.slug)
      history.replaceState(null, '', url)
    },
    [data],
  )

  const ubahLaporan = (v: boolean) =>
    setLaporan((lama) => {
      const baru = new Set(lama)
      if (v) baru.add(aktif.nama)
      else baru.delete(aktif.nama)
      return baru
    })

  useEffect(() => {
    document.title = `${aktif.tingkat} besok di ${aktif.nama} · Siaga Banjir`
  }, [aktif.tingkat, aktif.nama])

  return (
    <>
      <Topbar dibuat={data.dibuat} />
      <main className="overflow-x-clip">
        <Hero
          data={data}
          wilayah={wilayah}
          terpilih={aktif}
          onPilih={pilih}
          laporan={laporan.has(aktif.nama)}
          onLaporan={ubahLaporan}
        />
        <Detail data={data} w={aktif} />
        <PetaJabar wilayah={wilayah} terpilih={aktif.nama} onPilih={pilih} ambang={data.ambang} />
        <KenapaBandung />
        <Simulator data={data} wilayah={wilayah} terpilih={aktif} />
        <Akurasi />
        <CaraKerja data={data} />
      </main>
      <Footer />
    </>
  )
}

export default function App() {
  const p = usePrediksi()
  if (p.status === 'siap') return <Halaman data={p.data} />
  return (
    <>
      <Topbar />
      <main className="mx-auto flex min-h-[70vh] max-w-[1240px] items-center justify-center px-5">
        {p.status === 'memuat' ? (
          <p className="text-[15px] text-muted" role="status">
            Memuat prakiraan terbaru…
          </p>
        ) : (
          <div className="max-w-md text-center">
            <h1 className="text-[22px] font-extrabold text-ink">Prakiraan belum bisa dimuat</h1>
            <p className="mt-2 text-[15px] leading-relaxed text-ink-2">
              Periksa koneksi internet, lalu coba lagi. Jika masalah berlanjut, data mungkin sedang diperbarui.
            </p>
            <button
              type="button"
              onClick={p.ulangi}
              className="mt-5 h-11 rounded-2xl bg-ink px-5 text-[14px] font-semibold text-white"
            >
              Coba lagi
            </button>
          </div>
        )}
      </main>
      <Footer />
    </>
  )
}
