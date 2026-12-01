import { resolveSenderName, getCurrentEmailSender, formatNameFromEmail } from './emailUtils.js'

const EMAIL_API_ENDPOINT = '/api/send-email'
const APP_URL = import.meta.env.VITE_APP_URL || (typeof window !== 'undefined' && window.location?.origin ? window.location.origin : 'https://mrmanager.am2pmsupport.in')
const DEFAULT_FROM_EMAIL = (import.meta.env.VITE_FROM_EMAIL || '').trim()

const DELIVERABLE_EMAIL_RE = /^[a-z0-9._%+\-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,24}$/i

function isMrManagerLabel(value) {
  return /^mr\.?\s*manager(?:\s+team)?$/i.test((value || '').trim()) || /^am2pm'?s\s+mr\.?\s*manager$/i.test((value || '').trim())
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function isDeliverableEmail(addr) {
  if (!addr || typeof addr !== 'string') return false
  const clean = addr.trim().toLowerCase()
  return DELIVERABLE_EMAIL_RE.test(clean) && !/@(?:noemail|internal)\.local$/i.test(clean)
}

export function resolveSenderContext({ senderName, senderEmail, companyName, fromEmail } = {}) {
  const current = getCurrentEmailSender()
  const resolvedFromEmail = (fromEmail || DEFAULT_FROM_EMAIL).trim()
  const effectiveSenderEmail = (senderEmail || current.email || '').trim()

  const envCompany = (import.meta.env.VITE_COMPANY_NAME || '').trim()
  const safeEnvCompany = envCompany && !isMrManagerLabel(envCompany) ? envCompany : ''
  const explicitCompany = (companyName || '').trim()
  const safeExplicitCompany = explicitCompany && !isMrManagerLabel(explicitCompany) ? explicitCompany : ''
  const currentCompany = (current.companyName || '').trim()
  const safeCurrentCompany = currentCompany && !isMrManagerLabel(currentCompany) ? currentCompany : ''

  const orgName = safeExplicitCompany || safeCurrentCompany || safeEnvCompany || ''

  const senderDisplay = resolveSenderName({
    senderName: senderName || current.name,
    senderEmail: effectiveSenderEmail || resolvedFromEmail,
    fallbackName: orgName || formatNameFromEmail(resolvedFromEmail) || 'Hiring Team',
  })

  const displayOrg = orgName || senderDisplay
  const fromDisplayName = senderDisplay.replace(/[<>"]/g, '').trim() || displayOrg
  const senderAttribution = effectiveSenderEmail
    ? `${senderDisplay} (${effectiveSenderEmail})`
    : senderDisplay

  return {
    senderDisplay,
    fromDisplayName,
    senderEmail: effectiveSenderEmail,
    fromEmail: resolvedFromEmail,
    orgName: displayOrg,
    senderAttribution,
  }
}

function openMailto({ to, subject, body }) {
  if (typeof window === 'undefined') return false
  try {
    const link = document.createElement('a')
    link.href = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
    link.style.display = 'none'
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    return true
  } catch {
    try {
      window.location.href = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
      return true
    } catch {
      return false
    }
  }
}

/**
 * Sends an email via our server-side /api/send-email endpoint (Resend API).
 * - Returns `{ sent: true, id, from, provider: 'resend' }` ONLY when Resend confirmed delivery.
 * - Throws an Error when the recipient is invalid or Resend rejected the email (e.g. unverified domain / bad API key).
 * - Falls back to opening a mailto draft and returns `{ sent: false, mailto: true, reason }` ONLY when
 *   the server reports that RESEND_API_KEY is not configured yet.
 */
async function sendEmail({ to, subject, html, text, senderName, senderEmail, companyName, fromEmail }) {
  const recipient = String(to || '').trim()
  if (!isDeliverableEmail(recipient)) {
    throw new Error(`Cannot send email: "${recipient || 'empty'}" is not a valid recipient email address.`)
  }

  const ctx = resolveSenderContext({ senderName, senderEmail, companyName, fromEmail })
  const requestBody = {
    to: recipient,
    subject,
    html,
    text,
    fromName: ctx.fromDisplayName,
    ...(ctx.fromEmail ? { fromEmail: ctx.fromEmail } : {}),
    ...(ctx.senderEmail ? { replyTo: ctx.senderEmail } : {}),
  }

  let response
  try {
    response = await fetch(EMAIL_API_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(requestBody),
    })
  } catch (networkErr) {
    // Endpoint unreachable (e.g., offline or non-API static preview) -> open mailto draft and report honestly
    openMailto({ to: recipient, subject, body: text || '' })
    return {
      sent: false,
      mailto: true,
      simulated: true,
      reason: `Could not reach email server (${networkErr?.message || 'network error'}). Opened draft in your email app instead.`,
    }
  }

  const contentType = response.headers.get('content-type') || ''
  if (!contentType.includes('application/json')) {
    // Static SPA host returned HTML instead of API JSON
    openMailto({ to: recipient, subject, body: text || '' })
    return {
      sent: false,
      mailto: true,
      simulated: true,
      reason: 'Email API endpoint (/api/send-email) is not active on this host. Opened draft in your email app instead.',
    }
  }

  const data = await response.json().catch(() => ({}))

  if (response.ok && data?.sent === true) {
    return {
      sent: true,
      id: data.id,
      from: data.from,
      provider: data.provider || 'resend',
    }
  }

  // Server explicitly reports RESEND_API_KEY is not configured yet -> fallback to mailto draft (honest status)
  if (data?.configured === false) {
    openMailto({ to: recipient, subject, body: text || '' })
    return {
      sent: false,
      mailto: true,
      simulated: true,
      reason: data.error || 'Email service is not configured on the server. Add RESEND_API_KEY in Vercel Environment Variables.',
    }
  }

  // Server IS configured, but Resend rejected the email -> surface exact error so UI never falsely claims "sent"
  throw new Error(data?.error || data?.message || `Email delivery failed (HTTP ${response.status}).`)
}

// ─── CONSENT EMAIL ────────────────────────────────────────────

export async function sendConsentEmail({
  candidateName,
  candidateEmail,
  jobTitle,
  jobLocation,
  salary,
  consentToken,
  senderName,
  senderEmail,
  companyName,
  fromEmail
}) {
  const ctx = resolveSenderContext({ senderName, senderEmail, companyName, fromEmail })
  const acceptUrl  = `${APP_URL}/consent?token=${consentToken}&action=accept`
  const declineUrl = `${APP_URL}/consent?token=${consentToken}&action=decline`
  const subject    = `Job opportunity — ${jobTitle} at ${ctx.orgName}`
  const signOff    = ctx.orgName && ctx.orgName !== ctx.senderDisplay
    ? `${ctx.senderDisplay}\n${ctx.orgName}`
    : ctx.senderDisplay

  const text = `Hi ${candidateName} 👋,

We've reviewed your profile and believe you'd be a great fit for the ${jobTitle} position at ${ctx.orgName}.

Job Details:
- Role: ${jobTitle}
- Location: ${jobLocation}
- Salary: ${salary}

Please let us know your interest by clicking one of the links below:

Option 1: Yes, I am interested (Accept):
${acceptUrl}

Option 2: No, not right now (Decline):
${declineUrl}

Best regards,
${signOff}`

  const html = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#F8F9FC;font-family:Inter,system-ui,sans-serif;">
  <div style="max-width:560px;margin:40px auto;background:#fff;border-radius:12px;overflow:hidden;border:1px solid #E4E7EF;">
    <div style="background:#4F46E5;padding:32px 40px;">
      <div style="font-size:22px;font-weight:800;color:#fff;letter-spacing:-0.3px;">${escapeHtml(ctx.senderDisplay)}</div>
      ${ctx.orgName && ctx.orgName !== ctx.senderDisplay ? `<div style="font-size:13px;color:rgba(255,255,255,0.75);margin-top:4px;">${escapeHtml(ctx.orgName)}</div>` : ''}
    </div>
    <div style="padding:40px;">
      <h2 style="margin:0 0 16px;font-size:20px;color:#0F1117;">Hi ${escapeHtml(candidateName)} 👋</h2>
      <p style="margin:0 0 16px;font-size:15px;color:#4A5068;line-height:1.6;">
        We've reviewed your profile and believe you'd be a great fit for an exciting opportunity at <strong>${escapeHtml(ctx.orgName)}</strong>.
      </p>
      <div style="background:#F8F9FC;border-radius:10px;padding:20px;margin:24px 0;">
        <div style="font-size:13px;color:#8B91A8;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;margin-bottom:12px;">Job Details</div>
        <div style="font-size:15px;font-weight:700;color:#0F1117;margin-bottom:8px;">📋 ${escapeHtml(jobTitle)}</div>
        <div style="font-size:13px;color:#4A5068;">📍 Location: ${escapeHtml(jobLocation)}</div>
        <div style="font-size:13px;color:#4A5068;margin-top:4px;">💰 Salary: ${escapeHtml(salary)}</div>
      </div>
      <p style="font-size:14px;color:#4A5068;line-height:1.6;margin:0 0 24px;">
        Please let us know if you're interested in exploring this opportunity. Your response is completely voluntary.
      </p>
      <div style="text-align:center;margin:32px 0;">
        <a href="${acceptUrl}" style="display:inline-block;background:#4F46E5;color:#fff;text-decoration:none;padding:14px 32px;border-radius:8px;font-weight:600;font-size:15px;margin-right:12px;">
          ✅ Yes, I'm interested
        </a>
        <a href="${declineUrl}" style="display:inline-block;background:#fff;color:#4A5068;text-decoration:none;padding:14px 32px;border-radius:8px;font-weight:600;font-size:15px;border:1px solid #E4E7EF;">
          ✕ Not right now
        </a>
      </div>
      <p style="font-size:14px;color:#4A5068;margin:24px 0 4px;">Best regards,</p>
      <p style="font-size:14px;color:#0F1117;font-weight:600;margin:0;">${escapeHtml(ctx.senderDisplay)}</p>
      <p style="font-size:12px;color:#8B91A8;text-align:center;margin:24px 0 0;line-height:1.6;">
        This is a no-obligation enquiry. Your data is protected under our privacy policy.<br>
        If you have questions, reply to this email.
      </p>
    </div>
    <div style="background:#F8F9FC;padding:20px 40px;border-top:1px solid #E4E7EF;">
      <p style="margin:0;font-size:12px;color:#8B91A8;text-align:center;">
        Sent by ${escapeHtml(ctx.senderAttribution)}${ctx.orgName && ctx.orgName !== ctx.senderDisplay ? ` · ${escapeHtml(ctx.orgName)}` : ''}
      </p>
    </div>
  </div>
</body>
</html>`

  return sendEmail({ to: candidateEmail, subject, html, text, senderName, senderEmail, companyName, fromEmail })
}

// ─── OFFER EMAIL ──────────────────────────────────────────────

export async function sendOfferEmail({
  candidateName,
  candidateEmail,
  jobTitle,
  salary,
  startDate,
  senderName,
  senderEmail,
  companyName,
  fromEmail
}) {
  const ctx = resolveSenderContext({ senderName, senderEmail, companyName, fromEmail })
  const subject = `Your offer — ${jobTitle} at ${ctx.orgName}`
  const signOff = ctx.orgName && ctx.orgName !== ctx.senderDisplay
    ? `${ctx.senderDisplay}\n${ctx.orgName}`
    : ctx.senderDisplay

  const text = `Dear ${candidateName},

We are delighted to offer you the position of ${jobTitle} at ${ctx.orgName}. We were impressed by your background and are excited to have you join our team.

Offer Summary:
- Position: ${jobTitle}
- Compensation: ${salary}
${startDate ? `- Start Date: ${startDate}\n` : ''}
Please confirm your acceptance by replying directly to this email.

Welcome to the team!

Best regards,
${signOff}`

  const html = `
<!DOCTYPE html>
<html>
<body style="margin:0;padding:0;background:#F8F9FC;font-family:Inter,system-ui,sans-serif;">
  <div style="max-width:560px;margin:40px auto;background:#fff;border-radius:12px;overflow:hidden;border:1px solid #E4E7EF;">
    <div style="background:#059669;padding:32px 40px;">
      <div style="font-size:22px;font-weight:800;color:#fff;">🎉 Congratulations!</div>
      <div style="font-size:14px;color:rgba(255,255,255,0.85);margin-top:4px;">${escapeHtml(ctx.orgName)} — Offer Letter</div>
    </div>
    <div style="padding:40px;">
      <h2 style="margin:0 0 16px;font-size:20px;color:#0F1117;">Dear ${escapeHtml(candidateName)},</h2>
      <p style="margin:0 0 16px;font-size:15px;color:#4A5068;line-height:1.6;">
        We are delighted to offer you the position of <strong>${escapeHtml(jobTitle)}</strong> at ${escapeHtml(ctx.orgName)}.
        We were impressed by your background and are excited to have you join our team.
      </p>
      <div style="background:#ECFDF5;border-radius:10px;padding:20px;margin:24px 0;border:1px solid #A7F3D0;">
        <div style="font-size:13px;font-weight:700;color:#059669;margin-bottom:12px;">OFFER SUMMARY</div>
        <div style="font-size:14px;color:#0F1117;margin-bottom:6px;">Position: <strong>${escapeHtml(jobTitle)}</strong></div>
        <div style="font-size:14px;color:#0F1117;margin-bottom:6px;">Compensation: <strong>${escapeHtml(salary)}</strong></div>
        ${startDate ? `<div style="font-size:14px;color:#0F1117;">Start Date: <strong>${escapeHtml(startDate)}</strong></div>` : ''}
      </div>
      <p style="font-size:14px;color:#4A5068;line-height:1.6;">
        Please confirm your acceptance by replying to this email. Our HR team will reach out with onboarding details.
      </p>
      <p style="font-size:14px;color:#4A5068;margin-top:24px;margin-bottom:4px;">Welcome to the team!</p>
      <p style="font-size:14px;color:#0F1117;font-weight:600;margin:0;">${escapeHtml(ctx.senderDisplay)}</p>
      ${ctx.orgName && ctx.orgName !== ctx.senderDisplay ? `<p style="font-size:13px;color:#64748B;margin:2px 0 0;">${escapeHtml(ctx.orgName)}</p>` : ''}
    </div>
    <div style="background:#F8F9FC;padding:16px 40px;border-top:1px solid #E4E7EF;font-size:12px;color:#8B91A8;text-align:center;">
      Sent by ${escapeHtml(ctx.senderAttribution)}
    </div>
  </div>
</body>
</html>`

  return sendEmail({ to: candidateEmail, subject, html, text, senderName, senderEmail, companyName, fromEmail })
}

// ─── INTERVIEW SCHEDULE EMAIL ─────────────────────────────────

export async function sendInterviewEmail({
  candidateName,
  candidateEmail,
  jobTitle,
  interviewDate,
  interviewerName,
  senderName,
  senderEmail,
  companyName,
  fromEmail
}) {
  const ctx = resolveSenderContext({ senderName, senderEmail, companyName, fromEmail })
  const subject = `Interview scheduled — ${jobTitle} at ${ctx.orgName}`
  const signOff = ctx.orgName && ctx.orgName !== ctx.senderDisplay
    ? `${ctx.senderDisplay}\n${ctx.orgName}`
    : ctx.senderDisplay

  const text = `Hi ${candidateName},

Your interview for the ${jobTitle} role has been scheduled:

Interview Details:
- Date & Time: ${interviewDate}
- Role: ${jobTitle}
${interviewerName ? `- Interviewer: ${interviewerName}\n` : ''}
Please prepare to discuss your experience. If you need to reschedule, reply directly to this email.

Best of luck!

Best regards,
${signOff}`

  const html = `
<!DOCTYPE html>
<html>
<body style="margin:0;padding:0;background:#F8F9FC;font-family:Inter,system-ui,sans-serif;">
  <div style="max-width:560px;margin:40px auto;background:#fff;border-radius:12px;overflow:hidden;border:1px solid #E4E7EF;">
    <div style="background:#2563EB;padding:32px 40px;">
      <div style="font-size:22px;font-weight:800;color:#fff;">📅 Interview Scheduled</div>
      <div style="font-size:14px;color:rgba(255,255,255,0.85);margin-top:4px;">${escapeHtml(ctx.orgName)} Hiring</div>
    </div>
    <div style="padding:40px;">
      <h2 style="margin:0 0 16px;font-size:20px;color:#0F1117;">Hi ${escapeHtml(candidateName)},</h2>
      <p style="font-size:15px;color:#4A5068;line-height:1.6;margin:0 0 16px;">
        Your interview for the <strong>${escapeHtml(jobTitle)}</strong> role has been scheduled.
      </p>
      <div style="background:#EFF6FF;border-radius:10px;padding:20px;margin:24px 0;border:1px solid #BFDBFE;">
        <div style="font-size:14px;color:#0F1117;margin-bottom:6px;">📅 Date &amp; Time: <strong>${escapeHtml(interviewDate)}</strong></div>
        <div style="font-size:14px;color:#0F1117;margin-bottom:6px;">💼 Role: <strong>${escapeHtml(jobTitle)}</strong></div>
        ${interviewerName ? `<div style="font-size:14px;color:#0F1117;">👤 Interviewer: <strong>${escapeHtml(interviewerName)}</strong></div>` : ''}
      </div>
      <p style="font-size:14px;color:#4A5068;line-height:1.6;">
        Please be prepared to discuss your experience and ask questions. If you need to reschedule, reply to this email.
      </p>
      <p style="font-size:14px;color:#4A5068;margin-top:16px;margin-bottom:4px;">Best regards,</p>
      <p style="font-size:14px;color:#0F1117;font-weight:600;margin:0;">${escapeHtml(ctx.senderDisplay)}</p>
    </div>
    <div style="background:#F8F9FC;padding:16px 40px;border-top:1px solid #E4E7EF;font-size:12px;color:#8B91A8;text-align:center;">
      Sent by ${escapeHtml(ctx.senderAttribution)}
    </div>
  </div>
</body>
</html>`

  return sendEmail({ to: candidateEmail, subject, html, text, senderName, senderEmail, companyName, fromEmail })
}

// ─── AGENT / EMPLOYEE WELCOME CREDENTIALS EMAIL ───────────────

export async function sendEmployeeWelcomeEmail({
  employeeName,
  employeeEmail,
  employeeId,
  password,
  role = 'Employee',
  companyName,
  loginUrl,
  senderName,
  senderEmail,
  fromEmail
}) {
  const ctx = resolveSenderContext({ senderName, senderEmail, companyName, fromEmail })
  const url = loginUrl || (typeof window !== 'undefined' && window.location?.origin ? `${window.location.origin}/login` : `${APP_URL}/login`)
  const subject = `🎉 Welcome to ${ctx.orgName} — Your Account Credentials`
  const signOff = ctx.orgName && ctx.orgName !== ctx.senderDisplay
    ? `${ctx.senderDisplay}\n${ctx.orgName}`
    : ctx.senderDisplay

  const text = `Hi ${employeeName} 👋,

Welcome to ${ctx.orgName}! Your account has been created.

Here are your account credentials:
- Portal URL: ${url}
- Agent / Employee ID: ${employeeId || 'N/A'}
- Login Email: ${employeeEmail}
- Temporary Password: ${password}
- Assigned Role: ${role}

Please log in using the link above and update your password on your first login.

Best regards,
${signOff}`

  const html = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#F8F9FC;font-family:Inter,system-ui,-apple-system,sans-serif;">
  <div style="max-width:560px;margin:40px auto;background:#fff;border-radius:14px;overflow:hidden;border:1px solid #E4E7EF;box-shadow:0 10px 25px rgba(0,0,0,0.05);">
    <div style="background:#1b3d36;padding:32px 40px;color:#fff;">
      <div style="font-size:22px;font-weight:800;letter-spacing:-0.3px;color:#3cb27f;">${escapeHtml(ctx.senderDisplay)}</div>
      <div style="font-size:13px;color:rgba(255,255,255,0.75);margin-top:4px;">${escapeHtml(ctx.orgName)} — Account Onboarding</div>
    </div>
    <div style="padding:36px 40px;">
      <h2 style="margin:0 0 16px;font-size:20px;color:#0F1117;">Welcome, ${escapeHtml(employeeName)} 👋</h2>
      <p style="margin:0 0 20px;font-size:14px;color:#4A5068;line-height:1.6;">
        An account has been provisioned for you at <strong>${escapeHtml(ctx.orgName)}</strong>. You can now access your assigned tasks, training modules, and workflows.
      </p>

      <div style="background:#F0FDF4;border:1px solid #BBF7D0;border-radius:10px;padding:20px;margin:20px 0;">
        <div style="font-size:12px;font-weight:700;color:#166534;text-transform:uppercase;letter-spacing:0.05em;margin-bottom:12px;">Your Login Credentials</div>
        <div style="font-size:13px;color:#334155;margin-bottom:8px;">🆔 Agent ID: <strong style="color:#0F172A;font-family:monospace;font-size:14px;">${escapeHtml(employeeId || 'N/A')}</strong></div>
        <div style="font-size:13px;color:#334155;margin-bottom:8px;">📧 Email: <strong style="color:#0F172A;">${escapeHtml(employeeEmail)}</strong></div>
        <div style="font-size:13px;color:#334155;margin-bottom:8px;">🔑 Password: <strong style="color:#059669;font-family:monospace;font-size:15px;background:#DCFCE7;padding:2px 8px;border-radius:4px;">${escapeHtml(password)}</strong></div>
        <div style="font-size:13px;color:#334155;">💼 Role: <strong style="color:#0F172A;">${escapeHtml(role)}</strong></div>
      </div>

      <div style="text-align:center;margin:28px 0 20px;">
        <a href="${url}" style="display:inline-block;background:#3cb27f;color:#fff;text-decoration:none;padding:12px 28px;border-radius:8px;font-weight:600;font-size:14px;">
          Log In to Portal →
        </a>
      </div>

      <p style="font-size:14px;color:#4A5068;margin:20px 0 4px;">Best regards,</p>
      <p style="font-size:14px;color:#0F1117;font-weight:600;margin:0;">${escapeHtml(ctx.senderDisplay)}</p>

      <p style="font-size:12px;color:#8B91A8;line-height:1.6;margin:20px 0 0;">
        Please keep these credentials safe and change your password upon your first sign in.<br>
        If you have questions, reply to this email or reach out to your administrator.
      </p>
    </div>
    <div style="background:#F8F9FC;padding:16px 40px;border-top:1px solid #E4E7EF;font-size:12px;color:#8B91A8;text-align:center;">
      Sent by ${escapeHtml(ctx.senderAttribution)}${ctx.orgName && ctx.orgName !== ctx.senderDisplay ? ` · ${escapeHtml(ctx.orgName)}` : ''}
    </div>
  </div>
</body>
</html>`

  return sendEmail({ to: employeeEmail, subject, html, text, senderName, senderEmail, companyName, fromEmail })
}


// ─── PASSWORD CHANGED BY ADMIN EMAIL ──────────────────────────

export async function sendPasswordResetByAdminEmail({
  employeeName,
  employeeEmail,
  password,
  companyName,
  loginUrl,
  senderName,
  senderEmail,
  fromEmail
}) {
  const ctx = resolveSenderContext({ senderName, senderEmail, companyName, fromEmail })
  const url = loginUrl || (typeof window !== 'undefined' && window.location?.origin ? `${window.location.origin}/login` : `${APP_URL}/login`)
  const subject = `Your ${ctx.orgName} password has been reset`
  const signOff = ctx.orgName && ctx.orgName !== ctx.senderDisplay
    ? `${ctx.senderDisplay}\n${ctx.orgName}`
    : ctx.senderDisplay

  const text = `Hi ${employeeName || 'there'},

Your administrator has reset your password for ${ctx.orgName}.

- Login URL: ${url}
- Email: ${employeeEmail}
- New temporary password: ${password}

Please sign in and change this password as soon as possible.

Best regards,
${signOff}`

  const html = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#F8F9FC;font-family:Inter,system-ui,-apple-system,sans-serif;">
  <div style="max-width:560px;margin:40px auto;background:#fff;border-radius:14px;overflow:hidden;border:1px solid #E4E7EF;">
    <div style="background:#1b3d36;padding:28px 40px;">
      <div style="font-size:20px;font-weight:800;color:#3cb27f;">${escapeHtml(ctx.senderDisplay)}</div>
      <div style="font-size:13px;color:rgba(255,255,255,0.75);margin-top:4px;">${escapeHtml(ctx.orgName)} — Password reset</div>
    </div>
    <div style="padding:32px 40px;">
      <h2 style="margin:0 0 14px;font-size:19px;color:#0F1117;">Hi ${escapeHtml(employeeName || 'there')},</h2>
      <p style="margin:0 0 18px;font-size:14px;color:#4A5068;line-height:1.6;">
        Your administrator has reset your password. Use the temporary password below to sign in, then change it.
      </p>
      <div style="background:#F0FDF4;border:1px solid #BBF7D0;border-radius:10px;padding:18px;margin:18px 0;">
        <div style="font-size:13px;color:#334155;margin-bottom:8px;">📧 Email: <strong style="color:#0F172A;">${escapeHtml(employeeEmail)}</strong></div>
        <div style="font-size:13px;color:#334155;">🔑 New password: <strong style="color:#059669;font-family:monospace;font-size:15px;background:#DCFCE7;padding:2px 8px;border-radius:4px;">${escapeHtml(password)}</strong></div>
      </div>
      <div style="text-align:center;margin:24px 0 8px;">
        <a href="${url}" style="display:inline-block;background:#3cb27f;color:#fff;text-decoration:none;padding:12px 28px;border-radius:8px;font-weight:600;font-size:14px;">Log in →</a>
      </div>
      <p style="font-size:14px;color:#4A5068;margin:20px 0 4px;">Best regards,</p>
      <p style="font-size:14px;color:#0F1117;font-weight:600;margin:0;">${escapeHtml(ctx.senderDisplay)}</p>
      <p style="font-size:12px;color:#8B91A8;line-height:1.6;margin:16px 0 0;">If you did not expect this, contact your administrator.</p>
    </div>
    <div style="background:#F8F9FC;padding:16px 40px;border-top:1px solid #E4E7EF;font-size:12px;color:#8B91A8;text-align:center;">
      Sent by ${escapeHtml(ctx.senderAttribution)}
    </div>
  </div>
</body>
</html>`

  return sendEmail({ to: employeeEmail, subject, html, text, senderName, senderEmail, companyName, fromEmail })
}


// ─── CUSTOM / CRM OUTREACH EMAIL ──────────────────────────────

export async function sendOutreachEmail({
  to,
  subject,
  body,
  senderName,
  senderEmail,
  companyName,
  fromEmail
}) {
  const ctx = resolveSenderContext({ senderName, senderEmail, companyName, fromEmail })
  const finalSubject = (subject || `Message from ${ctx.senderDisplay}`).trim()
  const finalBody = (body || '').trim()

  const bodyHtml = escapeHtml(finalBody).replace(/\r?\n/g, '<br>')
  const html = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#F8F9FC;font-family:Inter,system-ui,-apple-system,sans-serif;">
  <div style="max-width:560px;margin:40px auto;background:#fff;border-radius:12px;overflow:hidden;border:1px solid #E4E7EF;">
    <div style="background:#4F46E5;padding:24px 36px;color:#fff;">
      <div style="font-size:18px;font-weight:800;letter-spacing:-0.2px;">${escapeHtml(ctx.senderDisplay)}</div>
      ${ctx.orgName && ctx.orgName !== ctx.senderDisplay ? `<div style="font-size:12px;color:rgba(255,255,255,0.8);margin-top:3px;">${escapeHtml(ctx.orgName)}</div>` : ''}
    </div>
    <div style="padding:32px 36px;font-size:14px;color:#334155;line-height:1.7;">
      ${bodyHtml}
    </div>
    <div style="background:#F8F9FC;padding:16px 36px;border-top:1px solid #E4E7EF;font-size:12px;color:#8B91A8;text-align:center;">
      Sent by ${escapeHtml(ctx.senderAttribution)}${ctx.orgName && ctx.orgName !== ctx.senderDisplay ? ` · ${escapeHtml(ctx.orgName)}` : ''}
    </div>
  </div>
</body>
</html>`

  return sendEmail({ to, subject: finalSubject, html, text: finalBody, senderName, senderEmail, companyName, fromEmail })
}
