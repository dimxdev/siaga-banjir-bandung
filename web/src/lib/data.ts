import { useCallback, useEffect, useRef, useState } from 'react'
import type { Prediksi } from './types'

type Keadaan =
  | { status: 'memuat' }
  | { status: 'galat'; pesan: string }
  | { status: 'siap'; data: Prediksi }

const SEGARKAN_MS = 15 * 60 * 1000

/** Memuat prediksi.json hasil GitHub Actions; halaman yang terbuka lama ikut segar tiap 15 menit. */
export function usePrediksi() {
  const [k, setK] = useState<Keadaan>({ status: 'memuat' })
  const adaData = useRef(false)

  const muat = useCallback(async () => {
    try {
      const r = await fetch(`${import.meta.env.BASE_URL}data/prediksi.json`, { cache: 'no-cache' })
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      const data = (await r.json()) as Prediksi
      if (!Array.isArray(data.wilayah) || data.wilayah.length === 0) throw new Error('Data kosong')
      adaData.current = true
      setK({ status: 'siap', data })
    } catch (e) {
      // Saat penyegaran gagal, data lama tetap tampil.
      if (!adaData.current) setK({ status: 'galat', pesan: (e as Error).message })
    }
  }, [])

  useEffect(() => {
    muat()
    const t = setInterval(muat, SEGARKAN_MS)
    const saatKembali = () => document.visibilityState === 'visible' && muat()
    document.addEventListener('visibilitychange', saatKembali)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', saatKembali)
    }
  }, [muat])

  return { ...k, ulangi: muat }
}

/** Berapa jam sejak prediksi dibuat; dipakai untuk menandai data yang terlambat diperbarui. */
export const umurJam = (dibuat: string) => (Date.now() - new Date(dibuat).getTime()) / 3.6e6
