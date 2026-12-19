import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import type { ListingRow } from '../lib/database'
import { orderSearchResults, rankListingsForLogging } from '../lib/listingPicker'
import { draftFromListing, type SetDraft } from '../lib/setForm'
import { ensureVenueForListing, fetchListingsAroundNow, searchListingsRemote } from '../lib/setsApi'
import { LoadingBar } from './LoadingBar'

export function ListingPicker({ onPick, onManual }: { onPick: (draft: SetDraft) => void; onManual: () => void }) {
  const [listings, setListings] = useState<ListingRow[]>([])
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [picking, setPicking] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    const timer = window.setTimeout(() => {
      const now = new Date()
      const request = query.trim() ? searchListingsRemote(query, now) : fetchListingsAroundNow(now)
      void request.then(results => {
        if (active) setListings(query.trim() ? orderSearchResults(results, now) : rankListingsForLogging(results, now))
      }).catch((loadError: unknown) => { if (active) setError(String(loadError)) })
        .finally(() => { if (active) setLoading(false) })
    }, query.trim() ? 250 : 0)
    return () => { active = false; window.clearTimeout(timer) }
  }, [query])

  async function pickListing(listing: ListingRow) {
    setPicking(true)
    setError('')
    try { onPick(draftFromListing(listing, await ensureVenueForListing(listing.id))) }
    catch (pickError) { setError(pickError instanceof Error ? pickError.message : String(pickError)) }
    finally { setPicking(false) }
  }

  return <section><h2>Pick your mic or show</h2><button className="manual-entry" disabled={picking} onClick={onManual}>Not listed? Enter it manually</button><p className="mic-links"><Link to="/mics?add=1">Add a mic that isn't listed</Link> · <Link to="/mics">Your mics</Link></p><label>Search listings<input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Title or venue" /></label>
    {loading ? <LoadingBar label="Loading listings" /> : <div className="listing-list">{listings.map(listing => <button className="listing-card" key={listing.id} disabled={picking} onClick={() => void pickListing(listing)}>
      <strong>{listing.title}</strong><span>{[listing.venue_name, listing.city].filter(Boolean).join(' · ')}</span><time dateTime={listing.starts_at}>{new Date(listing.starts_at).toLocaleString()}</time><span className="kind-chip">{listing.kind.replaceAll('_', ' ')}</span>
    </button>)}{listings.length === 0 && <p>No listings found. You can still log a set manually.</p>}</div>}
    {error && <p role="alert">{error}</p>}
  </section>
}
