import { angka, persen } from '../lib/format'
import { WARNA } from '../lib/status'
import type { Status } from '../lib/types'
import { TabelData } from './Detail'
import { Motif } from './Motif'

// Hasil evaluasi pada data uji 2025 (notebook 03_model_training_evaluasi).
const PER_STATUS: [Status, number][] = [['Aman', 0.015], ['Waspada', 0.059], ['Siaga', 0.138]]
const RATA = 0.03
const MODEL: { nama: string; recall: number; f1: number; prauc: number; dipakai?: boolean }[] = [
  { nama: 'Logistic Regression', recall: 0.13, f1: 0.12, prauc: 0.079 },
  { nama: 'Gradient Boosting', recall: 0.22, f1: 0.16, prauc: 0.084 },
  { nama: 'Random Forest', recall: 0.27, f1: 0.16, prauc: 0.086 },
  { nama: 'Random Forest + laporan banjir terkini', recall: 0.23, f1: 0.17, prauc: 0.1, dipakai: true },
]

function Wafel({ isi, judul, ket }: { isi: number; judul: string; ket: string }) {
  return (
    <figure>
      <div className="grid w-full max-w-[220px] grid-cols-10 gap-[3px]" role="img" aria-label={`${isi} dari 100 hari`}>
        {Array.from({ length: 100 }, (_, i) => (
          <span key={i} className="aspect-square rounded-[3px]" style={{ background: i < isi ? '#1D7FB8' : '#DDE8EC' }} />
        ))}
      </div>
      <figcaption className="mt-4">
        <div className="text-[30px] font-extrabold leading-none text-ink">{isi} dari 100</div>
        <div className="mt-1.5 text-[14px] font-semibold text-ink-2">{judul}</div>
        <div className="mt-0.5 text-[13px] text-muted">{ket}</div>
      </figcaption>
    </figure>
  )
}

function KolomStatus() {
  const atas = 0.16
  return (
    <div>
      <h3 className="text-[15px] font-bold text-ink">Persentase hari yang diikuti banjir, menurut status</h3>
      <div className="relative ml-10 mt-8 h-[190px]">
        {[0, 0.05, 0.1, 0.15].map((g) => (
          <div key={g} className="absolute inset-x-0 border-t border-line" style={{ bottom: `${(g / atas) * 100}%` }}>
            <span className="angka absolute -left-10 -translate-y-1/2 text-[11.5px] text-muted">{persen(g, 0)}</span>
          </div>
        ))}
        <div className="absolute inset-y-0 left-0 right-[104px] flex items-end justify-around">
          {PER_STATUS.map(([s, v]) => (
            <div key={s} className="relative flex h-full w-16 items-end justify-center">
              <span className="block w-6 rounded-t-[4px]" style={{ height: `${(v / atas) * 100}%`, background: WARNA[s].isi }} />
              <span className="angka absolute -translate-y-1.5 text-[13px] font-bold text-ink" style={{ bottom: `${(v / atas) * 100}%` }}>
                {persen(v)}
              </span>
            </div>
          ))}
        </div>
        <div className="pointer-events-none absolute inset-x-0 border-t-[1.5px] border-dashed border-muted" style={{ bottom: `${(RATA / atas) * 100}%` }}>
          <span className="angka absolute right-0 top-0 w-[96px] -translate-y-1/2 bg-mist pl-2 text-[11.5px] font-semibold leading-tight text-muted">
            Rata-rata semua hari {persen(RATA)}
          </span>
        </div>
      </div>
      <div className="ml-10 mr-[104px] mt-2 flex justify-around">
        {PER_STATUS.map(([s]) => (
          <div key={s} className="w-16 text-center text-[12.5px] font-semibold text-ink-2">
            {s}
          </div>
        ))}
      </div>
      <TabelData
        judul="Persentase hari yang diikuti banjir menurut status"
        kolom={['Status', 'Diikuti banjir']}
        baris={[...PER_STATUS.map(([s, v]) => [s, persen(v)]), ['Semua hari', persen(RATA)]]}
      />
    </div>
  )
}

export function Akurasi() {
  return (
    <section id="akurasi" className="relative isolate mx-auto max-w-[1240px] px-5 py-16 sm:px-8 lg:py-24">
      <Motif letak="kepala" />
      <div className="max-w-[46rem]">
        <h2 className="text-[28px] font-extrabold leading-tight text-ink sm:text-[34px]">Seberapa bisa dipercaya?</h2>
        <p className="mt-3 text-[15px] leading-relaxed text-ink-2">
          Model diuji pada data 2025 yang tidak pernah dilihatnya saat belajar. Banjir hanya terjadi di sekitar 3% hari,
          jadi tidak ada model yang bisa menebaknya dengan pasti. Yang bisa diukur: apakah status Siaga benar-benar lebih
          berisiko.
        </p>
      </div>

      <div className="mt-10 grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] lg:gap-14">
        <div className="rounded-[28px] border border-line bg-white p-6 sm:p-8">
          <div className="grid grid-cols-[minmax(0,1fr)] gap-8 sm:grid-cols-2">
            <Wafel isi={14} judul="hari berstatus Siaga" ket="benar-benar diikuti banjir keesokan harinya" />
            <Wafel isi={3} judul="hari biasa" ket="diikuti banjir, rata-rata semua hari" />
          </div>
          <p className="mt-7 border-t border-line pt-5 text-[14px] leading-relaxed text-ink-2">
            Saat status Siaga keluar, peluang banjir besok hampir lima kali lipat hari biasa. Tetapi sebagian besar hari
            Siaga tetap tidak banjir, jadi anggap status ini sebagai ajakan bersiap, bukan kepastian.
          </p>
        </div>
        <div className="rounded-[28px] border border-line bg-mist p-6 sm:p-8">
          <KolomStatus />
        </div>
      </div>

      <div className="mt-10 grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2">
        <div className="rounded-3xl border border-line bg-white p-6">
          <div className="text-[40px] font-extrabold leading-none text-ink">64%</div>
          <p className="mt-2 text-[14px] leading-relaxed text-ink-2">
            hari banjir sudah berstatus Waspada atau Siaga sehari sebelumnya, padahal kedua status itu hanya muncul di 26%
            hari.
          </p>
        </div>
        <div className="rounded-3xl border border-line bg-white p-6">
          <div className="text-[40px] font-extrabold leading-none text-ink">20 dari 23</div>
          <p className="mt-2 text-[14px] leading-relaxed text-ink-2">
            hari banjir di Kabupaten Bandung pada 2025 sudah berstatus Waspada atau Siaga sehari sebelumnya.
          </p>
        </div>
      </div>

      <div className="mt-14 grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-14">
        <div className="min-w-0">
          <h3 className="text-[15px] font-bold text-ink">Empat model yang dibandingkan tim</h3>
          <div className="mt-4 overflow-x-auto rounded-3xl border border-line bg-white">
            <table className="w-full min-w-[480px] text-left text-[14px]">
              <thead>
                <tr className="text-[12.5px] text-muted">
                  <th scope="col" className="px-5 py-3.5 font-semibold">Model</th>
                  <th scope="col" className="px-3 py-3.5 text-right font-semibold">Recall</th>
                  <th scope="col" className="px-3 py-3.5 text-right font-semibold">F1</th>
                  <th scope="col" className="px-5 py-3.5 text-right font-semibold">PR-AUC</th>
                </tr>
              </thead>
              <tbody className="angka">
                {MODEL.map((m) => (
                  <tr key={m.nama} className={`border-t border-line ${m.dipakai ? 'bg-sea-soft/45' : ''}`}>
                    <th scope="row" className="px-5 py-3 font-semibold text-ink">
                      {m.nama}
                      {m.dipakai && <span className="ml-2 text-[12px] font-bold text-sea-deep">dipakai</span>}
                    </th>
                    <td className="px-3 py-3 text-right">{angka(m.recall, 2)}</td>
                    <td className="px-3 py-3 text-right">{angka(m.f1, 2)}</td>
                    <td className={`px-5 py-3 text-right ${m.dipakai ? 'font-bold text-ink' : ''}`}>{angka(m.prauc, 3)}</td>
                  </tr>
                ))}
                <tr className="border-t border-line text-muted">
                  <th scope="row" className="px-5 py-3 font-semibold">Tebak acak</th>
                  <td className="px-3 py-3 text-right">–</td>
                  <td className="px-3 py-3 text-right">–</td>
                  <td className="px-5 py-3 text-right">0,030</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-[13px] leading-relaxed text-muted">
            Recall: bagian hari banjir yang berhasil ditandai. PR-AUC: seberapa baik model mengurutkan hari berisiko di atas
            hari aman; makin tinggi makin baik. Dilatih pada 2020–2023, ambang status dipilih dengan data 2024, diuji pada 2025.
          </p>
        </div>
        <div>
          <h3 className="text-[15px] font-bold text-ink">Batasan yang perlu kamu tahu</h3>
          <ul className="mt-4 space-y-3.5 text-[14px] leading-relaxed text-ink-2">
            <li>
              <b className="text-ink">Satu skor untuk satu kabupaten/kota.</b> Banjir sering terjadi di titik tertentu,
              sementara bagian lain di wilayah yang sama tetap kering.
            </li>
            <li>
              <b className="text-ink">Belajar dari laporan.</b> Kejadian yang tidak dilaporkan ke BNPB atau BPBD tidak ikut
              dipelajari model.
            </li>
            <li>
              <b className="text-ink">Cuaca dari model cuaca, bukan alat ukur di lapangan.</b> Angka hujan berasal dari
              Open-Meteo dan bisa berbeda dengan yang turun di dekat rumahmu.
            </li>
            <li>
              <b className="text-ink">Bukan peringatan resmi.</b> Ikuti informasi BMKG dan arahan BPBD setempat. Dalam
              keadaan darurat, hubungi 112.
            </li>
          </ul>
        </div>
      </div>
    </section>
  )
}
