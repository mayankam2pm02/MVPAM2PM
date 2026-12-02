import test from 'node:test'
import assert from 'node:assert/strict'
import { processForgotPassword } from './forgot-password.js'

test('processForgotPassword rejects invalid email addresses', async () => {
  const res = await processForgotPassword({ email: 'not-an-email' }, {})
  assert.equal(res.status, 400)
  assert.equal(res.payload.sent, false)
})

test('processForgotPassword returns fallback=true when SUPABASE_SERVICE_ROLE_KEY is missing', async () => {
  const res = await processForgotPassword(
    { email: 'user@example.com', origin: 'https://mrmanager.am2pmsupport.in' },
    { VITE_SUPABASE_URL: 'https://demo.supabase.co', RESEND_API_KEY: 're_live_123' }
  )
  assert.equal(res.status, 200)
  assert.equal(res.payload.fallback, true)
  assert.equal(res.payload.sent, false)
})

test('processForgotPassword generates Supabase recovery link and sends via Resend', async () => {
  const originalFetch = globalThis.fetch
  const calls = []

  globalThis.fetch = async (url, opts) => {
    calls.push({ url, body: JSON.parse(opts.body) })
    if (url.includes('/auth/v1/admin/generate_link')) {
      return new Response(
        JSON.stringify({ hashed_token: 'tok_secure_12345' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    }
    if (url === 'https://api.resend.com/emails') {
      return new Response(
        JSON.stringify({ id: 'email_reset_999' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    }
    throw new Error('Unexpected fetch: ' + url)
  }

  try {
    const res = await processForgotPassword(
      { email: 'azmal@gmail.com', origin: 'https://mrmanager.am2pmsupport.in' },
      {
        VITE_SUPABASE_URL: 'https://demo.supabase.co',
        SUPABASE_SERVICE_ROLE_KEY: 'sb_service_role_secret',
        RESEND_API_KEY: 're_live_123',
        RESEND_FROM_EMAIL: 'noreply@mail.am2pmsupport.in',
      }
    )

    assert.equal(res.status, 200)
    assert.equal(res.payload.sent, true)
    assert.equal(res.payload.id, 'email_reset_999')
    assert.equal(calls.length, 2)
    assert.equal(calls[0].body.type, 'recovery')
    assert.equal(calls[0].body.redirect_to, 'https://mrmanager.am2pmsupport.in/reset-password')
    assert.match(calls[1].body.html, /https:\/\/mrmanager\.am2pmsupport\.in\/reset-password\?token_hash=tok_secure_12345&type=recovery/)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('processForgotPassword masks user-not-found to prevent account enumeration', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => new Response(
    JSON.stringify({ msg: 'User not found' }),
    { status: 404, headers: { 'Content-Type': 'application/json' } }
  )

  try {
    const res = await processForgotPassword(
      { email: 'nobody@gmail.com', origin: 'https://mrmanager.am2pmsupport.in' },
      {
        VITE_SUPABASE_URL: 'https://demo.supabase.co',
        SUPABASE_SERVICE_ROLE_KEY: 'sb_service_role_secret',
        RESEND_API_KEY: 're_live_123',
      }
    )
    assert.equal(res.status, 200)
    assert.equal(res.payload.sent, true)
    assert.equal(res.payload.masked, true)
  } finally {
    globalThis.fetch = originalFetch
  }
})
