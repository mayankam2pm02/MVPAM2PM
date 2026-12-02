// Vercel Serverless Function: POST /api/forgot-password
// When SUPABASE_SERVICE_ROLE_KEY + RESEND_API_KEY are configured on the server,
// generates a real Supabase recovery token via Auth Admin API and sends the reset
// link directly through Resend (bypassing Supabase's 2-email/hr built-in SMTP cap
// and localhost redirect issues). Otherwise signals `{ fallback: true }` so the
// client falls back to `supabase.auth.resetPasswordForEmail`.

import { processSendEmail } from './send-email.js'

const EMAIL_RE = /^[a-z0-9._%+\-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,24}$/i

function isPlaceholder(val) {
  if (!val || typeof val !== 'string') return true
  const v = val.trim().toLowerCase()
  return !v || v.includes('your_') || v.includes('placeholder')
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export async function processForgotPassword(body, env = process.env) {
  const email = String(body?.email || '').trim().toLowerCase()
  if (!email || !EMAIL_RE.test(email)) {
    return {
      status: 400,
      payload: { sent: false, error: 'Please enter a valid email address.' },
    }
  }

  const supabaseUrl = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').trim().replace(/\/$/, '')
  const serviceRoleKey = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim()
  const resendApiKey = (env.RESEND_API_KEY || env.VITE_RESEND_API_KEY || '').trim()

  // If server-side Supabase Admin key or Resend key is not configured, let the client
  // fall back cleanly to Supabase's built-in `resetPasswordForEmail`.
  if (isPlaceholder(supabaseUrl) || isPlaceholder(serviceRoleKey) || isPlaceholder(resendApiKey)) {
    return {
      status: 200,
      payload: {
        sent: false,
        fallback: true,
        reason: 'Server-side admin reset is not configured; falling back to Supabase Auth recovery.',
      },
    }
  }

  const rawOrigin = String(body?.origin || env.VITE_APP_URL || 'https://mrmanager.am2pmsupport.in').trim().replace(/\/$/, '')
  const safeOrigin = /^https?:\/\//i.test(rawOrigin) ? rawOrigin : 'https://mrmanager.am2pmsupport.in'
  const redirectTo = `${safeOrigin}/reset-password`

  try {
    const genRes = await fetch(`${supabaseUrl}/auth/v1/admin/generate_link`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
      },
      body: JSON.stringify({
        type: 'recovery',
        email,
        redirect_to: redirectTo,
      }),
    })

    const genText = await genRes.text()
    let genData = {}
    try {
      genData = genText ? JSON.parse(genText) : {}
    } catch {
      genData = { message: genText }
    }

    if (!genRes.ok) {
      const errMsg = genData?.msg || genData?.message || genData?.error_description || ''
      // Do not leak whether an email exists — return generic success when user is not found
      if (genRes.status === 404 || /user not found|not found/i.test(errMsg)) {
        return {
          status: 200,
          payload: { sent: true, provider: 'resend', masked: true },
        }
      }
      return {
        status: genRes.status >= 400 ? genRes.status : 502,
        payload: {
          sent: false,
          error: errMsg || `Could not generate reset link (HTTP ${genRes.status}).`,
        },
      }
    }

    const hashedToken = genData?.hashed_token || genData?.properties?.hashed_token
    const actionLink = genData?.action_link || genData?.properties?.action_link
    const resetUrl = hashedToken
      ? `${redirectTo}?token_hash=${encodeURIComponent(hashedToken)}&type=recovery`
      : actionLink

    if (!resetUrl) {
      return {
        status: 502,
        payload: { sent: false, error: 'Recovery link could not be generated.' },
      }
    }

    const rawCompany = (env.VITE_COMPANY_NAME || 'AM2PM Support').trim()
    const orgName = /^mr\.?\s*manager/i.test(rawCompany) ? 'AM2PM Support' : rawCompany

    const subject = `Reset your ${orgName} password`
    const text = `Hi,

We received a request to reset the password for your ${orgName} account (${email}).

Click the link below to choose a new password:
${resetUrl}

This link expires in 1 hour. If you did not request a password reset, you can safely ignore this email.

Best regards,
${orgName} Support`

    const html = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#F8F9FC;font-family:Inter,system-ui,-apple-system,sans-serif;">
  <div style="max-width:560px;margin:40px auto;background:#fff;border-radius:14px;overflow:hidden;border:1px solid #E4E7EF;">
    <div style="background:#1b3d36;padding:28px 40px;">
      <div style="font-size:20px;font-weight:800;color:#3cb27f;">${escapeHtml(orgName)}</div>
      <div style="font-size:13px;color:rgba(255,255,255,0.75);margin-top:4px;">Password Reset Request</div>
    </div>
    <div style="padding:32px 40px;">
      <h2 style="margin:0 0 14px;font-size:19px;color:#0F1117;">Reset your password</h2>
      <p style="margin:0 0 20px;font-size:14px;color:#4A5068;line-height:1.6;">
        We received a request to reset the password for <strong>${escapeHtml(email)}</strong>. Click the button below to choose a new password.
      </p>
      <div style="text-align:center;margin:28px 0;">
        <a href="${resetUrl}" style="display:inline-block;background:#3cb27f;color:#fff;text-decoration:none;padding:13px 28px;border-radius:8px;font-weight:600;font-size:14px;">
          Reset Password →
        </a>
      </div>
      <p style="font-size:12px;color:#8B91A8;line-height:1.6;margin:20px 0 0;">
        If the button doesn't work, copy and paste this link into your browser:<br>
        <a href="${resetUrl}" style="color:#4F46E5;word-break:break-all;">${escapeHtml(resetUrl)}</a>
      </p>
      <p style="font-size:12px;color:#8B91A8;line-height:1.6;margin:16px 0 0;">
        If you didn't request this, you can safely ignore this email.
      </p>
    </div>
  </div>
</body>
</html>`

    const mailResult = await processSendEmail(
      {
        to: email,
        subject,
        html,
        text,
        fromName: `${orgName} Support`,
      },
      env
    )

    if (mailResult.status >= 400 || !mailResult.payload?.sent) {
      return {
        status: mailResult.status,
        payload: {
          sent: false,
          error: mailResult.payload?.error || 'Could not deliver reset email.',
        },
      }
    }

    return {
      status: 200,
      payload: {
        sent: true,
        id: mailResult.payload.id,
        provider: 'resend',
      },
    }
  } catch (err) {
    return {
      status: 502,
      payload: {
        sent: false,
        error: `Password reset failed: ${err?.message || 'Network error'}`,
      },
    }
  }
}

export default async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json')

  if (req.method === 'OPTIONS') {
    res.status(200).end()
    return
  }

  if (req.method !== 'POST') {
    res.status(405).json({ sent: false, error: 'Method not allowed. Use POST.' })
    return
  }

  let body = req.body
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body)
    } catch {
      res.status(400).json({ sent: false, error: 'Invalid JSON request body.' })
      return
    }
  }

  const result = await processForgotPassword(body, process.env)
  res.status(result.status).json(result.payload)
}
