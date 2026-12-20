/**
 * Bayangan gunung: tembok buatan harus membuat bayangan di sisi yang membelakangi matahari, sepanjang
 * tinggi / tan(sudut matahari), dan perhitungan pada data relief asli harus cukup cepat untuk dibagi per bingkai.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { gabungSampler, hitungBayangan, pengambilTinggi, type Lembar } from '../src/components/scene/bayangan'
import type { Grid, ReliefInfo } from '../src/components/scene/peta'

const RAD = Math.PI / 180
const jalankan = (g: Generator) => {
  for (const _ of g) void _
}

describe('bayangan tembok buatan', () => {
  // Grid 101 x 21 titik berjarak 1 km, datar, dengan tembok setinggi 1 km di kolom 49-51.
  const w = 101
  const h = 21
  const elev = new Uint16Array(w * h)
  for (let j = 0; j < h; j++) for (let i = 49; i <= 51; i++) elev[j * w + i] = 1000
  const grid: Grid = { w, h, bbox: [0, 0, 0, 0], elev, masker: new Uint8Array(w * h) }
  const bidang = { x0: 0, z0: 0, x1: 100, z1: 20 }
  const lembar: Lembar = { ...bidang, lebar: w, tinggi: h, w, h }
  const ambil = pengambilTinggi(grid, bidang, 1 / 1000)

  it('sisi timur gelap saat matahari rendah di barat, sisi barat tetap terang', () => {
    const tinggi = 10 * RAD // bayangan sepanjang 1 / tan(10°) = 5,7 km dari kolom 51
    const arah = [-Math.cos(tinggi), Math.sin(tinggi), 0] as const
    const keluar = new Uint8Array(w * h)
    jalankan(hitungBayangan(keluar, lembar, ambil, arah, { puncak: 1, sel: 1, penumbra: 1 }))
    const baris = Array.from(keluar.subarray(10 * w, 11 * w))
    expect(baris[46]).toBe(255) // barat tembok
    expect(baris[52]).toBe(0) // dalam bayangan
    expect(baris[54]).toBe(0)
    expect(baris[58]).toBe(255) // lewat ujung bayangan
    expect(baris[70]).toBe(255)
  })

  it('tepi bayangan bergradasi, tidak langsung hitam-putih', () => {
    // Matahari 9,5° membuat ujung bayangan jatuh sekitar 6 km di timur tembok, dengan peralihan ±2,5°.
    const tinggi = 9.5 * RAD
    const arah = [-Math.cos(tinggi), Math.sin(tinggi), 0] as const
    const keluar = new Uint8Array(w * h)
    jalankan(hitungBayangan(keluar, lembar, ambil, arah, { puncak: 1, sel: 1, penumbra: 2.5 }))
    const baris = Array.from(keluar.subarray(10 * w, 11 * w))
    const tengah = baris.slice(52, 64).filter((v) => v > 0 && v < 255)
    expect(tengah.length).toBeGreaterThan(1)
  })

  it('matahari tepat di atas kepala: tidak ada bayangan', () => {
    const keluar = new Uint8Array(w * h)
    jalankan(hitungBayangan(keluar, lembar, ambil, [0, 1, 0], { puncak: 1, sel: 1 }))
    expect(keluar.every((v) => v === 255)).toBe(true)
  })
})

describe('bayangan relief Bandung asli', () => {
  const baca = (p: string) => readFileSync(new URL(p, import.meta.url))
  const info = JSON.parse(baca('../public/peta/relief.json').toString()) as ReliefInfo
  const e = baca('../public/peta/relief.bin')
  const j = baca('../public/peta/jabar.bin')
  const maket: Grid = { w: info.w, h: info.h, bbox: info.bbox, elev: new Uint16Array(e.buffer.slice(e.byteOffset, e.byteOffset + e.byteLength)), masker: new Uint8Array(0) }
  const n = info.jabar.w * info.jabar.h
  const jabar: Grid = { ...info.jabar, elev: new Uint16Array(j.buffer.slice(j.byteOffset, j.byteOffset + n * 2)), masker: new Uint8Array(0) }
  const lonC = (info.bbox[0] + info.bbox[2]) / 2
  const latC = (info.bbox[1] + info.bbox[3]) / 2
  const bidang = (g: Grid) => ({
    x0: (g.bbox[0] - lonC) * info.kmLon,
    x1: (g.bbox[2] - lonC) * info.kmLon,
    z0: (latC - g.bbox[1]) * info.kmLat,
    z1: (latC - g.bbox[3]) * info.kmLat,
  })
  const EXAG = 3.2 / 1000
  const ambil = gabungSampler(pengambilTinggi(maket, bidang(maket), EXAG), pengambilTinggi(jabar, bidang(jabar), EXAG))
  const puncak = info.jabar.elev.max * EXAG

  it('sore hari (matahari 14° di barat daya) selesai cepat dan sebagian medan tertutup bayangan', () => {
    const tinggi = 14 * RAD
    const az = 247.5 * RAD
    const arah = [Math.sin(az) * Math.cos(tinggi), Math.sin(tinggi), -Math.cos(az) * Math.cos(tinggi)] as const
    const keluar = new Uint8Array(maket.w * maket.h)
    const mulai = performance.now()
    jalankan(hitungBayangan(keluar, { ...bidang(maket), lebar: maket.w, tinggi: maket.h, w: maket.w, h: maket.h }, ambil, arah, { puncak, sel: 0.3 }))
    const ms = performance.now() - mulai
    const gelap = keluar.filter((v) => v < 128).length / keluar.length
    expect(gelap).toBeGreaterThan(0.03)
    expect(gelap).toBeLessThan(0.6)
    expect(ms).toBeLessThan(2000)
    console.log(`maket ${maket.w}x${maket.h}: ${ms.toFixed(0)} ms, ${(gelap * 100).toFixed(1)}% gelap`)
  })
})
