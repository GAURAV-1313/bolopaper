// Browser speech in and out. No keys needed.
// Input: the browser's speech recognition (Chrome/Edge). Wispr Flow users type into the command box instead.
// Output: the browser's built-in voices, Indian English or Hindi when available.

import { useCallback, useEffect, useRef, useState } from 'react'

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

export function useMic(onFinal: (text: string) => void) {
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
    rec.continuous = true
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
      setInterim((fin + mid).trim())
    }
    rec.onerror = (e: any) => {
      if (e.error === 'not-allowed') setError('Microphone is blocked. Allow it in the browser, or type instead.')
      else if (e.error !== 'aborted' && e.error !== 'no-speech') setError(`Voice input stopped (${e.error}).`)
    }
    rec.onend = () => {
      setListening(false)
      const text = (finalRef.current || '').trim()
      setInterim('')
      if (text) cb.current(text)
    }
    recRef.current = rec
    setError(null)
    setListening(true)
    rec.start()
  }, [])

  const stop = useCallback(() => { recRef.current?.stop() }, [])
  useEffect(() => () => recRef.current?.abort(), [])
  return { listening, interim, error, start, stop, setError }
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

export const speechOutputSupported = typeof window !== 'undefined' && 'speechSynthesis' in window

export function speak(text: string, lang: 'en' | 'hi', onEnd?: () => void) {
  if (!speechOutputSupported) { onEnd?.(); return }
  window.speechSynthesis.cancel()
  // Speak the words, not the symbols.
  const clean = text.replace(/→/g, lang === 'hi' ? ' से ' : ' to ').replace(/Q(\d+)/g, lang === 'hi' ? 'प्रश्न $1' : 'question $1')
  const u = new SpeechSynthesisUtterance(clean)
  const v = voiceFor(lang)
  if (v) u.voice = v
  u.lang = v?.lang ?? (lang === 'hi' ? 'hi-IN' : 'en-IN')
  u.rate = 1
  u.onend = () => onEnd?.()
  u.onerror = () => onEnd?.()
  window.speechSynthesis.speak(u)
}

export function stopSpeaking() {
  if (speechOutputSupported) window.speechSynthesis.cancel()
}

// ───────────── Server speech (Sarvam), only when the server has a key ─────────────

export interface ServerStatus { reachable: boolean; sarvam: boolean; model?: string }

/** Asks our own server which keys are set. No server (plain `npm run dev`) means browser speech only. */
export async function fetchStatus(): Promise<ServerStatus> {
  try {
    const r = await fetch('/api/status', { cache: 'no-store' })
    if (!r.ok) return { reachable: false, sarvam: false }
    const j = await r.json()
    return { reachable: true, sarvam: !!j.sarvam, model: j.model }
  } catch {
    return { reachable: false, sarvam: false }
  }
}

const MAX_SECONDS = 28 // Sarvam's synchronous endpoint takes up to 30 s of audio

/** Records with MediaRecorder and sends the clip to /api/stt, which forwards it to Sarvam with the server's key. */
export function useServerMic(onFinal: (text: string) => void) {
  const [listening, setListening] = useState(false)
  const [interim, setInterim] = useState('')
  const [error, setError] = useState<string | null>(null)
  const recRef = useRef<MediaRecorder | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const cb = useRef(onFinal)
  cb.current = onFinal

  const start = useCallback(async (lang: MicLang) => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { setError('This browser cannot record audio. Type, or use Wispr Flow in the box.'); return }
    stopSpeaking()
    let stream: MediaStream
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }) }
    catch { setError('Microphone is blocked. Allow it in the browser, or type instead.'); return }
    const chunks: Blob[] = []
    const rec = new MediaRecorder(stream)
    rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data) }
    rec.onstop = async () => {
      window.clearTimeout(timer.current)
      stream.getTracks().forEach(t => t.stop())
      setListening(false)
      setInterim('Writing down what you said…')
      try {
        const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' })
        const r = await fetch(`/api/stt?lang=${lang}`, { method: 'POST', headers: { 'Content-Type': blob.type }, body: blob })
        const j = await r.json().catch(() => ({}))
        if (!r.ok || !j.text) setError(j.error ?? `Speech service answered ${r.status}. Type instead, or try again.`)
        else cb.current(String(j.text))
      } catch {
        setError('Could not reach the speech service. Type instead, or try again.')
      } finally {
        setInterim('')
      }
    }
    recRef.current = rec
    setError(null)
    setInterim('Recording… click the mic when you finish.')
    setListening(true)
    rec.start()
    timer.current = window.setTimeout(() => rec.state === 'recording' && rec.stop(), MAX_SECONDS * 1000)
  }, [])

  const stop = useCallback(() => { if (recRef.current?.state === 'recording') recRef.current.stop() }, [])
  useEffect(() => () => { if (recRef.current?.state === 'recording') recRef.current.stop() }, [])
  return { listening, interim, error, start, stop, setError }
}
