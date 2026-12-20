/**
 * Diorama 3D Cekungan Bandung dari data elevasi asli (SRTM lewat AWS Terrain Tiles).
 * Warna tiap wilayah mengikuti status risiko besok; Sungai Citarum dan anak sungainya dari OpenStreetMap.
 */
import { ContactShadows, Html, Line, OrbitControls } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import { namaPendek, skor } from '../../lib/format'
import { WARNA } from '../../lib/status'
import type { WilayahAktif } from '../../lib/types'
import { TINGGI_DILEBIHKAN } from './konstanta'

type LonLat = [number, number]
export type ReliefInfo = {
  w: number
  h: number
  bbox: [number, number, number, number]
  kmLon: number
  kmLat: number
  elev: { min: number; max: number }
  wilayah: string[]
  label: Record<string, LonLat>
  batas: Record<string, LonLat[][]>
  sungai: { nama: string; utama: boolean; titik: LonLat[] }[]
  waduk: { nama: string; cincin: LonLat[] }[]
}
type Relief = { info: ReliefInfo; elev: Uint16Array; masker: Uint8Array }

const EXAG = TINGGI_DILEBIHKAN / 1000
const ALAS = -1.4
// Tinggi tiang label dan sisi labelnya. Cimahi tepat di barat Kota Bandung, jadi labelnya dibuat menjauh.
const TIANG: Record<string, { tinggi: number; sisi: 'tengah' | 'kiri' | 'kanan' }> = {
  'Kota Bandung': { tinggi: 7, sisi: 'kanan' },
  'Kota Cimahi': { tinggi: 7, sisi: 'kiri' },
  'Kabupaten Bandung': { tinggi: 6.5, sisi: 'tengah' },
  'Kabupaten Bandung Barat': { tinggi: 6.5, sisi: 'tengah' },
}
const NAMA_RINGKAS: Record<string, string> = {
  'Kabupaten Bandung Barat': 'Bandung Barat', 'Kabupaten Bandung': 'Kab. Bandung', 'Kota Bandung': 'Kota Bandung', 'Kota Cimahi': 'Cimahi',
}
const GESER_LABEL = {
  tengah: 'translate(-50%, calc(-100% - 2px))',
  kiri: 'translate(calc(-100% - 6px), -50%)',
  kanan: 'translate(6px, -50%)',
}

/** Sudut kamera dari vertikal: makin tinggi kanvasnya, makin tegak kamera agar maket mengisi ruang. */
const sudutKamera = (aspek: number) => Math.min(Math.max(0.62 + 0.25 * aspek, 0.8), 1.0)

/** Jarak kamera terkecil yang membuat seluruh balok maket masuk bingkai, dicari dengan pembagian dua. */
function jarakPas(lebar: number, dalam: number, tinggi: number, aspek: number, phi: number) {
  const cam = new THREE.PerspectiveCamera(30, aspek, 1, 4000)
  const sudut: THREE.Vector3[] = []
  for (const sx of [-0.5, 0.5]) for (const sz of [-0.5, 0.5]) for (const y of [ALAS, tinggi]) sudut.push(new THREE.Vector3(sx * lebar, y, sz * dalam))
  const v = new THREE.Vector3()
  const muat = (d: number) => {
    cam.position.setFromSphericalCoords(d, phi, 0).add(SASARAN)
    cam.lookAt(SASARAN)
    cam.updateMatrixWorld()
    return sudut.every((p) => {
      v.copy(p).project(cam)
      return Math.abs(v.x) < 0.95 && v.y < 0.8 && v.y > -0.84
    })
  }
  let lo = 30
  let hi = 900
  for (let i = 0; i < 28; i++) {
    const t = (lo + hi) / 2
    if (muat(t)) hi = t
    else lo = t
  }
  return hi
}

let muatan: Promise<Relief> | null = null
export function muatRelief(): Promise<Relief> {
  const base = import.meta.env.BASE_URL
  const ambil = (p: string) => fetch(`${base}peta/${p}`).then((r) => {
    if (!r.ok) throw new Error(`${p} gagal dimuat`)
    return r
  })
  muatan ??= Promise.all([
    ambil('relief.json').then((r) => r.json() as Promise<ReliefInfo>),
    ambil('relief.bin').then((r) => r.arrayBuffer()),
    ambil('wilayah.bin').then((r) => r.arrayBuffer()),
  ]).then(([info, e, m]) => ({ info, elev: new Uint16Array(e), masker: new Uint8Array(m) }))
  muatan.catch(() => {
    muatan = null
  })
  return muatan
}

// ----------------------------------------------------------------------------- geometri
function bangunMedan(r: Relief, langkah: number) {
  const { w, h, bbox, kmLon, kmLat } = r.info
  const lebar = (bbox[2] - bbox[0]) * kmLon
  const dalam = (bbox[1] - bbox[3]) * kmLat
  const kol = Math.floor((w - 1) / langkah) + 1
  const bar = Math.floor((h - 1) / langkah) + 1
  const pos = new Float32Array(kol * bar * 3)
  const uv = new Float32Array(kol * bar * 2)
  const tinggi = new Float32Array(kol * bar)
  for (let j = 0; j < bar; j++) {
    for (let i = 0; i < kol; i++) {
      const gi = Math.min(i * langkah, w - 1)
      const gj = Math.min(j * langkah, h - 1)
      const v = j * kol + i
      const y = r.elev[gj * w + gi] * EXAG
      tinggi[v] = y
      pos.set([(gi / (w - 1) - 0.5) * lebar, y, (gj / (h - 1) - 0.5) * dalam], v * 3)
      uv.set([(gi + 0.5) / w, (gj + 0.5) / h], v * 2)
    }
  }
  const idx = new Uint32Array((kol - 1) * (bar - 1) * 6)
  let k = 0
  for (let j = 0; j < bar - 1; j++) {
    for (let i = 0; i < kol - 1; i++) {
      const a = j * kol + i
      const b = a + 1
      const c = a + kol
      const d = c + 1
      idx.set([a, c, b, b, c, d], k)
      k += 6
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  geo.setIndex(new THREE.BufferAttribute(idx, 1))
  geo.computeVertexNormals()

  // Dinding samping: membuat medan terlihat seperti maket yang dipotong dari bumi.
  const tepi: number[] = []
  for (let i = 0; i < kol; i++) tepi.push(i)
  for (let j = 1; j < bar; j++) tepi.push(j * kol + kol - 1)
  for (let i = kol - 2; i >= 0; i--) tepi.push((bar - 1) * kol + i)
  for (let j = bar - 2; j > 0; j--) tepi.push(j * kol)
  tepi.push(0)
  const dPos: number[] = []
  const dWarna: number[] = []
  const atas = new THREE.Color('#E2EEF0')
  const bawah = new THREE.Color('#A9CBD0')
  for (let s = 0; s < tepi.length - 1; s++) {
    const p = tepi[s]
    const q = tepi[s + 1]
    const [px, py, pz] = [pos[p * 3], pos[p * 3 + 1], pos[p * 3 + 2]]
    const [qx, qy, qz] = [pos[q * 3], pos[q * 3 + 1], pos[q * 3 + 2]]
    const nx = qz - pz
    const nz = -(qx - px)
    const sisi = 0.78 + 0.22 * Math.max(0, (nz * 0.8 - nx * 0.35) / (Math.hypot(nx, nz) || 1))
    const ca = atas.clone().multiplyScalar(sisi)
    const cb = bawah.clone().multiplyScalar(sisi)
    dPos.push(px, py, pz, qx, qy, qz, qx, ALAS, qz, px, py, pz, qx, ALAS, qz, px, ALAS, pz)
    for (const c of [ca, ca, cb, ca, cb, cb]) dWarna.push(c.r, c.g, c.b)
  }
  const dinding = new THREE.BufferGeometry()
  dinding.setAttribute('position', new THREE.Float32BufferAttribute(dPos, 3))
  dinding.setAttribute('color', new THREE.Float32BufferAttribute(dWarna, 3))

  const keXZ = (lon: number, lat: number): [number, number] => [
    ((lon - bbox[0]) / (bbox[2] - bbox[0]) - 0.5) * lebar,
    ((bbox[1] - lat) / (bbox[1] - bbox[3]) - 0.5) * dalam,
  ]
  const tinggiDi = (lon: number, lat: number) => {
    const fx = Math.min(Math.max(((lon - bbox[0]) / (bbox[2] - bbox[0]) * (w - 1)) / langkah, 0), kol - 1.001)
    const fy = Math.min(Math.max(((bbox[1] - lat) / (bbox[1] - bbox[3]) * (h - 1)) / langkah, 0), bar - 1.001)
    const i = Math.floor(fx)
    const j = Math.floor(fy)
    const tx = fx - i
    const ty = fy - j
    const a = tinggi[j * kol + i]
    const b = tinggi[j * kol + i + 1]
    const c = tinggi[(j + 1) * kol + i]
    const d = tinggi[(j + 1) * kol + i + 1]
    const bilinear = a * (1 - tx) * (1 - ty) + b * tx * (1 - ty) + c * (1 - tx) * ty + d * tx * ty
    // Sedikit dinaikkan ke arah titik tertinggi sel supaya garis tidak tenggelam di bawah segitiga medan.
    return bilinear * 0.85 + Math.max(a, b, c, d) * 0.15
  }
  const ke3D = (lon: number, lat: number, naik = 0.1): [number, number, number] => {
    const [x, z] = keXZ(lon, lat)
    return [x, tinggiDi(lon, lat) + naik, z]
  }
  return { geo, dinding, lebar, dalam, ke3D, tinggiDi }
}

const vertexShader = /* glsl */ `
  varying vec3 vN;
  varying vec2 vUv;
  varying float vY;
  void main() {
    vUv = uv;
    vY = position.y;
    vN = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`
const fragmentShader = /* glsl */ `
  uniform sampler2D uTint;
  uniform vec3 uCahaya;
  uniform float uKontur;
  varying vec3 vN;
  varying vec2 vUv;
  varying float vY;
  void main() {
    vec3 n = normalize(vN);
    float dif = max(dot(n, uCahaya), 0.0);
    float langit = 0.5 + 0.5 * n.y;
    vec3 dasar = mix(vec3(0.918, 0.953, 0.953), vec3(0.988, 0.992, 0.992), smoothstep(0.8, 7.5, vY));
    vec4 tint = texture2D(uTint, vUv);
    vec3 warna = mix(dasar, tint.rgb, tint.a);
    warna *= 0.5 + 0.47 * dif + 0.15 * langit;
    float h = vY / uKontur;
    float fw = fwidth(h);
    // Kontur 100 m memudar di lereng curam supaya tidak berkedip; kontur 500 m tetap terlihat.
    float garis = (1.0 - smoothstep(0.0, fw * 1.25, abs(fract(h - 0.5) - 0.5))) * (1.0 - smoothstep(0.22, 0.45, fw));
    float h5 = h / 5.0;
    float fw5 = fwidth(h5);
    float utama = 1.0 - smoothstep(0.0, fw5 * 1.5, abs(fract(h5 - 0.5) - 0.5));
    warna = mix(warna, warna * 0.8, max(garis * 0.3, utama * 0.5));
    gl_FragColor = vec4(warna, 1.0);
  }
`

const AIR: [number, number, number, number] = [126, 196, 226, 235]

function isiTint(data: Uint8Array, r: Relief, status: Map<string, WilayahAktif>, terpilih: string, sorot: string | null) {
  const warna = r.info.wilayah.map((nm): [number, number, number, number] => {
    const w = status.get(nm)
    const rgb = w ? WARNA[w.tingkat].rgb : [190, 204, 210]
    const a = nm === terpilih ? 150 : nm === sorot ? 118 : 74
    return [rgb[0], rgb[1], rgb[2], a]
  })
  const n = r.info.w * r.info.h
  for (let p = 0; p < n; p++) {
    const k = r.masker[p]
    const c = k === 255 ? AIR : k > 0 ? warna[k - 1] : null
    const o = p * 4
    if (c) {
      data[o] = c[0]
      data[o + 1] = c[1]
      data[o + 2] = c[2]
      data[o + 3] = c[3]
    } else {
      data[o + 3] = 0
    }
  }
}

// ----------------------------------------------------------------------------- kamera
const SASARAN = new THREE.Vector3(0, 1.5, 2)

/** Sekali di awal: kamera turun dari pandangan atas ke sudut maket. Dilewati bila gerak dikurangi. */
function KameraAwal({ jarak, phi, kurangiGerak, onSelesai }: { jarak: number; phi: number; kurangiGerak: boolean; onSelesai: () => void }) {
  const { camera, invalidate } = useThree()
  const mulai = useRef<number | null>(null)
  const selesai = useRef(false)
  const lapor = useRef(onSelesai)
  lapor.current = onSelesai
  const akhir = useMemo(() => new THREE.Vector3().setFromSphericalCoords(jarak, phi, 0).add(SASARAN), [jarak, phi])
  const awal = useMemo(() => new THREE.Vector3().setFromSphericalCoords(jarak * 1.12, 0.3, 0).add(SASARAN), [jarak])

  useEffect(() => {
    if (!kurangiGerak || selesai.current) return
    camera.position.copy(akhir)
    camera.lookAt(SASARAN)
    selesai.current = true
    lapor.current()
    invalidate()
  }, [kurangiGerak, akhir, camera, invalidate])

  // Saat ukuran kanvas berubah setelah intro, jaga arah pandang dan sesuaikan jaraknya saja.
  useEffect(() => {
    if (!selesai.current) return
    const arah = camera.position.clone().sub(SASARAN)
    camera.position.copy(SASARAN).add(arah.setLength(jarak))
    invalidate()
  }, [jarak, camera, invalidate])

  useFrame((s) => {
    if (selesai.current) return
    mulai.current ??= s.clock.elapsedTime
    const k = Math.min((s.clock.elapsedTime - mulai.current) / 2.2, 1)
    const e = 1 - Math.pow(1 - k, 3)
    camera.position.lerpVectors(awal, akhir, e)
    camera.lookAt(SASARAN)
    if (k < 1) invalidate()
    else {
      selesai.current = true
      lapor.current()
    }
  })
  return null
}

// ----------------------------------------------------------------------------- adegan
type Props = {
  wilayah: WilayahAktif[]
  terpilih: string
  onPilih: (nama: string) => void
  interaktif: boolean
  kurangiGerak: boolean
  ringan: boolean
  onArah?: (sudut: number) => void
  onSiap?: (wilayahRelief: string[]) => void
}

function Adegan({ relief, wilayah, terpilih, onPilih, interaktif, kurangiGerak, ringan, onArah, onSiap }: Props & { relief: Relief }) {
  const { size, invalidate } = useThree()
  const kontrol = useRef<OrbitControlsImpl>(null)
  const [introSelesai, setIntroSelesai] = useState(false)
  const [sorot, setSorot] = useState<string | null>(null)
  const m = useMemo(() => bangunMedan(relief, ringan ? 2 : 1), [relief, ringan])
  const status = useMemo(() => new Map(wilayah.map((w) => [w.nama, w])), [wilayah])

  const tekstur = useMemo(() => {
    const t = new THREE.DataTexture(new Uint8Array(relief.info.w * relief.info.h * 4), relief.info.w, relief.info.h)
    t.magFilter = THREE.LinearFilter
    t.minFilter = THREE.LinearFilter
    t.generateMipmaps = false
    return t
  }, [relief])
  useEffect(() => {
    isiTint(tekstur.image.data as Uint8Array, relief, status, terpilih, sorot)
    tekstur.needsUpdate = true
    invalidate()
  }, [tekstur, relief, status, terpilih, sorot, invalidate])

  const bahan = useMemo(() => new THREE.ShaderMaterial({
    uniforms: {
      uTint: { value: tekstur },
      uCahaya: { value: new THREE.Vector3(-0.55, 0.78, -0.3).normalize() },
      uKontur: { value: 100 * EXAG },
    },
    vertexShader,
    fragmentShader,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  }), [tekstur])

  useEffect(() => () => {
    m.geo.dispose()
    m.dinding.dispose()
  }, [m])
  useEffect(() => () => {
    bahan.dispose()
    tekstur.dispose()
  }, [bahan, tekstur])
  useEffect(() => {
    onSiap?.(relief.info.wilayah)
  }, [onSiap, relief])

  const garisBatas = useMemo(() => {
    const titik: [number, number, number][] = []
    for (const bagian of Object.values(relief.info.batas)) {
      for (const g of bagian) {
        for (let i = 0; i < g.length - 1; i++) titik.push(m.ke3D(...g[i], 0.06), m.ke3D(...g[i + 1], 0.06))
      }
    }
    return titik
  }, [relief, m])
  const batasTerpilih = useMemo(
    () => (relief.info.batas[terpilih] ?? []).map((g) => g.map(([lon, lat]) => m.ke3D(lon, lat, 0.12))),
    [relief, terpilih, m],
  )
  const sungai = useMemo(() => {
    const utama: [number, number, number][] = []
    const anak: [number, number, number][] = []
    for (const s of relief.info.sungai) {
      const tujuan = s.utama ? utama : anak
      for (let i = 0; i < s.titik.length - 1; i++) tujuan.push(m.ke3D(...s.titik[i], 0.1), m.ke3D(...s.titik[i + 1], 0.1))
    }
    return { utama, anak }
  }, [relief, m])

  const pinBR = useMemo(() => wilayah.filter((w) => w.bandungRaya && relief.info.label[w.nama]).map((w) => {
    const [lon, lat] = relief.info.label[w.nama]
    const dasar = m.ke3D(lon, lat, 0)
    const t = TIANG[w.nama] ?? { tinggi: 6, sisi: 'tengah' as const }
    const puncak: [number, number, number] = [dasar[0], dasar[1] + t.tinggi, dasar[2]]
    return { w, dasar, puncak, sisi: t.sisi }
  }), [wilayah, relief, m])

  const aspek = size.width / Math.max(size.height, 1)
  const phi = sudutKamera(aspek)
  const jarak = useMemo(() => jarakPas(m.lebar, m.dalam, relief.info.elev.max * EXAG, aspek, phi), [m, relief, aspek, phi])

  const wilayahDi = (e: { uv?: THREE.Vector2 }) => {
    if (!e.uv) return null
    const { w, h, wilayah: daftar } = relief.info
    const i = Math.min(w - 1, Math.max(0, Math.floor(e.uv.x * w)))
    const j = Math.min(h - 1, Math.max(0, Math.floor(e.uv.y * h)))
    const k = relief.masker[j * w + i]
    return k > 0 && k < 255 ? daftar[k - 1] : null
  }

  const sorotInfo = sorot && sorot !== terpilih && !TIANG[sorot] ? status.get(sorot) : undefined
  const sorotLabel = sorot ? relief.info.label[sorot] : undefined

  return (
    <>
      <KameraAwal jarak={jarak} phi={phi} kurangiGerak={kurangiGerak} onSelesai={() => setIntroSelesai(true)} />
      <OrbitControls
        ref={kontrol}
        makeDefault
        enabled={introSelesai && interaktif}
        enablePan={false}
        enableZoom={false}
        enableDamping
        dampingFactor={0.08}
        rotateSpeed={0.55}
        minPolarAngle={0.25}
        maxPolarAngle={1.22}
        target={SASARAN}
        onChange={() => {
          if (kontrol.current && onArah) onArah(kontrol.current.getAzimuthalAngle())
        }}
      />
      <mesh
        geometry={m.geo}
        material={bahan}
        onPointerMove={(e) => {
          if (!interaktif) return
          const nm = wilayahDi(e)
          if (nm !== sorot) setSorot(nm)
          document.body.style.cursor = nm ? 'pointer' : ''
        }}
        onPointerOut={() => {
          setSorot(null)
          document.body.style.cursor = ''
        }}
        onClick={(e) => {
          if (e.delta > 5) return
          const nm = wilayahDi(e)
          if (nm && status.has(nm)) onPilih(nm)
        }}
      />
      <mesh geometry={m.dinding}>
        <meshBasicMaterial vertexColors side={THREE.DoubleSide} />
      </mesh>
      <Line points={garisBatas} segments color="#0B1F33" lineWidth={1} transparent opacity={0.28} />
      {batasTerpilih.map((g, i) => (
        <Line key={`${terpilih}-${i}`} points={g} color="#0B1F33" lineWidth={2.4} transparent opacity={0.9} />
      ))}
      {sungai.anak.length > 0 && <Line points={sungai.anak} segments color="#2A8BC4" lineWidth={1.3} transparent opacity={0.85} />}
      {sungai.utama.length > 0 && <Line points={sungai.utama} segments color="#1D7FB8" lineWidth={3.2} />}
      <ContactShadows
        position={[0, ALAS - 0.05, 0]}
        scale={[m.lebar * 1.3, m.dalam * 1.3]}
        far={14}
        blur={2.6}
        opacity={0.3}
        color="#0B1F33"
        frames={1}
        resolution={512}
      />
      {pinBR.map(({ w, dasar, puncak, sisi }) => {
        const aktif = w.nama === terpilih
        return (
          <group key={w.nama}>
            <Line points={[dasar, puncak]} color="#0B1F33" lineWidth={1.2} transparent opacity={aktif ? 0.85 : 0.45} />
            <Html position={puncak} zIndexRange={[30, 0]}>
              <button
                type="button"
                onClick={() => onPilih(w.nama)}
                style={{ transform: GESER_LABEL[sisi] }}
                className={`flex items-center whitespace-nowrap rounded-full border font-semibold shadow-[0_2px_10px_rgba(11,31,51,0.12)] transition ${
                  ringan ? 'gap-1.5 px-2.5 py-1 text-[11.5px]' : 'gap-2 px-3 py-1.5 text-[12.5px]'
                } ${aktif ? 'border-ink bg-ink text-white' : 'border-line bg-white/95 text-ink hover:border-ink'}`}
              >
                <span className="h-2 w-2 rounded-full" style={{ background: WARNA[w.tingkat].isi }} />
                {ringan ? NAMA_RINGKAS[w.nama] ?? namaPendek(w.nama) : namaPendek(w.nama)}
                {!ringan && <span className={`angka ${aktif ? 'text-white/75' : 'text-muted'}`}>{skor(w.skor)}</span>}
              </button>
            </Html>
          </group>
        )
      })}
      {/* Satu elemen tooltip yang selalu terpasang; isinya disembunyikan saat tidak ada wilayah yang disorot. */}
      <Html
        position={sorotLabel ? m.ke3D(sorotLabel[0], sorotLabel[1], 2.5) : [0, -50, 0]}
        center
        zIndexRange={[25, 0]}
        style={{ pointerEvents: 'none' }}
      >
        <div
          className="whitespace-nowrap rounded-xl bg-ink px-3 py-2 text-[12px] text-white shadow-lg"
          style={{ display: sorotInfo && sorotLabel ? 'block' : 'none' }}
        >
          <div className="font-semibold">{sorotInfo?.nama}</div>
          <div className="text-white/75">
            {sorotInfo?.tingkat} · skor {sorotInfo ? skor(sorotInfo.skor) : ''}
          </div>
        </div>
      </Html>
    </>
  )
}

export default function Diorama(props: Props) {
  const [relief, setRelief] = useState<Relief | null>(null)
  const [galat, setGalat] = useState(false)
  useEffect(() => {
    let hidup = true
    muatRelief().then((r) => hidup && setRelief(r)).catch(() => hidup && setGalat(true))
    return () => {
      hidup = false
    }
  }, [])
  if (galat) {
    return (
      <div className="flex h-full items-center justify-center p-8 text-center text-[14px] text-muted">
        Relief 3D gagal dimuat. Status tiap wilayah tetap bisa dilihat di panel dan peta Jawa Barat.
      </div>
    )
  }
  return (
    <Canvas
      flat
      dpr={props.ringan ? [1, 1.5] : [1, 2]}
      frameloop="demand"
      camera={{ fov: 30, near: 1, far: 900, position: [0, 160, 40] }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      style={{ touchAction: props.interaktif ? 'none' : 'pan-y' }}
    >
      {relief && <Adegan relief={relief} {...props} />}
    </Canvas>
  )
}
