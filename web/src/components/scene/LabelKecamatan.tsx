/**
 * Nama kecamatan di atas maket: satu lapisan DOM di atas kanvas yang posisinya dihitung ulang tiap bingkai.
 * Urutan prioritas: kecamatan terpilih, yang sedang disorot, lalu yang terluas. Label yang bertabrakan dengan label
 * sebelumnya, terpotong tepi, atau jatuh di bawah kolom teks disembunyikan, jadi yang tampil selalu terbaca.
 */
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'

export type LabelKec = { indeks: number; nama: string; titik: [number, number, number]; luas: number }

const HALO = '[text-shadow:0_0_3px_#fff,0_0_3px_#fff,0_0_1px_#fff]'
const KELAS = {
  biasa: `whitespace-nowrap text-[11.5px] font-semibold leading-none text-ink-2 ${HALO}`,
  sorot: `whitespace-nowrap text-[12.5px] font-bold leading-none text-ink ${HALO}`,
  terpilih:
    'whitespace-nowrap rounded-full bg-ink px-2.5 py-[5px] text-[12.5px] font-semibold leading-none text-white shadow-[0_2px_10px_rgba(11,31,51,0.2)]',
}

type Unsur = { el: HTMLSpanElement; w: number; h: number; x: number; y: number; tampak: boolean }

export function LabelKecamatan({
  label,
  terpilih,
  sorot,
  batasKiri,
}: {
  label: LabelKec[]
  terpilih: number | null
  sorot: number | null
  /** tepi kanan kolom teks di atas maket (px kanvas); label di kirinya disembunyikan */
  batasKiri: number
}) {
  const { gl, camera, size, invalidate } = useThree()
  const grup = useRef<THREE.Group>(null)
  const lapis = useRef<HTMLDivElement | null>(null)
  const unsur = useRef<Unsur[]>([])
  const v = useMemo(() => new THREE.Vector3(), [])

  useEffect(() => {
    const induk = gl.domElement.parentElement
    if (!induk) return
    const el = document.createElement('div')
    el.setAttribute('aria-hidden', 'true')
    el.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:5'
    induk.appendChild(el)
    lapis.current = el
    return () => {
      el.remove()
      lapis.current = null
      unsur.current = []
    }
  }, [gl, lapis, unsur])

  useEffect(() => {
    const el = lapis.current
    if (!el) return
    el.replaceChildren()
    unsur.current = label.map((l) => {
      const s = document.createElement('span')
      s.textContent = l.nama
      s.className = KELAS.biasa
      s.style.cssText = 'position:absolute;left:0;top:0;opacity:0;transition:opacity .18s'
      el.appendChild(s)
      return { el: s, w: 0, h: 0, x: NaN, y: NaN, tampak: false }
    })
    invalidate()
  }, [label, lapis, unsur, invalidate])

  useEffect(() => {
    unsur.current.forEach((u, i) => {
      const idx = label[i]?.indeks
      const kelas = idx === terpilih ? KELAS.terpilih : idx === sorot ? KELAS.sorot : KELAS.biasa
      if (u.el.className !== kelas) {
        u.el.className = kelas
        u.w = 0
      }
    })
    invalidate()
  }, [label, terpilih, sorot, unsur, invalidate])

  const urutan = useMemo(() => label.map((_, i) => i).sort((a, b) => label[b].luas - label[a].luas), [label])

  useFrame(() => {
    const g = grup.current
    if (!g || unsur.current.length !== label.length) return
    const depan = urutan.filter((i) => label[i].indeks === terpilih || label[i].indeks === sorot)
    const terpakai: [number, number, number, number][] = []
    for (const i of [...depan, ...urutan.filter((i) => !depan.includes(i))]) {
      const u = unsur.current[i]
      if (!u.w) {
        u.w = u.el.offsetWidth
        u.h = u.el.offsetHeight
      }
      v.set(...label[i].titik)
        .applyMatrix4(g.matrixWorld)
        .project(camera)
      const x = Math.round((v.x * 0.5 + 0.5) * size.width - u.w / 2)
      const y = Math.round((-v.y * 0.5 + 0.5) * size.height - u.h / 2)
      let ok = v.z < 1 && x >= batasKiri && x + u.w <= size.width - 4 && y >= 4 && y + u.h <= size.height - 4
      if (ok) {
        const [a, b, c, d] = [x - 4, y - 3, x + u.w + 4, y + u.h + 3]
        ok = terpakai.every(([p, q, r, s]) => c < p || a > r || d < q || b > s)
        if (ok) terpakai.push([a, b, c, d])
      }
      if (x !== u.x || y !== u.y) {
        u.el.style.transform = `translate3d(${x}px,${y}px,0)`
        u.x = x
        u.y = y
      }
      if (ok !== u.tampak) {
        u.el.style.opacity = ok ? '1' : '0'
        u.tampak = ok
      }
    }
  })

  return <group ref={grup} />
}
