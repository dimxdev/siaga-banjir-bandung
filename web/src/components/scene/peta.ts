/**
 * Data peta 3D: maket Cekungan Bandung beresolusi tinggi (±290 m) dan relief seluruh Jawa Barat (±650 m).
 * Semua koordinat adegan dalam kilometer, berpusat di tengah maket: x ke timur, z ke selatan, y ke atas.
 */
import { bukaGzip } from '../../lib/gzip'
import { TINGGI_DILEBIHKAN } from './konstanta'

export const EXAG = TINGGI_DILEBIHKAN / 1000
export const LAUT = 254
export const WADUK = 255

export type LonLat = [number, number]
/** lon barat, lat utara, lon timur, lat selatan */
export type Kotak = [number, number, number, number]

export type ReliefInfo = {
  w: number
  h: number
  bbox: Kotak
  kmLon: number
  kmLat: number
  elev: { min: number; max: number }
  /** 27 kab/kota; indeks ke-k (mulai 1) dipakai di berkas masker */
  wilayah: string[]
  /** titik label wilayah yang ada di dalam maket */
  label: Record<string, LonLat>
  batas: Record<string, LonLat[][]>
  sungai: { nama: string; titik: LonLat[] }[]
  jabar: { w: number; h: number; bbox: Kotak; elev: { min: number; max: number } }
  info: Record<string, { label: LonLat; kotak: Kotak; tinggi: number }>
  batasJabar: Record<string, LonLat[][]>
  sungaiJabar: { nama: string; utama: boolean; km: number; titik: LonLat[] }[]
}

export type Grid = { w: number; h: number; bbox: Kotak; elev: Uint16Array; masker: Uint8Array }
export type Peta = { info: ReliefInfo; maket: Grid; jabar: Grid }

async function ambil(nama: string) {
  const r = await fetch(`${import.meta.env.BASE_URL}peta/${nama}`)
  if (!r.ok) throw new Error(`${nama} gagal dimuat`)
  return r
}

async function ambilJabar() {
  if (typeof DecompressionStream !== 'undefined') {
    try {
      return await bukaGzip(await (await ambil('jabar.bin.gz')).arrayBuffer())
    } catch {
      /* lanjut ke berkas tanpa kompresi */
    }
  }
  return (await ambil('jabar.bin')).arrayBuffer()
}

let muatan: Promise<Peta> | null = null
export function muatPeta(): Promise<Peta> {
  muatan ??= Promise.all([
    ambil('relief.json').then((r) => r.json() as Promise<ReliefInfo>),
    ambil('relief.bin').then((r) => r.arrayBuffer()),
    ambil('wilayah.bin').then((r) => r.arrayBuffer()),
    ambilJabar(),
  ]).then(([info, e, m, j]) => {
    const n = info.jabar.w * info.jabar.h
    if (j.byteLength !== n * 3) throw new Error('Relief Jawa Barat tidak utuh')
    return {
      info,
      maket: { w: info.w, h: info.h, bbox: info.bbox, elev: new Uint16Array(e), masker: new Uint8Array(m) },
      jabar: { w: info.jabar.w, h: info.jabar.h, bbox: info.jabar.bbox, elev: new Uint16Array(j, 0, n), masker: new Uint8Array(j, n * 2, n) },
    }
  })
  muatan.catch(() => {
    muatan = null
  })
  return muatan
}

/** Proyeksi datar sederhana; galatnya di bawah 0,5% untuk seluruh Jawa Barat. */
export function buatProyeksi(info: ReliefInfo) {
  const lonC = (info.bbox[0] + info.bbox[2]) / 2
  const latC = (info.bbox[1] + info.bbox[3]) / 2
  return {
    keX: (lon: number) => (lon - lonC) * info.kmLon,
    keZ: (lat: number) => (latC - lat) * info.kmLat,
    keLon: (x: number) => x / info.kmLon + lonC,
    keLat: (z: number) => latC - z / info.kmLat,
  }
}
export type Proyeksi = ReturnType<typeof buatProyeksi>

/** Indeks wilayah di titik grid terdekat; -1 bila di luar grid. */
export function indeksDi(g: Grid, lon: number, lat: number) {
  const i = Math.round(((lon - g.bbox[0]) / (g.bbox[2] - g.bbox[0])) * (g.w - 1))
  const j = Math.round(((g.bbox[1] - lat) / (g.bbox[1] - g.bbox[3])) * (g.h - 1))
  if (i < 0 || j < 0 || i >= g.w || j >= g.h) return -1
  return g.masker[j * g.w + i]
}

export const dalamKotak = (k: Kotak, lon: number, lat: number) => lon >= k[0] && lon <= k[2] && lat <= k[1] && lat >= k[3]

/** Menambah titik pada garis supaya bisa mengikuti naik-turun medan. */
export function rapatkan(titik: LonLat[], langkah: (lon: number, lat: number) => number): LonLat[] {
  if (titik.length < 2) return titik
  const hasil: LonLat[] = [titik[0]]
  for (let i = 0; i < titik.length - 1; i++) {
    const [x0, y0] = titik[i]
    const [x1, y1] = titik[i + 1]
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / langkah((x0 + x1) / 2, (y0 + y1) / 2)))
    for (let k = 1; k <= n; k++) hasil.push([x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n])
  }
  return hasil
}
