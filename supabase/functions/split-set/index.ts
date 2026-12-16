import { createClient } from 'npm:@supabase/supabase-js@2.120.0'
import Anthropic from 'npm:@anthropic-ai/sdk@1.16.0'
import { corsHeadersFor } from '../_shared/cors.ts'
import { readApiKey } from '../_shared/apiKey.ts'
import { SEGMENTS_SCHEMA, splitSet, type ClaudeSegment, type LibraryBit, type OutlineBit, type SplitStore } from '../_shared/splitSet.ts'

const MODEL = 'claude-opus-5-5'

// Runs as the signed-in user: every query goes through RLS with the caller's JWT.
function createStore(supabaseUrl: string, anonKey: string, authorization: string): SplitStore {
  const db = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false },
    global: { headers: { Authorization: authorization } },
  })
  const check = <T>({ data, error }: { data: T; error: { message: string } | null }) => {
    if (error) throw new Error(error.message)
    return data
  }
  type BitRow = { id: string; title: string; parent_id: string | null; starred_version_id: string | null }
  return {
    async getSet(setId) {
      return check(await db.from('sets').select('id, transcript, bits_split_hash').eq('id', setId).maybeSingle())
    },
    async getSplitHash(setId) {
      return check(await db.rpc('set_split_hash', { p_set_id: setId })) as string | null
    },
    async getOutline(setId) {
      const rows = check(await db.from('set_bits').select('position, bit:bits(id, title, parent_id)')
        .eq('set_id', setId).order('position')) as unknown as { bit: { id: string; title: string; parent_id: string | null } | null }[]
      const outline: OutlineBit[] = []
      for (const { bit } of rows) {
        if (!bit) continue
        if (bit.parent_id === null) {
          if (!outline.some(entry => entry.bit_id === bit.id)) outline.push({ bit_id: bit.id, title: bit.title, sub_bits: [] })
        } else {
          const parent = outline.find(entry => entry.bit_id === bit.parent_id)
          if (parent && !parent.sub_bits.includes(bit.title)) parent.sub_bits.push(bit.title)
        }
      }
      return outline
    },
    async getLibrary() {
      const bits = check(await db.from('bits').select('id, title, parent_id, starred_version_id')) as BitRow[]
      const versions = check(await db.from('bit_versions').select('id, bit_id, body, written_on, created_at')
        .order('written_on', { ascending: false }).order('created_at', { ascending: false })) as
        { id: string; bit_id: string; body: string }[]
      const usage = check(await db.from('bit_usage').select('bit_id, last_run_at')) as { bit_id: string; last_run_at: string | null }[]
      const lastRun = new Map(usage.map(row => [row.bit_id, row.last_run_at ?? '']))
      const library: LibraryBit[] = bits.filter(bit => bit.parent_id === null).map(bit => {
        const starred = versions.find(version => version.id === bit.starred_version_id)
        const latest = versions.find(version => version.bit_id === bit.id)
        return {
          bit_id: bit.id,
          title: bit.title,
          sub_bits: bits.filter(child => child.parent_id === bit.id).map(child => child.title),
          opening: (starred ?? latest)?.body ?? null,
        }
      })
      // Most recently run first, so the library cap drops long-retired bits.
      return library.sort((left, right) => (lastRun.get(right.bit_id) ?? '').localeCompare(lastRun.get(left.bit_id) ?? ''))
    },
    async applySplit(setId, versions, addToOutline) {
      check(await db.rpc('apply_bit_split', { p_set_id: setId, p_versions: versions, p_add_bits: addToOutline }))
    },
    async recordError(setId, message) {
      check(await db.from('sets').update({ bits_split_error: message, bits_split_at: new Date().toISOString() }).eq('id', setId))
    },
  }
}

function createAsk(apiKey: string) {
  const client = new Anthropic({ apiKey })
  return async (prompt: string): Promise<ClaudeSegment[]> => {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low', format: { type: 'json_schema', schema: SEGMENTS_SCHEMA } },
      messages: [{ role: 'user', content: prompt }],
    } as unknown as Parameters<typeof client.beta.messages.create>[0]) as unknown as {
      stop_reason: string | null
      content: { type: string; text?: string }[]
    }
    if (response.stop_reason === 'refusal') throw new Error('Claude declined to split this transcript')
    if (response.stop_reason === 'max_tokens') throw new Error('The split was cut off; the transcript may be too long')
    const text = response.content.filter(block => block.type === 'text').map(block => block.text ?? '').join('')
    const parsed = JSON.parse(text) as { segments?: ClaudeSegment[] }
    if (!Array.isArray(parsed.segments)) throw new Error('Claude returned no segments')
    return parsed.segments
  }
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
  // The public (anon/publishable) key; supabase-js also sends it as the apikey header.
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? request.headers.get('apikey')
  const secret = readApiKey('ANTHROPIC_API_KEY', Deno.env.get('ANTHROPIC_API_KEY'))
  if (!supabaseUrl || !anonKey) return json({ error: 'Supabase configuration is missing' }, 500)

  let body: { set_id?: unknown; force?: unknown }
  try { body = await request.json() } catch { return json({ error: 'Invalid JSON' }, 400) }
  const setId = typeof body.set_id === 'string' && /^[0-9a-f-]{36}$/i.test(body.set_id) ? body.set_id : null
  if (!setId) return json({ error: 'set_id is required' }, 400)

  // Only a signed-in user may split; the public key alone gets a clear 401 instead of an RLS error.
  const auth = createClient(supabaseUrl, anonKey, { auth: { persistSession: false } })
  const { data: userData, error: userError } = await auth.auth.getUser(authorization.replace(/^Bearer\s+/i, ''))
  if (userError || !userData.user) return json({ error: 'Unauthorized' }, 401)

  if ('error' in secret) {
    // Recorded on the set like any other split failure, so the set page shows it.
    await createStore(supabaseUrl, anonKey, authorization).recordError(setId, secret.error).catch(() => {})
    return json({ error: secret.error }, 500)
  }
  const apiKey = secret.key

  try {
    const result = await splitSet(setId, { force: body.force === true }, createStore(supabaseUrl, anonKey, authorization), createAsk(apiKey))
    return json(result, 200)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return json({ error: message }, message === 'Set not found' ? 404 : 500)
  }
})
