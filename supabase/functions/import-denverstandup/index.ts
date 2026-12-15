import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0'
import type { ImportDatabase } from '../_shared/importDatabase.ts'
import { corsHeadersFor } from '../_shared/cors.ts'
import { DENVERSTANDUP_HOMEPAGE_URL, parseDenverStandupListings } from '../_shared/denverstandup.ts'
import { decideImportCaller } from '../_shared/importAuth.ts'

Deno.serve(async request => {
  const corsHeaders = corsHeadersFor(request.headers.get('Origin'))
  const jsonResponse = (body: unknown, status: number) => new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders })
  if (request.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405)

  let importId: number | null = null
  let adminClient: SupabaseClient<ImportDatabase> | null = null
  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    if (!supabaseUrl || !serviceRoleKey) throw new Error('Supabase service configuration is missing')
    adminClient = createClient<ImportDatabase>(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } })
    const callerInput = {
      cronSecretHeader: request.headers.get('x-cron-secret'),
      expectedCronSecret: Deno.env.get('IMPORT_CRON_SECRET'),
      authenticatedUserId: null as string | null,
      ownerUserId: Deno.env.get('OWNER_USER_ID'),
    }
    let caller = decideImportCaller(callerInput)
    if (caller !== 'cron') {
      const bearerToken = request.headers.get('Authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1]
      if (bearerToken) {
        const { data, error } = await adminClient.auth.getUser(bearerToken)
        if (!error) callerInput.authenticatedUserId = data.user?.id ?? null
      }
      caller = decideImportCaller(callerInput)
    }
    if (caller === 'denied') return jsonResponse({ error: 'Unauthorized' }, 401)

    const importStartedAt = new Date().toISOString()
    const { data: importRow, error: insertError } = await adminClient.from('listing_imports')
      .insert({ started_at: importStartedAt }).select('id').single()
    if (insertError) throw insertError
    if (importRow?.id == null) throw new Error('Could not create listing import')
    importId = importRow.id

    const homepageResponse = await fetch(DENVERSTANDUP_HOMEPAGE_URL, {
      headers: { 'User-Agent': 'comedy-tracker-listing-sync/1.0' },
      signal: AbortSignal.timeout(30000),
    })
    if (!homepageResponse.ok) throw new Error(`denverstandup.com returned HTTP ${homepageResponse.status}`)
    const { listings, tagsSeen, skippedCount } = parseDenverStandupListings(await homepageResponse.text())
    if (listings.length === 0) throw new Error('No listings found; denverstandup.com markup may have changed')

    let listingsUpserted = 0
    for (let chunkOffset = 0; chunkOffset < listings.length; chunkOffset += 500) {
      const listingChunk = listings.slice(chunkOffset, chunkOffset + 500)
        .map(listing => ({ ...listing, last_seen_at: importStartedAt }))
      const { error: upsertError } = await adminClient.from('listings')
        .upsert(listingChunk, { onConflict: 'source,source_occurrence_id' })
      if (upsertError) throw upsertError
      listingsUpserted += listingChunk.length
    }
    const { error: updateError } = await adminClient.from('listing_imports').update({
      status: 'succeeded', finished_at: new Date().toISOString(), tags_seen: tagsSeen,
      listings_parsed: listings.length, listings_upserted: listingsUpserted, skipped_count: skippedCount,
    }).eq('id', importId)
    if (updateError) throw updateError
    return jsonResponse({ status: 'succeeded', listingsParsed: listings.length, listingsUpserted, skippedCount }, 200)
  } catch (importError) {
    const errorMessage = importError instanceof Error ? importError.message
      : typeof importError === 'object' && importError !== null && 'message' in importError
        ? String(importError.message) : String(importError)
    if (adminClient && importId !== null) {
      try {
        const { error: updateError } = await adminClient.from('listing_imports').update({
          status: 'failed', finished_at: new Date().toISOString(), error: errorMessage,
        }).eq('id', importId)
        if (updateError) console.error('Could not record failed import', updateError.message)
      } catch (updateError) {
        console.error('Could not record failed import', updateError)
      }
    }
    return jsonResponse({ status: 'failed', error: errorMessage }, 500)
  }
})
