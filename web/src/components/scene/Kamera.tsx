/**
 * Pengendali kamera: intro turun dari atas Jawa Barat, lalu terbang ke wilayah yang dipilih.
 * Kamera dikendalikan lewat koordinat bola (sasaran, jarak, sudut dari vertikal, arah) supaya geraknya
 * bisa dibuat melengkung: naik sedikit saat berpindah jauh, lalu turun lagi di wilayah tujuan.
 */
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useRef, type MutableRefObject } from 'react'
import * as THREE from 'three'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'

export type Pandang = { sasaran: THREE.Vector3; jarak: number; phi: number; theta: number }
export type Ruang = { kiri: number; kanan: number; atas: number; bawah: number }
/** Keadaan kamera terkini untuk komponen lain (hujan, sungai, kabut) tanpa memicu render React. */
export type Kondisi = { jarak: number; sasaran: THREE.Vector3; sibuk: boolean }

const halus = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
const halusSinus = (t: number) => -(Math.cos(Math.PI * t) - 1) / 2
const jepit = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b)

/** Menggeser titik tengah gambar ke tengah ruang kosong, misalnya di kanan kolom teks. */
export function aturGeser(cam: THREE.PerspectiveCamera, lebar: number, tinggi: number, r: Ruang) {
  cam.aspect = lebar / Math.max(tinggi, 1)
  cam.setViewOffset(lebar, tinggi, -(r.kiri - r.kanan) / 2, -(r.atas - r.bawah) / 2, lebar, tinggi)
}

/** Jarak terkecil yang membuat seluruh kotak masuk ke ruang kosong, dicari dengan pembagian dua. */
export function jarakPas(kotak: THREE.Box3, sasaran: THREE.Vector3, phi: number, theta: number, lebar: number, tinggi: number, r: Ruang) {
  const cam = new THREE.PerspectiveCamera(30, 1, 1, 8000)
  aturGeser(cam, lebar, tinggi, r)
  const tepi = 14
  const x0 = -1 + (2 * (r.kiri + tepi)) / lebar
  const x1 = 1 - (2 * (r.kanan + tepi)) / lebar
  const y0 = -1 + (2 * (r.bawah + tepi)) / tinggi
  const y1 = 1 - (2 * (r.atas + tepi)) / tinggi
  const sudut: THREE.Vector3[] = []
  for (const x of [kotak.min.x, kotak.max.x]) for (const y of [kotak.min.y, kotak.max.y]) for (const z of [kotak.min.z, kotak.max.z]) sudut.push(new THREE.Vector3(x, y, z))
  const v = new THREE.Vector3()
  const muat = (d: number) => {
    cam.position.setFromSphericalCoords(d, phi, theta).add(sasaran)
    cam.lookAt(sasaran)
    cam.updateMatrixWorld()
    return sudut.every((p) => {
      v.copy(p).project(cam)
      return v.z > -1 && v.z < 1 && v.x > x0 && v.x < x1 && v.y > y0 && v.y < y1
    })
  }
  let lo = 8
  let hi = 5000
  if (!muat(hi)) return hi
  for (let i = 0; i < 30; i++) {
    const t = (lo + hi) / 2
    if (muat(t)) hi = t
    else lo = t
  }
  return hi
}

function pandangKini(cam: THREE.Camera, sasaran: THREE.Vector3): Pandang {
  const s = new THREE.Spherical().setFromVector3(cam.position.clone().sub(sasaran))
  return { sasaran: sasaran.clone(), jarak: s.radius, phi: s.phi, theta: s.theta }
}

type Gerak = { dari: Pandang; ke: Pandang; mulai: number; durasi: number; intro: boolean; lengkung: number; tunduk: number }

export function Kamera({ tujuan, kunci, awal, kurangiGerak, interaktif, kondisi, ruang, onArah, onIntroSelesai }: {
  tujuan: Pandang
  /** berubah setiap kali kamera harus terbang ke tujuan baru */
  kunci: string
  awal: Pandang | null
  kurangiGerak: boolean
  interaktif: boolean
  kondisi: MutableRefObject<Kondisi>
  ruang: Ruang
  onArah?: (theta: number) => void
  onIntroSelesai?: () => void
}) {
  const { camera, size, invalidate } = useThree()
  const kontrol = useThree((s) => s.controls) as OrbitControlsImpl | null
  const gerak = useRef<Gerak | null>(null)
  const kunciLama = useRef<string | null>(null)
  const sasaranKini = useRef(new THREE.Vector3())
  const lapor = useRef({ onArah, onIntroSelesai })
  lapor.current = { onArah, onIntroSelesai }
  const cam = camera as THREE.PerspectiveCamera

  const pasang = (p: Pandang) => {
    cam.position.setFromSphericalCoords(p.jarak, p.phi, p.theta).add(p.sasaran)
    cam.lookAt(p.sasaran)
    sasaranKini.current.copy(p.sasaran)
    kondisi.current.jarak = p.jarak
    kondisi.current.sasaran.copy(p.sasaran)
    if (kontrol) kontrol.target.copy(p.sasaran)
    lapor.current.onArah?.(p.theta)
  }

  useLayoutEffect(() => {
    aturGeser(cam, size.width, size.height, ruang)
    invalidate()
  }, [cam, size.width, size.height, ruang, invalidate])

  useEffect(() => {
    if (!kontrol) return
    // Kontrol orbit bisa terpasang sesudah kamera; samakan dulu titik pusat putarnya.
    kontrol.target.copy(sasaranKini.current)
    if (!gerak.current) kontrol.update()
    kontrol.enabled = interaktif && !gerak.current
  }, [kontrol, interaktif])

  useEffect(() => {
    const pertama = kunciLama.current === null
    const ganti = kunciLama.current !== kunci
    kunciLama.current = kunci
    if (pertama) {
      if (awal && !kurangiGerak) {
        pasang(awal)
        gerak.current = { dari: awal, ke: tujuan, mulai: -1, durasi: 3.6, intro: true, lengkung: 0, tunduk: 0 }
        kondisi.current.sibuk = true
        if (kontrol) kontrol.enabled = false
      } else {
        pasang(tujuan)
        lapor.current.onIntroSelesai?.()
      }
      invalidate()
      return
    }
    if (!ganti) {
      // Ukuran layar berubah: pertahankan arah pandang, sesuaikan sasaran dan jaraknya saja.
      if (!gerak.current) {
        const kini = pandangKini(cam, sasaranKini.current)
        pasang({ ...tujuan, phi: kini.phi, theta: kini.theta })
        kontrol?.update()
      } else {
        gerak.current.ke = tujuan
      }
      invalidate()
      return
    }
    const dari = pandangKini(cam, sasaranKini.current)
    if (kurangiGerak) {
      pasang(tujuan)
      kontrol?.update()
      invalidate()
      return
    }
    const jauh = Math.hypot(tujuan.sasaran.x - dari.sasaran.x, tujuan.sasaran.z - dari.sasaran.z)
    const ubahJarak = Math.abs(Math.log(tujuan.jarak / dari.jarak))
    gerak.current = {
      dari,
      ke: tujuan,
      mulai: -1,
      durasi: jepit(0.95 + jauh / 150 + ubahJarak * 0.4, 1.0, 2.6),
      intro: false,
      lengkung: Math.min(jauh * 0.45, 220),
      tunduk: 0.16 * Math.min(1, jauh / 90),
    }
    kondisi.current.sibuk = true
    if (kontrol) kontrol.enabled = false
    invalidate()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kunci, tujuan])

  useFrame((s) => {
    const g = gerak.current
    if (!g) return
    if (g.mulai < 0) g.mulai = s.clock.elapsedTime + (g.intro ? 0.45 : 0)
    const t = jepit((s.clock.elapsedTime - g.mulai) / g.durasi, 0, 1)
    const { dari, ke } = g
    const e = halus(t)
    let dTheta = ke.theta - dari.theta
    dTheta = Math.atan2(Math.sin(dTheta), Math.cos(dTheta))
    const sasaran = new THREE.Vector3().lerpVectors(dari.sasaran, ke.sasaran, e)
    let jarak = Math.exp(Math.log(dari.jarak) + (Math.log(ke.jarak) - Math.log(dari.jarak)) * e)
    let phi: number
    if (g.intro) {
      // Turun dulu sambil tetap memandang dari atas, baru kemudian kamera menunduk ke sudut maket.
      phi = dari.phi + (ke.phi - dari.phi) * halusSinus(jepit((t - 0.22) / 0.78, 0, 1))
    } else {
      jarak += g.lengkung * Math.sin(Math.PI * t)
      phi = dari.phi + (ke.phi - dari.phi) * e - g.tunduk * Math.sin(Math.PI * t)
    }
    pasang({ sasaran, jarak, phi, theta: dari.theta + dTheta * e })
    if (t < 1) {
      invalidate()
      return
    }
    gerak.current = null
    kondisi.current.sibuk = false
    if (kontrol) {
      kontrol.update()
      kontrol.enabled = interaktif
    }
    if (g.intro) lapor.current.onIntroSelesai?.()
  })
  return null
}
