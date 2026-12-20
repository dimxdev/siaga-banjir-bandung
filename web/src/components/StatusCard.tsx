import type { ReactNode } from 'react'
import { skor } from '../lib/format'
import { WARNA } from '../lib/status'
import type { Ambang, Status } from '../lib/types'

type Props = {
  status: Status
  prob: number
  ambang: Ambang
  label: string
  judul: string
  saran?: string
  catatan?: ReactNode
  /** versi lebih padat untuk dipasang di atas maket 3D */
  ringkas?: boolean
}

export function SkalaSkor({ prob, ambang }: { prob: number; ambang: Ambang }) {
  const w1 = ambang.waspada * 100
  const w2 = (ambang.siaga - ambang.waspada) * 100
  const pos = Math.min(Math.max(prob, 0), 1) * 100
  return (
    <div
      className="mt-6"
      role="meter"
      aria-label="Skor risiko banjir"
      aria-valuemin={0}
      aria-valuemax={1}
      aria-valuenow={Number(prob.toFixed(2))}
      aria-valuetext={`Skor ${skor(prob)}`}
    >
      <div className="relative">
        <div className="flex h-2.5 overflow-hidden rounded-full">
          <div style={{ width: `${w1}%`, background: WARNA.Aman.isi }} />
          <div style={{ width: `${w2}%`, background: WARNA.Waspada.isi }} />
          <div className="flex-1" style={{ background: WARNA.Siaga.isi }} />
        </div>
        <div
          className="absolute -top-2 h-[26px] w-[5px] -translate-x-1/2 rounded-full bg-ink ring-[3px] ring-white transition-[left] duration-500 ease-out"
          style={{ left: `${pos}%` }}
        />
      </div>
      <div className="mt-2.5 flex justify-between text-[12px] text-muted">
        <span>Aman</span>
        <span className="angka font-semibold text-ink">Skor model {skor(prob)}</span>
        <span>Siaga</span>
      </div>
    </div>
  )
}

export function StatusCard({ status, prob, ambang, label, judul, saran, catatan, ringkas = false }: Props) {
  const w = WARNA[status]
  return (
    <div
      className={`rounded-[28px] border ${ringkas ? 'p-5 sm:p-6' : 'p-6 sm:p-7'}`}
      style={{ background: w.lembut, borderColor: `${w.isi}59` }}
    >
      <div className="text-[13px] font-semibold" style={{ color: w.tinta }}>
        {label}
      </div>
      <div
        className={`mt-1.5 font-extrabold leading-none tracking-[-0.045em] ${ringkas ? 'text-[46px] sm:text-[52px]' : 'text-[54px] sm:text-[64px]'}`}
        style={{ color: w.tinta }}
        aria-live="polite"
      >
        {status}
      </div>
      <div className="mt-2 text-[17px] font-semibold text-ink">{judul}</div>
      <SkalaSkor prob={prob} ambang={ambang} />
      {saran && <p className={`${ringkas ? 'mt-4 text-[14px]' : 'mt-5 text-[15px]'} leading-relaxed text-ink-2`}>{saran}</p>}
      {catatan}
    </div>
  )
}
