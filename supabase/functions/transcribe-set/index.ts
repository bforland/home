// Transcribes a set's uploaded audio with Gemini Transcribe, verbatim, with word timings.
// POST { set_id, action: 'start' | 'check', replace? }
//  - start: uploads the audio to Gemini's Files API and starts a background transcription.
//  - check: looks at the job; when it's done, saves the transcript and word timings.
// Runs as the signed-in user, so RLS scopes every read and write.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0'
import { corsHeadersFor } from '../_shared/cors.ts'
import { readApiKey } from '../_shared/apiKey.ts'
import { audioMimeType, interactionError, resultFromInteraction, type Interaction } from '../_shared/transcribe.ts'

const MODEL = 'gemini-transcribe-1'
const API = 'https://generativelanguage.googleapis.com'

type Job = { interaction: string; file: string | null }
type SetRow = { id: string; audio_path: string | null; transcript: string | null; transcribe_job: Job | null; transcribe_status: string | null }

async function gemini(apiKey: string, path: string, init: RequestInit = {}) {
  const response = await fetch(`${API}${path}`, { ...init, headers: { 'x-goog-api-key': apiKey, ...(init.headers ?? {}) } })
  const text = await response.text()
  if (!response.ok) throw new Error(`Gemini ${response.status}: ${text.slice(0, 300)}`)
  return text ? JSON.parse(text) : {}
}

// Resumable upload to the Files API (files expire after 48 hours; we delete ours when done).
async function uploadAudio(apiKey: string, bytes: Uint8Array, mimeType: string, displayName: string) {
  const start = await fetch(`${API}/upload/v1beta/files`, {
    method: 'POST',
    headers: {
      'x-goog-api-key': apiKey,
      'X-Goog-Upload-Protocol': 'resumable',
      'X-Goog-Upload-Command': 'start',
      'X-Goog-Upload-Header-Content-Length': String(bytes.byteLength),
      'X-Goog-Upload-Header-Content-Type': mimeType,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ file: { display_name: displayName } }),
  })
  const uploadUrl = start.headers.get('x-goog-upload-url')
  if (!start.ok || !uploadUrl) throw new Error(`Gemini upload ${start.status}: ${(await start.text()).slice(0, 300)}`)
  const finish = await fetch(uploadUrl, {
    method: 'POST',
    headers: { 'Content-Length': String(bytes.byteLength), 'X-Goog-Upload-Offset': '0', 'X-Goog-Upload-Command': 'upload, finalize' },
    body: bytes,
  })
  const info = await finish.json().catch(() => ({})) as { file?: { uri?: string; name?: string; state?: string; mimeType?: string; mime_type?: string } }
  if (!finish.ok || !info.file?.uri) throw new Error(`Gemini upload ${finish.status}: ${JSON.stringify(info).slice(0, 300)}`)
  let file = info.file
  // Audio is usually ready at once; wait briefly if it's still processing.
  for (let attempt = 0; file.state === 'PROCESSING' && attempt < 10; attempt++) {
    await new Promise(resolve => setTimeout(resolve, 2000))
    file = await gemini(apiKey, `/v1beta/${file.name}`)
  }
  if (file.state === 'FAILED') throw new Error('Gemini could not read the audio file')
  return { uri: file.uri!, name: file.name ?? null }
}

async function start(db: SupabaseClient, apiKey: string, set: SetRow, replace: boolean) {
  if (!set.audio_path) throw new HttpError(400, 'This set has no audio to transcribe')
  if (set.transcript?.trim() && !replace) throw new HttpError(409, 'This set already has a transcript')
  if (set.transcribe_status === 'running') return { status: 'running' }
  const mimeType = audioMimeType(set.audio_path)
  if (!mimeType) throw new HttpError(400, 'Gemini cannot read this audio type; export it from Recorder as .m4a')

  const { data: blob, error } = await db.storage.from('recordings').download(set.audio_path)
  if (error || !blob) throw new Error(`Could not read the recording: ${error?.message ?? 'missing'}`)
  const file = await uploadAudio(apiKey, new Uint8Array(await blob.arrayBuffer()), mimeType, `set-${set.id}`)
  const interaction = await gemini(apiKey, '/v1beta/interactions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: MODEL,
      input: [{ type: 'audio', uri: file.uri, mime_type: mimeType }],
      generation_config: {
        transcription_config: {
          // Verbatim: exactly what was said, no clean-up. Word timings for playback.
          mode: { type: 'verbatim', timestamp_granularities: ['word'] },
          language_codes: ['en-US'],
        },
      },
      background: true,
    }),
  }) as Interaction
  if (!interaction.id) throw new Error('Gemini did not start the transcription')
  const job: Job = { interaction: interaction.id, file: file.name }
  check(await db.from('sets').update({ transcribe_job: job, transcribe_status: 'running', transcribe_error: null }).eq('id', set.id))
  return { status: 'running' }
}

async function poll(db: SupabaseClient, apiKey: string, set: SetRow) {
  if (set.transcribe_status !== 'running' || !set.transcribe_job) return { status: set.transcribe_status ?? 'idle' }
  const job = set.transcribe_job
  const interaction = await gemini(apiKey, `/v1beta/interactions/${encodeURIComponent(job.interaction.replace(/^interactions\//, ''))}`) as Interaction
  if (interaction.status === 'in_progress' || interaction.status === 'queued') return { status: 'running' }
  try {
    if (interaction.status !== 'completed') throw new Error(interactionError(interaction))
    const result = resultFromInteraction(interaction)
    check(await db.rpc('save_transcription', { p_set_id: set.id, p_transcript: result.text, p_words: result.words }))
    return { status: 'done', words: result.words.length }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    check(await db.from('sets').update({ transcribe_status: 'failed', transcribe_error: message, transcribe_job: null }).eq('id', set.id))
    return { status: 'failed', error: message }
  } finally {
    // Don't leave the recording or the transcript stored at Google longer than needed.
    const id = job.interaction.replace(/^interactions\//, '')
    await gemini(apiKey, `/v1beta/interactions/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(error => console.warn('Could not delete interaction', error))
    if (job.file) await gemini(apiKey, `/v1beta/${job.file}`, { method: 'DELETE' }).catch(error => console.warn('Could not delete file', error))
  }
}

class HttpError extends Error {
  constructor(public status: number, message: string) { super(message) }
}

function check<T>({ data, error }: { data: T; error: { message: string } | null }) {
  if (error) throw new Error(error.message)
  return data
}

Deno.serve(async request => {
  const corsHeaders = corsHeadersFor(request.headers.get('Origin'))
  const json = (body: unknown, status: number) => new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders })
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  const authorization = request.headers.get('Authorization') ?? ''
  if (!/^Bearer\s+\S+$/i.test(authorization)) return json({ error: 'Unauthorized' }, 401)
  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? request.headers.get('apikey')
  const secret = readApiKey('GEMINI_API_KEY', Deno.env.get('GEMINI_API_KEY'))
  if (!supabaseUrl || !anonKey) return json({ error: 'Supabase configuration is missing' }, 500)
  if ('error' in secret) return json({ error: secret.error }, 500)
  const apiKey = secret.key

  let body: { set_id?: unknown; action?: unknown; replace?: unknown }
  try { body = await request.json() } catch { return json({ error: 'Invalid JSON' }, 400) }
  const setId = typeof body.set_id === 'string' && /^[0-9a-f-]{36}$/i.test(body.set_id) ? body.set_id : null
  if (!setId) return json({ error: 'set_id is required' }, 400)
  if (body.action !== 'start' && body.action !== 'check') return json({ error: "action must be 'start' or 'check'" }, 400)

  const auth = createClient(supabaseUrl, anonKey, { auth: { persistSession: false } })
  const { data: userData, error: userError } = await auth.auth.getUser(authorization.replace(/^Bearer\s+/i, ''))
  if (userError || !userData.user) return json({ error: 'Unauthorized' }, 401)

  const db = createClient(supabaseUrl, anonKey, { auth: { persistSession: false }, global: { headers: { Authorization: authorization } } })
  try {
    const set = check(await db.from('sets').select('id, audio_path, transcript, transcribe_job, transcribe_status').eq('id', setId).maybeSingle()) as SetRow | null
    if (!set) return json({ error: 'Set not found' }, 404)
    const result = body.action === 'start' ? await start(db, apiKey, set, body.replace === true) : await poll(db, apiKey, set)
    return json(result, 200)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (body.action === 'start' && !(error instanceof HttpError)) await db.from('sets').update({ transcribe_status: 'failed', transcribe_error: message }).eq('id', setId)
    return json({ error: message }, error instanceof HttpError ? error.status : 500)
  }
})
