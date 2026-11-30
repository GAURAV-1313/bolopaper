// Speech in and out.
// In:  Sarvam through our server when it has a key (records, stops by itself when you go quiet),
//      otherwise the browser's own speech recognition (Chrome/Edge). Wispr Flow users type into the box.
// Out: Sarvam's voice through our server (every clip cached on disk), otherwise the browser's voices.
// `level` is a 0–1 loudness value the orb reads every frame, for both the mic and the voice.

import { useCallback, useEffect, useRef, useState } from 'react'

/** Live loudness, 0–1. Written by whichever of mic or voice is active; read by the orb. */
export const level = { value: 0 }

type Rec = {
  lang: string
  continuous: boolean
  interimResults: boolean
  start(): void
  stop(): void
  abort(): void
  onresult: ((e: any) => void) | null
  onend: (() => void) | null
  onerror: ((e: any) => void) | null
}

const RecCtor: (new () => Rec) | undefined =
  typeof window !== 'undefined' ? ((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition) : undefined

export const speechInputSupported = !!RecCtor

export type MicLang = 'en-IN' | 'hi-IN'

export interface Mic {
  listening: boolean
  busy: boolean
  interim: string
  error: string | null
  start: (l: MicLang) => void
  stop: () => void
  setError: (e: string | null) => void
}

const BLOCKED = 'The microphone is blocked here. Open BoloPaper in Chrome and allow the mic, or type instead.'

export function useMic(onFinal: (text: string) => void): Mic {
  const [listening, setListening] = useState(false)
  const [interim, setInterim] = useState('')
  const [error, setError] = useState<string | null>(null)
  const recRef = useRef<Rec | null>(null)
  const finalRef = useRef('')
  const cb = useRef(onFinal)
  cb.current = onFinal

  const start = useCallback((lang: MicLang) => {
    if (!RecCtor) { setError('Voice input needs Chrome or Edge. Type, or use Wispr Flow in the box.'); return }
    stopSpeaking()
    const rec = new RecCtor()
    rec.lang = lang
    rec.continuous = false // stop when the teacher pauses
    rec.interimResults = true
    finalRef.current = ''
    rec.onresult = (e: any) => {
      let fin = '', mid = ''
      for (let i = 0; i < e.results.length; i++) {
        const r = e.results[i]
        if (r.isFinal) fin += r[0].transcript + ' '
        else mid += r[0].transcript
      }
      finalRef.current = fin
      level.value = 0.5
      setInterim((fin + mid).trim())
    }
    rec.onerror = (e: any) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') setError(BLOCKED)
      else if (e.error !== 'aborted' && e.error !== 'no-speech') setError(`Voice input stopped (${e.error}).`)
    }
    rec.onend = () => {
      setListening(false)
      level.value = 0
      const text = (finalRef.current || '').trim()
      setInterim('')
      if (text) cb.current(text)
    }
    recRef.current = rec
    setError(null)
    setListening(true)
    try { rec.start() } catch { setListening(false) }
  }, [])

  const stop = useCallback(() => { recRef.current?.stop() }, [])
  useEffect(() => () => recRef.current?.abort(), [])
  return { listening, busy: false, interim, error, start, stop, setError }
}

// ───────────── Speaking ─────────────

let voices: SpeechSynthesisVoice[] = []
if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  const load = () => { voices = window.speechSynthesis.getVoices() }
  load()
  window.speechSynthesis.onvoiceschanged = load
}

function voiceFor(lang: 'en' | 'hi') {
  const want = lang === 'hi' ? ['hi-IN', 'hi'] : ['en-IN', 'en-GB', 'en']
  for (const w of want) {
    const v = voices.find(v => v.lang.replace('_', '-').toLowerCase().startsWith(w.toLowerCase()))
    if (v) return v
  }
  return undefined
}

export const speechOutputSupported = typeof window !== 'undefined' && ('speechSynthesis' in window || 'Audio' in window)

/** What gets said aloud: words, not symbols, and short (the screen holds the rest). */
export function spoken(text: string, lang: 'en' | 'hi'): string {
  let t = text
    .replace(/→/g, lang === 'hi' ? ' से ' : ' to ')
    .replace(/\bQ(\d+)/g, lang === 'hi' ? 'प्रश्न $1' : 'question $1')
    .replace(/[“”"«»()[\]{}*_#|]/g, '')
    .replace(/\s·\s/g, ', ')
    .replace(/\s+/g, ' ')
    .trim()
  // Keep it to about two sentences. Long readings stay on the screen.
  if (t.length > 260) {
    const cut = t.slice(0, 260)
    const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('। '), cut.lastIndexOf('? '))
    t = end > 80 ? cut.slice(0, end + 1) : cut.replace(/\s\S*$/, '') + '…'
  }
  return t
}

let audioEl: HTMLAudioElement | null = null
let audioCtx: AudioContext | null = null
let outAnalyser: AnalyserNode | null = null
let speakToken = 0

function meter(analyser: AnalyserNode, alive: () => boolean, onQuietFor?: (ms: number) => void) {
  const buf = new Uint8Array(analyser.fftSize)
  const tick = () => {
    if (!alive()) { level.value = 0; return }
    analyser.getByteTimeDomainData(buf)
    let sum = 0
    for (let i = 0; i < buf.length; i++) { const v = (buf[i] - 128) / 128; sum += v * v }
    const rms = Math.sqrt(sum / buf.length)
    level.value = Math.min(1, level.value * 0.6 + Math.min(1, rms * 5) * 0.4)
    onQuietFor?.(rms)
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
}

/** Speak with Sarvam's voice when the server can, else with the browser's voice. */
export async function speak(text: string, lang: 'en' | 'hi', opts: { server: boolean; onStart?: () => void; onEnd?: () => void }) {
  stopSpeaking()
  const my = ++speakToken
  const say = spoken(text, lang)
  if (!say) { opts.onEnd?.(); return }
  if (opts.server) {
    try {
      const r = await fetch('/api/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: say, lang }) })
      if (my !== speakToken) return
      if (r.ok) {
        const url = URL.createObjectURL(await r.blob())
        if (my !== speakToken) return
        audioEl = new Audio(url)
        try {
          audioCtx ??= new AudioContext()
          if (audioCtx.state === 'suspended') await audioCtx.resume()
          const src = audioCtx.createMediaElementSource(audioEl)
          outAnalyser = audioCtx.createAnalyser()
          outAnalyser.fftSize = 512
          src.connect(outAnalyser).connect(audioCtx.destination)
        } catch { outAnalyser = null }
        const el = audioEl
        const done = () => { URL.revokeObjectURL(url); if (my === speakToken) { level.value = 0; opts.onEnd?.() } }
        el.onended = done
        el.onerror = done
        await el.play()
        opts.onStart?.()
        if (outAnalyser) meter(outAnalyser, () => my === speakToken && !el.paused)
        return
      }
    } catch { /* fall through to the browser voice */ }
    if (my !== speakToken) return
  }
  if (!('speechSynthesis' in window)) { opts.onEnd?.(); return }
  const u = new SpeechSynthesisUtterance(say)
  const v = voiceFor(lang)
  if (v) u.voice = v
  u.lang = v?.lang ?? (lang === 'hi' ? 'hi-IN' : 'en-IN')
  u.onstart = () => opts.onStart?.()
  u.onboundary = () => { level.value = 0.7 }
  u.onend = () => { level.value = 0; if (my === speakToken) opts.onEnd?.() }
  u.onerror = () => { level.value = 0; if (my === speakToken) opts.onEnd?.() }
  window.speechSynthesis.speak(u)
}

export function stopSpeaking() {
  speakToken++
  if (audioEl) { audioEl.pause(); audioEl = null }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel()
  level.value = 0
}

// ───────────── Server speech (Sarvam), only when the server has a key ─────────────

export interface ServerStatus { reachable: boolean; sarvam: boolean; tts: boolean; llm: boolean; evaluate: boolean; model?: string }

/** Asks our own server which keys are set and still within budget. No server means browser speech only. */
export async function fetchStatus(): Promise<ServerStatus> {
  const none = { reachable: false, sarvam: false, tts: false, llm: false, evaluate: false }
  try {
    const r = await fetch('/api/status', { cache: 'no-store' })
    if (!r.ok) return none
    const j = await r.json()
    return { reachable: true, sarvam: !!j.sarvam, tts: !!j.tts, llm: !!j.llm, evaluate: !!j.evaluate, model: j.model }
  } catch {
    return none
  }
}

const MAX_SECONDS = 28 // Sarvam's synchronous endpoint takes up to 30 s of audio
const QUIET = 0.018    // below this the room is quiet
const END_AFTER_MS = 1800 // this much quiet after speech ends the turn (people pause mid-sentence)

/** Records with MediaRecorder, stops by itself after a pause, and sends the clip to /api/stt (Sarvam). */
export function useServerMic(onFinal: (text: string) => void): Mic {
  const [listening, setListening] = useState(false)
  const [busy, setBusy] = useState(false)
  const [interim, setInterim] = useState('')
  const [error, setError] = useState<string | null>(null)
  const recRef = useRef<MediaRecorder | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const cb = useRef(onFinal)
  cb.current = onFinal

  const start = useCallback(async (lang: MicLang) => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { setError('This browser cannot record audio. Type, or use Wispr Flow in the box.'); return }
    if (recRef.current?.state === 'recording') return
    stopSpeaking()
    let stream: MediaStream
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }) }
    catch { setError(BLOCKED); return }
    const chunks: Blob[] = []
    const rec = new MediaRecorder(stream)
    const began = performance.now()
    let heard = false
    let quietSince = 0
    let cancelled = false

    // Voice activity: watch loudness, end the turn after a pause once something was said.
    try {
      audioCtx ??= new AudioContext()
      if (audioCtx.state === 'suspended') await audioCtx.resume()
      const an = audioCtx.createAnalyser()
      an.fftSize = 1024
      audioCtx.createMediaStreamSource(stream).connect(an)
      meter(an, () => rec.state === 'recording', rms => {
        const now = performance.now()
        if (rms > QUIET * 2) { heard = true; quietSince = 0 }
        else if (heard) {
          quietSince ||= now
          if (now - quietSince > END_AFTER_MS && rec.state === 'recording') rec.stop()
        } else if (now - began > 7000 && rec.state === 'recording') { cancelled = true; rec.stop() } // nobody spoke
      })
    } catch { /* no meter: the teacher taps to stop */ }

    rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data) }
    rec.onstop = async () => {
      window.clearTimeout(timer.current)
      stream.getTracks().forEach(t => t.stop())
      setListening(false)
      level.value = 0
      if (cancelled || !chunks.length) { setInterim(''); if (cancelled) setError('I did not hear anything. Tap the circle and speak.'); return }
      const secs = Math.round((performance.now() - began) / 100) / 10
      setBusy(true)
      setInterim('')
      try {
        const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' })
        const r = await fetch(`/api/stt?lang=${lang}&secs=${secs}`, { method: 'POST', headers: { 'Content-Type': blob.type }, body: blob })
        const j = await r.json().catch(() => ({}))
        if (!r.ok || !j.text) setError(j.error ?? `Speech service answered ${r.status}. Type instead, or try again.`)
        else cb.current(String(j.text))
      } catch {
        setError('Could not reach the speech service. Type instead, or try again.')
      } finally {
        setBusy(false)
      }
    }
    recRef.current = rec
    setError(null)
    setListening(true)
    rec.start()
    timer.current = window.setTimeout(() => rec.state === 'recording' && rec.stop(), MAX_SECONDS * 1000)
  }, [])

  const stop = useCallback(() => { if (recRef.current?.state === 'recording') recRef.current.stop() }, [])
  useEffect(() => () => { if (recRef.current?.state === 'recording') recRef.current.stop() }, [])
  return { listening, busy, interim, error, start, stop, setError }
}
