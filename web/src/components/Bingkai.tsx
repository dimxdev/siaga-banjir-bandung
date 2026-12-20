import { jamWIB, tanggalPendek } from '../lib/format'
import { umurJam } from '../lib/data'
import { Motif } from './Motif'

export const URL_STREAMLIT = 'https://siaga-banjir-bandung.streamlit.app'
export const URL_REPO = 'https://github.com/dimxdev/siaga-banjir-bandung'

const NAV: [string, string][] = [
  ['#peta', 'Peta 3D'],
  ['#jabar', 'Jawa Barat'],
  ['#kenapa', 'Kenapa Bandung'],
  ['#simulator', 'Simulator'],
  ['#akurasi', 'Akurasi'],
  ['#cara-kerja', 'Cara kerja'],
]

export function Logo() {
  return (
    <span className="flex items-center gap-2.5">
      <svg width="30" height="30" viewBox="0 0 64 64" aria-hidden>
        <rect width="64" height="64" rx="16" fill="#0A8F9C" />
        <path d="M12 38c5 0 5-4 10-4s5 4 10 4 5-4 10-4 5 4 10 4" fill="none" stroke="#fff" strokeWidth="4.5" strokeLinecap="round" />
        <path d="M12 27c5 0 5-4 10-4s5 4 10 4 5-4 10-4 5 4 10 4" fill="none" stroke="#fff" strokeOpacity=".55" strokeWidth="4.5" strokeLinecap="round" />
      </svg>
      <span className="text-[17px] font-extrabold tracking-[-0.02em] text-ink">
        Siaga<span className="text-sea">Banjir</span>
      </span>
    </span>
  )
}

export function Topbar({ dibuat }: { dibuat?: string }) {
  const terlambat = dibuat ? umurJam(dibuat) > 6 : false
  return (
    <header className="sticky top-0 z-50 border-b border-line bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1240px] items-center justify-between gap-4 px-5 sm:px-8">
        <a href="#peta" className="shrink-0" aria-label="Siaga Banjir, ke bagian atas">
          <Logo />
        </a>
        <nav aria-label="Bagian halaman" className="hidden lg:block">
          <ul className="flex items-center gap-1">
            {NAV.map(([href, teks]) => (
              <li key={href}>
                <a href={href} className="rounded-xl px-3 py-2 text-[14px] font-semibold text-ink-2 transition hover:bg-mist hover:text-ink">
                  {teks}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        {dibuat && (
          <div className={`angka text-right text-[12.5px] leading-tight ${terlambat ? 'text-waspada-ink' : 'text-muted'}`}>
            {terlambat ? 'Pembaruan tertunda, data ' : 'Diperbarui '}
            <span className="font-semibold text-ink">
              {terlambat ? `${tanggalPendek(dibuat.slice(0, 10))} ` : ''}
              {jamWIB(dibuat)} WIB
            </span>
          </div>
        )}
      </div>
    </header>
  )
}

export function Footer() {
  return (
    <footer className="relative isolate overflow-hidden bg-ink text-white">
      <Motif letak="footer" />
      <div className="mx-auto grid grid-cols-[minmax(0,1fr)] max-w-[1240px] gap-10 px-5 py-14 sm:px-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,4fr)_minmax(0,3fr)]">
        <div>
          <div className="text-[20px] font-extrabold tracking-[-0.02em]">
            Siaga<span className="text-[#5CC8D2]">Banjir</span> Bandung Raya
          </div>
          <p className="mt-3 max-w-[30rem] text-[14px] leading-relaxed text-white/75">
            Alat bantu kewaspadaan berbasis data, bukan peringatan resmi. Ikuti informasi BMKG dan arahan BPBD setempat.
            Dalam keadaan darurat, hubungi 112.
          </p>
        </div>
        <div>
          <div className="text-[13px] font-semibold text-white/60">Kelompok Dataforge · Capstone DATASCAPE Academy 2026</div>
          <ul className="mt-3 space-y-1.5 text-[14px] text-white/90">
            <li>Dimas Brotowali H, ketua</li>
            <li>Muhammad Fikrul Basya</li>
            <li>Wafa Abdullah Nurbani Adam</li>
            <li>Ahmad Hilman Alhafizh</li>
          </ul>
        </div>
        <div>
          <div className="text-[13px] font-semibold text-white/60">Tautan</div>
          <ul className="mt-3 space-y-1.5 text-[14px]">
            <li>
              <a href={URL_STREAMLIT} className="text-white/90 underline-offset-4 hover:underline">
                Versi aplikasi Streamlit
              </a>
            </li>
            <li>
              <a href={URL_REPO} className="text-white/90 underline-offset-4 hover:underline">
                Kode sumber di GitHub
              </a>
            </li>
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10">
        <p className="mx-auto max-w-[1240px] px-5 py-6 text-[12px] leading-relaxed text-white/55 sm:px-8">
          Data banjir: DIBI BNPB dan BPBD melalui dataset Mendeley (CC BY 4.0). Cuaca: Open-Meteo (CC BY 4.0). Elevasi: SRTM
          melalui Terrain Tiles (Mapzen, AWS Open Data). Sungai dan waduk: © kontributor OpenStreetMap (ODbL). Batas wilayah:
          geoBoundaries (CC BY 3.0 IGO). Batas kecamatan: BPS melalui OCHA HDX (CC BY-IGO).
        </p>
      </div>
    </footer>
  )
}
