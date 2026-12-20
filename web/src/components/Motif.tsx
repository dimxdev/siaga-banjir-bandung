/**
 * Motif garis kontur samar di latar, dibuat dari elevasi SRTM Cekungan Bandung yang sama dengan maket
 * (scripts/buat_motif.py). Berkas SVG-nya hitam polos dan dipakai sebagai mask, jadi warnanya mengikuti latar
 * elemen ini: toska di bagian terang, toska muda di footer gelap.
 */
import type { CSSProperties } from 'react'
import kontur from '../assets/motif/kontur.svg?url'

type Letak = 'kepala' | 'footer'

/** Per letak: ukuran mask, bagian motif yang ditampilkan, dan kepekatan. Kontur rapat, jadi diperbesar. */
const ATUR: Record<Letak, [string, string, number]> = {
  kepala: ['175% auto', '62% 38%', 0.22],
  footer: ['135% auto', '45% 55%', 0.2],
}

/** Paling pekat di pojok kanan; memudar ke arah judul, dan (di kepala bagian) ke tepi atas supaya tidak terpotong lurus. */
const PUDAR: Record<Letak, string[]> = {
  kepala: [
    'radial-gradient(ellipse 85% 95% at 100% 0%, #000 30%, transparent 78%)',
    'linear-gradient(to bottom, transparent, #000 22%)',
  ],
  footer: ['radial-gradient(ellipse 75% 130% at 100% 50%, #000 25%, transparent 80%)'],
}

/** Kepala bagian: pojok kanan atas sampai tepi layar. Footer: lebar, di kanan. */
export function Motif({ letak }: { letak: Letak }) {
  const [ukuran, posisi, kuat] = ATUR[letak]
  const pudar = PUDAR[letak]
  const gambar = [`url(${kontur})`, ...pudar].join(', ')
  const lapis = (pertama: string, lain: string) => [pertama, ...pudar.map(() => lain)].join(', ')
  const gaya: CSSProperties = {
    opacity: kuat,
    maskImage: gambar,
    WebkitMaskImage: gambar,
    maskSize: lapis(ukuran, '100% 100%'),
    WebkitMaskSize: lapis(ukuran, '100% 100%'),
    maskPosition: lapis(posisi, '0 0'),
    WebkitMaskPosition: lapis(posisi, '0 0'),
    maskRepeat: 'no-repeat',
    WebkitMaskRepeat: 'no-repeat',
    maskComposite: 'intersect',
    WebkitMaskComposite: 'source-in',
  }
  return (
    <div
      aria-hidden
      style={gaya}
      className={
        letak === 'kepala'
          ? // Bagian berada di kontainer 1240 px di tengah; 50% - 50vw menggeser tepi kanan motif ke tepi layar.
            'pointer-events-none absolute right-[calc(50%-50vw)] top-0 -z-10 h-[260px] w-[360px] bg-sea sm:h-[460px] sm:w-[720px]'
          : 'pointer-events-none absolute inset-y-0 right-0 -z-10 w-full bg-[#5CC8D2] lg:w-[72%]'
      }
    />
  )
}
