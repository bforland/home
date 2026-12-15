import { useState, type FormEvent } from 'react'
import { requireSupabase } from '../lib/supabase'

export function SignIn() {
  const [email, setEmail] = useState('')
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')
  const [code, setCode] = useState('')
  const [verifying, setVerifying] = useState(false)

  async function sendMagicLink(event: FormEvent) {
    event.preventDefault()
    setSending(true)
    setError('')
    try {
      const { error: signInError } = await requireSupabase().auth.signInWithOtp({
        email: email.trim(),
        options: { emailRedirectTo: window.location.origin + window.location.pathname, shouldCreateUser: true },
      })
      if (signInError) throw signInError
      setSent(true)
    } catch (signInError) {
      setError(signInError instanceof Error ? signInError.message : String(signInError))
    } finally { setSending(false) }
  }

  async function signInWithCode(event: FormEvent) {
    event.preventDefault()
    setVerifying(true)
    setError('')
    try {
      const { error: verificationError } = await requireSupabase().auth.verifyOtp({
        email: email.trim(), token: code.trim(), type: 'email',
      })
      if (verificationError) throw verificationError
    } catch (verificationError) {
      setError(verificationError instanceof Error ? verificationError.message : String(verificationError))
    } finally { setVerifying(false) }
  }

  return <main className="page-column"><h1>Comedy tracker</h1><p>Your private notebook for the stage.</p>
    {sent ? <>
      <p role="status">Check your email for a magic link. Open it in this browser to finish signing in, or enter the code below.</p>
      <form onSubmit={signInWithCode}>
        <label>Or enter the 6-digit code from the email<input inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" required value={code} onChange={event => setCode(event.target.value)} disabled={verifying} /></label>
        <button disabled={verifying}>{verifying ? 'Signing in…' : 'Sign in with code'}</button>
      </form>
      <a href="#" aria-disabled={verifying} onClick={event => {
        event.preventDefault()
        if (verifying) return
        setSent(false)
        setEmail('')
        setCode('')
        setError('')
      }}>Use a different email</a>
    </> : <form onSubmit={sendMagicLink}>
      <label>Email<input type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} /></label>
      <button disabled={sending}>{sending ? 'Sending…' : 'Send magic link'}</button>
    </form>}
    {error && <p role="alert">{error}</p>}
  </main>
}
