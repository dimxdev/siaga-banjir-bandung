const dua = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export const skor = (p: number) => dua.format(p)

export const angka = (x: number, digit = 0) =>
  new Intl.NumberFormat('id-ID', { minimumFractionDigits: digit, maximumFractionDigits: digit }).format(x)

export const persen = (x: number, digit = 1) =>
  new Intl.NumberFormat('id-ID', { style: 'percent', minimumFractionDigits: digit, maximumFractionDigits: digit }).format(x)

/** "2026-12-21" sebagai tanggal lokal, tanpa geser zona waktu. */
export function keTanggal(iso: string) {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export const tanggalPanjang = (iso: string) =>
  new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(keTanggal(iso))

export const tanggalPendek = (iso: string) =>
  new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short' }).format(keTanggal(iso))

export const jamWIB = (waktu: string) =>
  new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }).format(new Date(waktu))

export const namaPendek = (nama: string) => nama.replace('Kabupaten ', 'Kab. ')

export const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September',
  'Oktober', 'November', 'Desember']
