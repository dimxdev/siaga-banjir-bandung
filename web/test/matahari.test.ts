/**
 * Posisi matahari dibandingkan dengan kalkulator surya NOAA untuk Alun-Alun Bandung, 22 Desember 2026
 * (hari pameran). Nilai acuan dihitung terpisah dengan rumus lembar kerja NOAA.
 */
import { describe, expect, it } from 'vitest'
import { posisiMatahari, suasanaPada, waktuUji } from '../src/components/scene/matahari'

const wib = (jam: string, tanggal = '2026-12-22') => new Date(`${tanggal}T${jam}:00+07:00`)

const ACUAN: [string, number, number][] = [
  ['06:00', 5.51, 113.0],
  ['09:00', 46.47, 117.0],
  ['12:00', 73.23, 189.6],
  ['16:00', 27.5, 247.1],
  ['17:30', 6.88, 247.1],
  ['19:00', -13.47, 243.8],
]

describe('posisi matahari di Bandung', () => {
  it.each(ACUAN)('%s WIB sesuai NOAA', (jam, tinggi, azimut) => {
    const m = posisiMatahari(wib(jam))
    expect(m.tinggi).toBeCloseTo(tinggi, 0)
    expect(Math.abs(m.azimut - azimut)).toBeLessThan(1)
  })

  it('vektor arah searah dengan tinggi dan azimut', () => {
    const m = posisiMatahari(wib('16:00'))
    const [x, y, z] = m.arah
    expect(Math.hypot(x, y, z)).toBeCloseTo(1, 6)
    expect(Math.asin(y) * (180 / Math.PI)).toBeCloseTo(m.tinggi, 6)
    // sore hari matahari di barat daya: x (timur) negatif, z (selatan) positif
    expect(x).toBeLessThan(0)
    expect(z).toBeGreaterThan(0)
  })
})

describe('suasana langit', () => {
  it('mengikuti waktu di Bandung', () => {
    expect(suasanaPada(wib('09:00')).fase).toBe('pagi')
    expect(suasanaPada(wib('12:00')).fase).toBe('siang')
    expect(suasanaPada(wib('16:00')).fase).toBe('sore')
    expect(suasanaPada(wib('18:05')).fase).toBe('senja')
    expect(suasanaPada(wib('20:00')).fase).toBe('malam')
    expect(suasanaPada(wib('05:20')).fase).toBe('fajar')
  })

  it('cahaya matahari penuh di siang hari dan hilang di malam hari', () => {
    expect(suasanaPada(wib('12:00')).kekuatan).toBe(1)
    expect(suasanaPada(wib('20:00')).kekuatan).toBe(0)
    expect(suasanaPada(wib('12:00')).cakrawala).toMatch(/^#[0-9A-F]{6}$/)
  })

  it('membaca ?jam= sebagai jam Bandung hari ini', () => {
    const sekarang = new Date('2026-12-22T09:15:00Z') // 16.15 WIB
    expect(waktuUji('?jam=07.30', sekarang)?.toISOString()).toBe('2026-12-22T00:30:00.000Z')
    expect(waktuUji('?jam=18:00', sekarang)?.toISOString()).toBe('2026-12-22T11:00:00.000Z')
    expect(waktuUji('?jam=25.00', sekarang)).toBeNull()
    expect(waktuUji('', sekarang)).toBeNull()
    // lewat tengah malam UTC: 22 Des 02.00 WIB masih tanggal 21 di UTC
    expect(waktuUji('?jam=06.00', new Date('2026-12-21T19:00:00Z'))?.toISOString()).toBe('2026-12-21T23:00:00.000Z')
  })
})
