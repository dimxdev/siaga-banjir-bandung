/**
 * Geometri medan dari grid elevasi, pengambil tinggi untuk menempelkan garis ke medan,
 * keping wilayah yang bisa diangkat, dan penembak sinar khusus medan (lebih cepat dari raycast segitiga).
 */
import * as THREE from 'three'
import { EXAG, LAUT, WADUK, dalamKotak, type Grid, type Proyeksi } from './peta'

export type Medan = {
  grid: Grid
  geo: THREE.BufferGeometry
  langkah: number
  kol: number
  bar: number
  /** jumlah titik permukaan; titik sesudahnya milik rok tepi */
  nPermukaan: number
  /** batas adegan: x barat, z utara, x timur, z selatan */
  x0: number
  z0: number
  x1: number
  z1: number
  tinggiDi: (x: number, z: number) => number
}

/** Kolom grid asli untuk titik ke-i dari mesh yang dijarangkan; titik terakhir selalu di tepi grid. */
const indeksGrid = (i: number, langkah: number, n: number) => Math.min(i * langkah, n - 1)

export function bangunMedan(grid: Grid, pr: Proyeksi, langkah: number, rok = 0): Medan {
  const { w, h, bbox, elev } = grid
  const kol = Math.ceil((w - 1) / langkah) + 1
  const bar = Math.ceil((h - 1) / langkah) + 1
  const n = kol * bar
  const x0 = pr.keX(bbox[0])
  const x1 = pr.keX(bbox[2])
  const z0 = pr.keZ(bbox[1])
  const z1 = pr.keZ(bbox[3])

  const tepi: number[] = []
  if (rok > 0) {
    for (let i = 0; i < kol; i++) tepi.push(i)
    for (let j = 1; j < bar; j++) tepi.push(j * kol + kol - 1)
    for (let i = kol - 2; i >= 0; i--) tepi.push((bar - 1) * kol + i)
    for (let j = bar - 2; j > 0; j--) tepi.push(j * kol)
  }
  const total = n + tepi.length * 2
  const pos = new Float32Array(total * 3)
  const uv = new Float32Array(total * 2)
  const tinggi = new Float32Array(n)
  const gx = new Float32Array(kol)
  const gz = new Float32Array(bar)
  for (let i = 0; i < kol; i++) gx[i] = indeksGrid(i, langkah, w)
  for (let j = 0; j < bar; j++) gz[j] = indeksGrid(j, langkah, h)
  for (let j = 0; j < bar; j++) {
    const z = z0 + (gz[j] / (h - 1)) * (z1 - z0)
    for (let i = 0; i < kol; i++) {
      const v = j * kol + i
      const y = elev[gz[j] * w + gx[i]] * EXAG
      tinggi[v] = y
      pos[v * 3] = x0 + (gx[i] / (w - 1)) * (x1 - x0)
      pos[v * 3 + 1] = y
      pos[v * 3 + 2] = z
      uv[v * 2] = (gx[i] + 0.5) / w
      uv[v * 2 + 1] = (gz[j] + 0.5) / h
    }
  }
  const idx: number[] = []
  for (let j = 0; j < bar - 1; j++) {
    for (let i = 0; i < kol - 1; i++) {
      const a = j * kol + i
      const b = a + 1
      const c = a + kol
      const d = c + 1
      idx.push(a, c, b, b, c, d)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos.subarray(0, n * 3), 3))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  const nrmPermukaan = geo.getAttribute('normal').array as Float32Array

  // Rok tepi: dinding pendek berwarna medan yang menutup celah antara maket dan relief di sekitarnya.
  const nrm = new Float32Array(total * 3)
  nrm.set(nrmPermukaan)
  for (let s = 0; s < tepi.length; s++) {
    const v = tepi[s]
    const atas = n + s * 2
    const bawah = atas + 1
    for (const [t, dy] of [[atas, 0], [bawah, -rok]] as const) {
      pos[t * 3] = pos[v * 3]
      pos[t * 3 + 1] = pos[v * 3 + 1] + dy
      pos[t * 3 + 2] = pos[v * 3 + 2]
      nrm.set(nrmPermukaan.subarray(v * 3, v * 3 + 3), t * 3)
      uv[t * 2] = uv[v * 2]
      uv[t * 2 + 1] = uv[v * 2 + 1]
    }
  }
  for (let s = 0; s < tepi.length; s++) {
    const p = n + s * 2
    const q = n + ((s + 1) % tepi.length) * 2
    idx.push(p, q, q + 1, p, q + 1, p + 1)
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  geo.setIndex(idx)
  geo.computeBoundingSphere()

  const tinggiDi = (x: number, z: number) => {
    const fx = Math.min(Math.max((((x - x0) / (x1 - x0)) * (w - 1)) / langkah, 0), kol - 1.0001)
    const fz = Math.min(Math.max((((z - z0) / (z1 - z0)) * (h - 1)) / langkah, 0), bar - 1.0001)
    const i = Math.floor(fx)
    const j = Math.floor(fz)
    const tx = fx - i
    const tz = fz - j
    const a = tinggi[j * kol + i]
    const b = tinggi[j * kol + i + 1]
    const c = tinggi[(j + 1) * kol + i]
    const d = tinggi[(j + 1) * kol + i + 1]
    const bilinear = a * (1 - tx) * (1 - tz) + b * tx * (1 - tz) + c * (1 - tx) * tz + d * tx * tz
    // Sedikit dinaikkan ke arah titik tertinggi sel supaya garis tidak tenggelam di bawah segitiga medan.
    return bilinear * 0.85 + Math.max(a, b, c, d) * 0.15
  }
  return { grid, geo, langkah, kol, bar, nPermukaan: n, x0, z0, x1, z1, tinggiDi }
}

export const dalamMedan = (m: Medan, x: number, z: number) => x >= m.x0 && x <= m.x1 && z >= m.z0 && z <= m.z1

// ----------------------------------------------------------------------------- keping wilayah terangkat
type Titik = { x: number; y: number; z: number; nx: number; ny: number; nz: number; u: number; v: number }

export type Keping = {
  atas: THREE.BufferGeometry
  dinding: THREE.BufferGeometry
  /** pasangan titik garis tepi atas, untuk LineSegments */
  tepi: [number, number, number][]
  /** tinggi tertinggi permukaan keping, sebelum diangkat */
  puncak: number
}

/**
 * Memotong segitiga medan sepanjang garis 0,5 dari masker wilayah yang dihaluskan (marching triangles),
 * sehingga tepi keping mulus walau grid-nya kasar.
 */
export function bangunKeping(m: Medan, k: number): Keping | null {
  const { grid, kol, bar, langkah } = m
  const pos = m.geo.getAttribute('position').array as Float32Array
  const nrm = m.geo.getAttribute('normal').array as Float32Array
  const uvs = m.geo.getAttribute('uv').array as Float32Array
  // Hanya kotak pembatas wilayah yang diproses: titik di luarnya tidak mungkin mencapai ambang 0,5 setelah dihaluskan
  // (paling tinggi 1/3), jadi hasilnya sama dengan menyisir seluruh grid, tetapi jauh lebih cepat untuk wilayah kecil.
  const biner = new Uint8Array(kol * bar)
  let iMin = kol
  let iMaks = -1
  let jMin = bar
  let jMaks = -1
  for (let j = 0; j < bar; j++) {
    const baris = indeksGrid(j, langkah, grid.h) * grid.w
    for (let i = 0; i < kol; i++) {
      if (grid.masker[baris + indeksGrid(i, langkah, grid.w)] !== k) continue
      biner[j * kol + i] = 1
      if (i < iMin) iMin = i
      if (i > iMaks) iMaks = i
      if (j < jMin) jMin = j
      if (j > jMaks) jMaks = j
    }
  }
  if (iMaks < 0) return null
  // Haluskan dengan kernel 1-2-1 supaya garis potong tidak bergerigi mengikuti sel grid.
  const f = new Float32Array(kol * bar)
  for (let j = Math.max(0, jMin - 1); j <= Math.min(bar - 1, jMaks + 1); j++) {
    for (let i = Math.max(0, iMin - 1); i <= Math.min(kol - 1, iMaks + 1); i++) {
      let s = 0
      let bobot = 0
      for (let dj = -1; dj <= 1; dj++) {
        const jj = j + dj
        if (jj < 0 || jj >= bar) continue
        for (let di = -1; di <= 1; di++) {
          const ii = i + di
          if (ii < 0 || ii >= kol) continue
          const b = (2 - Math.abs(di)) * (2 - Math.abs(dj))
          s += biner[jj * kol + ii] * b
          bobot += b
        }
      }
      f[j * kol + i] = s / bobot
    }
  }

  const titik = (v: number): Titik => ({
    x: pos[v * 3], y: pos[v * 3 + 1], z: pos[v * 3 + 2],
    nx: nrm[v * 3], ny: nrm[v * 3 + 1], nz: nrm[v * 3 + 2],
    u: uvs[v * 2], v: uvs[v * 2 + 1],
  })
  const antara = (a: Titik, b: Titik, t: number): Titik => ({
    x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t,
    nx: a.nx + (b.nx - a.nx) * t, ny: a.ny + (b.ny - a.ny) * t, nz: a.nz + (b.nz - a.nz) * t,
    u: a.u + (b.u - a.u) * t, v: a.v + (b.v - a.v) * t,
  })

  // Permukaan atas memakai indeks: titik medan yang dipakai beberapa segitiga cukup disalin sekali.
  const aPos: number[] = []
  const aNrm: number[] = []
  const aUv: number[] = []
  const aIdx: number[] = []
  const nomor = new Int32Array(kol * bar).fill(-1)
  let jumlah = 0
  const dPos: number[] = []
  const dNrm: number[] = []
  const dBawah: number[] = []
  const tepi: [number, number, number][] = []
  let puncak = 0
  const ambil = (v: number) => {
    if (nomor[v] < 0) {
      nomor[v] = jumlah++
      const y = pos[v * 3 + 1]
      aPos.push(pos[v * 3], y, pos[v * 3 + 2])
      aNrm.push(nrm[v * 3], nrm[v * 3 + 1], nrm[v * 3 + 2])
      aUv.push(uvs[v * 2], uvs[v * 2 + 1])
      if (y > puncak) puncak = y
    }
    return nomor[v]
  }
  // Titik potong di sisi segitiga selalu titik baru.
  const tambah = (t: Titik) => {
    aPos.push(t.x, t.y, t.z)
    aNrm.push(t.nx, t.ny, t.nz)
    aUv.push(t.u, t.v)
    if (t.y > puncak) puncak = t.y
    return jumlah++
  }
  const ISO = 0.5
  const potongSegitiga = (va: number, vb: number, vc: number) => {
    const fa = f[va]
    const fb = f[vb]
    const fc = f[vc]
    if (fa < ISO && fb < ISO && fc < ISO) return
    if (fa >= ISO && fb >= ISO && fc >= ISO) {
      aIdx.push(ambil(va), ambil(vb), ambil(vc))
      return
    }
    const vs = [va, vb, vc]
    const fs = [fa, fb, fc]
    const poli: Titik[] = []
    const nomorPoli: number[] = []
    const potong: Titik[] = []
    for (let e = 0; e < 3; e++) {
      const fi = fs[e]
      const fj = fs[(e + 1) % 3]
      if (fi >= ISO) {
        poli.push(titik(vs[e]))
        nomorPoli.push(ambil(vs[e]))
      }
      if (fi >= ISO !== fj >= ISO) {
        const t = antara(titik(vs[e]), titik(vs[(e + 1) % 3]), (ISO - fi) / (fj - fi))
        poli.push(t)
        nomorPoli.push(tambah(t))
        potong.push(t)
      }
    }
    for (let s = 1; s < poli.length - 1; s++) aIdx.push(nomorPoli[0], nomorPoli[s], nomorPoli[s + 1])
    if (potong.length !== 2) return
    const [p, q] = potong
    let cx = 0
    let cz = 0
    for (const t of poli) {
      cx += t.x / poli.length
      cz += t.z / poli.length
    }
    let nx = q.z - p.z
    let nz = -(q.x - p.x)
    if (nx * ((p.x + q.x) / 2 - cx) + nz * ((p.z + q.z) / 2 - cz) < 0) {
      nx = -nx
      nz = -nz
    }
    const l = Math.hypot(nx, nz) || 1
    for (const [t, bawah] of [[p, 0], [q, 0], [q, 1], [p, 0], [q, 1], [p, 1]] as const) {
      dPos.push(t.x, t.y, t.z)
      dNrm.push(nx / l, 0, nz / l)
      dBawah.push(bawah)
    }
    tepi.push([p.x, p.y + 0.05, p.z], [q.x, q.y + 0.05, q.z])
  }
  for (let j = Math.max(0, jMin - 1); j <= Math.min(bar - 2, jMaks); j++) {
    for (let i = Math.max(0, iMin - 1); i <= Math.min(kol - 2, iMaks); i++) {
      const a = j * kol + i
      const b = a + 1
      const c = a + kol
      const d = c + 1
      const fa = f[a]
      const fb = f[b]
      const fc = f[c]
      const fd = f[d]
      // Sel yang utuh di dalam atau utuh di luar wilayah (hampir semuanya) tidak perlu dipotong.
      if (fa >= ISO && fb >= ISO && fc >= ISO && fd >= ISO) {
        const na = ambil(a)
        const nc = ambil(c)
        const nb = ambil(b)
        aIdx.push(na, nc, nb, nb, nc, ambil(d))
        continue
      }
      if (fa < ISO && fb < ISO && fc < ISO && fd < ISO) continue
      potongSegitiga(a, c, b)
      potongSegitiga(b, c, d)
    }
  }
  const atas = new THREE.BufferGeometry()
  atas.setAttribute('position', new THREE.Float32BufferAttribute(aPos, 3))
  atas.setAttribute('normal', new THREE.Float32BufferAttribute(aNrm, 3))
  atas.setAttribute('uv', new THREE.Float32BufferAttribute(aUv, 2))
  atas.setIndex(aIdx)
  const dinding = new THREE.BufferGeometry()
  dinding.setAttribute('position', new THREE.Float32BufferAttribute(dPos, 3))
  dinding.setAttribute('normal', new THREE.Float32BufferAttribute(dNrm, 3))
  dinding.setAttribute('aBawah', new THREE.Float32BufferAttribute(dBawah, 1))
  return { atas, dinding, tepi, puncak }
}

// ----------------------------------------------------------------------------- penembak sinar
/**
 * Titik pertama tempat sinar menyentuh medan. Berjalan sepanjang sinar dengan langkah kecil lalu
 * dipertajam dengan pembagian dua; jauh lebih ringan daripada menguji ratusan ribu segitiga.
 */
export function tembakMedan(sinar: THREE.Ray, tinggiDi: (x: number, z: number) => number, puncak: number) {
  const o = sinar.origin
  const d = sinar.direction
  let t = 0
  if (o.y > puncak) {
    if (d.y >= -1e-4) return null
    t = (puncak - o.y) / d.y
  }
  const p = new THREE.Vector3()
  const selisih = (tt: number) => {
    sinar.at(tt, p)
    return p.y - tinggiDi(p.x, p.z)
  }
  let sebelum = t
  if (selisih(t) <= 0) return sinar.at(t, p).clone()
  for (let k = 0; k < 4000; k++) {
    const langkah = Math.max(0.12, t * 0.0015)
    t += langkah
    if (selisih(t) <= 0) {
      let lo = sebelum
      let hi = t
      for (let b = 0; b < 18; b++) {
        const mid = (lo + hi) / 2
        if (selisih(mid) <= 0) hi = mid
        else lo = mid
      }
      return sinar.at(hi, p).clone()
    }
    if (p.y < -2) return null
    sebelum = t
  }
  return null
}

/** Indeks wilayah yang berlaku di sebuah titik, dengan maket diutamakan di wilayahnya. */
export function wilayahDiTitik(maket: Grid, jabar: Grid, pr: Proyeksi, x: number, z: number) {
  const lon = pr.keLon(x)
  const lat = pr.keLat(z)
  const g = dalamKotak(maket.bbox, lon, lat) ? maket : jabar
  const i = Math.round(((lon - g.bbox[0]) / (g.bbox[2] - g.bbox[0])) * (g.w - 1))
  const j = Math.round(((g.bbox[1] - lat) / (g.bbox[1] - g.bbox[3])) * (g.h - 1))
  if (i < 0 || j < 0 || i >= g.w || j >= g.h) return -1
  const k = g.masker[j * g.w + i]
  return k === LAUT || k === WADUK ? -1 : k
}

/** Potongan grid pada titik grid i0..i1 dan j0..j1, ikut memotong data tambahan yang sejajar grid. */
export function potongGrid(g: Grid, i0: number, i1: number, j0: number, j1: number, tambahan: Uint8Array) {
  const w = i1 - i0 + 1
  const h = j1 - j0 + 1
  const elev = new Uint16Array(w * h)
  const masker = new Uint8Array(w * h)
  const lain = new Uint8Array(w * h)
  for (let j = 0; j < h; j++) {
    const a = (j0 + j) * g.w + i0
    elev.set(g.elev.subarray(a, a + w), j * w)
    masker.set(g.masker.subarray(a, a + w), j * w)
    lain.set(tambahan.subarray(a, a + w), j * w)
  }
  const lon = (i: number) => g.bbox[0] + (i / (g.w - 1)) * (g.bbox[2] - g.bbox[0])
  const lat = (j: number) => g.bbox[1] - (j / (g.h - 1)) * (g.bbox[1] - g.bbox[3])
  const grid: Grid = { w, h, bbox: [lon(i0), lat(j0), lon(i1), lat(j1)], elev, masker }
  return { grid, tambahan: lain }
}

/** Dinding tegak di keempat sisi medan sampai alas rata, untuk tampilan maket berbentuk balok. */
export function bangunDindingBalok(m: Medan, alas: number) {
  const pos = m.geo.getAttribute('position').array as Float32Array
  const { kol, bar } = m
  const sisi: [number[], [number, number, number]][] = [
    [Array.from({ length: kol }, (_, i) => i), [0, 0, -1]],
    [Array.from({ length: bar }, (_, j) => j * kol + kol - 1), [1, 0, 0]],
    [Array.from({ length: kol }, (_, i) => (bar - 1) * kol + (kol - 1 - i)), [0, 0, 1]],
    [Array.from({ length: bar }, (_, j) => (bar - 1 - j) * kol), [-1, 0, 0]],
  ]
  const p: number[] = []
  const nrm: number[] = []
  const bawah: number[] = []
  const idx: number[] = []
  for (const [titik, n] of sisi) {
    const awal = p.length / 3
    for (const v of titik) {
      p.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2], pos[v * 3], alas, pos[v * 3 + 2])
      nrm.push(...n, ...n)
      bawah.push(0, 1)
    }
    for (let s = 0; s < titik.length - 1; s++) {
      const a = awal + s * 2
      idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3))
  geo.setAttribute('aBawah', new THREE.Float32BufferAttribute(bawah, 1))
  geo.setIndex(idx)
  geo.computeBoundingSphere()
  return geo
}
