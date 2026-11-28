// BoloPaper server. Node built-ins only, no packages.
//  - Serves the built app from ../dist.
//  - GET  /api/status  says which optional keys are set (never the keys themselves).
//  - POST /api/stt     forwards a recorded clip to Sarvam speech-to-text with the server's key.
// With no key set, the app still works: it uses the browser's speech service, typing, or Wispr Flow.

import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { extname, join, normalize, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const PORT = Number(process.env.PORT || 8787)
const DIST = resolve(fileURLToPath(new URL('../dist', import.meta.url)))
const SARVAM_KEY = (process.env.SARVAM_API_KEY || '').trim()
const SARVAM_MODEL = (process.env.SARVAM_MODEL || '').trim() // empty: Sarvam's default model
const SARVAM_URL = 'https://api.sarvam.ai/speech-to-text'
const MAX_AUDIO_BYTES = 8 * 1024 * 1024
const TIMEOUT_MS = 25_000

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.txt': 'text/plain; charset=utf-8',
}

const json = (res, code, body) => {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(body))
}

async function readBody(req, limit) {
  const chunks = []
  let size = 0
  for await (const c of req) {
    size += c.length
    if (size > limit) throw Object.assign(new Error('too large'), { code: 413 })
    chunks.push(c)
  }
  return Buffer.concat(chunks)
}

async function stt(req, res, url) {
  if (!SARVAM_KEY) return json(res, 503, { error: 'Sarvam key not set on the server. Using browser speech instead.' })
  let audio
  try { audio = await readBody(req, MAX_AUDIO_BYTES) }
  catch (e) { return json(res, e.code === 413 ? 413 : 400, { error: e.code === 413 ? 'Recording too long. Keep it under 30 seconds.' : 'Could not read the recording.' }) }
  if (!audio.length) return json(res, 400, { error: 'The recording was empty.' })

  // Hindi mic: ask for Hindi. English/Hinglish mic: let Sarvam detect, which copes with mixed speech.
  const lang = url.searchParams.get('lang') === 'hi-IN' ? 'hi-IN' : 'unknown'
  const type = (req.headers['content-type'] || 'audio/webm').split(';')[0]
  const ext = type.includes('ogg') ? 'ogg' : type.includes('mp4') ? 'mp4' : type.includes('wav') ? 'wav' : 'webm'
  const form = new FormData()
  form.append('file', new Blob([audio], { type }), `clip.${ext}`)
  form.append('language_code', lang)
  if (SARVAM_MODEL) form.append('model', SARVAM_MODEL)

  const ac = new AbortController()
  const timer = setTimeout(() => ac.abort(), TIMEOUT_MS)
  try {
    const r = await fetch(SARVAM_URL, { method: 'POST', headers: { 'api-subscription-key': SARVAM_KEY }, body: form, signal: ac.signal })
    const body = await r.json().catch(() => ({}))
    if (!r.ok) {
      const why = r.status === 403 ? 'The Sarvam key was refused.' : r.status === 429 ? 'Sarvam is rate limiting. Wait a moment, or type.' : body?.error?.message || `Sarvam answered ${r.status}.`
      console.warn(`[stt] ${r.status} ${body?.error?.code ?? ''}`)
      return json(res, 502, { error: why })
    }
    return json(res, 200, { text: String(body.transcript ?? '').trim(), language: body.language_code ?? null })
  } catch (e) {
    return json(res, 504, { error: e.name === 'AbortError' ? 'Sarvam took too long. Type instead, or try again.' : 'Could not reach Sarvam.' })
  } finally {
    clearTimeout(timer)
  }
}

async function serveStatic(req, res, url) {
  // Stay inside dist/; anything unknown gets the app (it routes by #hash).
  const rel = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '')
  let file = join(DIST, rel)
  if (!file.startsWith(DIST)) file = join(DIST, 'index.html')
  try { if ((await stat(file)).isDirectory()) file = join(file, 'index.html') }
  catch { file = join(DIST, 'index.html') }
  try {
    const data = await readFile(file)
    const isAsset = file.includes(`${DIST}/assets/`)
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Cache-Control': isAsset ? 'public, max-age=31536000, immutable' : 'no-cache' })
    res.end(req.method === 'HEAD' ? undefined : data)
  } catch {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end('The app is not built. Run "npm run build" first.')
  }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://localhost')
  try {
    if (url.pathname === '/api/status' && req.method === 'GET') return json(res, 200, { sarvam: !!SARVAM_KEY, model: SARVAM_MODEL || null })
    if (url.pathname === '/api/stt' && req.method === 'POST') return await stt(req, res, url)
    if (url.pathname === '/api/health') return json(res, 200, { ok: true })
    if (url.pathname.startsWith('/api/')) return json(res, 404, { error: 'No such endpoint.' })
    if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'Method not allowed.' })
    return await serveStatic(req, res, url)
  } catch (e) {
    console.error(e)
    if (!res.headersSent) json(res, 500, { error: 'Server error.' })
  }
})

server.listen(PORT, () => {
  console.log(`BoloPaper on http://localhost:${PORT}`)
  console.log(`Sarvam speech-to-text: ${SARVAM_KEY ? 'key set' : 'key not set (browser speech will be used)'}`)
})
