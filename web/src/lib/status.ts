import type { Ambang, Status } from './types'

export const WARNA: Record<Status, { isi: string; tinta: string; lembut: string; rgb: [number, number, number] }> = {
  Aman: { isi: '#12B76A', tinta: '#027A48', lembut: '#E7F8EF', rgb: [18, 183, 106] },
  Waspada: { isi: '#F79009', tinta: '#B54708', lembut: '#FFF4E5', rgb: [247, 144, 9] },
  Siaga: { isi: '#F04438', tinta: '#B42318', lembut: '#FEECEB', rgb: [240, 68, 56] },
}

/** Arah geseran skor oleh satu faktor (dipakai simulator dan kartu status). */
export const NAIK = '#D9480F'
export const TURUN = '#1D7FB8'

export const statusDari = (p: number, ambang: Ambang): Status =>
  p >= ambang.siaga ? 'Siaga' : p >= ambang.waspada ? 'Waspada' : 'Aman'
