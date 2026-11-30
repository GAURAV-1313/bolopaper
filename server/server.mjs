// BoloPaper server. Node built-ins only, no packages.
//  - Serves the built app from ../dist.
//  - GET  /api/status      says which optional keys are set (never the keys themselves).
//  - POST /api/stt         forwards a recorded clip to Sarvam speech-to-text.
//  - POST /api/tts         turns a reply into speech with Sarvam text-to-speech (mp3).
//  - POST /api/understand  asks an LLM to turn what the teacher said into BoloPaper commands.
//                          The LLM only translates words into commands. The paper itself still
//                          comes from the question bank, and every total is added by code.
// With no keys set, the app still works: browser speech, typing, and the rule-based parser.

import { createServer } from 'node:http'
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { extname, join, normalize, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SYSTEM_PROMPT, SCHEMA, contextBlock } from './understand.mjs'
import { ensure, readPack, storeOwn } from './corpus.mjs'

// Read ../.env if it exists. Variables already set in the shell win.
try { process.loadEnvFile(fileURLToPath(new URL('../.env', import.meta.url))) } catch { /* no .env: fine */ }

const PORT = Number(process.env.PORT || 8787)
const DIST = resolve(fileURLToPath(new URL('../dist', import.meta.url)))
const SARVAM_KEY = (process.env.SARVAM_API_KEY || '').trim()
const STT_MODEL = (process.env.SARVAM_MODEL || 'saaras:v4').trim()
const TTS_MODEL = (process.env.SARVAM_TTS_MODEL || 'bulbul:v3').trim()
const TTS_SPEAKER = (process.env.SARVAM_TTS_SPEAKER || 'ishita').trim()
const OPENAI_KEY = (process.env.OPENAI_API_KEY || '').trim()
const LLM_MODEL = (process.env.OPENAI_MODEL || 'gpt-5.4-mini').trim()
// Reading answer-sheet photos can go through OpenRouter, to use a cheaper vision model.
const OPENROUTER_KEY = (process.env.OPENROUTER_API_KEY || '').trim()
const VISION_MODEL = (process.env.OPENROUTER_VISION_MODEL || 'google/gemma-4-26b-a4b-it').trim()
const MAX_AUDIO_BYTES = 8 * 1024 * 1024

// ───────────── Budget ─────────────
// Small budgets (about ₹50 each for Sarvam and OpenAI). The server counts what it uses and,
// at the cap, stops calling the paid service; the app then falls back to free browser speech
// and the rule-based parser. Caps are estimates from list prices; change them in .env.
const CACHE = fileURLToPath(new URL('../.cache/', import.meta.url))
const CAPS = {
  sttSeconds: Number(process.env.CAP_STT_SECONDS || 2400),  // ~40 min of speech in
  ttsChars: Number(process.env.CAP_TTS_CHARS || 10000),     // ~10k characters spoken (cached replies are free)
  llmCalls: Number(process.env.CAP_LLM_CALLS || 300),       // ~300 backup understandings
  evalSheets: Number(process.env.CAP_EVAL_SHEETS || 100),   // ~100 answer-sheet photos read
}
let usage = { sttSeconds: 0, ttsChars: 0, evalSheets: 0, llmCalls: 0, llmTokensIn: 0, llmTokensOut: 0, llmCachedIn: 0 }
try { usage = { ...usage, ...JSON.parse(await readFile(join(CACHE, 'usage.json'), 'utf8')) } } catch { /* first run */ }
let saveTimer
const spend = (k, n) => {
  usage[k] = Math.round((usage[k] + n) * 10) / 10
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => mkdir(CACHE, { recursive: true }).then(() => writeFile(join(CACHE, 'usage.json'), JSON.stringify(usage, null, 2))).catch(() => {}), 500)
}
const left = () => ({ stt: usage.sttSeconds < CAPS.sttSeconds, tts: usage.ttsChars < CAPS.ttsChars, llm: usage.llmCalls < CAPS.llmCalls, evaluate: usage.evalSheets < CAPS.evalSheets })
const TIMEOUT_MS = 25_000

// Words a general speech model mishears in a classroom. Sarvam takes up to 50.
const KEYTERMS = ['MCQ', 'numerical', 'numericals', 'short answer', 'long answer', 'chapter', 'marks', 'answer key', 'marksheet',
  'Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'roll number', 'Class 8', 'Science', 'Hinglish', 'haan', 'saadhe', 'dedh', 'dhai',
  'प्रश्न', 'अध्याय', 'अंक', 'बहुविकल्पीय', 'लघु उत्तरीय', 'दीर्घ उत्तरीय', 'संख्यात्मक', 'रोल नंबर', 'साढ़े', 'डेढ़', 'ढाई']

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

async function readJson(req, limit = 64 * 1024) {
  try { return JSON.parse((await readBody(req, limit)).toString('utf8')) } catch { return null }
}

/** fetch with a timeout. */
async function call(url, init, ms = TIMEOUT_MS) {
  const ac = new AbortController()
  const timer = setTimeout(() => ac.abort(), ms)
  try { return await fetch(url, { ...init, signal: ac.signal }) } finally { clearTimeout(timer) }
}

// ───────────── Speech to text ─────────────

async function stt(req, res, url) {
  if (!SARVAM_KEY) return json(res, 503, { error: 'Sarvam key not set on the server. Using browser speech instead.' })
  if (!left().stt) return json(res, 402, { error: 'The Sarvam speech budget is used up. Using browser speech instead.' })
  let audio
  try { audio = await readBody(req, MAX_AUDIO_BYTES) }
  catch (e) { return json(res, e.code === 413 ? 413 : 400, { error: e.code === 413 ? 'Recording too long. Keep it under 30 seconds.' : 'Could not read the recording.' }) }
  if (audio.length < 1200) return json(res, 400, { error: 'I did not hear anything. Tap the circle and speak.' })

  // Hindi mic: ask for Hindi. English/Hinglish mic: let Sarvam detect, which copes with mixed speech.
  const lang = url.searchParams.get('lang') === 'hi-IN' ? 'hi-IN' : 'unknown'
  const type = (req.headers['content-type'] || 'audio/webm').split(';')[0]
  const ext = type.includes('ogg') ? 'ogg' : type.includes('mp4') ? 'mp4' : type.includes('wav') ? 'wav' : type.includes('mpeg') ? 'mp3' : 'webm'
  const form = new FormData()
  form.append('file', new Blob([audio], { type }), `clip.${ext}`)
  form.append('language_code', lang)
  form.append('model', STT_MODEL)
  if (STT_MODEL.startsWith('saaras:v4')) form.append('keyterms', JSON.stringify(KEYTERMS))
  // The app sends the clip length; fall back to a size estimate (Opus at ~32 kbps).
  const secs = Math.min(30, Number(url.searchParams.get('secs')) || audio.length / 4000)
  spend('sttSeconds', Math.max(1, secs))

  try {
    const r = await call('https://api.sarvam.ai/speech-to-text', { method: 'POST', headers: { 'api-subscription-key': SARVAM_KEY }, body: form })
    const body = await r.json().catch(() => ({}))
    if (!r.ok) {
      console.warn(`[stt] ${r.status} ${JSON.stringify(body).slice(0, 300)}`)
      const why = r.status === 403 ? 'The Sarvam key was refused.' : r.status === 429 ? 'Sarvam is rate limiting. Wait a moment, or type.' : body?.error?.message || `Sarvam answered ${r.status}.`
      return json(res, 502, { error: why })
    }
    const text = String(body.transcript ?? '').trim()
    if (!text) return json(res, 422, { error: 'I could not make out any words. Try again, a little closer to the mic.' })
    return json(res, 200, { text, language: body.language_code ?? null })
  } catch (e) {
    return json(res, 504, { error: e.name === 'AbortError' ? 'Sarvam took too long. Type instead, or try again.' : 'Could not reach Sarvam.' })
  }
}

// ───────────── Text to speech ─────────────

// The same reply twice is billed once: every clip is kept on disk under .cache/tts/.
async function tts(req, res) {
  if (!SARVAM_KEY) return json(res, 503, { error: 'Sarvam key not set.' })
  const body = await readJson(req)
  const text = String(body?.text ?? '').trim().slice(0, 400)
  const lang = body?.lang === 'hi' ? 'hi-IN' : 'en-IN'
  if (!text) return json(res, 400, { error: 'Nothing to say.' })
  const file = join(CACHE, 'tts', createHash('sha1').update(`${TTS_MODEL}|${TTS_SPEAKER}|${lang}|${text}`).digest('hex') + '.mp3')
  let audio = await readFile(file).catch(() => null)
  if (!audio) {
    if (!left().tts) return json(res, 402, { error: 'The Sarvam voice budget is used up.' })
    spend('ttsChars', text.length)
    try {
      const r = await call('https://api.sarvam.ai/text-to-speech', {
        method: 'POST',
        headers: { 'api-subscription-key': SARVAM_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, target_language_code: lang, model: TTS_MODEL, speaker: TTS_SPEAKER, pace: 1.15, output_audio_codec: 'mp3', speech_sample_rate: 22050 }),
      })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.audios?.[0]) {
        console.warn(`[tts] ${r.status} ${JSON.stringify(j).slice(0, 300)}`)
        return json(res, 502, { error: 'Sarvam could not speak that.' })
      }
      audio = Buffer.from(j.audios.join(''), 'base64')
      await mkdir(join(CACHE, 'tts'), { recursive: true })
      await writeFile(file, audio)
    } catch (e) {
      return json(res, 504, { error: e.name === 'AbortError' ? 'Sarvam took too long to speak.' : 'Could not reach Sarvam.' })
    }
  }
  res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store', 'Content-Length': audio.length })
  res.end(audio)
}

// ───────────── Understanding (LLM) ─────────────

async function understand(req, res) {
  if (!OPENAI_KEY) return json(res, 503, { error: 'No LLM key set.' })
  if (!left().llm) return json(res, 402, { error: 'The LLM budget is used up.' })
  const body = await readJson(req)
  const text = String(body?.text ?? '').trim().slice(0, 800)
  if (!text) return json(res, 400, { error: 'Nothing to understand.' })
  const t0 = Date.now()
  try {
    const r = await call('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${OPENAI_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: LLM_MODEL,
        reasoning_effort: 'none',
        max_completion_tokens: 600,
        prompt_cache_key: 'bolopaper-understand',
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: `${contextBlock(body?.ctx ?? {})}\n\nTeacher said: ${JSON.stringify(text)}` },
        ],
        response_format: { type: 'json_schema', json_schema: { name: 'bolopaper_commands', strict: true, schema: SCHEMA } },
      }),
    }, 12_000)
    const j = await r.json().catch(() => ({}))
    if (!r.ok) {
      console.warn(`[understand] ${r.status} ${JSON.stringify(j?.error ?? j).slice(0, 300)}`)
      return json(res, 502, { error: 'The LLM did not answer.' })
    }
    spend('llmCalls', 1)
    spend('llmTokensIn', j.usage?.prompt_tokens ?? 0)
    spend('llmTokensOut', j.usage?.completion_tokens ?? 0)
    spend('llmCachedIn', j.usage?.prompt_tokens_details?.cached_tokens ?? 0)
    const out = JSON.parse(j.choices?.[0]?.message?.content ?? '{}')
    console.log(`[understand] ${Date.now() - t0} ms  ${JSON.stringify(text)} → ${JSON.stringify(out)}`)
    return json(res, 200, out)
  } catch (e) {
    return json(res, 504, { error: e.name === 'AbortError' ? 'The LLM took too long.' : 'Could not reach the LLM.' })
  }
}

// ───────────── The growing question bank ─────────────

/** One structured LLM call for the corpus writer. Counts against the same budget. */
async function llmJson(messages, schema) {
  const r = await call('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${OPENAI_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: LLM_MODEL, reasoning_effort: 'low', max_completion_tokens: 9000, messages, response_format: { type: 'json_schema', json_schema: { name: 'questions', strict: true, schema } } }),
  }, 75_000)
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(`llm ${r.status} ${JSON.stringify(j?.error ?? j).slice(0, 200)}`)
  spend('llmCalls', 1)
  spend('llmTokensIn', j.usage?.prompt_tokens ?? 0)
  spend('llmTokensOut', j.usage?.completion_tokens ?? 0)
  return JSON.parse(j.choices?.[0]?.message?.content ?? '{}')
}

async function corpus(req, res) {
  const need = await readJson(req)
  if (!need) return json(res, 400, { error: 'Bad request.' })
  const t0 = Date.now()
  try {
    // Stored questions are free. Only write new ones when a key is set and the budget allows.
    const canWrite = !!OPENAI_KEY && left().llm
    const { pack, written } = canWrite ? await ensure(need, llmJson) : { pack: await readPack(Number(need.classLevel) || 8, need.subject), written: 0 }
    console.log(`[corpus] class ${pack.classLevel} ${pack.subject} ch ${need.chapters}: wrote ${written}, stored ${pack.questions.length}, ${Date.now() - t0} ms`)
    return json(res, 200, { pack, written, canWrite })
  } catch (e) {
    console.warn(`[corpus] ${e.message}`)
    return json(res, 502, { error: 'Could not write the questions.' })
  }
}

// ───────────── Reading an answer sheet ─────────────
// A vision model reads a photo of one student's answer sheet and SUGGESTS marks against the
// answer key. Nothing is saved here: the app shows the suggestions and the teacher decides.

const EVAL_PROMPT = `You help an Indian school teacher check one student's handwritten answer sheet (Hindi, English or mixed).
You get the questions with their maximum marks, the model answer and the marking steps, and a photo of the sheet.
For each question, find the student's answer on the sheet and suggest marks.
Rules:
- Use only what is written on the sheet. If you cannot find or read an answer, set attempted false, marks 0, and say so in the reason.
- MCQ: full marks only if the chosen option matches the answer (by letter or by text), else 0.
- Other questions: award marks step by step from the marking steps. Half marks are allowed. Never exceed the maximum.
- Accept correct answers in different words or in the other language. Do not reward length.
- reason: one short plain sentence a teacher can verify at a glance, like "Formula right, final answer wrong". English only.
- If the photo is not an answer sheet or is unreadable, set readable false and give no items.
- Be fair and a little strict, like a careful teacher. You only suggest; the teacher decides.`

const EVAL_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['readable', 'note', 'items'],
  properties: {
    readable: { type: 'boolean' },
    note: { type: ['string', 'null'] },
    items: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['n', 'attempted', 'marks', 'reason'], properties: { n: { type: 'integer' }, attempted: { type: 'boolean' }, marks: { type: 'number' }, reason: { type: 'string' } } } },
  },
}

async function evaluate(req, res) {
  if (!OPENAI_KEY && !OPENROUTER_KEY) return json(res, 503, { error: 'Checking a photo needs an LLM key on the server.' })
  if (!left().evaluate || (!OPENROUTER_KEY && !left().llm)) return json(res, 402, { error: 'The budget for checking photos is used up. Say the marks instead.' })
  let body
  try { body = JSON.parse((await readBody(req, 6 * 1024 * 1024)).toString('utf8')) } catch (e) { return json(res, e.code === 413 ? 413 : 400, { error: e.code === 413 ? 'That photo is too large.' : 'Could not read the photo.' }) }
  const image = String(body?.image ?? '')
  const qs = Array.isArray(body?.questions) ? body.questions.slice(0, 40) : []
  if (!/^data:image\/(jpeg|png|webp);base64,/.test(image) || !qs.length) return json(res, 400, { error: 'Send a photo and the questions.' })
  const key = qs.map(q => [
    `Q${q.n} (${q.type}, max ${q.marks}): ${String(q.text).slice(0, 400)}`,
    q.options ? `  Options: ${q.options.map((o, i) => `(${'abcd'[i]}) ${o}`).join('  ')}` : '',
    `  Answer: ${String(q.answer).slice(0, 500)}`,
    q.steps?.length ? `  Steps: ${q.steps.map(s => `${s.marks}: ${String(s.text).slice(0, 160)}`).join(' | ')}` : '',
  ].filter(Boolean).join('\n')).join('\n')
  const t0 = Date.now()
  const messages = [
    { role: 'system', content: EVAL_PROMPT },
    { role: 'user', content: [{ type: 'text', text: `Questions and answer key:\n${key}` }, { type: 'image_url', image_url: { url: image, detail: 'high' } }] },
  ]
  const response_format = { type: 'json_schema', json_schema: { name: 'suggested_marks', strict: true, schema: EVAL_SCHEMA } }
  // OpenRouter first when its key is set (cheaper vision model); OpenAI is the fallback.
  const routes = []
  const model = (process.env.EVAL_ALLOW_MODEL && body.model) || VISION_MODEL
  if (OPENROUTER_KEY) routes.push({ name: model, url: 'https://openrouter.ai/api/v1/chat/completions', key: OPENROUTER_KEY, extra: { model, max_tokens: 2500, temperature: 0 } })
  if (OPENAI_KEY && left().llm) routes.push({ name: LLM_MODEL, url: 'https://api.openai.com/v1/chat/completions', key: OPENAI_KEY, extra: { model: LLM_MODEL, reasoning_effort: 'low', max_completion_tokens: 2500 } })
  try {
    let j, used
    for (const rt of routes) {
      const r = await call(rt.url, { method: 'POST', headers: { Authorization: `Bearer ${rt.key}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ ...rt.extra, messages, response_format }) }, 60_000).catch(() => null)
      const jj = r ? await r.json().catch(() => ({})) : {}
      if (r?.ok && jj.choices?.[0]?.message?.content) { j = jj; used = rt; break }
      console.warn(`[evaluate] ${rt.name} failed: ${r?.status} ${JSON.stringify(jj?.error ?? jj).slice(0, 200)}`)
    }
    if (!j) return json(res, 502, { error: 'Could not read the photo just now. Say the marks instead.' })
    const openai = used.url.includes('openai.com')
    spend('evalSheets', 1)
    if (openai) { spend('llmCalls', 1); spend('llmTokensIn', j.usage?.prompt_tokens ?? 0); spend('llmTokensOut', j.usage?.completion_tokens ?? 0) }
    let out
    try { out = JSON.parse(String(j.choices[0].message.content).replace(/^```(json)?|```$/g, '').trim()) } catch { return json(res, 502, { error: 'Could not read the photo just now. Say the marks instead.' }) }
    // Marks are clamped and rounded to half marks here, in code, whatever the model says.
    const items = (out.items ?? []).flatMap(it => {
      const q = qs.find(x => x.n === it.n)
      if (!q) return []
      const marks = it.attempted ? Math.max(0, Math.min(Number(q.marks), Math.round(Number(it.marks) * 2) / 2)) : 0
      return [{ n: q.n, attempted: !!it.attempted, marks, reason: String(it.reason).slice(0, 160) }]
    })
    console.log(`[evaluate] ${used.name} ${Date.now() - t0} ms, ${j.usage?.prompt_tokens} in, ${j.usage?.completion_tokens} out, cost ${j.usage?.cost ?? '?'}, ${items.length} questions, readable ${out.readable}`)
    return json(res, 200, { readable: !!out.readable && items.length > 0, note: out.note ?? null, items, model: used.name })
  } catch (e) {
    return json(res, 504, { error: e.name === 'AbortError' ? 'Reading the photo took too long.' : 'Could not reach the LLM.' })
  }
}

// ───────────── Static files ─────────────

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
    if (url.pathname === '/api/status' && req.method === 'GET') {
      const l = left()
      return json(res, 200, {
        sarvam: !!SARVAM_KEY && l.stt, model: SARVAM_KEY ? STT_MODEL : null, tts: !!SARVAM_KEY && l.tts,
        evaluate: l.evaluate && (!!OPENROUTER_KEY || (!!OPENAI_KEY && l.llm)), visionModel: OPENROUTER_KEY ? VISION_MODEL : OPENAI_KEY ? LLM_MODEL : null,
        llm: !!OPENAI_KEY && l.llm, llmModel: OPENAI_KEY ? LLM_MODEL : null,
        usage: { ...usage }, caps: CAPS,
      })
    }
    if (url.pathname === '/api/stt' && req.method === 'POST') return await stt(req, res, url)
    if (url.pathname === '/api/tts' && req.method === 'POST') return await tts(req, res)
    if (url.pathname === '/api/understand' && req.method === 'POST') return await understand(req, res)
    if (url.pathname === '/api/corpus' && req.method === 'POST') return await corpus(req, res)
    if (url.pathname === '/api/own' && req.method === 'POST') { const ok = await storeOwn(await readJson(req)); return json(res, ok ? 200 : 400, { ok }) }
    if (url.pathname === '/api/evaluate' && req.method === 'POST') return await evaluate(req, res)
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
  console.log(`Sarvam speech in/out: ${SARVAM_KEY ? `on (${STT_MODEL}, ${TTS_MODEL}/${TTS_SPEAKER})` : 'off (browser speech will be used)'}`)
  console.log(`LLM understanding:    ${OPENAI_KEY ? `on (${LLM_MODEL}, only when the rules cannot follow a line)` : 'off (rule-based parser only)'}`)
  console.log(`Used so far: ${usage.sttSeconds}/${CAPS.sttSeconds} s heard, ${usage.ttsChars}/${CAPS.ttsChars} chars spoken, ${usage.llmCalls}/${CAPS.llmCalls} LLM calls`)
})
