/**
 * Bayangan gunung untuk satu arah matahari, dihitung di CPU lalu disimpan sebagai tekstur.
 * Dari tiap titik, sinar ditelusuri ke arah matahari; sudut cakrawala tertinggi yang ditemui menentukan seberapa
 * terang titik itu. Peralihan dibuat landai beberapa derajat supaya tepi bayangan lembut, bukan bergerigi.
 */
import type { Grid } from './peta'

/** Tinggi medan di adegan (km) pada titik x, z; NaN bila di luar data. */
export type Sampler = (x: number, z: number) => number

/** Batas adegan sebuah grid: x0, z0 di titik grid pertama (barat laut), x1, z1 di titik terakhir. */
export type Bidang = { x0: number; z0: number; x1: number; z1: number }

export function pengambilTinggi(g: Grid, b: Bidang, exag: number): Sampler {
  const { w, h, elev } = g
  const sx = (w - 1) / (b.x1 - b.x0)
  const sz = (h - 1) / (b.z1 - b.z0)
  return (x, z) => {
    const fx = (x - b.x0) * sx
    const fz = (z - b.z0) * sz
    if (!(fx >= 0 && fz >= 0 && fx <= w - 1 && fz <= h - 1)) return NaN
    const i = Math.min(Math.floor(fx), w - 2)
    const j = Math.min(Math.floor(fz), h - 2)
    const tx = fx - i
    const tz = fz - j
    const a = j * w + i
    const atas = elev[a] + (elev[a + 1] - elev[a]) * tx
    const bawah = elev[a + w] + (elev[a + w + 1] - elev[a + w]) * tx
    return (atas + (bawah - atas) * tz) * exag
  }
}

/** Sampler gabungan: grid pertama yang punya data di titik itu yang dipakai. */
export const gabungSampler = (...daftar: Sampler[]): Sampler => (x, z) => {
  for (const s of daftar) {
    const y = s(x, z)
    if (y === y) return y
  }
  return NaN
}

export type Lembar = Bidang & {
  /** ukuran tekstur keluaran (boleh lebih kecil dari grid; tepi bayangan memang lembut) */
  lebar: number
  tinggi: number
  /** ukuran grid asli, untuk memetakan texel ke koordinat uv mesh */
  w: number
  h: number
}

export type OpsiBayangan = {
  /** titik tertinggi seluruh data (km adegan); menghentikan penelusuran lebih awal */
  puncak: number
  /** jarak langkah terkecil (km), kira-kira selebar sel grid */
  sel: number
  /** setengah lebar peralihan terang-gelap (derajat) */
  penumbra?: number
  /** jarak penelusuran terjauh (km) */
  jarakMaks?: number
}

const RAD = Math.PI / 180

/**
 * Mengisi `keluar` (255 = terkena matahari penuh, 0 = tertutup gunung) baris demi baris.
 * Generator ini berhenti sejenak setiap baris supaya pemanggil bisa membagi pekerjaan ke beberapa bingkai.
 */
export function* hitungBayangan(keluar: Uint8Array, l: Lembar, ambil: Sampler, arah: readonly [number, number, number], o: OpsiBayangan) {
  const [lx, ly, lz] = arah
  const datar = Math.hypot(lx, lz)
  if (ly <= 0) {
    keluar.fill(0)
    return
  }
  if (datar < 1e-4) {
    keluar.fill(255)
    return
  }
  const ex = lx / datar
  const ez = lz / datar
  const sudut = Math.atan2(ly, datar)
  const k = (o.penumbra ?? 2.5) * RAD
  const tanBawah = Math.tan(Math.max(sudut - k, 1e-3))
  const tanAtas = Math.tan(Math.min(sudut + k, 1.55))
  const jarakMaks = o.jarakMaks ?? 60
  const langkahMin = o.sel
  for (let j = 0; j < l.tinggi; j++) {
    const gz = ((j + 0.5) / l.tinggi) * l.h - 0.5
    const z = l.z0 + (gz / (l.h - 1)) * (l.z1 - l.z0)
    for (let i = 0; i < l.lebar; i++) {
      const gx = ((i + 0.5) / l.lebar) * l.w - 0.5
      const x = l.x0 + (gx / (l.w - 1)) * (l.x1 - l.x0)
      const y0 = ambil(x, z)
      let terang = 255
      if (y0 === y0) {
        let maks = -Infinity
        let d = langkahMin * 0.6
        while (d < jarakMaks && (o.puncak - y0) / d >= tanBawah) {
          const y = ambil(x + ex * d, z + ez * d)
          if (y !== y) break
          const tg = (y - y0) / d
          if (tg > maks) {
            maks = tg
            if (maks >= tanAtas) break
          }
          d += Math.max(langkahMin, d * 0.08)
        }
        if (maks > -Infinity) {
          const t = Math.min(Math.max((sudut - Math.atan(maks) + k) / (2 * k), 0), 1)
          terang = Math.round(t * t * (3 - 2 * t) * 255)
        }
      }
      keluar[j * l.lebar + i] = terang
    }
    yield
  }
}

/** Sudut (derajat) antara dua arah satuan. */
export const sudutAntara = (a: readonly number[], b: readonly number[]) =>
  Math.acos(Math.min(Math.max(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1), 1)) / RAD
