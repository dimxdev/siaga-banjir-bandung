/**
 * Tes paritas: skor Random Forest di browser harus sama dengan scikit-learn.
 * Kasus uji dibuat oleh scripts/ekspor_model_web.py (500 skenario acak + skor asli).
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { Hutan, kelompokkan, susunFitur, type Masukan, type Meta } from '../src/lib/model'
import { statusDari } from '../src/lib/status'

const baca = (p: string) => readFileSync(new URL(p, import.meta.url))
const biner = baca('../public/model/rf.bin')
const hutan = Hutan.dariBuffer(biner.buffer.slice(biner.byteOffset, biner.byteOffset + biner.byteLength))
const meta = JSON.parse(baca('../public/model/meta.json').toString()) as Meta
const kasus = JSON.parse(baca('./paritas.json').toString()) as (Masukan & { prob: number; status: string })[]

describe('Random Forest di browser', () => {
  it('memuat 400 pohon', () => {
    expect(hutan.akar.length).toBe(meta.jumlahPohon)
  })

  it(`skor identik dengan scikit-learn untuk ${kasus.length} skenario`, () => {
    let selisihMaks = 0
    for (const k of kasus) {
      const p = hutan.prob(susunFitur(meta, k))
      selisihMaks = Math.max(selisihMaks, Math.abs(p - k.prob))
      expect(statusDari(p, meta.ambang)).toBe(k.status)
    }
    expect(selisihMaks).toBeLessThan(1e-6)
  })

  it('kontribusi faktor menjumlah tepat ke skor', () => {
    for (const k of kasus.slice(0, 50)) {
      const x = susunFitur(meta, k)
      const { prob, bias, kontribusi } = hutan.jelaskan(x)
      const jumlah = kontribusi.reduce((a, b) => a + b, bias)
      expect(Math.abs(jumlah - prob)).toBeLessThan(1e-9)
      expect(Math.abs(prob - hutan.prob(x))).toBeLessThan(1e-12)
      const kel = kelompokkan(meta, kontribusi)
      expect(Math.abs(kel.reduce((a, b) => a + b.nilai, bias) - prob)).toBeLessThan(1e-9)
    }
  })
})
