/**
 * Maket 3D Cekungan Bandung untuk simulasi "naikkan air". Air digambar langsung di shader medan dari data muka genang
 * (scripts/siapkan_genangan.py); adegan hanya digambar ulang saat muka air berubah atau maket diputar.
 */
import { Line, OrbitControls } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import * as THREE from 'three'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import data from '../../data/genangan.json'
import { useLebar } from '../../lib/hooks'
import { bahanBayangan, bahanDinding, bahanMedan, teksturGenang, teksturIndeks, teksturPalet, warnaMentah } from './bahan'
import { aturGeser, jarakPas, type Ruang } from './Kamera'
import { useGeserSentuh } from './sentuhan'
import { bangunDindingBalok, bangunMedan, potongGrid } from './medan'
import { buatProyeksi, dalamKotak, EXAG, muatPeta, rapatkan, WADUK, type Kotak, type Peta } from './peta'

type Titik3 = [number, number, number]

/** Potongan maket: seluruh dasar cekungan, Tangkuban Parahu di utara, lereng Malabar di selatan. */
const KOTAK: Kotak = [107.42, -6.74, 107.95, -7.24]
/** Tinggi alas balok maket di adegan (km), sedikit di bawah titik terendah potongan. */
const ALAS = 1.1
const PHI = 0.82
const THETA = -0.2

// Tinggi awal tiang label (km). Label yang masih bertabrakan di layar didorong ke atas oleh Penempat.
const TIANG: Record<string, number> = {
  Dayeuhkolot: 2.6,
  Rancaekek: 3.4,
  Majalaya: 2.6,
  'Alun-Alun Bandung': 6,
}
const PIN_RINGAN = new Set(['Dayeuhkolot', 'Alun-Alun Bandung'])

type Pin = { kunci: string; lon: number; lat: number; tiang: number; sisi: 'tengah' | 'kiri' | 'bawah'; muka: number | null; jenis: 'tempat' | 'celah' | 'waduk' }

function daftarPin(ringan: boolean, saguling: [number, number] | null): Pin[] {
  const tempat: Pin[] = data.tempat
    .filter((t) => t.pin && (!ringan || PIN_RINGAN.has(t.nama)))
    .map((t) => ({ kunci: t.nama, lon: t.lon, lat: t.lat, tiang: TIANG[t.nama] ?? 3, sisi: 'tengah', muka: t.muka, jenis: 'tempat' }))
  const [lon, lat] = data.curugJompong
  tempat.push({ kunci: 'Curug Jompong', lon, lat, tiang: ringan ? 3 : 3.6, sisi: 'kiri', muka: null, jenis: 'celah' })
  if (saguling && !ringan) tempat.push({ kunci: 'Waduk Saguling', lon: saguling[0], lat: saguling[1], tiang: 0, sisi: 'bawah', muka: null, jenis: 'waduk' })
  return tempat
}

const GESER: Record<Pin['sisi'], string> = {
  tengah: 'translate(-50%, -100%)',
  kiri: 'translate(calc(-100% + 4px), -100%)',
  bawah: 'translate(-50%, 0)',
}

/**
 * Label sebagai DOM biasa di atas kanvas. Tiang digambar di lapisan sendiri supaya selalu di bawah label;
 * posisi keduanya ditulis langsung oleh Penempat setiap kali kanvas digambar ulang.
 */
function LapisanLabel({ pin, muka, ringan, ringkas, el }: {
  pin: Pin[]
  muka: number
  ringan: boolean
  /** kanvas sempit: label tanpa keterangan tambahan */
  ringkas: boolean
  el: RefObject<Map<string, HTMLDivElement>>
}) {
  const simpan = (kunci: string) => (e: HTMLDivElement | null) => {
    if (e) el.current.set(kunci, e)
    else el.current.delete(kunci)
  }
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      {pin
        .filter((p) => p.sisi !== 'bawah')
        .map((p) => (
          <div key={p.kunci} ref={simpan(`${p.kunci}#tiang`)} className="absolute left-0 top-0 w-px bg-[#0B1F33]/45" style={{ visibility: 'hidden' }} />
        ))}
      {pin.map((p) => {
        const basah = p.muka !== null && muka >= p.muka
        const dalam = p.muka !== null ? muka - p.muka : 0
        const gaya =
          p.jenis === 'waduk'
            ? 'border-transparent bg-white/80 text-muted font-medium'
            : p.jenis === 'celah'
              ? 'border-ink/60 bg-white/95 text-ink'
              : basah
                ? 'border-[#1D7FB8] bg-[#1D7FB8] text-white'
                : 'border-line bg-white/95 text-ink'
        return (
          <div key={p.kunci} ref={simpan(p.kunci)} className="absolute left-0 top-0" style={{ visibility: 'hidden' }}>
            <div
              data-label
              style={{ transform: GESER[p.sisi] }}
              className={`flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[12px] font-semibold shadow-[0_2px_10px_rgba(11,31,51,0.12)] ${gaya}`}
            >
              {p.kunci === 'Alun-Alun Bandung' && ringan ? 'Kota Bandung' : p.kunci}
              {p.jenis === 'celah' && !ringkas && <span className="font-medium text-muted">celah keluar air</span>}
              {basah && <span className="angka font-medium text-white/85">{dalam < 1 ? '< 1 m' : `${Math.round(dalam)} m`}</span>}
            </div>
          </div>
        )
      })}
    </div>
  )
}

type Jangkar = { kunci: string; sisi: Pin['sisi']; dasar: THREE.Vector3; titik: THREE.Vector3 }

/**
 * Menulis posisi layar setiap label dari titik jangkarnya. Label paling bawah ditempatkan lebih dulu; label lain yang
 * menabraknya didorong ke atas dan tiangnya ikut memanjang, jadi label tidak bertumpuk di lebar layar mana pun.
 */
function Penempat({ jangkar, el }: { jangkar: Jangkar[]; el: RefObject<Map<string, HTMLDivElement>> }) {
  const { camera, size } = useThree()
  const v = useMemo(() => new THREE.Vector3(), [])
  useFrame(() => {
    const daftar = jangkar.map((j) => {
      const e = el.current.get(j.kunci)
      const label = e?.querySelector<HTMLElement>('[data-label]') ?? null
      v.copy(j.dasar).project(camera)
      const gx = (v.x * 0.5 + 0.5) * size.width
      const gy = (-v.y * 0.5 + 0.5) * size.height
      const depan = v.z < 1
      v.copy(j.titik).project(camera)
      return { j, e, label, gx, gy, ly: (-v.y * 0.5 + 0.5) * size.height, depan, w: label?.offsetWidth ?? 0, h: label?.offsetHeight ?? 0 }
    })
    // Label di bawah titik (waduk) dipasang dulu, lalu label bertiang dari yang paling bawah di layar.
    daftar.sort((a, b) => Number(b.j.sisi === 'bawah') - Number(a.j.sisi === 'bawah') || b.ly - a.ly)
    const terpakai: { x0: number; y0: number; x1: number; y1: number }[] = []
    for (const d of daftar) {
      if (!d.e || !d.label) continue
      // Label digeser masuk bila keluar dari tepi kanvas; tiangnya tetap di titik aslinya.
      const x0 = Math.min(Math.max(d.j.sisi === 'kiri' ? d.gx + 4 - d.w : d.gx - d.w / 2, 4), size.width - 4 - d.w)
      let yb: number
      if (d.j.sisi === 'bawah') {
        yb = d.gy + 6
        terpakai.push({ x0, y0: yb, x1: x0 + d.w, y1: yb + d.h })
      } else {
        yb = d.ly
        for (let coba = 0; coba < 8; coba++) {
          const tabrak = terpakai.find((k) => x0 < k.x1 + 4 && k.x0 < x0 + d.w + 4 && yb - d.h < k.y1 + 3 && k.y0 < yb + 3)
          if (!tabrak) break
          yb = tabrak.y0 - 3
        }
        terpakai.push({ x0, y0: yb - d.h, x1: x0 + d.w, y1: yb })
      }
      d.e.style.transform = `translate(${d.gx.toFixed(1)}px, ${yb.toFixed(1)}px)`
      d.label.style.transform = `translate(${(x0 - d.gx).toFixed(1)}px, ${d.j.sisi === 'bawah' ? '0' : '-100%'})`
      d.e.style.visibility = d.depan ? 'visible' : 'hidden'
      const tiang = el.current.get(`${d.j.kunci}#tiang`)
      if (tiang) {
        tiang.style.transform = `translate(${(d.gx - 0.5).toFixed(1)}px, ${yb.toFixed(1)}px)`
        tiang.style.height = `${Math.max(d.gy - yb, 0).toFixed(1)}px`
        tiang.style.visibility = d.depan ? 'visible' : 'hidden'
      }
    }
  })
  return null
}

let muatanGenang: Promise<Uint8Array> | null = null
function muatGenang() {
  muatanGenang ??= fetch(`${import.meta.env.BASE_URL}peta/genangan.bin`)
    .then((r) => {
      if (!r.ok) throw new Error('genangan.bin gagal dimuat')
      return r.arrayBuffer()
    })
    .then((b) => new Uint8Array(b))
  muatanGenang.catch(() => {
    muatanGenang = null
  })
  return muatanGenang
}

export type PropsGenangan = {
  /** muka air simulasi (m dpl) */
  muka: number
  ringan: boolean
  interaktif: boolean
  /** layar sentuh: usap mendatar memutar maket, usap tegak tetap menggulir halaman */
  sentuh?: boolean
  /** ruang di tepi kanvas yang tertutup legenda; maket dibingkai di sisa ruang */
  ruang: Ruang
  onSiap?: () => void
  onArah?: (sudut: number) => void
}

function Adegan({ peta, genang, muka, ringan, interaktif, sentuh = false, ruang, onSiap, onArah, pin, el }: PropsGenangan & {
  peta: Peta
  genang: Uint8Array
  pin: Pin[]
  el: RefObject<Map<string, HTMLDivElement>>
}) {
  const { camera, size, invalidate } = useThree()
  const kontrol = useRef<OrbitControlsImpl>(null)
  const pr = useMemo(() => buatProyeksi(peta.info), [peta])

  // --- potongan maket dan geometrinya
  const potong = useMemo(() => {
    const g = peta.maket
    const kol = (lon: number) => ((lon - g.bbox[0]) / (g.bbox[2] - g.bbox[0])) * (g.w - 1)
    const bar = (lat: number) => ((g.bbox[1] - lat) / (g.bbox[1] - g.bbox[3])) * (g.h - 1)
    const i0 = Math.max(0, Math.floor(kol(KOTAK[0])))
    const i1 = Math.min(g.w - 1, Math.ceil(kol(KOTAK[2])))
    const j0 = Math.max(0, Math.floor(bar(KOTAK[1])))
    const j1 = Math.min(g.h - 1, Math.ceil(bar(KOTAK[3])))
    return potongGrid(g, i0, i1, j0, j1, genang)
  }, [peta, genang])
  const medan = useMemo(() => bangunMedan(potong.grid, pr, ringan ? 2 : 1), [potong, pr, ringan])
  const dinding = useMemo(() => bangunDindingBalok(medan, ALAS), [medan])
  const ke3D = useMemo(
    () =>
      (lon: number, lat: number, naik = 0.08): Titik3 => {
        const x = pr.keX(lon)
        const z = pr.keZ(lat)
        return [x, medan.tinggiDi(x, z) + naik, z]
      },
    [pr, medan],
  )

  // --- bahan
  const tekstur = useMemo(() => {
    const { grid, tambahan } = potong
    return { indeks: teksturIndeks(grid.masker, grid.w, grid.h), genang: teksturGenang(tambahan, grid.w, grid.h), palet: teksturPalet() }
  }, [potong])
  const bahanAtas = useMemo(() => {
    const d = tekstur.palet.image.data as Uint8Array
    // Wilayah tidak diwarnai: maket polos supaya perhatian ada pada air. Waduk tetap biru muda seperti di peta utama.
    d.set([210, 220, 223, 0], 0)
    for (let k = 1; k < 254; k++) d.set([210, 220, 223, 0], k * 4)
    d.set([126, 196, 226, 240], WADUK * 4)
    tekstur.palet.needsUpdate = true
    return bahanMedan({
      indeks: tekstur.indeks,
      ukuran: [potong.grid.w, potong.grid.h],
      palet: tekstur.palet,
      genang: { tekstur: tekstur.genang, awal: data.kode.awal, langkah: data.kode.langkah },
    })
  }, [tekstur, potong])
  const bahanSisi = useMemo(() => bahanDinding(warnaMentah('#D3E1E6')), [])
  const bayangan = useMemo(() => {
    const hx = (medan.x1 - medan.x0) / 2
    const hz = (medan.z1 - medan.z0) / 2
    const kabur = 7
    return {
      bahan: bahanBayangan([hx, hz], kabur),
      geo: new THREE.PlaneGeometry(2 * (hx + kabur), 2 * (hz + kabur)),
      pusat: [(medan.x0 + medan.x1) / 2 + 1.6, ALAS - 0.08, (medan.z0 + medan.z1) / 2 + 1.2] as Titik3,
    }
  }, [medan])
  useEffect(() => () => {
    medan.geo.dispose()
    dinding.dispose()
  }, [medan, dinding])
  useEffect(() => () => {
    tekstur.indeks.dispose()
    tekstur.genang.dispose()
    tekstur.palet.dispose()
  }, [tekstur])
  useEffect(() => () => bahanAtas.dispose(), [bahanAtas])
  useEffect(() => () => bahanSisi.dispose(), [bahanSisi])
  useEffect(() => () => {
    bayangan.bahan.dispose()
    bayangan.geo.dispose()
  }, [bayangan])

  // --- muka air
  useEffect(() => {
    ;(bahanAtas.uniforms.uAir.value as THREE.Vector3).x = muka
    invalidate()
  }, [bahanAtas, muka, invalidate])

  // --- garis: batas kab/kota dan Sungai Citarum di dalam potongan
  const garis = useMemo(() => {
    const di = (lon: number, lat: number) => dalamKotak(potong.grid.bbox, lon, lat)
    const batas: Titik3[] = []
    for (const bagian of Object.values(peta.info.batas)) {
      for (const g of bagian) {
        for (let i = 0; i < g.length - 1; i++) {
          if (di(...g[i]) && di(...g[i + 1])) batas.push(ke3D(...g[i], 0.05), ke3D(...g[i + 1], 0.05))
        }
      }
    }
    const citarum: Titik3[][] = []
    const utama = peta.info.sungaiJabar.find((s) => s.utama)
    if (utama) {
      let jalur: Titik3[] = []
      for (const [lon, lat] of rapatkan(utama.titik, () => 0.0025)) {
        if (di(lon, lat)) jalur.push(ke3D(lon, lat, 0.1))
        else if (jalur.length) {
          if (jalur.length > 1) citarum.push(jalur)
          jalur = []
        }
      }
      if (jalur.length > 1) citarum.push(jalur)
    }
    return { batas, citarum }
  }, [peta, potong, ke3D])

  // --- kamera: dibingkai pas sekali, lalu boleh diputar
  const sasaran = useMemo(() => new THREE.Vector3((medan.x0 + medan.x1) / 2, 2.2, (medan.z0 + medan.z1) / 2 + 2), [medan])
  const kotak = useMemo(() => {
    let puncak = 0
    for (const e of potong.grid.elev) puncak = Math.max(puncak, e)
    return new THREE.Box3(new THREE.Vector3(medan.x0, ALAS, medan.z0), new THREE.Vector3(medan.x1, puncak * EXAG, medan.z1))
  }, [medan, potong])
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera
    // Seperenam atas kanvas disisakan untuk label tempat yang berdiri di atas maket.
    const r: Ruang = { ...ruang, atas: ruang.atas + Math.round(size.height * 0.16) }
    aturGeser(cam, size.width, size.height, r)
    const pasang = (bidik: THREE.Vector3) => {
      const jarak = jarakPas(kotak, bidik, PHI, THETA, size.width, size.height, r)
      cam.position.setFromSphericalCoords(jarak, PHI, THETA).add(bidik)
      cam.near = Math.max(1, jarak * 0.2)
      cam.far = jarak * 4
      cam.lookAt(bidik)
      cam.updateProjectionMatrix()
      cam.updateMatrixWorld()
      return jarak
    }
    // Kamera diputar sedikit, jadi balok tampak miring ke satu sisi. Titik bidik digeser sepanjang arah kanan kamera
    // sampai balok berada di tengah, lalu jaraknya dihitung ulang.
    const jarak = pasang(sasaran)
    const v = new THREE.Vector3()
    let kiri = Infinity
    let kanan = -Infinity
    for (const x of [kotak.min.x, kotak.max.x]) for (const y of [kotak.min.y, kotak.max.y]) for (const z of [kotak.min.z, kotak.max.z]) {
      v.set(x, y, z).project(cam)
      kiri = Math.min(kiri, v.x)
      kanan = Math.max(kanan, v.x)
    }
    const kmPerPx = (2 * jarak * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2))) / size.height
    const geserPx = ((kiri + kanan) / 2) * (size.width / 2)
    const bidik = sasaran.clone().addScaledVector(new THREE.Vector3(Math.cos(THETA), 0, -Math.sin(THETA)), geserPx * kmPerPx)
    pasang(bidik)
    if (kontrol.current) {
      kontrol.current.target.copy(bidik)
      kontrol.current.update()
    }
    onArah?.(THETA)
    invalidate()
  }, [camera, size.width, size.height, ruang, kotak, sasaran, onArah, invalidate])

  useGeserSentuh(kontrol, sentuh || !interaktif)

  useEffect(() => {
    const id = requestAnimationFrame(() => onSiap?.())
    return () => cancelAnimationFrame(id)
  }, [onSiap])

  const jangkar = useMemo<Jangkar[]>(
    () =>
      pin.map((p) => {
        const [x, y, z] = ke3D(p.lon, p.lat, p.jenis === 'waduk' ? 0.3 : 0)
        return { kunci: p.kunci, sisi: p.sisi, dasar: new THREE.Vector3(x, y, z), titik: new THREE.Vector3(x, y + p.tiang, z) }
      }),
    [pin, ke3D],
  )

  return (
    <>
      {interaktif && (
        <OrbitControls
          ref={kontrol}
          makeDefault
          enablePan={false}
          enableZoom={false}
          enableDamping
          dampingFactor={0.08}
          rotateSpeed={0.5}
          minPolarAngle={0.4}
          maxPolarAngle={1.2}
          minAzimuthAngle={-1.4}
          maxAzimuthAngle={1.4}
          onChange={() => {
            if (kontrol.current && onArah) onArah(kontrol.current.getAzimuthalAngle())
          }}
        />
      )}

      <mesh geometry={medan.geo} material={bahanAtas} />
      <mesh geometry={dinding} material={bahanSisi} />
      <mesh geometry={bayangan.geo} material={bayangan.bahan} position={bayangan.pusat} rotation={[-Math.PI / 2, 0, 0]} />

      <Line points={garis.batas} segments color="#0B1F33" lineWidth={1} transparent opacity={0.22} />
      {garis.citarum.map((j, i) => (
        <Line key={i} points={j} color="#1D7FB8" lineWidth={2.2} transparent opacity={0.9} />
      ))}

      <Penempat jangkar={jangkar} el={el} />
    </>
  )
}

/** Titik tengah sel waduk di dalam potongan maket, untuk label Waduk Saguling. */
function pusatWaduk(peta: Peta): [number, number] | null {
  const g = peta.maket
  let n = 0
  let si = 0
  let sj = 0
  for (let j = 0; j < g.h; j++) {
    for (let i = 0; i < g.w; i++) {
      if (g.masker[j * g.w + i] !== WADUK) continue
      const lon = g.bbox[0] + (i / (g.w - 1)) * (g.bbox[2] - g.bbox[0])
      const lat = g.bbox[1] - (j / (g.h - 1)) * (g.bbox[1] - g.bbox[3])
      if (!dalamKotak(KOTAK, lon, lat)) continue
      n++
      si += lon
      sj += lat
    }
  }
  return n > 20 ? [si / n, sj / n] : null
}

export default function Genangan(props: PropsGenangan) {
  const [isi, setIsi] = useState<{ peta: Peta; genang: Uint8Array } | null>(null)
  const el = useRef(new Map<string, HTMLDivElement>())
  const [bungkus, lebar] = useLebar<HTMLDivElement>(800)
  const saguling = useMemo(() => (isi ? pusatWaduk(isi.peta) : null), [isi])
  const pin = useMemo(() => daftarPin(props.ringan, saguling), [props.ringan, saguling])
  const [galat, setGalat] = useState(false)
  useEffect(() => {
    let hidup = true
    Promise.all([muatPeta(), muatGenang()])
      .then(([peta, genang]) => {
        if (!hidup) return
        if (genang.length !== peta.maket.w * peta.maket.h) throw new Error('Data genangan tidak cocok dengan maket')
        setIsi({ peta, genang })
      })
      .catch(() => hidup && setGalat(true))
    return () => {
      hidup = false
    }
  }, [])
  if (galat) {
    return (
      <div className="flex h-full items-center justify-center p-8 text-center text-[14px] text-muted">
        Maket 3D gagal dimuat. Penggeser dan daftar tempat tetap bisa dipakai.
      </div>
    )
  }
  return (
    <div ref={bungkus} className="relative h-full w-full">
      <Canvas
        flat
        frameloop="demand"
        dpr={[1, props.ringan ? 1.5 : 2]}
        camera={{ fov: 30, near: 2, far: 2000, position: [0, 200, 200] }}
        gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
        style={{ touchAction: props.interaktif && !props.sentuh ? 'none' : 'pan-y' }}
      >
        {isi && <Adegan peta={isi.peta} genang={isi.genang} pin={pin} el={el} {...props} />}
      </Canvas>
      {isi && <LapisanLabel pin={pin} muka={props.muka} ringan={props.ringan} ringkas={props.ringan || lebar < 700} el={el} />}
    </div>
  )
}
