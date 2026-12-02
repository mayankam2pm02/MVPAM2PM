import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Eye, EyeOff, KeyRound, CheckCircle2, AlertCircle } from 'lucide-react'
import { supabase, isConfigured, updateOwnPassword } from '../lib/supabase.js'
import { useAuth } from '../lib/auth.jsx'

/**
 * Opened from the "Reset password" email link.
 * Supports all Supabase recovery formats:
 * - ?token_hash=...&type=recovery   (Resend / Admin generate_link or OTP template)
 * - ?code=...                       (PKCE flow)
 * - #access_token=...&refresh_token=...&type=recovery (Implicit flow)
 */
export default function ResetPassword() {
  const navigate = useNavigate()
  const { clearPasswordRecovery } = useAuth()
  const [ready, setReady]       = useState(false)   // recovery session verified
  const [checking, setChecking] = useState(true)
  const [linkError, setLinkError] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm]   = useState('')
  const [showPass, setShowPass] = useState(false)
  const [saving, setSaving]     = useState(false)
  const [error, setError]       = useState('')
  const [done, setDone]         = useState(false)

  useEffect(() => {
    if (!isConfigured) {
      setLinkError('Password reset links need the live database connection.')
      setChecking(false)
      return
    }

    const searchParams = new URLSearchParams(window.location.search)
    const hashParams   = new URLSearchParams(window.location.hash.replace(/^#/, ''))

    // 1. Check if the link itself returned an error (expired / already used)
    const urlError = hashParams.get('error_description') || searchParams.get('error_description') || hashParams.get('error') || searchParams.get('error')
    if (urlError) {
      setLinkError(urlError.replace(/\+/g, ' '))
      setChecking(false)
      return
    }

    let cancelled = false
    let resolved = false

    const markReady = () => {
      if (cancelled || resolved) return
      resolved = true
      setReady(true)
      setChecking(false)
      // Clean tokens from address bar once verified
      try {
        if (window.location.search || window.location.hash) {
          window.history.replaceState({}, document.title, '/reset-password')
        }
      } catch {}
    }

    const markFailed = (message) => {
      if (cancelled || resolved) return
      resolved = true
      if (message) setLinkError(message)
      setChecking(false)
    }

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (cancelled) return
      if (event === 'PASSWORD_RECOVERY' || ((event === 'SIGNED_IN' || event === 'INITIAL_SESSION') && session)) {
        markReady()
      }
    })

    async function verifyRecoveryLink() {
      try {
        const tokenHash    = searchParams.get('token_hash') || hashParams.get('token_hash')
        const typeParam    = searchParams.get('type') || hashParams.get('type')
        const code         = searchParams.get('code')
        const accessToken  = hashParams.get('access_token')
        const refreshToken = hashParams.get('refresh_token')

        // Case A: OTP / Admin generate_link (?token_hash=...&type=recovery)
        if (tokenHash && (!typeParam || typeParam === 'recovery')) {
          const { data, error: otpErr } = await supabase.auth.verifyOtp({
            token_hash: tokenHash,
            type: 'recovery',
          })
          if (otpErr) {
            markFailed(otpErr.message || 'This reset link has expired or was already used.')
            return
          }
          if (data?.session) {
            markReady()
            return
          }
        }

        // Case B: PKCE flow (?code=...)
        if (code) {
          const { data, error: codeErr } = await supabase.auth.exchangeCodeForSession(code)
          if (codeErr) {
            // Check if supabase-js auto-exchanged it already before failing
            const { data: existing } = await supabase.auth.getSession()
            if (existing?.session) {
              markReady()
              return
            }
            markFailed(codeErr.message || 'This reset link has expired or was already used.')
            return
          }
          if (data?.session) {
            markReady()
            return
          }
        }

        // Case C: Implicit hash flow (#access_token=...&refresh_token=...)
        if (accessToken && refreshToken) {
          const { data, error: sessErr } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          })
          if (sessErr) {
            markFailed(sessErr.message || 'This reset link has expired or was already used.')
            return
          }
          if (data?.session) {
            markReady()
            return
          }
        }

        // Case D: Session may already have been established by detectSessionInUrl
        const { data: current } = await supabase.auth.getSession()
        if (current?.session) {
          markReady()
          return
        }

        // Give detectSessionInUrl / auth state listener a brief window before failing
        setTimeout(async () => {
          if (cancelled || resolved) return
          const { data: retry } = await supabase.auth.getSession()
          if (retry?.session) {
            markReady()
          } else {
            markFailed('This reset link is invalid or has expired.')
          }
        }, 1500)
      } catch (err) {
        markFailed(err?.message || 'Could not verify reset link.')
      }
    }

    verifyRecoveryLink()

    return () => {
      cancelled = true
      sub?.subscription?.unsubscribe()
    }
  }, [])

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    if (password.length < 6) { setError('Password must be at least 6 characters.'); return }
    if (password !== confirm) { setError('Passwords do not match.'); return }
    setSaving(true)
    try {
      await updateOwnPassword(password)
      setDone(true)
      if (clearPasswordRecovery) clearPasswordRecovery()
      // End the recovery session so they sign in fresh with the new password
      await supabase.auth.signOut().catch(() => {})
      setTimeout(() => navigate('/login', { replace: true }), 2200)
    } catch (err) {
      const msg = err?.message || 'Could not update password.'
      setError(/same as the old|different from the old/i.test(msg) ? 'Please choose a password you have not used before.' : msg)
    } finally {
      setSaving(false)
    }
  }

  const inputStyle = {
    width: '100%', boxSizing: 'border-box', height: 48, borderRadius: 12,
    border: '1px solid #e2e8f0', background: '#fff', color: '#0f172a',
    padding: '12px 42px 12px 14px', fontSize: 14, outline: 'none'
  }

  return (
    <div style={{
      minHeight: '100vh', width: '100vw', background: '#1b3d36', display: 'flex',
      alignItems: 'center', justifyContent: 'center', padding: '2rem', boxSizing: 'border-box',
      fontFamily: '"Plus Jakarta Sans", "Inter", sans-serif'
    }}>
      <div style={{ width: '100%', maxWidth: 440, background: '#000', borderRadius: 28, padding: '2.25rem 2.25rem 2rem', color: '#fff', boxShadow: '0 30px 60px rgba(0,0,0,0.4)' }}>
        <div style={{ fontSize: 20, fontWeight: 800, marginBottom: '1.75rem', fontFamily: 'Outfit, sans-serif' }}>AM2PM's Mr.Manager</div>

        {checking && <p style={{ color: '#94a3b8', fontSize: 14 }}>Verifying your reset link…</p>}

        {!checking && done && (
          <div style={{ textAlign: 'center', padding: '1rem 0' }}>
            <CheckCircle2 size={44} color="#3cb27f" style={{ marginBottom: 12 }} />
            <h2 style={{ fontSize: 20, fontWeight: 600, margin: '0 0 8px' }}>Password updated</h2>
            <p style={{ color: '#94a3b8', fontSize: 14, margin: 0 }}>Redirecting you to sign in…</p>
          </div>
        )}

        {!checking && !done && !ready && (
          <div>
            <AlertCircle size={36} color="#f59e0b" style={{ marginBottom: 12 }} />
            <h2 style={{ fontSize: 20, fontWeight: 600, margin: '0 0 8px' }}>Reset link not valid</h2>
            <p style={{ color: '#94a3b8', fontSize: 14, lineHeight: 1.5, margin: '0 0 20px' }}>
              {linkError || 'This reset link is invalid or has expired.'} Request a new one from the sign-in page, or ask your administrator to reset your password.
            </p>
            <button onClick={() => { if (clearPasswordRecovery) clearPasswordRecovery(); navigate('/login', { replace: true }) }}
              style={{ background: '#3cb27f', color: '#fff', border: 'none', borderRadius: 12, height: 46, width: '100%', fontWeight: 600, fontSize: 15, cursor: 'pointer' }}>
              Back to sign in
            </button>
          </div>
        )}

        {!checking && !done && ready && (
          <form onSubmit={handleSubmit}>
            <h2 style={{ fontSize: 20, fontWeight: 500, color: '#e2e8f0', margin: '0 0 6px', display: 'flex', alignItems: 'center', gap: 8 }}>
              <KeyRound size={18} color="#3cb27f" /> Choose a new password
            </h2>
            <p style={{ color: '#94a3b8', fontSize: 13, margin: '0 0 1.5rem' }}>Use at least 6 characters.</p>

            <label style={{ display: 'block', fontSize: 13, color: '#cbd5e1', marginBottom: 8 }}>New password</label>
            <div style={{ position: 'relative', marginBottom: '1.1rem' }}>
              <input type={showPass ? 'text' : 'password'} value={password} onChange={e => setPassword(e.target.value)}
                style={inputStyle} autoFocus required minLength={6} autoComplete="new-password" />
              <button type="button" onClick={() => setShowPass(s => !s)} aria-label={showPass ? 'Hide password' : 'Show password'}
                style={{ position: 'absolute', right: 12, top: 14, background: 'none', border: 'none', cursor: 'pointer', color: '#64748b', display: 'flex' }}>
                {showPass ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>

            <label style={{ display: 'block', fontSize: 13, color: '#cbd5e1', marginBottom: 8 }}>Confirm password</label>
            <input type={showPass ? 'text' : 'password'} value={confirm} onChange={e => setConfirm(e.target.value)}
              style={{ ...inputStyle, marginBottom: '1.1rem' }} required minLength={6} autoComplete="new-password" />

            {error && (
              <div style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.25)', color: '#ef4444', padding: '10px 12px', borderRadius: 8, fontSize: 13, marginBottom: 16 }}>
                {error}
              </div>
            )}

            <button type="submit" disabled={saving}
              style={{ background: '#3cb27f', color: '#fff', border: 'none', borderRadius: 12, height: 48, width: '100%', fontWeight: 600, fontSize: 15, cursor: saving ? 'default' : 'pointer', opacity: saving ? 0.7 : 1 }}>
              {saving ? 'Saving…' : 'Update password'}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
