import { useMemo, useState } from 'react'
import { angka, tanggalPanjang } from '../lib/format'
import { buatKartu } from '../lib/kartu'
import type { Prediksi, WilayahAktif } from '../lib/types'

export const URL_SITUS = 'https://dimxdev.github.io/siaga-banjir-bandung/'

function unduh(blob: Blob, nama: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nama
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

export function Bagikan({ w, data }: { w: WilayahAktif; data: Prediksi }) {
  const [sibuk, setSibuk] = useState(false)
  const [pesanGalat, setPesanGalat] = useState('')
  const info = data.statusInfo[w.tingkat]
  const tautan = `${URL_SITUS}?w=${w.slug}`
  const teks =
    `Prakiraan risiko banjir ${w.nama} untuk ${tanggalPanjang(data.besok)}: *${w.tingkat.toUpperCase()}* ` +
    `(${info.judul.toLowerCase()}).\n${info.saran}\n\nCek wilayahmu: ${tautan}`

  const bisaKirimBerkas = useMemo(() => {
    try {
      return typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [new File([''], 'kartu.png', { type: 'image/png' })] })
    } catch {
      return false
    }
  }, [])

  async function kartu() {
    setSibuk(true)
    setPesanGalat('')
    try {
      const m = w.masukan
      const blob = await buatKartu({
        wilayah: w.nama,
        tanggal: tanggalPanjang(data.besok),
        status: w.tingkat,
        prob: w.skor,
        judul: info.judul,
        saran: info.saran,
        ambang: data.ambang,
        url: URL_SITUS,
        faktor: [
          ['Hujan hari ini', `${angka(m.precipitation_sum)} mm`],
          ['Hujan 3 hari', `${angka(m.hujan_3hari)} mm`],
          ['Hujan beruntun', `${angka(m.hari_hujan_beruntun)} hari`],
        ],
      })
      const nama = `siaga-banjir-${w.slug}.png`
      if (bisaKirimBerkas) {
        await navigator.share({ files: [new File([blob], nama, { type: 'image/png' })], text: teks, title: 'Siaga Banjir' })
      } else {
        unduh(blob, nama)
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setPesanGalat('Kartu gagal dibuat. Coba lagi.')
    } finally {
      setSibuk(false)
    }
  }

  return (
    <div>
      <div className="text-[13px] font-semibold text-muted">Bagikan ke keluarga dan tetangga</div>
      <div className="mt-2.5 grid grid-cols-[repeat(2,minmax(0,1fr))] gap-2.5">
        <button
          type="button"
          onClick={kartu}
          disabled={sibuk}
          className="h-12 rounded-2xl bg-ink px-4 text-[14px] font-semibold text-white transition hover:bg-ink-2 disabled:opacity-60"
        >
          {sibuk ? 'Menyiapkan…' : bisaKirimBerkas ? 'Bagikan kartu' : 'Unduh kartu status'}
        </button>
        <a
          href={`https://wa.me/?text=${encodeURIComponent(teks)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="flex h-12 items-center justify-center rounded-2xl border border-line bg-white px-4 text-[14px] font-semibold text-ink transition hover:border-sea hover:text-sea-deep"
        >
          <span className="sm:hidden">WhatsApp</span>
          <span className="hidden sm:inline">Kirim lewat WhatsApp</span>
        </a>
      </div>
      {pesanGalat && <p className="mt-2 text-[13px] text-siaga-ink">{pesanGalat}</p>}
    </div>
  )
}
