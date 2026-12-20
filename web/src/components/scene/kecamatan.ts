/**
 * Batas kecamatan Jawa Barat untuk mode Kecamatan di maket. Berkasnya dibuat scripts/siapkan_kecamatan.py dan baru
 * dimuat saat mode itu dibuka. Batas disimpan sebagai busur bersama: garis di antara dua kecamatan hanya ada sekali.
 */
import { dalamKotak, type Kotak, type LonLat } from './peta'

export type Kecamatan = {
  nama: string
  /** indeks kab/kota di daftar wilayah relief.json, mulai 0 */
  kab: number
  label: LonLat
  /** km² */
  luas: number
  /** jumlah hari dengan laporan banjir di kecamatan ini, 2020 sampai 2025 */
  hari: number
  cincin: LonLat[][]
  kotak: Kotak
}

export type DataKecamatan = {
  sumber: string
  busur: LonLat[][]
  /** indeks kab/kota bila busur memisahkan dua kecamatan di kab/kota yang sama, selain itu -1 */
  dalam: number[]
  kec: Kecamatan[]
}

type Mentah = {
  sumber: string
  asal: [number, number]
  skala: number
  busur: number[][]
  dalam: number[]
  kec: [string, number, number, number, number, number, number[][]][]
}

function urai(m: Mentah): DataKecamatan {
  const busur = m.busur.map((d) => {
    const t: LonLat[] = []
    let x = 0
    let y = 0
    for (let i = 0; i < d.length; i += 2) {
      x += d[i]
      y += d[i + 1]
      t.push([m.asal[0] + x / m.skala, m.asal[1] + y / m.skala])
    }
    return t
  })
  const kec = m.kec.map(([nama, kab, lon, lat, luas, hari, ref]): Kecamatan => {
    const cincin = ref.map((r) => {
      const t: LonLat[] = []
      for (const j of r) {
        const b = j >= 0 ? busur[j] : [...busur[~j]].reverse()
        t.push(...(t.length ? b.slice(1) : b))
      }
      return t
    })
    const kotak: Kotak = [Infinity, -Infinity, -Infinity, Infinity]
    for (const c of cincin)
      for (const [x, y] of c) {
        kotak[0] = Math.min(kotak[0], x)
        kotak[1] = Math.max(kotak[1], y)
        kotak[2] = Math.max(kotak[2], x)
        kotak[3] = Math.min(kotak[3], y)
      }
    return { nama, kab, label: [lon, lat], luas, hari, cincin, kotak }
  })
  return { sumber: m.sumber, busur, dalam: m.dalam, kec }
}

let muatan: Promise<DataKecamatan> | null = null
export function muatKecamatan(): Promise<DataKecamatan> {
  muatan ??= fetch(`${import.meta.env.BASE_URL}peta/kecamatan.json`)
    .then((r) => {
      if (!r.ok) throw new Error('Batas kecamatan gagal dimuat')
      return r.json() as Promise<Mentah>
    })
    .then(urai)
  muatan.catch(() => {
    muatan = null
  })
  return muatan
}

/** Uji genap-ganjil; lubang di dalam kecamatan ikut terhitung. */
function dalamCincin(cincin: LonLat[][], lon: number, lat: number) {
  let dalam = false
  for (const c of cincin) {
    for (let i = 0, j = c.length - 1; i < c.length; j = i++) {
      const [xi, yi] = c[i]
      const [xj, yj] = c[j]
      if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) dalam = !dalam
    }
  }
  return dalam
}

/** Kecamatan di titik itu di antara daftar indeks yang diberikan; -1 bila tidak ada. */
export function kecamatanDi(data: DataKecamatan, daftar: number[], lon: number, lat: number) {
  for (const i of daftar) {
    const k = data.kec[i]
    if (dalamKotak(k.kotak, lon, lat) && dalamCincin(k.cincin, lon, lat)) return i
  }
  return -1
}

export type ModePeta = 'status' | 'kecamatan'
