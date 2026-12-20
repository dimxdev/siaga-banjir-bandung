import { useEffect, type RefObject } from 'react'
import { useThree } from '@react-three/fiber'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'

/**
 * OrbitControls memasang touch-action: none setiap kali tersambung, dan sambungannya pindah dari canvas ke wadahnya
 * begitu sumber event siap. Di layar sentuh itu membuat halaman tidak bisa digulir dari atas maket, jadi dikembalikan
 * ke pan-y sesudah setiap sambungan: gerak tegak untuk browser, gerak mendatar untuk memutar maket.
 */
export function useGeserSentuh(kontrol: RefObject<OrbitControlsImpl | null>, sentuh: boolean) {
  const sambungan = useThree((s) => s.events.connected)
  useEffect(() => {
    const el = kontrol.current?.domElement
    if (el) el.style.touchAction = sentuh ? 'pan-y' : 'none'
  }, [kontrol, sentuh, sambungan])
}
