/**
 * Posisi matahari di Bandung dan suasana langit maket yang mengikutinya. Rumus ringkas Astronomical Almanac
 * (galat di bawah 0,1° untuk tahun 1950–2050), lebih dari cukup untuk arah cahaya maket.
 */

const RAD = Math.PI / 180
/** Alun-Alun Bandung */
export const BANDUNG = { lat: -6.9218, lon: 107.607 }

export type Matahari = {
  /** sudut di atas cakrawala (derajat), negatif setelah terbenam */
  tinggi: number
  /** arah dari utara searah jarum jam (derajat) */
  azimut: number
  /** vektor satuan ke matahari dalam koordinat adegan: x ke timur, y ke atas, z ke selatan */
  arah: [number, number, number]
}

export function posisiMatahari(waktu: Date, lat = BANDUNG.lat, lon = BANDUNG.lon): Matahari {
  const n = waktu.getTime() / 86400000 - 10957.5 // hari sejak J2000.0 (1 Januari 2000, 12.00 UT)
  const L = 280.46 + 0.9856474 * n
  const g = (357.528 + 0.9856003 * n) * RAD
  const bujur = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD
  const miring = (23.439 - 0.0000004 * n) * RAD
  const asensio = Math.atan2(Math.cos(miring) * Math.sin(bujur), Math.cos(bujur))
  const deklinasi = Math.asin(Math.sin(miring) * Math.sin(bujur))
  const sudutJam = (280.46061837 + 360.98564736629 * n + lon) * RAD - asensio
  const phi = lat * RAD
  const timur = -Math.cos(deklinasi) * Math.sin(sudutJam)
  const utara = Math.cos(phi) * Math.sin(deklinasi) - Math.sin(phi) * Math.cos(deklinasi) * Math.cos(sudutJam)
  const atas = Math.sin(phi) * Math.sin(deklinasi) + Math.cos(phi) * Math.cos(deklinasi) * Math.cos(sudutJam)
  return {
    tinggi: Math.asin(atas) / RAD,
    azimut: (Math.atan2(timur, utara) / RAD + 360) % 360,
    arah: [timur, atas, -utara],
  }
}

// ----------------------------------------------------------------------------- suasana
export type Fase = 'fajar' | 'pagi' | 'siang' | 'sore' | 'senja' | 'malam'

export type Suasana = {
  waktu: Date
  /** waktu dipilih lewat parameter ?jam= (simulasi), bukan jam sekarang */
  uji: boolean
  matahari: Matahari
  fase: Fase
  /** bobot cahaya matahari sungguhan: 0 malam (hanya cahaya peta), 1 siang */
  kekuatan: number
  /** warna latar bagian atas (cakrawala jauh), juga warna kabut */
  cakrawala: string
  /** warna latar bagian bawah */
  bawah: string
  /** pengali warna dasar medan; warna status tidak ikut diubah */
  rona: [number, number, number]
  /** kekuatan bayang lereng; lebih datar saat malam */
  kontras: number
}

type Kunci = { tinggi: number; cakrawala: string; bawah: string; rona: [number, number, number]; kontras: number }

// Langit cerah biru muda di siang hari, rona merah muda keemasan dekat cakrawala saat matahari rendah,
// dan biru keabu-abuan yang tetap terang di malam hari (tema situs tetap terang).
const KUNCI: Kunci[] = [
  { tinggi: -14, cakrawala: '#D7E0EA', bawah: '#E2E9F0', rona: [0.93, 0.955, 0.99], kontras: 0.7 },
  { tinggi: -5, cakrawala: '#E2DFEB', bawah: '#E3EAF0', rona: [0.955, 0.965, 0.99], kontras: 0.8 },
  { tinggi: 1, cakrawala: '#F4E0DD', bawah: '#E5EDF1', rona: [1, 0.99, 0.985], kontras: 0.95 },
  { tinggi: 10, cakrawala: '#F4E9E4', bawah: '#E6EFF2', rona: [1, 1, 1], kontras: 1 },
  { tinggi: 28, cakrawala: '#EAF0F0', bawah: '#E6F0F2', rona: [1, 1, 1], kontras: 1 },
  { tinggi: 55, cakrawala: '#E3EEF2', bawah: '#E7F0F3', rona: [1, 1, 1], kontras: 1 },
]

const keRgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
const keHex = (rgb: number[]) => '#' + rgb.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('').toUpperCase()
const campurHex = (a: string, b: string, t: number) => {
  const p = keRgb(a)
  const q = keRgb(b)
  return keHex(p.map((v, i) => v + (q[i] - v) * t))
}
const halus = (a: number, b: number, x: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1)
  return t * t * (3 - 2 * t)
}

/** Jam di Bandung (WIB, UTC+7) dalam jam desimal. */
const jamDesimalWIB = (waktu: Date) => (((waktu.getTime() / 3600000 + 7) % 24) + 24) % 24

export function suasanaPada(waktu: Date, uji = false): Suasana {
  const m = posisiMatahari(waktu)
  const t = m.tinggi
  let i = 0
  while (i < KUNCI.length - 2 && t > KUNCI[i + 1].tinggi) i++
  const a = KUNCI[i]
  const b = KUNCI[i + 1]
  const f = Math.min(Math.max((t - a.tinggi) / (b.tinggi - a.tinggi), 0), 1)
  const pagiHari = m.azimut < 180
  const jam = jamDesimalWIB(waktu)
  const fase: Fase =
    t < -6 ? 'malam' : t < 3 ? (pagiHari ? 'fajar' : 'senja') : jam < 10 ? 'pagi' : jam < 15 ? 'siang' : 'sore'
  return {
    waktu,
    uji,
    matahari: m,
    fase,
    kekuatan: halus(-1.5, 7, t),
    cakrawala: campurHex(a.cakrawala, b.cakrawala, f),
    bawah: campurHex(a.bawah, b.bawah, f),
    rona: [0, 1, 2].map((k) => a.rona[k] + (b.rona[k] - a.rona[k]) * f) as [number, number, number],
    kontras: a.kontras + (b.kontras - a.kontras) * f,
  }
}

/**
 * Waktu simulasi dari parameter alamat ?jam=07.30 (hari ini di Bandung pada jam itu), untuk memperlihatkan
 * suasana pagi atau senja kapan saja, misalnya saat pameran.
 */
export function waktuUji(cari = typeof location === 'undefined' ? '' : location.search, sekarang = new Date()): Date | null {
  const cocok = /^(\d{1,2})[.:](\d{2})$/.exec(new URLSearchParams(cari).get('jam') ?? '')
  if (!cocok) return null
  const jam = Number(cocok[1])
  const menit = Number(cocok[2])
  if (jam > 23 || menit > 59) return null
  const wib = new Date(sekarang.getTime() + 7 * 3600000)
  return new Date(Date.UTC(wib.getUTCFullYear(), wib.getUTCMonth(), wib.getUTCDate(), jam - 7, menit))
}
