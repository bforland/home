import { requireSupabase } from './supabase'

export type TranscribeOutcome = { status: 'running' | 'done' | 'failed' | 'idle'; error?: string }

async function call(setId: string, action: 'start' | 'check', replace = false) {
  const { data, error } = await requireSupabase().functions.invoke('transcribe-set', { body: { set_id: setId, action, replace } })
  if (error) {
    const body = await (error as { context?: Response }).context?.json?.().catch(() => null) as { error?: string } | null
    throw new Error(body?.error ?? error.message)
  }
  return data as TranscribeOutcome
}

export const startTranscription = (setId: string, replace = false) => call(setId, 'start', replace)
export const checkTranscription = (setId: string) => call(setId, 'check')

// Starts a transcription right after audio is added, without letting a failure block the save;
// the set page shows the failure and a Try again.
export async function startTranscriptionQuietly(setId: string) {
  try { await startTranscription(setId) } catch (error) { console.warn('Could not start transcription', error) }
}

// Save a transcript that came with word timings (a caption file), the same way a finished Gemini
// transcription is saved: text and timings together, and bit versions that pointed into a
// different transcript are cleared so the next split makes them again.
export async function saveTimedTranscript(setId: string, transcript: { text: string; words: [number, number, number, number][] }) {
  const { error } = await requireSupabase().rpc('save_transcription', { p_set_id: setId, p_transcript: transcript.text, p_words: transcript.words })
  if (error) throw error
}
