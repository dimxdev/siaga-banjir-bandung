export type Status = 'Aman' | 'Waspada' | 'Siaga'

export type MasukanCuaca = {
  precipitation_sum: number
  precipitation_hours: number
  temperature_2m_mean: number
  relative_humidity_2m_mean: number
  soil_moisture_0_to_7cm_mean: number
  hujan_3hari: number
  hujan_7hari: number
  hujan_14hari: number
  hari_hujan_beruntun: number
  hujan_kemarin: number
  perubahan_tanah_3hari: number
  bulan: number
}

export type Wilayah = {
  nama: string
  slug: string
  lat: number
  lon: number
  bandungRaya: boolean
  prob: number
  status: Status
  probLaporan: number
  statusLaporan: Status
  riwayat: number
  /** Geseran skor per kelompok faktor (metode Saabas), urut dari yang paling berpengaruh. */
  faktor?: [string, number][]
  faktorLaporan?: [string, number][]
  masukan: MasukanCuaca
  hujan: [string, number | null][]
}

export type Ambang = { waspada: number; siaga: number }

export type Prediksi = {
  dibuat: string
  hariIni: string
  besok: string
  ambang: Ambang
  statusInfo: Record<Status, { judul: string; saran: string }>
  wilayah: Wilayah[]
}

/** Wilayah setelah memperhitungkan laporan banjir hari ini yang ditandai pengguna. */
export type WilayahAktif = Wilayah & { skor: number; tingkat: Status; adaLaporan: boolean }
