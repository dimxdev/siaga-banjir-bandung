/** Kartu status 1080x1350 untuk dibagikan ke WhatsApp, digambar di canvas langsung di browser. */
import { skor } from './format'
import { WARNA } from './status'
import type { Ambang, Status } from './types'

export type DataKartu = {
  wilayah: string
  tanggal: string
  status: Status
  prob: number
  judul: string
  saran: string
  faktor: [string, string][]
  ambang: Ambang
  url: string
}

const HURUF = '"Plus Jakarta Sans Variable", system-ui, sans-serif'
const INK = '#0B1F33'
const MUTED = '#4A6272'

function bungkus(g: CanvasRenderingContext2D, teks: string, lebar: number) {
  const baris: string[] = []
  let cur = ''
  for (const kata of teks.split(' ')) {
    const coba = cur ? `${cur} ${kata}` : kata
    if (g.measureText(coba).width > lebar && cur) {
      baris.push(cur)
      cur = kata
    } else cur = coba
  }
  if (cur) baris.push(cur)
  return baris
}

export async function buatKartu(d: DataKartu): Promise<Blob> {
  await Promise.all(['800 60px', '700 30px', '600 30px', '500 30px'].map((f) => document.fonts.load(`${f} ${HURUF}`)))
  const c = document.createElement('canvas')
  c.width = 1080
  c.height = 1350
  const g = c.getContext('2d')
  if (!g) throw new Error('Canvas tidak tersedia')
  const w = WARNA[d.status]
  const X = 72
  const L = 936

  g.fillStyle = '#F5F9FA'
  g.fillRect(0, 0, 1080, 1350)
  g.fillStyle = '#0A8F9C'
  g.fillRect(0, 0, 1080, 150)
  g.textBaseline = 'alphabetic'
  g.font = `800 52px ${HURUF}`
  g.fillStyle = '#FFFFFF'
  g.fillText('Siaga', X, 94)
  const lebarSiaga = g.measureText('Siaga').width
  g.fillStyle = 'rgba(255,255,255,0.72)'
  g.fillText('Banjir', X + lebarSiaga, 94)
  g.font = `600 26px ${HURUF}`
  g.textAlign = 'right'
  g.fillStyle = 'rgba(255,255,255,0.9)'
  g.fillText('Prakiraan risiko banjir', X + L, 90)
  g.textAlign = 'left'

  g.font = `600 30px ${HURUF}`
  g.fillStyle = MUTED
  g.fillText(`Prakiraan untuk ${d.tanggal}`, X, 228)
  let ukuran = 76
  let nama = d.wilayah
  g.font = `800 ${ukuran}px ${HURUF}`
  if (g.measureText(nama).width > L) nama = nama.replace('Kabupaten ', 'Kab. ')
  while (g.measureText(nama).width > L && ukuran > 44) {
    ukuran -= 2
    g.font = `800 ${ukuran}px ${HURUF}`
  }
  g.fillStyle = INK
  g.fillText(nama, X, 310)

  g.beginPath()
  g.roundRect(X, 352, L, 450, 36)
  g.fillStyle = w.lembut
  g.fill()
  g.lineWidth = 2
  g.strokeStyle = `${w.isi}66`
  g.stroke()
  g.fillStyle = w.tinta
  g.font = `700 30px ${HURUF}`
  g.fillText('Status besok', X + 48, 420)
  g.font = `800 150px ${HURUF}`
  g.fillText(d.status, X + 42, 568)
  g.fillStyle = INK
  g.font = `700 40px ${HURUF}`
  g.fillText(d.judul, X + 48, 630)

  const sx = X + 48
  const sl = L - 96
  const sy = 690
  const w1 = sl * d.ambang.waspada
  const w2 = sl * (d.ambang.siaga - d.ambang.waspada)
  g.save()
  g.beginPath()
  g.roundRect(sx, sy, sl, 18, 9)
  g.clip()
  g.fillStyle = WARNA.Aman.isi
  g.fillRect(sx, sy, w1, 18)
  g.fillStyle = WARNA.Waspada.isi
  g.fillRect(sx + w1, sy, w2, 18)
  g.fillStyle = WARNA.Siaga.isi
  g.fillRect(sx + w1 + w2, sy, sl - w1 - w2, 18)
  g.restore()
  const mx = sx + sl * Math.min(Math.max(d.prob, 0), 1)
  g.fillStyle = '#FFFFFF'
  g.beginPath()
  g.roundRect(mx - 7, sy - 16, 14, 50, 7)
  g.fill()
  g.fillStyle = INK
  g.beginPath()
  g.roundRect(mx - 4, sy - 13, 8, 44, 4)
  g.fill()
  g.font = `600 26px ${HURUF}`
  g.fillStyle = MUTED
  g.fillText('Aman', sx, 768)
  g.textAlign = 'right'
  g.fillText('Siaga', sx + sl, 768)
  g.textAlign = 'center'
  g.fillStyle = INK
  g.fillText(`Skor model ${skor(d.prob)}`, sx + sl / 2, 768)
  g.textAlign = 'left'

  const kotak = (L - 48) / 3
  d.faktor.slice(0, 3).forEach(([k, v], i) => {
    const kx = X + i * (kotak + 24)
    g.beginPath()
    g.roundRect(kx, 838, kotak, 150, 26)
    g.fillStyle = '#FFFFFF'
    g.fill()
    g.strokeStyle = '#DDE8EC'
    g.lineWidth = 2
    g.stroke()
    g.fillStyle = MUTED
    g.font = `600 24px ${HURUF}`
    g.fillText(k, kx + 28, 886)
    g.fillStyle = INK
    g.font = `800 46px ${HURUF}`
    g.fillText(v, kx + 28, 950)
  })

  g.font = `500 30px ${HURUF}`
  g.fillStyle = '#24394A'
  bungkus(g, d.saran, L).slice(0, 4).forEach((b, i) => g.fillText(b, X, 1062 + i * 46))

  g.fillStyle = '#DDE8EC'
  g.fillRect(X, 1240, L, 2)
  g.fillStyle = '#07707A'
  g.font = `700 28px ${HURUF}`
  g.fillText(d.url.replace(/^https?:\/\//, '').replace(/\/$/, ''), X, 1290)
  g.fillStyle = MUTED
  g.font = `500 22px ${HURUF}`
  g.fillText('Alat bantu kewaspadaan, bukan peringatan resmi. Ikuti informasi BMKG dan BPBD.', X, 1326)

  return new Promise((ok, gagal) => c.toBlob((b) => (b ? ok(b) : gagal(new Error('Kartu gagal dibuat'))), 'image/png'))
}
