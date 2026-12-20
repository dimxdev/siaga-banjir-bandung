/**
 * Maket 3D Jawa Barat dari data elevasi asli: relief seluruh provinsi (±650 m) dengan Cekungan Bandung
 * beresolusi tinggi (±290 m) di tengahnya. Warna tiap kabupaten/kota mengikuti status risiko besok,
 * wilayah terpilih terangkat dari peta, hujan turun sesuai prakiraan besok, dan Citarum mengalir ke laut.
 * Cahayanya mengikuti posisi matahari di Bandung saat itu: arah sinar, bayangan gunung, bayangan awan, dan warna langit.
 */
import { Html, Line, OrbitControls, PerformanceMonitor } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import * as THREE from 'three'
import type { Line2, LineMaterial, OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import { namaPendek, skor } from '../../lib/format'
import { WARNA } from '../../lib/status'
import type { Status, WilayahAktif } from '../../lib/types'
import { bahanDinding, bahanMedan, buatCahayaAdegan, teksturBayang, teksturIndeks, teksturPalet, warnaMentah, WARNA_KABUT, type CahayaAdegan } from './bahan'
import { gabungSampler, hitungBayangan, pengambilTinggi, sudutAntara, type Lembar } from './bayangan'
import { Hujan } from './Hujan'
import { jarakPas, Kamera, type Kondisi, type Pandang, type Ruang } from './Kamera'
import { kecamatanDi, muatKecamatan, type DataKecamatan, type ModePeta } from './kecamatan'
import { LabelKecamatan, type LabelKec } from './LabelKecamatan'
import { bangunKeping, bangunMedan, dalamMedan, tembakMedan, wilayahDiTitik, type Medan } from './medan'
import type { Suasana } from './matahari'
import { buatProyeksi, dalamKotak, EXAG, LAUT, muatPeta, rapatkan, WADUK, type LonLat, type Peta } from './peta'

export type { Ruang } from './Kamera'

type Titik3 = [number, number, number]

// Tinggi tiang label Bandung Raya dan sisi labelnya. Cimahi tepat di barat Kota Bandung, jadi labelnya dibuat menjauh.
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

export type PropsDiorama = {
  wilayah: WilayahAktif[]
  terpilih: string
  /** tanggal besok (YYYY-MM-DD) untuk membaca prakiraan hujan */
  besok: string
  seluruhJabar: boolean
  onPilih: (nama: string) => void
  interaktif: boolean
  /** layar sentuh: usap mendatar memutar maket, usap tegak tetap menggulir halaman */
  sentuh?: boolean
  kurangiGerak: boolean
  ringan: boolean
  /** maket sedang terlihat di layar; animasi berhenti bila tidak */
  aktif: boolean
  ruang: Ruang
  /** posisi matahari dan warna langit Bandung saat ini */
  suasana: Suasana
  /** 'kecamatan' menampilkan batas dan nama kecamatan di wilayah terpilih */
  mode: ModePeta
  /** indeks kecamatan terpilih di data kecamatan */
  kecamatan: number | null
  onKecamatan: (i: number | null) => void
  onArah?: (sudut: number) => void
  onSiap?: () => void
}

// ----------------------------------------------------------------------------- penanda
function Pin({ dasar, tinggi, sisi, aktif, ringan, w, onPilih, batasKiri, sembunyi = false }: {
  dasar: Titik3
  tinggi: number
  sisi: 'tengah' | 'kiri' | 'kanan'
  aktif: boolean
  ringan: boolean
  w: WilayahAktif
  onPilih: (nama: string) => void
  /** tepi kanan kolom teks di atas maket (px kanvas); label yang masuk ke sana disembunyikan */
  batasKiri: number
  /** disembunyikan tanpa dilepas: melepas Html di tengah render React memicu peringatan root */
  sembunyi?: boolean
}) {
  const puncak: Titik3 = [dasar[0], dasar[1] + tinggi, dasar[2]]
  const nama = ringan ? NAMA_RINGKAS[w.nama] ?? namaPendek(w.nama) : namaPendek(w.nama)
  const { invalidate } = useThree()
  // Label yang jatuh di bawah kolom teks atau terpotong tepi kanvas memudar, supaya tidak menumpuk dengan teks.
  const [tampak, setTampak] = useState(false)
  const tampakRef = useRef<boolean | null>(null)
  const lebarLabel = useRef(0)
  const titik = useMemo(() => new THREE.Vector3(), [])
  const pasangTombol = useCallback(
    (el: HTMLButtonElement | null) => {
      if (!el) return
      const ro = new ResizeObserver(() => {
        lebarLabel.current = el.offsetWidth
        invalidate()
      })
      ro.observe(el)
      return () => ro.disconnect()
    },
    [invalidate],
  )
  useFrame(({ camera, size }) => {
    titik.set(puncak[0], puncak[1], puncak[2]).project(camera)
    const x = (titik.x * 0.5 + 0.5) * size.width
    const lebar = lebarLabel.current || 110
    const kiri = x + (sisi === 'tengah' ? -lebar / 2 : sisi === 'kiri' ? -lebar - 6 : 6)
    const ok = !sembunyi && titik.z < 1 && kiri >= batasKiri && kiri + lebar <= size.width + 8
    if (ok === tampakRef.current) return
    tampakRef.current = ok
    setTampak(ok)
  })
  return (
    <group>
      <Line points={[dasar, puncak]} color="#0B1F33" lineWidth={1.2} transparent opacity={aktif ? 0.85 : 0.45} visible={tampak} />
      <Html position={puncak} zIndexRange={[30, 0]}>
        <button
          ref={pasangTombol}
          type="button"
          onClick={() => onPilih(w.nama)}
          tabIndex={tampak ? 0 : -1}
          aria-hidden={!tampak}
          style={{ transform: GESER_LABEL[sisi], opacity: tampak ? 1 : 0, pointerEvents: tampak ? undefined : 'none' }}
          className={`flex items-center whitespace-nowrap rounded-full border font-semibold shadow-[0_2px_10px_rgba(11,31,51,0.12)] transition ${
            ringan ? 'gap-1.5 px-2.5 py-1 text-[11.5px]' : 'gap-2 px-3 py-1.5 text-[12.5px]'
          } ${aktif ? 'border-ink bg-ink text-white' : 'border-line bg-white/95 text-ink hover:border-ink'}`}
        >
          <span className="h-2 w-2 rounded-full" style={{ background: WARNA[w.tingkat].isi }} />
          {nama}
          {(!ringan || aktif) && <span className={`angka ${aktif ? 'text-white/75' : 'text-muted'}`}>{skor(w.skor)}</span>}
        </button>
      </Html>
    </group>
  )
}

// ----------------------------------------------------------------------------- wilayah terangkat
function warnaDinding(s: Status) {
  return warnaMentah(WARNA[s].isi).lerp(warnaMentah(WARNA[s].tinta), 0.3)
}

function KepingWilayah({ medan, k, tingkat, tipis, indeks, palet, ukuran, bayang, cahaya, angkat, turun, gerak, onHilang, children }: {
  medan: Medan
  k: number
  tingkat: Status
  /** warna status dibuat tipis supaya batas dan nama kecamatan terbaca */
  tipis: boolean
  indeks: THREE.Texture
  palet: THREE.Texture
  ukuran: [number, number]
  bayang: THREE.Texture
  cahaya: CahayaAdegan
  angkat: number
  turun: boolean
  gerak: boolean
  onHilang: () => void
  children?: ReactNode
}) {
  const { invalidate } = useThree()
  const data = useMemo(() => bangunKeping(medan, k), [medan, k])
  const grup = useRef<THREE.Group>(null)
  const nilai = useRef(0)
  const hilang = useRef(false)
  const bahanAtas = useMemo(() => {
    const [r, g, b] = WARNA[tingkat].rgb
    return bahanMedan({ indeks, palet, ukuran, bayang, cahaya, warnaTetap: new THREE.Vector4(r / 255, g / 255, b / 255, tipis ? 0.24 : 0.62) })
  }, [indeks, palet, ukuran, bayang, cahaya, tingkat, tipis])
  const bahanSisi = useMemo(() => bahanDinding(warnaDinding(tingkat)), [tingkat])
  useEffect(() => () => {
    data?.atas.dispose()
    data?.dinding.dispose()
  }, [data])
  useEffect(() => () => {
    bahanAtas.dispose()
    bahanSisi.dispose()
  }, [bahanAtas, bahanSisi])

  useFrame((_, dt) => {
    const sasaran = turun ? 0 : angkat
    const v = nilai.current
    const baru = gerak ? v + (sasaran - v) * (1 - Math.exp(-dt * (turun ? 10 : 5))) : sasaran
    nilai.current = baru
    if (grup.current) grup.current.position.y = baru
    bahanSisi.uniforms.uAngkat.value = baru
    if (Math.abs(baru - sasaran) > 0.004) invalidate()
    else if (turun && !hilang.current) {
      hilang.current = true
      onHilang()
    }
  })

  if (!data) return null
  return (
    <group ref={grup}>
      <mesh geometry={data.atas} material={bahanAtas} renderOrder={1} />
      <mesh geometry={data.dinding} material={bahanSisi} renderOrder={1} />
      <Line points={data.tepi} segments color="#0B1F33" lineWidth={2.2} transparent opacity={0.85} />
      {!turun && children}
    </group>
  )
}

// ----------------------------------------------------------------------------- adegan
function Adegan({ peta, wilayah, terpilih, besok, seluruhJabar, onPilih, interaktif, sentuh = false, kurangiGerak, ringan, aktif, ruang, suasana, mode, kecamatan, onKecamatan, onArah, onSiap }: PropsDiorama & { peta: Peta }) {
  const { size, camera, gl, scene, invalidate } = useThree()
  const kontrol = useRef<OrbitControlsImpl>(null)
  const gerak = aktif && !kurangiGerak
  const pr = useMemo(() => buatProyeksi(peta.info), [peta])
  const maket = useMemo(() => bangunMedan(peta.maket, pr, ringan ? 2 : 1, 2.5), [peta, pr, ringan])
  const jabar = useMemo(() => bangunMedan(peta.jabar, pr, ringan ? 2 : 1), [peta, pr, ringan])
  const tinggiDi = useCallback(
    (x: number, z: number) => (dalamMedan(maket, x, z) ? maket.tinggiDi(x, z) : dalamMedan(jabar, x, z) ? jabar.tinggiDi(x, z) : -60),
    [maket, jabar],
  )
  const ke3D = useCallback(
    (lon: number, lat: number, naik = 0.1): Titik3 => {
      const x = pr.keX(lon)
      const z = pr.keZ(lat)
      return [x, Math.max(tinggiDi(x, z), 0) + naik, z]
    },
    [pr, tinggiDi],
  )
  const status = useMemo(() => new Map(wilayah.map((w) => [w.nama, w])), [wilayah])
  const modeKec = mode === 'kecamatan' && !seluruhJabar
  const dalamMaketNama = useCallback(
    (nm: string) => {
      const k = peta.info.info[nm]?.kotak
      return !!k && dalamKotak(peta.maket.bbox, k[0], k[1]) && dalamKotak(peta.maket.bbox, k[2], k[3])
    },
    [peta],
  )
  const indeks = useMemo(() => new Map(peta.info.wilayah.map((nm, i) => [nm, i + 1])), [peta])
  const kondisi = useRef<Kondisi>({ jarak: 400, sasaran: new THREE.Vector3(), sibuk: true })
  const [sorot, setSorot] = useState<string | null>(null)
  const [sorotKec, setSorotKec] = useState<number | null>(null)
  const [dekat, setDekat] = useState(false)
  const [introSelesai, setIntroSelesai] = useState(false)

  // --- tekstur dan bahan medan
  const tMaket = useMemo(() => teksturIndeks(peta.maket.masker, peta.maket.w, peta.maket.h), [peta])
  const tJabar = useMemo(() => teksturIndeks(peta.jabar.masker, peta.jabar.w, peta.jabar.h), [peta])
  const palet = useMemo(() => teksturPalet(), [])
  const ukuranMaket = useMemo<[number, number]>(() => [peta.maket.w, peta.maket.h], [peta])
  const ukuranJabar = useMemo<[number, number]>(() => [peta.jabar.w, peta.jabar.h], [peta])
  // Cahaya bersama semua bahan medan, dan tekstur bayangan gunung. Relief Jawa Barat cukup setengah resolusi,
  // begitu pula maket di perangkat ringan supaya HP menghitung seperempatnya saja.
  const cahaya = useMemo(() => buatCahayaAdegan(), [])
  const lebarBayangMaket = Math.ceil(peta.maket.w / (ringan ? 2 : 1))
  const tinggiBayangMaket = Math.ceil(peta.maket.h / (ringan ? 2 : 1))
  const tBayangMaket = useMemo(() => teksturBayang(lebarBayangMaket, tinggiBayangMaket), [lebarBayangMaket, tinggiBayangMaket])
  const lebarBayangJabar = Math.ceil(peta.jabar.w / 2)
  const tinggiBayangJabar = Math.ceil(peta.jabar.h / 2)
  const tBayangJabar = useMemo(() => teksturBayang(lebarBayangJabar, tinggiBayangJabar), [lebarBayangJabar, tinggiBayangJabar])
  const bahanMaket = useMemo(
    () => bahanMedan({ indeks: tMaket, ukuran: ukuranMaket, palet, bayang: tBayangMaket, cahaya }),
    [tMaket, ukuranMaket, palet, tBayangMaket, cahaya],
  )
  const bahanJabar = useMemo(
    () =>
      bahanMedan({
        indeks: tJabar,
        ukuran: ukuranJabar,
        palet,
        bayang: tBayangJabar,
        cahaya,
        tenggelam: [maket.x0 + 0.05, maket.z0 + 0.05, maket.x1 - 0.05, maket.z1 - 0.05],
        dalam: 2,
        pudar: 28,
      }),
    [tJabar, ukuranJabar, palet, tBayangJabar, cahaya, maket],
  )
  useEffect(() => {
    const d = palet.image.data as Uint8Array
    d.set([206, 216, 219, 96], 0)
    peta.info.wilayah.forEach((nm, i) => {
      const w = status.get(nm)
      const rgb = w ? WARNA[w.tingkat].rgb : [190, 204, 210]
      const a = modeKec ? (nm === sorot ? 92 : 44) : nm === terpilih ? 150 : nm === sorot ? 118 : 74
      d.set([rgb[0], rgb[1], rgb[2], a], (i + 1) * 4)
    })
    d.set([190, 223, 234, 255], LAUT * 4)
    d.set([126, 196, 226, 240], WADUK * 4)
    palet.needsUpdate = true
    invalidate()
  }, [palet, peta, status, terpilih, sorot, modeKec, invalidate])
  useEffect(() => () => {
    maket.geo.dispose()
    jabar.geo.dispose()
  }, [maket, jabar])
  useEffect(() => () => {
    bahanMaket.dispose()
    bahanJabar.dispose()
  }, [bahanMaket, bahanJabar])
  useEffect(() => () => {
    tMaket.dispose()
    tJabar.dispose()
    palet.dispose()
  }, [tMaket, tJabar, palet])
  useEffect(() => () => {
    tBayangMaket.dispose()
    tBayangJabar.dispose()
  }, [tBayangMaket, tBayangJabar])

  // --- matahari dan langit: arah sinar, rona, warna latar, kabut
  const gerakRef = useRef(false)
  gerakRef.current = gerak
  const bayangSasaran = useRef(0)
  useEffect(() => {
    const [x, y, z] = suasana.matahari.arah
    cahaya.uMatahari.value.set(x, y, z, suasana.kekuatan)
    cahaya.uRona.value.set(suasana.rona[0], suasana.rona[1], suasana.rona[2], suasana.kontras)
    // Awan tipis menutup sekitar seperlima langit; bayangannya hanya ada saat matahari bersinar.
    cahaya.uAwan.value.z = 0.6
    cahaya.uAwan.value.w = suasana.kekuatan * 0.9
    cahaya.uLatar.value.copy(warnaMentah(suasana.cakrawala))
    cahaya.uLatarBawah.value.copy(warnaMentah(suasana.bawah))
    ;(scene.fog as THREE.Fog | null)?.color.set(suasana.cakrawala)
    invalidate()
  }, [suasana, cahaya, scene, invalidate])

  // --- bayangan gunung: dihitung ulang bila matahari bergeser lebih dari 0,35° atau teksturnya baru, dibagi ke beberapa bingkai
  const terhitung = useRef<{ arah: readonly number[]; tekstur: THREE.Texture } | null>(null)
  useEffect(() => {
    const arah = suasana.matahari.arah
    if (suasana.kekuatan <= 0) return
    const lalu = terhitung.current
    if (lalu && lalu.tekstur === tBayangMaket && sudutAntara(arah, lalu.arah) < 0.35) return
    const puncak = Math.max(peta.info.elev.max, peta.info.jabar.elev.max) * EXAG
    const ambilMaket = pengambilTinggi(peta.maket, maket, EXAG)
    const ambilJabar = pengambilTinggi(peta.jabar, jabar, EXAG)
    const lembarMaket: Lembar = { x0: maket.x0, z0: maket.z0, x1: maket.x1, z1: maket.z1, lebar: lebarBayangMaket, tinggi: tinggiBayangMaket, w: peta.maket.w, h: peta.maket.h }
    const lembarJabar: Lembar = { x0: jabar.x0, z0: jabar.z0, x1: jabar.x1, z1: jabar.z1, lebar: lebarBayangJabar, tinggi: tinggiBayangJabar, w: peta.jabar.w, h: peta.jabar.h }
    const hasilMaket = new Uint8Array(lembarMaket.lebar * lembarMaket.tinggi)
    const hasilJabar = new Uint8Array(lembarJabar.lebar * lembarJabar.tinggi)
    const kerja = [
      hitungBayangan(hasilMaket, lembarMaket, gabungSampler(ambilMaket, ambilJabar), arah, { puncak, sel: 0.3 }),
      hitungBayangan(hasilJabar, lembarJabar, ambilJabar, arah, { puncak, sel: 0.65 }),
    ]
    let k = 0
    let id = 0
    const lanjut = () => {
      const mulai = performance.now()
      while (k < kerja.length && performance.now() - mulai < 6) if (kerja[k].next().done) k++
      if (k < kerja.length) {
        id = window.setTimeout(lanjut, 0)
        return
      }
      ;(tBayangMaket.image.data as Uint8Array).set(hasilMaket)
      ;(tBayangJabar.image.data as Uint8Array).set(hasilJabar)
      tBayangMaket.needsUpdate = true
      tBayangJabar.needsUpdate = true
      terhitung.current = { arah, tekstur: tBayangMaket }
      bayangSasaran.current = 1
      if (!gerakRef.current) cahaya.uBayangAda.value = 1
      invalidate()
    }
    id = window.setTimeout(lanjut, 0)
    return () => window.clearTimeout(id)
  }, [suasana, peta, maket, jabar, lebarBayangMaket, tinggiBayangMaket, lebarBayangJabar, tinggiBayangJabar, tBayangMaket, tBayangJabar, cahaya, invalidate])

  // --- garis batas dan sungai
  const garis = useMemo(() => {
    const batasMaket: Titik3[] = []
    for (const bagian of Object.values(peta.info.batas)) {
      for (const g of bagian) for (let i = 0; i < g.length - 1; i++) batasMaket.push(ke3D(...g[i], 0.06), ke3D(...g[i + 1], 0.06))
    }
    const batasJabar: Titik3[] = []
    for (const bagian of Object.values(peta.info.batasJabar)) {
      for (const g0 of bagian) {
        const g = rapatkan(g0, () => 0.006)
        for (let i = 0; i < g.length - 1; i++) batasJabar.push(ke3D(...g[i], 0.1), ke3D(...g[i + 1], 0.1))
      }
    }
    const anak: Titik3[] = []
    for (const s of peta.info.sungai) for (let i = 0; i < s.titik.length - 1; i++) anak.push(ke3D(...s.titik[i], 0.1), ke3D(...s.titik[i + 1], 0.1))
    const besar = peta.info.sungaiJabar.map((s) => ({
      kunci: `${s.nama}-${s.km}`,
      utama: s.utama,
      titik: rapatkan(s.titik, (lon, lat) => (dalamKotak(peta.maket.bbox, lon, lat) ? 0.0025 : 0.006)).map(([lon, lat]) => ke3D(lon, lat, s.utama ? 0.16 : 0.13)),
    }))
    return { batasMaket, batasJabar, anak, besar }
  }, [peta, ke3D])
  const alir = useRef<(Line2 | null)[]>([])

  // --- hujan besok per wilayah
  const hujanPerIndeks = useMemo(() => {
    const arr = new Float32Array(256)
    for (const w of wilayah) {
      const k = indeks.get(w.nama)
      if (k) arr[k] = w.hujan.find(([t]) => t === besok)?.[1] ?? 0
    }
    return arr
  }, [wilayah, indeks, besok])

  // --- kecamatan: dimuat saat mode Kecamatan pertama kali dibuka
  const [dataKec, setDataKec] = useState<DataKecamatan | null>(null)
  useEffect(() => {
    if (!modeKec || dataKec) return
    let hidup = true
    muatKecamatan()
      .then((d) => hidup && setDataKec(d))
      .catch(() => {})
    return () => {
      hidup = false
    }
  }, [modeKec, dataKec])
  const kTerpilih = indeks.get(terpilih) ?? 0
  const tampilKec = modeKec && dataKec !== null
  const daftarKec = useMemo(
    () => (dataKec ? dataKec.kec.flatMap((k, i) => (k.kab === kTerpilih - 1 ? [i] : [])) : []),
    [dataKec, kTerpilih],
  )
  const kecAktif = dataKec && kecamatan !== null && dataKec.kec[kecamatan]?.kab === kTerpilih - 1 ? kecamatan : null
  // Garis dan label kecamatan menempel di permukaan keping wilayah terpilih yang terangkat.
  const medanTerpilih = dalamMaketNama(terpilih) ? maket : jabar
  const diKeping = useCallback(
    (lon: number, lat: number, naik: number): Titik3 => {
      const x = pr.keX(lon)
      const z = pr.keZ(lat)
      return [x, Math.max(medanTerpilih.tinggiDi(x, z), 0) + naik, z]
    },
    [pr, medanTerpilih],
  )
  const langkahKec = medanTerpilih === maket ? 0.0025 : 0.005
  const segmen = useCallback(
    (garis: LonLat[][], naik: number) => {
      const hasil: Titik3[] = []
      for (const g0 of garis) {
        const g = rapatkan(g0, () => langkahKec)
        for (let i = 0; i < g.length - 1; i++) hasil.push(diKeping(...g[i], naik), diKeping(...g[i + 1], naik))
      }
      return hasil
    },
    [diKeping, langkahKec],
  )
  const garisKec = useMemo(
    () => (tampilKec && dataKec ? segmen(dataKec.busur.filter((_, j) => dataKec.dalam[j] === kTerpilih - 1), 0.12) : []),
    [tampilKec, dataKec, kTerpilih, segmen],
  )
  const garisPilih = useMemo(
    () => (dataKec && kecAktif !== null ? segmen(dataKec.kec[kecAktif].cincin.map((c) => [...c, c[0]]), 0.16) : null),
    [dataKec, kecAktif, segmen],
  )
  const garisSorot = useMemo(
    () => (dataKec && sorotKec !== null && sorotKec !== kecAktif ? segmen(dataKec.kec[sorotKec].cincin.map((c) => [...c, c[0]]), 0.14) : null),
    [dataKec, sorotKec, kecAktif, segmen],
  )
  const labelKec = useMemo<LabelKec[]>(
    () =>
      tampilKec && dataKec
        ? daftarKec.map((i) => {
            const k = dataKec.kec[i]
            return { indeks: i, nama: k.nama, titik: diKeping(k.label[0], k.label[1], 0.3), luas: k.luas }
          })
        : [],
    [tampilKec, dataKec, daftarKec, diKeping],
  )

  // --- pandangan kamera
  const kotakJabar = useMemo(() => {
    const k = new THREE.Box3()
    for (const inf of Object.values(peta.info.info)) {
      k.expandByPoint(new THREE.Vector3(pr.keX(inf.kotak[0]), 0, pr.keZ(inf.kotak[1])))
      k.expandByPoint(new THREE.Vector3(pr.keX(inf.kotak[2]), 3, pr.keZ(inf.kotak[3])))
    }
    return k
  }, [peta, pr])
  const lebarBebas = size.width - ruang.kiri - ruang.kanan
  const tinggiBebas = size.height - ruang.atas - ruang.bawah
  const phiWilayah = Math.min(Math.max(0.62 + 0.25 * (lebarBebas / Math.max(tinggiBebas, 1)), 0.8), 1.0)
  const tujuan = useMemo<Pandang>(() => {
    const inf = peta.info.info[terpilih]
    if (seluruhJabar || !inf) {
      const sasaran = kotakJabar.getCenter(new THREE.Vector3()).setY(0)
      return { sasaran, phi: 0.62, theta: 0, jarak: jarakPas(kotakJabar, sasaran, 0.62, 0, size.width, size.height, ruang) }
    }
    // Mode Kecamatan membingkai lebih rapat dan lebih tegak supaya nama-nama terbaca; kecamatan terpilih dibingkai
    // bersama tetangganya.
    const kk = modeKec && dataKec && kecAktif !== null ? dataKec.kec[kecAktif] : null
    const [lon0, latN, lon1, latS] = kk ? kk.kotak : inf.kotak
    const [minLebar, minDalam] = kk ? [7, 5.5] : modeKec ? [16, 12] : [34, 26]
    const phi = modeKec ? Math.min(phiWilayah, 0.66) : phiWilayah
    const cx = (pr.keX(lon0) + pr.keX(lon1)) / 2
    const cz = (pr.keZ(latN) + pr.keZ(latS)) / 2
    const lebar = Math.max(pr.keX(lon1) - pr.keX(lon0), minLebar)
    const dalam = Math.max(pr.keZ(latS) - pr.keZ(latN), minDalam)
    const h = Math.max(tinggiDi(cx, cz), 0)
    // Kecamatan dibingkai dengan tinggi medannya sendiri; puncak tertinggi kab/kota membuat kamera terlalu jauh.
    const [y0, y1] = kk ? [h - 0.5, h + 3] : [0, inf.tinggi * EXAG + 3]
    const kotak = new THREE.Box3(new THREE.Vector3(cx - lebar / 2, y0, cz - dalam / 2), new THREE.Vector3(cx + lebar / 2, y1, cz + dalam / 2))
    const sasaran = new THREE.Vector3(cx, h, cz)
    return { sasaran, phi, theta: 0, jarak: jarakPas(kotak, sasaran, phi, 0, size.width, size.height, ruang) }
  }, [peta, pr, terpilih, seluruhJabar, kotakJabar, tinggiDi, phiWilayah, size.width, size.height, ruang, modeKec, dataKec, kecAktif])
  const kunciKamera = seluruhJabar ? 'jabar' : modeKec ? `${terpilih}|kec|${tampilKec && kecAktif !== null ? kecAktif : ''}` : terpilih
  const awal = useMemo<Pandang>(() => {
    const sasaran = kotakJabar.getCenter(new THREE.Vector3()).setY(0)
    return { sasaran, phi: 0.03, theta: -0.42, jarak: jarakPas(kotakJabar, sasaran, 0.03, -0.42, size.width, size.height, ruang) * 1.04 }
  }, [kotakJabar, size.width, size.height, ruang])
  const angkat = Math.min(Math.max(tujuan.jarak * 0.011, 1.2), 5)

  // --- keping wilayah terpilih (yang lama turun, yang baru naik)
  const [daftarKeping, setDaftarKeping] = useState<{ id: number; nama: string; turun: boolean }[]>([])
  const idKeping = useRef(0)
  useEffect(() => {
    setDaftarKeping((lama) => [...lama.map((k) => ({ ...k, turun: true })), { id: ++idKeping.current, nama: terpilih, turun: false }])
  }, [terpilih])
  const dalamMaket = dalamMaketNama

  // --- sorot dan klik dengan penembak sinar medan
  const puncakMedan = Math.max(peta.info.elev.max, peta.info.jabar.elev.max) * EXAG + 0.5
  const pilihRef = useRef(onPilih)
  pilihRef.current = onPilih
  const kecRef = useRef({ onKecamatan, tampilKec, dataKec, daftarKec, kTerpilih, angkat })
  kecRef.current = { onKecamatan, tampilKec, dataKec, daftarKec, kTerpilih, angkat }
  useEffect(() => {
    const el = gl.domElement
    const sinar = new THREE.Raycaster()
    const ndc = new THREE.Vector2()
    let tekan: { x: number; y: number } | null = null
    let antre = 0
    // Wilayah terpilih terangkat dari peta, jadi sinar diuji terhadap permukaan yang memang terlihat.
    const tinggiTerlihat = (x: number, z: number) => {
      const { kTerpilih: kt, angkat: a } = kecRef.current
      const h = tinggiDi(x, z)
      return kt && wilayahDiTitik(peta.maket, peta.jabar, pr, x, z) === kt ? h + a : h
    }
    const cari = (e: PointerEvent): { nm: string | null; kec: number } | null => {
      const r = el.getBoundingClientRect()
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
      sinar.setFromCamera(ndc, camera)
      const s = kecRef.current
      const p = tembakMedan(sinar.ray, tinggiTerlihat, puncakMedan + s.angkat)
      if (!p) return null
      const k = wilayahDiTitik(peta.maket, peta.jabar, pr, p.x, p.z)
      const nm = k > 0 ? peta.info.wilayah[k - 1] : null
      const kec = s.tampilKec && s.dataKec && k === s.kTerpilih ? kecamatanDi(s.dataKec, s.daftarKec, pr.keLon(p.x), pr.keLat(p.z)) : -1
      return { nm, kec }
    }
    const gerakPointer = (e: PointerEvent) => {
      if (!interaktif || e.pointerType === 'touch') return
      if (tekan && Math.hypot(e.clientX - tekan.x, e.clientY - tekan.y) > 4) return
      cancelAnimationFrame(antre)
      antre = requestAnimationFrame(() => {
        const h = cari(e)
        const kec = h && h.kec >= 0 ? h.kec : null
        const nm = h && kec === null ? h.nm : null
        setSorot((lama) => (lama === nm ? lama : nm))
        setSorotKec((lama) => (lama === kec ? lama : kec))
        el.style.cursor = h?.nm ? 'pointer' : ''
      })
    }
    const turun = (e: PointerEvent) => {
      tekan = { x: e.clientX, y: e.clientY }
    }
    const naik = (e: PointerEvent) => {
      if (tekan && Math.hypot(e.clientX - tekan.x, e.clientY - tekan.y) < 6) {
        const h = cari(e)
        if (h && h.kec >= 0) kecRef.current.onKecamatan(h.kec)
        else if (h?.nm) pilihRef.current(h.nm)
      }
      tekan = null
    }
    const keluar = () => {
      cancelAnimationFrame(antre)
      tekan = null
      setSorot(null)
      setSorotKec(null)
      el.style.cursor = ''
    }
    el.addEventListener('pointermove', gerakPointer)
    el.addEventListener('pointerdown', turun)
    el.addEventListener('pointerup', naik)
    el.addEventListener('pointerleave', keluar)
    el.addEventListener('pointercancel', keluar)
    return () => {
      cancelAnimationFrame(antre)
      el.removeEventListener('pointermove', gerakPointer)
      el.removeEventListener('pointerdown', turun)
      el.removeEventListener('pointerup', naik)
      el.removeEventListener('pointerleave', keluar)
      el.removeEventListener('pointercancel', keluar)
    }
  }, [gl, camera, tinggiDi, puncakMedan, peta, pr, interaktif])

  useEffect(() => {
    onSiap?.()
  }, [onSiap])

  // OrbitControls memasang touch-action: none setiap kali tersambung, dan sambungannya pindah dari canvas ke
  // wadahnya begitu sumber event siap. Di layar sentuh itu membuat halaman tidak bisa digulir dari atas maket,
  // jadi dikembalikan ke pan-y sesudah setiap sambungan: gerak tegak untuk browser, gerak mendatar untuk memutar.
  const sambungan = useThree((s) => s.events.connected)
  useEffect(() => {
    const el = kontrol.current?.domElement
    if (el) el.style.touchAction = interaktif && !sentuh ? 'none' : 'pan-y'
  }, [interaktif, sentuh, sambungan])

  // --- per bingkai: kabut, kilau air, aliran sungai, jarak pandang
  useFrame((s, dt) => {
    const d = kondisi.current.jarak
    const kabut = scene.fog as THREE.Fog | null
    if (kabut) {
      kabut.near = d * 0.95
      kabut.far = d * 2.5
    }
    cahaya.uTinggiLayar.value = s.gl.domElement.height
    // Bayangan gunung memudar masuk sekitar satu detik setelah selesai dihitung.
    if (cahaya.uBayangAda.value < bayangSasaran.current) {
      cahaya.uBayangAda.value = gerak ? Math.min(bayangSasaran.current, cahaya.uBayangAda.value + dt * 0.9) : bayangSasaran.current
    }
    if (gerak) {
      const t = s.clock.elapsedTime
      bahanMaket.uniforms.uWaktu.value = t
      bahanJabar.uniforms.uWaktu.value = t
      // Awan bergerak pelan ke timur, searah angin muson barat bulan Desember.
      cahaya.uAwan.value.x -= dt * 0.042
      cahaya.uAwan.value.y -= dt * 0.01
      const skala = 150 / d
      alir.current.forEach((l, i) => {
        if (!l) return
        const m = l.material as LineMaterial
        m.dashScale = skala
        m.dashOffset -= dt * (garis.besar[i]?.utama ? 2.4 : 1.6)
      })
    }
    const dekatBaru = dekat ? d < 430 : d < 370
    if (dekatBaru !== dekat) setDekat(dekatBaru)
  })

  const sorotInfo = sorot && sorot !== terpilih && !(dekat && TIANG[sorot]) ? status.get(sorot) : undefined
  const sorotLabel = sorot ? peta.info.info[sorot]?.label : undefined
  const tinggiPin = (nm: string) => TIANG[nm]?.tinggi ?? Math.min(Math.max(tujuan.jarak * 0.05, 6), 18)

  return (
    <>
      <OrbitControls
        ref={kontrol}
        makeDefault
        enablePan={false}
        enableZoom={false}
        enableDamping
        dampingFactor={0.08}
        rotateSpeed={0.5}
        minPolarAngle={0.2}
        maxPolarAngle={1.25}
        onChange={() => {
          if (kontrol.current && onArah) onArah(kontrol.current.getAzimuthalAngle())
        }}
      />
      <Kamera
        tujuan={tujuan}
        kunci={kunciKamera}
        awal={awal}
        kurangiGerak={kurangiGerak}
        interaktif={interaktif}
        kondisi={kondisi}
        ruang={ruang}
        onArah={onArah}
        onIntroSelesai={() => setIntroSelesai(true)}
      />

      {/* Maket digambar lebih dulu supaya relief Jawa Barat di bawahnya langsung ditolak uji kedalaman */}
      <mesh geometry={maket.geo} material={bahanMaket} renderOrder={-1} />
      <mesh geometry={jabar.geo} material={bahanJabar} />

      <Line points={garis.batasJabar} segments color="#0B1F33" lineWidth={1} transparent opacity={0.2} />
      <Line points={garis.batasMaket} segments color="#0B1F33" lineWidth={1} transparent opacity={0.26} />
      {garis.anak.length > 0 && <Line points={garis.anak} segments color="#2A8BC4" lineWidth={1.3} transparent opacity={0.85} />}
      {garis.besar.map((s, i) => (
        <group key={s.kunci}>
          <Line points={s.titik} color={s.utama ? '#1D7FB8' : '#3B93C6'} lineWidth={s.utama ? 3.2 : 1.8} transparent opacity={s.utama ? 1 : 0.85} />
          <Line
            ref={(el: Line2 | null) => {
              alir.current[i] = el
            }}
            points={s.titik}
            color="#E3F5FC"
            lineWidth={s.utama ? 1.6 : 1}
            dashed
            dashSize={1.1}
            gapSize={3.4}
            transparent
            opacity={gerak ? 0.95 : 0}
            renderOrder={2}
          />
        </group>
      ))}

      {daftarKeping.map((item) => {
        const w = status.get(item.nama)
        const k = indeks.get(item.nama)
        if (!w || !k) return null
        const diMaket = dalamMaket(item.nama)
        const inf = peta.info.info[item.nama]
        const label = TIANG[item.nama] ? peta.info.label[item.nama] ?? inf.label : inf.label
        return (
          <KepingWilayah
            key={item.id}
            medan={diMaket ? maket : jabar}
            k={k}
            tingkat={w.tingkat}
            indeks={diMaket ? tMaket : tJabar}
            palet={palet}
            ukuran={diMaket ? ukuranMaket : ukuranJabar}
            bayang={diMaket ? tBayangMaket : tBayangJabar}
            cahaya={cahaya}
            tipis={modeKec}
            angkat={angkat}
            turun={item.turun}
            gerak={gerak && introSelesai}
            onHilang={() => setDaftarKeping((lama) => lama.filter((x) => x.id !== item.id))}
          >
            <Pin
              dasar={ke3D(label[0], label[1], 0)}
              tinggi={tinggiPin(item.nama)}
              sisi={TIANG[item.nama]?.sisi ?? 'tengah'}
              aktif
              ringan={ringan}
              w={w}
              onPilih={onPilih}
              batasKiri={ruang.kiri - 16}
              sembunyi={modeKec}
            />
            {tampilKec && item.nama === terpilih && (
              <>
                {garisKec.length > 0 && <Line points={garisKec} segments color="#0B1F33" lineWidth={1} transparent opacity={0.55} />}
                {garisSorot && <Line points={garisSorot} segments color="#0B1F33" lineWidth={2} transparent opacity={0.8} />}
                {garisPilih && (
                  <>
                    {/* Keduanya transparan supaya digambar berurutan; lapis putih tidak menulis kedalaman, jadi garis gelap
                        di atasnya tidak terpotong-potong */}
                    <Line points={garisPilih} segments color="#FFFFFF" lineWidth={5.5} transparent opacity={0.9} depthWrite={false} />
                    <Line points={garisPilih} segments color="#0B1F33" lineWidth={2.6} transparent />
                  </>
                )}
                <LabelKecamatan label={labelKec} terpilih={kecAktif} sorot={sorotKec} batasKiri={ruang.kiri - 16} />
              </>
            )}
          </KepingWilayah>
        )
      })}

      {dekat &&
        !ringan &&
        wilayah
          .filter((w) => w.bandungRaya && w.nama !== terpilih && peta.info.label[w.nama])
          .map((w) => (
            <Pin
              key={w.nama}
              dasar={ke3D(...peta.info.label[w.nama], 0)}
              tinggi={TIANG[w.nama]?.tinggi ?? 6}
              sisi={TIANG[w.nama]?.sisi ?? 'tengah'}
              aktif={false}
              ringan={ringan}
              w={w}
              onPilih={onPilih}
              batasKiri={ruang.kiri - 16}
              sembunyi={modeKec}
            />
          ))}

      <Html
        position={sorotLabel ? ke3D(sorotLabel[0], sorotLabel[1], 2.5) : [0, -500, 0]}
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

      {!kurangiGerak && !modeKec && <Hujan jabar={jabar} hujanPerIndeks={hujanPerIndeks} kondisi={kondisi} ringan={ringan} />}
    </>
  )
}

export default function Diorama(props: PropsDiorama) {
  const [peta, setPeta] = useState<Peta | null>(null)
  const [galat, setGalat] = useState(false)
  // Resolusi diturunkan otomatis bila laju gambar di perangkat ini terlalu rendah.
  const [dpr, setDpr] = useState(() => Math.min(window.devicePixelRatio || 1, props.ringan ? 1.5 : 2))
  useEffect(() => {
    let hidup = true
    muatPeta().then((p) => hidup && setPeta(p)).catch(() => hidup && setGalat(true))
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
      dpr={dpr}
      frameloop={props.aktif && !props.kurangiGerak ? 'always' : 'demand'}
      camera={{ fov: 30, near: 2, far: 8000, position: [0, 900, 20] }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      style={{ touchAction: props.interaktif && !props.sentuh ? 'none' : 'pan-y' }}
    >
      <fog attach="fog" args={[WARNA_KABUT, 300, 900]} />
      <PerformanceMonitor bounds={() => [50, 60]} flipflops={3} onDecline={() => setDpr((d) => Math.max(1, d - 0.5))} onFallback={() => setDpr(1)} />
      {peta && <Adegan peta={peta} {...props} />}
    </Canvas>
  )
}
