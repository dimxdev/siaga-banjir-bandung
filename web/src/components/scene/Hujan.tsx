/**
 * Butiran hujan di atas maket. Kerapatannya mengikuti prakiraan hujan besok tiap kabupaten/kota,
 * dihaluskan beberapa kilometer di perbatasan supaya tidak terlihat seperti kotak-kotak.
 */
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, type MutableRefObject } from 'react'
import * as THREE from 'three'
import { bahanHujan } from './bahan'
import type { Kondisi } from './Kamera'
import type { Medan } from './medan'
import { EXAG } from './peta'

/** Kabur kotak terpisah (dua arah) dengan jari-jari r titik grid. */
function kabur(data: Float32Array, w: number, h: number, r: number) {
  const tmp = new Float32Array(data.length)
  for (let j = 0; j < h; j++) {
    let s = 0
    for (let i = -r; i <= r; i++) s += data[j * w + Math.min(Math.max(i, 0), w - 1)]
    for (let i = 0; i < w; i++) {
      tmp[j * w + i] = s / (2 * r + 1)
      s += data[j * w + Math.min(i + r + 1, w - 1)] - data[j * w + Math.max(i - r, 0)]
    }
  }
  for (let i = 0; i < w; i++) {
    let s = 0
    for (let j = -r; j <= r; j++) s += tmp[Math.min(Math.max(j, 0), h - 1) * w + i]
    for (let j = 0; j < h; j++) {
      data[j * w + i] = s / (2 * r + 1)
      s += tmp[Math.min(j + r + 1, h - 1) * w + i] - tmp[Math.max(j - r, 0) * w + i]
    }
  }
}

export function Hujan({ jabar, hujanPerIndeks, kondisi, ringan }: {
  jabar: Medan
  /** milimeter hujan besok untuk tiap indeks wilayah (1-27) */
  hujanPerIndeks: Float32Array
  kondisi: MutableRefObject<Kondisi>
  ringan: boolean
}) {
  const { size, viewport } = useThree()
  const { w, h, masker, elev } = jabar.grid

  const teksturHujan = useMemo(() => {
    const f = new Float32Array(w * h)
    for (let p = 0; p < w * h; p++) {
      const mm = hujanPerIndeks[masker[p]] ?? 0
      f[p] = Math.pow(Math.min(mm / 55, 1), 0.8)
    }
    kabur(f, w, h, 3)
    kabur(f, w, h, 3)
    const data = new Uint8Array(w * h)
    for (let p = 0; p < w * h; p++) data[p] = Math.round(f[p] * 255)
    const t = new THREE.DataTexture(data, w, h, THREE.RedFormat, THREE.UnsignedByteType)
    t.magFilter = THREE.LinearFilter
    t.minFilter = THREE.LinearFilter
    t.unpackAlignment = 1
    t.needsUpdate = true
    return t
  }, [w, h, masker, hujanPerIndeks])

  const teksturTanah = useMemo(() => {
    const data = new Float32Array(w * h)
    for (let p = 0; p < w * h; p++) data[p] = elev[p] * EXAG
    const t = new THREE.DataTexture(data, w, h, THREE.RedFormat, THREE.FloatType)
    t.magFilter = THREE.NearestFilter
    t.minFilter = THREE.NearestFilter
    t.needsUpdate = true
    return t
  }, [w, h, elev])

  const bahan = useMemo(
    () => bahanHujan(teksturHujan, teksturTanah, [jabar.x0, jabar.z0, jabar.x1, jabar.z1]),
    [teksturHujan, teksturTanah, jabar],
  )
  bahan.side = THREE.DoubleSide

  const geo = useMemo(() => {
    const g = new THREE.InstancedBufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, -0.5, 1, 0, 0.5, 1, 0], 3))
    g.setIndex([0, 1, 2, 2, 1, 3])
    const n = ringan ? 3500 : 9000
    const dasar = new Float32Array(n * 2)
    const acak = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) {
      dasar[i * 2] = Math.random()
      dasar[i * 2 + 1] = Math.random()
      acak[i * 3] = Math.random()
      acak[i * 3 + 1] = Math.random()
      acak[i * 3 + 2] = 0.6 + Math.random() * 0.8
    }
    g.setAttribute('aDasar', new THREE.InstancedBufferAttribute(dasar, 2))
    g.setAttribute('aAcak', new THREE.InstancedBufferAttribute(acak, 3))
    g.instanceCount = n
    return g
  }, [ringan])

  useEffect(() => () => {
    geo.dispose()
  }, [geo])
  useEffect(() => () => {
    bahan.dispose()
    teksturHujan.dispose()
    teksturTanah.dispose()
  }, [bahan, teksturHujan, teksturTanah])

  useFrame((s) => {
    const u = bahan.uniforms
    const luas = Math.min(Math.max(kondisi.current.jarak * 1.35, 90), 1400)
    u.uWaktu.value = s.clock.elapsedTime
    u.uLuas.value = luas
    u.uTinggiJatuh.value = luas * 0.055
    u.uPusat.value.set(kondisi.current.sasaran.x, kondisi.current.sasaran.z)
    u.uLayar.value.set(size.width * viewport.dpr, size.height * viewport.dpr)
    u.uLebar.value = 1.05 * viewport.dpr
  })

  return <mesh geometry={geo} material={bahan} frustumCulled={false} renderOrder={5} />
}
