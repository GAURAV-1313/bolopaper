// BoloPaper's icons: one stroke weight (1.6), drawn on a 20px grid, coloured by currentColor.
import type { ReactNode } from 'react'

function I({ size = 18, children }: { size?: number; children: ReactNode }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.6}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
  )
}

export const MicIcon = ({ size = 24 }: { size?: number }) => (
  <I size={size}><rect x="7.2" y="2.5" width="5.6" height="10" rx="2.8" /><path d="M4.5 9.5a5.5 5.5 0 0011 0M10 15v2.5" /></I>
)
export const StopIcon = ({ size = 22 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true"><rect x="5.5" y="5.5" width="9" height="9" rx="2" fill="currentColor" /></svg>
)
export const PrintIcon = () => <I><path d="M5.5 7.5v-4h9v4M5.5 14.5h-2v-6h13v6h-2M5.5 11.5h9v5h-9z" /></I>
export const UndoIcon = () => <I><path d="M6 7.5h6.5a3.5 3.5 0 010 7H9M8.5 4.5L5.5 7.5l3 3" /></I>
export const GearIcon = () => <I><circle cx="10" cy="10" r="2.4" /><path d="M10 2.8v2M10 15.2v2M2.8 10h2M15.2 10h2M4.9 4.9l1.4 1.4M13.7 13.7l1.4 1.4M4.9 15.1l1.4-1.4M13.7 6.3l1.4-1.4" /></I>
export const SendIcon = () => <I><path d="M4 10h11M11 5.5l4.5 4.5-4.5 4.5" /></I>
export const TickIcon = ({ size = 16 }: { size?: number }) => <I size={size}><path d="M4.5 10.5l3.5 3.5 7.5-8" /></I>
export const CrossIcon = ({ size = 16 }: { size?: number }) => <I size={size}><path d="M5.5 5.5l9 9M14.5 5.5l-9 9" /></I>
export const KeyboardIcon = () => <I size={20}><rect x="2.5" y="5" width="15" height="10" rx="2" /><path d="M5.5 8h.01M8.5 8h.01M11.5 8h.01M14.5 8h.01M5.5 11h.01M14.5 11h.01M8 12h4" /></I>
export const NotesIcon = () => <I size={20}><path d="M5.5 3.5h9v13h-9zM8 7h4.5M8 10h4.5M8 13h3" /></I>
export const DownloadIcon = () => <I><path d="M10 3v9.5M6.2 8.8L10 12.5l3.8-3.7M3.5 14v2.5h13V14" /></I>

/** Brand mark: an ink square with three spoken strokes, like ink lines leaving a nib. */
export function BrandMark({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect x="1" y="1" width="30" height="30" rx="8" fill="#1e1b18" />
      <path d="M8 22c3-1 5-4 6-8m-1 4c3 0 6-2 7-5m-3 9c2 0 4-1 6-3" fill="none" stroke="#e9a93a" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  )
}
