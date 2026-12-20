/**
 * Random Forest Siaga Banjir yang berjalan langsung di browser.
 *
 * Model diekspor dari scikit-learn oleh scripts/ekspor_model_web.py ke format biner ringkas.
 * Fitur disusun ulang persis seperti siaga_inti.prediksi(), lalu tes paritas
 * (web/test/model.test.ts) memastikan skornya identik dengan scikit-learn.
 */
import type { Ambang } from './types'
import { bukaGzip } from './gzip'

export type Meta = {
  fitur: string[]
  numerik: string[]
  mean: number[]
  scale: number[]
  kategori: string[]
  rawan: Record<string, number>
  rawanMean: number
  bulanSin: number[]
  bulanCos: number[]
  ambang: Ambang
  jumlahPohon: number
  kelompok: Record<string, string>
  pentingnya: { label: string; nilai: number }[]
}

export type Masukan = {
  kabupaten_kota: string
  bulan: number
  precipitation_sum: number
  precipitation_hours: number
  temperature_2m_mean: number
  relative_humidity_2m_mean: number
  soil_moisture_0_to_7cm_mean: number
  hujan_3hari: number
  hujan_7hari: number
  hujan_14hari: number
  hari_hujan_beruntun: number
  hujan_kemarin: number
  perubahan_tanah_3hari: number
  banjir_hari_ini: number
  banjir_7hari_terakhir: number
}

const DAUN = 255
export const MUSIM_HUJAN = [11, 12, 1, 2, 3]

export class Hutan {
  private constructor(
    private readonly fitur: Uint8Array,
    private readonly ambang: Float32Array,
    private readonly nilai: Float32Array,
    private readonly kanan: Int32Array,
    readonly akar: Uint32Array,
  ) {}

  static dariBuffer(buf: ArrayBuffer): Hutan {
    const dv = new DataView(buf)
    const sandi = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3))
    if (sandi !== 'RF01') throw new Error('Format model tidak dikenal')
    const nPohon = dv.getUint32(4, true)
    const nNode = dv.getUint32(8, true)
    const nCabang = dv.getUint32(12, true)
    const fitur = new Uint8Array(buf, 20, nNode)
    let off = 20 + nNode
    off += (4 - (off % 4)) % 4
    const ambangCabang = new Float32Array(buf, off, nCabang)
    const nilai = new Float32Array(buf, off + 4 * nCabang, nNode)

    // Urutan preorder: anak kiri selalu node berikutnya, anak kanan dihitung ulang di sini.
    const ambang = new Float32Array(nNode)
    const kanan = new Int32Array(nNode).fill(-1)
    const akar = new Uint32Array(nPohon)
    let k = 0
    const telusuri = (n: number): number => {
      if (fitur[n] === DAUN) return n + 1
      ambang[n] = ambangCabang[k++]
      const r = telusuri(n + 1)
      kanan[n] = r
      return telusuri(r)
    }
    let i = 0
    for (let t = 0; t < nPohon; t++) {
      akar[t] = i
      i = telusuri(i)
    }
    if (i !== nNode || k !== nCabang) throw new Error('Struktur model tidak utuh')
    return new Hutan(fitur, ambang, nilai, kanan, akar)
  }

  /** Peluang banjir esok hari: rata-rata peluang daun dari semua pohon. */
  prob(x: Float32Array): number {
    let total = 0
    for (let t = 0; t < this.akar.length; t++) {
      let n = this.akar[t]
      while (this.fitur[n] !== DAUN) n = x[this.fitur[n]] <= this.ambang[n] ? n + 1 : this.kanan[n]
      total += this.nilai[n]
    }
    return total / this.akar.length
  }

  /**
   * Kontribusi tiap fitur (metode jalur keputusan Saabas): perubahan peluang di setiap
   * percabangan dicatat untuk fitur yang dipakai. bias + jumlah kontribusi = prob.
   */
  jelaskan(x: Float32Array) {
    const kontribusi = new Float64Array(x.length)
    let bias = 0
    let total = 0
    for (let t = 0; t < this.akar.length; t++) {
      let n = this.akar[t]
      bias += this.nilai[n]
      while (this.fitur[n] !== DAUN) {
        const f = this.fitur[n]
        const m = x[f] <= this.ambang[n] ? n + 1 : this.kanan[n]
        kontribusi[f] += this.nilai[m] - this.nilai[n]
        n = m
      }
      total += this.nilai[n]
    }
    const T = this.akar.length
    for (let f = 0; f < kontribusi.length; f++) kontribusi[f] /= T
    return { prob: total / T, bias: bias / T, kontribusi }
  }
}

/** Menyusun 45 fitur model dari masukan mentah, sama dengan siaga_inti.prediksi(). */
export function susunFitur(meta: Meta, m: Masukan): Float32Array {
  const mentah: Record<string, number> = {
    precipitation_sum: m.precipitation_sum,
    precipitation_hours: m.precipitation_hours,
    temperature_2m_mean: m.temperature_2m_mean,
    relative_humidity_2m_mean: m.relative_humidity_2m_mean,
    soil_moisture_0_to_7cm_mean: m.soil_moisture_0_to_7cm_mean,
    hujan_3hari: m.hujan_3hari,
    hujan_7hari: m.hujan_7hari,
    hujan_14hari: m.hujan_14hari,
    hari_hujan_beruntun: m.hari_hujan_beruntun,
    hujan_kemarin: m.hujan_kemarin,
    perubahan_tanah_3hari: m.perubahan_tanah_3hari,
    log_hujan: Math.log1p(m.precipitation_sum),
    rawan_historis: meta.rawan[m.kabupaten_kota] ?? meta.rawanMean,
  }
  const nilai: Record<string, number> = {}
  meta.numerik.forEach((f, i) => {
    nilai[f] = (mentah[f] - meta.mean[i]) / meta.scale[i]
  })
  nilai.musim_hujan = MUSIM_HUJAN.includes(m.bulan) ? 1 : 0
  nilai.bulan_sin = meta.bulanSin[m.bulan - 1]
  nilai.bulan_cos = meta.bulanCos[m.bulan - 1]
  for (const k of meta.kategori) nilai[`kabupaten_kota_${k}`] = k === m.kabupaten_kota ? 1 : 0
  nilai.banjir_hari_ini = m.banjir_hari_ini
  nilai.banjir_7hari_terakhir = m.banjir_7hari_terakhir
  return Float32Array.from(meta.fitur, (f) => {
    const v = nilai[f]
    if (v === undefined || Number.isNaN(v)) throw new Error(`Fitur ${f} tidak lengkap`)
    return v
  })
}

/** Kontribusi per kelompok fitur yang mudah dibaca, diurutkan dari yang paling berpengaruh. */
export function kelompokkan(meta: Meta, kontribusi: Float64Array) {
  const total = new Map<string, number>()
  meta.fitur.forEach((f, i) => {
    const label = f.startsWith('kabupaten_kota_') ? 'Wilayah' : meta.kelompok[f] ?? f
    total.set(label, (total.get(label) ?? 0) + kontribusi[i])
  })
  return [...total].map(([label, nilai]) => ({ label, nilai })).sort((a, b) => Math.abs(b.nilai) - Math.abs(a.nilai))
}

export type ModelSiap = { hutan: Hutan; meta: Meta; ukuranMB: number }

let muatan: Promise<ModelSiap> | null = null

async function ambilBiner(base: string): Promise<{ buf: ArrayBuffer; ukuran: number }> {
  if (typeof DecompressionStream !== 'undefined') {
    try {
      const r = await fetch(`${base}model/rf.bin.gz`)
      if (r.ok) {
        const mentah = await r.arrayBuffer()
        const ukuran = Number(r.headers.get('content-length')) || mentah.byteLength
        return { buf: await bukaGzip(mentah), ukuran }
      }
    } catch {
      /* lanjut ke berkas tanpa kompresi */
    }
  }
  const r = await fetch(`${base}model/rf.bin`)
  if (!r.ok) throw new Error('Model gagal dimuat')
  const buf = await r.arrayBuffer()
  return { buf, ukuran: buf.byteLength }
}

export function muatModel(base = import.meta.env.BASE_URL): Promise<ModelSiap> {
  muatan ??= (async () => {
    const [metaRes, biner] = await Promise.all([fetch(`${base}model/meta.json`), ambilBiner(base)])
    if (!metaRes.ok) throw new Error('Metadata model gagal dimuat')
    const meta = (await metaRes.json()) as Meta
    return { hutan: Hutan.dariBuffer(biner.buf), meta, ukuranMB: (biner.ukuran || biner.buf.byteLength) / 1e6 }
  })()
  muatan.catch(() => {
    muatan = null
  })
  return muatan
}
