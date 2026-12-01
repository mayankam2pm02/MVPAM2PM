// Vercel Serverless Function: POST /api/send-email
// Sends transactional emails server-side via Resend API (avoids browser CORS blocks
// and keeps RESEND_API_KEY private on the server).

const RESEND_API_URL = 'https://api.resend.com/emails'
const EMAIL_RE = /^[a-z0-9._%+\-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,24}$/i

function isValidDeliverableEmail(addr) {
  if (!addr || typeof addr !== 'string') return false
  const clean = addr.trim().toLowerCase()
  if (!EMAIL_RE.test(clean)) return false
  if (/@(?:noemail|internal)\.local$/i.test(clean)) return false
  return true
}

function isPlaceholderValue(val) {
  if (!val || typeof val !== 'string') return true
  const v = val.trim().toLowerCase()
  return !v || v === 'your_resend_api_key' || v.includes('your_') || v.includes('placeholder')
}

export async function processSendEmail(body, env = process.env) {
  const { to, subject, html, text, fromName, fromEmail, replyTo } = body || {}

  const recipients = Array.isArray(to) ? to : [to]
  const cleanRecipients = recipients.map(r => String(r || '').trim()).filter(Boolean)
  if (!cleanRecipients.length || !cleanRecipients.every(isValidDeliverableEmail)) {
    return {
      status: 400,
      payload: {
        sent: false,
        configured: true,
        error: `Invalid or non-deliverable recipient email address: ${cleanRecipients.join(', ') || '(empty)'}`,
      },
    }
  }

  if (!subject || !String(subject).trim()) {
    return {
      status: 400,
      payload: { sent: false, configured: true, error: 'Email subject is required.' },
    }
  }

  if (!html && !text) {
    return {
      status: 400,
      payload: { sent: false, configured: true, error: 'Email content (html or text) is required.' },
    }
  }

  const apiKey = env.RESEND_API_KEY || env.VITE_RESEND_API_KEY || ''
  if (isPlaceholderValue(apiKey)) {
    return {
      status: 503,
      payload: {
        sent: false,
        configured: false,
        error: 'Email service is not configured on the server. Add RESEND_API_KEY and a verified RESEND_FROM_EMAIL in Vercel Environment Variables.',
      },
    }
  }

  // Prefer server-configured verified sender address; avoid unverified placeholder domain
  const envFrom = (env.RESEND_FROM_EMAIL || env.VITE_FROM_EMAIL || '').trim()
  const requestedFrom = (fromEmail || '').trim()
  const safeRequestedFrom = requestedFrom && !/@talentos\.app$/i.test(requestedFrom) ? requestedFrom : ''
  const resolvedFromEmail = envFrom || safeRequestedFrom || 'onboarding@resend.dev'

  const cleanFromName = String(fromName || '').replace(/[<>"]/g, '').trim()
  const fromHeader = cleanFromName ? `${cleanFromName} <${resolvedFromEmail}>` : resolvedFromEmail

  const resendPayload = {
    from: fromHeader,
    to: cleanRecipients.length === 1 ? cleanRecipients[0] : cleanRecipients,
    subject: String(subject).trim(),
    ...(html ? { html: String(html) } : {}),
    ...(text ? { text: String(text) } : {}),
  }

  if (replyTo && isValidDeliverableEmail(replyTo)) {
    resendPayload.reply_to = String(replyTo).trim()
  }

  try {
    const response = await fetch(RESEND_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey.trim()}`,
      },
      body: JSON.stringify(resendPayload),
    })

    const rawText = await response.text()
    let data = {}
    try {
      data = rawText ? JSON.parse(rawText) : {}
    } catch {
      data = { message: rawText || `Unexpected response (${response.status})` }
    }

    if (!response.ok || !data?.id) {
      return {
        status: response.status >= 400 ? response.status : 502,
        payload: {
          sent: false,
          configured: true,
          error: data?.message || data?.error || `Resend API rejected email (HTTP ${response.status}).`,
        },
      }
    }

    return {
      status: 200,
      payload: {
        sent: true,
        configured: true,
        id: data.id,
        from: fromHeader,
        provider: 'resend',
      },
    }
  } catch (err) {
    return {
      status: 502,
      payload: {
        sent: false,
        configured: true,
        error: `Failed to reach email provider: ${err?.message || 'Network error'}`,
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

  const result = await processSendEmail(body, process.env)
  res.status(result.status).json(result.payload)
}
