import { useEffect, useRef, useState } from 'react'

/** true setelah elemen pertama kali mendekati layar. */
export function useTerlihat<T extends Element>(rootMargin = '0px') {
  const ref = useRef<T>(null)
  const [terlihat, setTerlihat] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || terlihat) return
    if (!('IntersectionObserver' in window)) {
      setTerlihat(true)
      return
    }
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) {
        setTerlihat(true)
        io.disconnect()
      }
    }, { rootMargin })
    io.observe(el)
    return () => io.disconnect()
  }, [rootMargin, terlihat])
  return [ref, terlihat] as const
}

export function useMedia(query: string) {
  const [cocok, setCocok] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const ubah = () => setCocok(mq.matches)
    ubah()
    mq.addEventListener('change', ubah)
    return () => mq.removeEventListener('change', ubah)
  }, [query])
  return cocok
}

export const useGerakDikurangi = () => useMedia('(prefers-reduced-motion: reduce)')

/** Lebar elemen dalam piksel, diperbarui saat ukurannya berubah. */
export function useLebar<T extends Element>(awal = 640) {
  const ref = useRef<T>(null)
  const [lebar, setLebar] = useState(awal)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setLebar(Math.round(e.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, lebar] as const
}

/** true selama elemen berada di layar (berubah lagi saat digulir keluar). */
export function useDiLayar<T extends Element>(rootMargin = '0px') {
  const ref = useRef<T>(null)
  const [diLayar, setDiLayar] = useState(true)
  useEffect(() => {
    const el = ref.current
    if (!el || !('IntersectionObserver' in window)) return
    const io = new IntersectionObserver(([e]) => setDiLayar(e.isIntersecting), { rootMargin })
    io.observe(el)
    return () => io.disconnect()
  }, [rootMargin])
  return [ref, diLayar] as const
}
