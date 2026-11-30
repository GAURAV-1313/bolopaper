// Panna (पन्ना, "a page"): BoloPaper's mascot. A chubby school notebook, the "copy" every Indian
// teacher checks and every student carries, with a white name-label for a face and a red pencil.
// Flat shapes, no outlines, big eyes. Panna stands in the middle of the talk orb.
import { useEffect, useRef } from 'react'
import { level } from '../voice/speech'

export type OrbState = 'idle' | 'listening' | 'hearing' | 'thinking' | 'speaking' | 'pen'
export type Mood = 'normal' | 'happy' | 'puzzled'

export function Panna({ state = 'idle', mood = 'normal', className = '' }: { state?: OrbState; mood?: Mood; className?: string }) {
  return (
    <svg className={`panna s-${state} m-${mood} ${className}`} viewBox="0 0 200 200" aria-hidden>
      <ellipse className="p-shadow" cx="102" cy="188" rx="48" ry="6" />
      <g className="p-all">
        {/* feet */}
        <ellipse className="p-foot" cx="84" cy="177" rx="14" ry="8.5" />
        <ellipse className="p-foot" cx="124" cy="177" rx="14" ry="8.5" />
        {/* left arm, waving when happy */}
        <g className="p-wave"><rect className="p-limb" x="16" y="110" width="34" height="18" rx="9" transform="rotate(22 33 119)" /></g>
        {/* right arm and the red pencil */}
        <g className="p-pen">
          <g transform="translate(168 62) rotate(16)">
            <rect x="0" y="6" width="12" height="42" fill="var(--pen)" />
            <rect x="0" y="0" width="12" height="9" rx="3" fill="#ff9fb0" />
            <rect x="0" y="8" width="12" height="4" fill="#cfd5e0" />
            <path d="M0 48 L6 63 L12 48 Z" fill="#f6d9b0" />
            <path d="M4 58 L6 63 L8 58 Z" fill="var(--ink)" />
          </g>
          <rect className="p-limb" x="154" y="104" width="32" height="18" rx="9" transform="rotate(-28 170 113)" />
        </g>
        {/* pages peeking out behind the cover */}
        <rect className="p-pages" x="48" y="50" width="122" height="124" rx="36" />
        {/* cover */}
        <rect className="p-cover" x="38" y="46" width="126" height="128" rx="38" />
        <clipPath id="p-cover-clip"><rect x="38" y="46" width="126" height="128" rx="38" /></clipPath>
        <rect className="p-spine" x="38" y="46" width="24" height="128" clipPath="url(#p-cover-clip)" />
        <g className="p-stitch" clipPath="url(#p-cover-clip)">{[70, 92, 114, 136, 158].map(y => <rect key={y} x="47" y={y} width="6" height="10" rx="3" />)}</g>
        {/* spiral rings, like a tuft of hair */}
        <g className="p-rings">
          <rect x="90" y="32" width="10" height="26" rx="5" />
          <rect x="111" y="32" width="10" height="26" rx="5" />
          <rect x="132" y="32" width="10" height="26" rx="5" />
        </g>
        {/* the name-label is the face */}
        <g transform="translate(-5 0)">
        <rect className="p-label" x="80" y="72" width="76" height="78" rx="26" />
        <g className="p-face">
          <g className="p-brows"><path d="M95 89 l11 -4" /><path d="M130 85 l11 4" /></g>
          <g className="p-eyes">
            <g><circle className="p-eyeball" cx="104" cy="104" r="11.5" /><circle className="p-glint" cx="108" cy="100" r="4.2" /><circle className="p-glint small" cx="100" cy="109" r="1.9" /></g>
            <g><circle className="p-eyeball" cx="132" cy="104" r="11.5" /><circle className="p-glint" cx="136" cy="100" r="4.2" /><circle className="p-glint small" cx="128" cy="109" r="1.9" /></g>
          </g>
          <g className="p-happy"><path d="M95 107 q9 -13 18 0" /><path d="M123 107 q9 -13 18 0" /></g>
          <ellipse className="p-cheek" cx="93" cy="123" rx="7" ry="4.5" />
          <ellipse className="p-cheek" cx="143" cy="123" rx="7" ry="4.5" />
          <path className="p-smile" d="M111 121 q7 7 14 0" />
          <g className="p-mouth"><ellipse cx="118" cy="125" rx="7" ry="6.5" /><ellipse className="p-tongue" cx="118" cy="129" rx="4" ry="2.6" /></g>
        </g>
        </g>
      </g>
      <g className="p-dots"><circle cx="166" cy="40" r="4" /><circle cx="178" cy="28" r="5" /><circle cx="191" cy="14" r="6" /></g>
      <text className="p-q" x="168" y="44">?</text>
      <g className="p-sparkle">
        <path d="M22 56 l3 8 8 3 -8 3 -3 8 -3 -8 -8 -3 8 -3 z" />
        <path d="M184 142 l2 6 6 2 -6 2 -2 6 -2 -6 -6 -2 6 -2 z" />
      </g>
    </svg>
  )
}

interface OrbProps {
  state: OrbState
  mood: Mood
  label: string
  onClick: () => void
  disabled?: boolean
}

/** The talk button: a striped ring that follows the live loudness of the mic or the voice, with Panna inside. */
export function Orb({ state, mood, label, onClick, disabled }: OrbProps) {
  const ref = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    let raf = 0
    let shown = 0
    const tick = () => {
      shown += (level.value - shown) * 0.35
      ref.current?.style.setProperty('--lvl', shown.toFixed(3))
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])
  return (
    <button ref={ref} className={`orb o-${state}`} onClick={onClick} disabled={disabled} aria-label={label} aria-pressed={state === 'listening'}>
      <span className="orb-halo" aria-hidden />
      <span className="orb-bloom" aria-hidden><i /><i /><i /><i /><i /></span>
      <span className="orb-ring" aria-hidden />
      <span className="orb-stripes" aria-hidden />
      <span className="orb-face" aria-hidden />
      <Panna state={state} mood={mood} />
    </button>
  )
}
