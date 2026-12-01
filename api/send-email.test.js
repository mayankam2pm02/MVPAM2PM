import test from 'node:test'
import assert from 'node:assert/strict'
import { processSendEmail } from './send-email.js'

test('processSendEmail rejects invalid or placeholder recipients', async () => {
  const res = await processSendEmail(
    { to: 'cv.import.123@noemail.local', subject: 'Hello', html: '<p>Hi</p>' },
    { RESEND_API_KEY: 're_test_123' }
  )
  assert.equal(res.status, 400)
  assert.equal(res.payload.sent, false)
})

test('processSendEmail returns 503 configured=false when RESEND_API_KEY is missing or placeholder', async () => {
  const res = await processSendEmail(
    { to: 'candidate@gmail.com', subject: 'Hello', html: '<p>Hi</p>' },
    { RESEND_API_KEY: 'your_resend_api_key' }
  )
  assert.equal(res.status, 503)
  assert.equal(res.payload.sent, false)
  assert.equal(res.payload.configured, false)
})

test('processSendEmail sends via Resend API with sender name, reply_to, and returns sent=true on success', async () => {
  const originalFetch = globalThis.fetch
  let capturedUrl = ''
  let capturedBody = null

  globalThis.fetch = async (url, opts) => {
    capturedUrl = url
    capturedBody = JSON.parse(opts.body)
    return new Response(JSON.stringify({ id: 'email_abc123' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  try {
    const res = await processSendEmail(
      {
        to: 'candidate@gmail.com',
        subject: 'Interview Scheduled',
        html: '<p>Hi</p>',
        text: 'Hi',
        fromName: 'Priya Sharma',
        replyTo: 'priya@am2pmsupport.in',
      },
      {
        RESEND_API_KEY: 're_live_valid_key',
        RESEND_FROM_EMAIL: 'noreply@am2pmsupport.in',
      }
    )

    assert.equal(capturedUrl, 'https://api.resend.com/emails')
    assert.equal(capturedBody.from, 'Priya Sharma <noreply@am2pmsupport.in>')
    assert.equal(capturedBody.reply_to, 'priya@am2pmsupport.in')
    assert.equal(res.status, 200)
    assert.equal(res.payload.sent, true)
    assert.equal(res.payload.id, 'email_abc123')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('processSendEmail surfaces Resend API errors honestly instead of claiming sent', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => new Response(
    JSON.stringify({ message: 'The domain is not verified.' }),
    { status: 403, headers: { 'Content-Type': 'application/json' } }
  )

  try {
    const res = await processSendEmail(
      { to: 'candidate@gmail.com', subject: 'Offer', html: '<p>Offer</p>', fromName: 'Priya Sharma' },
      { RESEND_API_KEY: 're_live_valid_key', RESEND_FROM_EMAIL: 'hr@unverified.example' }
    )
    assert.equal(res.status, 403)
    assert.equal(res.payload.sent, false)
    assert.equal(res.payload.configured, true)
    assert.match(res.payload.error, /not verified/i)
  } finally {
    globalThis.fetch = originalFetch
  }
})
