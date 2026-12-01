// ─── ACCURATE CANDIDATE SCORING ENGINE ────────────────────────
// Deterministic resume-to-JD matching & LLM score calibration.

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'for', 'to', 'of', 'in', 'on', 'at', 'by', 'with',
  'from', 'as', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has',
  'had', 'do', 'does', 'did', 'will', 'would', 'should', 'can', 'could', 'may',
  'might', 'must', 'this', 'that', 'these', 'those', 'our', 'your', 'their', 'we',
  'you', 'they', 'it', 'its', 'who', 'what', 'which', 'where', 'when', 'how',
  'candidate', 'role', 'position', 'job', 'team', 'company', 'work', 'working',
  'experience', 'years', 'year', 'yrs', 'strong', 'good', 'excellent', 'proven',
  'track', 'record', 'ability', 'skills', 'skill', 'knowledge', 'understanding',
  'familiarity', 'proficiency', 'hands', 'looking', 'seeking', 'driven', 'join',
  'growing', 'based', 'closely', 'directly', 'reporting', 'competitive', 'salary',
  'benefits', 'requirements', 'responsibilities', 'summary', 'offer', 'preferred',
  'required', 'minimum', 'plus', 'least', 'relevant', 'demonstrated', 'expertise',
  'background', 'modern', 'processes', 'goals', 'tasks', 'daily', 'end', 'high',
  'growth', 'environment', 'flexible', 'hours', 'culture', 'development', 'career'
])

// Synonym groups — any match in a group counts for the canonical skill.
const SKILL_SYNONYM_GROUPS = [
  ['react', 'reactjs', 'react.js', 'react js'],
  ['next.js', 'nextjs', 'next js'],
  ['node.js', 'nodejs', 'node js', 'node'],
  ['express', 'express.js', 'expressjs'],
  ['javascript', 'js', 'ecmascript', 'es6'],
  ['typescript', 'ts'],
  ['html5', 'html'],
  ['css3', 'css', 'scss', 'sass'],
  ['tailwind css', 'tailwind', 'tailwindcss'],
  ['redux', 'redux toolkit', 'rtk'],
  ['postgresql', 'postgres', 'psql'],
  ['mongodb', 'mongo', 'mongoose'],
  ['mysql', 'mariadb'],
  ['rest apis', 'rest api', 'restful api', 'restful apis', 'restful', 'api integration', 'web apis'],
  ['graphql', 'apollo graphql'],
  ['aws', 'amazon web services', 'ec2', 's3', 'aws lambda'],
  ['gcp', 'google cloud', 'google cloud platform'],
  ['azure', 'microsoft azure'],
  ['docker', 'containerization', 'containers'],
  ['kubernetes', 'k8s'],
  ['git', 'github', 'gitlab', 'bitbucket', 'version control'],
  ['ci/cd', 'cicd', 'github actions', 'jenkins', 'continuous integration'],
  ['python', 'django', 'flask', 'fastapi'],
  ['microservices', 'microservice architecture', 'distributed systems'],
  ['redis', 'caching'],
  ['b2b sales', 'b2b', 'enterprise sales', 'corporate sales', 'saas sales', 'inside sales', 'field sales', 'business development'],
  ['lead generation', 'lead gen', 'prospecting', 'outbound sales', 'demand generation'],
  ['cold calling', 'cold calls', 'outbound calling', 'telesales', 'telecalling'],
  ['crm', 'salesforce', 'hubspot', 'zoho crm', 'pipedrive', 'leadsquared'],
  ['pipeline management', 'sales pipeline', 'funnel management', 'deal pipeline'],
  ['closing deals', 'deal closure', 'sales closure', 'quota attainment', 'arr', 'mrr', 'revenue targets'],
  ['client relationships', 'account management', 'client retention', 'relationship management', 'stakeholder management'],
  ['negotiation', 'contract negotiation', 'pricing negotiation'],
  ['digital marketing', 'performance marketing', 'growth marketing', 'online marketing'],
  ['seo', 'search engine optimization', 'on-page seo', 'off-page seo'],
  ['ppc', 'google ads', 'adwords', 'sem', 'paid search', 'paid ads', 'meta ads', 'facebook ads'],
  ['content strategy', 'content marketing', 'copywriting', 'content creation'],
  ['social media marketing', 'social media', 'smm', 'instagram marketing', 'linkedin marketing'],
  ['email marketing', 'mailchimp', 'klaviyo', 'drip campaigns', 'hubspot email'],
  ['google analytics', 'ga4', 'web analytics'],
  ['end-to-end recruitment', 'recruitment', 'recruiting', 'talent acquisition', 'full-cycle recruiting', 'hiring'],
  ['talent sourcing', 'sourcing', 'boolean search', 'naukri', 'linkedin recruiter', 'headhunting'],
  ['resume screening', 'cv screening', 'candidate screening', 'shortlisting'],
  ['ats management', 'ats', 'applicant tracking', 'greenhouse', 'lever', 'workday', 'zoho recruit'],
  ['employee onboarding', 'onboarding', 'induction', 'joining formalities'],
  ['labor law compliance', 'statutory compliance', 'pf', 'esic', 'payroll compliance', 'hr compliance'],
  ['employee relations', 'hr operations', 'hrbp', 'performance management'],
  ['financial accounting', 'accounting', 'bookkeeping', 'accounts payable', 'accounts receivable', 'general ledger'],
  ['tally prime', 'tally', 'tally erp', 'sap', 'erp', 'zoho books', 'quickbooks'],
  ['gst & tds filing', 'gst', 'tds', 'tax filing', 'income tax', 'indirect tax', 'taxation'],
  ['balance sheet reconciliation', 'reconciliation', 'bank reconciliation', 'financial statements', 'p&l', 'finalization of accounts'],
  ['budgeting & forecasting', 'budgeting', 'forecasting', 'fp&a', 'financial planning', 'cash flow'],
  ['auditing', 'internal audit', 'statutory audit', 'external audit'],
  ['advanced ms excel', 'ms excel', 'microsoft excel', 'excel', 'vlookup', 'pivot tables', 'spreadsheets'],
  ['process optimization', 'process improvement', 'lean', 'six sigma', 'sop', 'workflow automation'],
  ['sla management', 'sla', 'tat', 'turnaround time', 'service level'],
  ['vendor management', 'procurement', 'supplier management'],
  ['supply chain coordination', 'supply chain', 'logistics', 'inventory management', 'dispatch'],
  ['kpi tracking', 'kpi', 'mis reporting', 'reporting', 'dashboards', 'analytics'],
  ['customer onboarding', 'client onboarding', 'customer implementation'],
  ['zendesk', 'freshdesk', 'intercom', 'helpdesk', 'ticketing'],
  ['churn reduction', 'retention', 'renewals', 'upsell', 'customer success'],
  ['figma', 'sketch', 'adobe xd'],
  ['ui/ux design', 'ui/ux', 'ux design', 'ui design', 'product design', 'interaction design'],
  ['user research', 'usability testing', 'user interviews'],
  ['wireframing', 'wireframes', 'prototyping', 'prototypes'],
  ['design systems', 'component library', 'style guide'],
  ['adobe creative suite', 'photoshop', 'illustrator', 'indesign', 'after effects', 'canva'],
  ['agile', 'scrum', 'kanban', 'sprint planning', 'jira'],
  ['product management', 'product roadmap', 'prd', 'backlog management'],
]

const SYNONYM_LOOKUP = new Map()
for (const group of SKILL_SYNONYM_GROUPS) {
  for (const term of group) {
    const key = term.toLowerCase()
    const existing = SYNONYM_LOOKUP.get(key) || new Set()
    for (const alias of group) existing.add(alias.toLowerCase())
    SYNONYM_LOOKUP.set(key, existing)
  }
}

const KNOWN_SKILLS_CATALOG = [
  'React', 'Next.js', 'Node.js', 'Express', 'JavaScript', 'TypeScript', 'HTML5', 'CSS3',
  'Tailwind CSS', 'Redux', 'SQL', 'PostgreSQL', 'MongoDB', 'MySQL', 'Redis', 'GraphQL',
  'REST APIs', 'AWS', 'GCP', 'Azure', 'Docker', 'Kubernetes', 'Git', 'CI/CD', 'Python',
  'Java', 'C++', 'C#', '.NET', 'PHP', 'Go', 'Microservices', 'Agile', 'Scrum', 'Jira',
  'B2B Sales', 'Lead Generation', 'Cold Calling', 'CRM', 'Salesforce', 'HubSpot',
  'Pipeline Management', 'Negotiation', 'Closing Deals', 'Account Management',
  'Digital Marketing', 'SEO', 'PPC', 'Google Ads', 'Content Strategy', 'Copywriting',
  'Social Media Marketing', 'Email Marketing', 'Google Analytics',
  'Recruitment', 'Talent Sourcing', 'Resume Screening', 'ATS', 'Employee Onboarding',
  'Labor Law Compliance', 'Employee Relations', 'Payroll',
  'Financial Accounting', 'Tally', 'ERP', 'GST', 'TDS', 'Reconciliation',
  'Budgeting & Forecasting', 'Auditing', 'MS Excel',
  'Process Optimization', 'SLA Management', 'Vendor Management', 'Supply Chain', 'KPI Tracking',
  'Customer Success', 'Customer Onboarding', 'Zendesk', 'Freshdesk', 'Client Retention',
  'Figma', 'UI/UX Design', 'User Research', 'Wireframing', 'Prototyping', 'Design Systems',
  'Adobe Creative Suite', 'Product Management', 'Data Analysis', 'Power BI', 'Tableau'
]

const MONTH_MAP = {
  jan: 0, january: 0,
  feb: 1, february: 1,
  mar: 2, march: 2,
  apr: 3, april: 3,
  may: 4,
  jun: 5, june: 5,
  jul: 6, july: 6,
  aug: 7, august: 7,
  sep: 8, sept: 8, september: 8,
  oct: 9, october: 9,
  nov: 10, november: 10,
  dec: 11, december: 11,
}

function escapeRegex(str) {
  return str.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')
}

/**
 * Matches a single term against text using strict token boundaries so
 * short terms never false-match inside unrelated words:
 * - "java" won't match "javascript"
 * - "sql" won't match "nosql"
 * - "git" won't match "digital"
 * - "hr" won't match "three"
 * - "c++" / ".net" / "node.js" match cleanly with punctuation
 */
export function matchTermInText(term, text) {
  if (!term || !text) return false
  const clean = term.trim().toLowerCase()
  if (!clean) return false

  // Special disambiguations
  if (clean === 'java') {
    return /(?<![a-z0-9])java(?![a-z0-9]|script)/i.test(text)
  }
  if (clean === 'sql') {
    return /(?<![a-z0-9])(?<!no)sql(?![a-z0-9])/i.test(text)
  }
  if (clean === 'c') {
    return /(?<![a-z0-9.#+])c(?![a-z0-9#+])/i.test(text)
  }
  if (clean === 'r') {
    return /(?<![a-z0-9])r(?:\s+language|\s+programming|\s+studio)?(?![a-z0-9])/i.test(text) && /\b(?:rstudio|r\s+programming|r\s+language|shiny|ggplot|tidyverse|python\s*[,/&]\s*r\b|\br\s*[,/&]\s*python)/i.test(text)
  }

  // Allow flexible spacing/punctuation between words (e.g., "node.js" vs "node js", "e-commerce" vs "ecommerce")
  const escaped = escapeRegex(clean).replace(/\\\s+/g, '[\\s\\-/]+')
  const regex = new RegExp(`(?<![a-z0-9])${escaped}(?![a-z0-9])`, 'i')
  return regex.test(text)
}

/**
 * Splits a composite skill label like "CRM (Salesforce / HubSpot)" or "PPC / Google Ads"
 * into alternative variants, then expands each through SYNONYM_LOOKUP.
 */
export function expandSkillVariants(skill) {
  const raw = String(skill || '').trim()
  if (!raw) return []

  const candidates = new Set()
  const lower = raw.toLowerCase()
  candidates.add(lower)

  // Extract parenthetical alternatives: "CRM (Salesforce / HubSpot)" -> "crm", "salesforce", "hubspot"
  const parenMatch = raw.match(/^([^(]+)\(([^)]+)\)\s*$/)
  if (parenMatch) {
    const outer = parenMatch[1].trim().toLowerCase()
    if (outer) candidates.add(outer)
    parenMatch[2].split(/[/,|]/).forEach(part => {
      const p = part.trim().toLowerCase()
      if (p) candidates.add(p)
    })
  }

  // Split slash / pipe / ampersand alternatives (except preserved terms like "ui/ux", "ci/cd", "p&l")
  if (!/^(?:ui\/ux|ci\/cd|p&l|r&d|b2b\/b2c)/i.test(lower)) {
    raw.split(/\s*(?:\/|\||\bor\b)\s*/i).forEach(part => {
      const p = part.replace(/[()]/g, '').trim().toLowerCase()
      if (p && p.length >= 2) candidates.add(p)
    })
  }

  // Expand via synonym map
  const expanded = new Set(candidates)
  for (const c of candidates) {
    const group = SYNONYM_LOOKUP.get(c)
    if (group) {
      for (const alias of group) expanded.add(alias)
    }
  }

  return [...expanded]
}

const GENERIC_SKILL_TOKENS = new Set([
  'management', 'strategy', 'systems', 'system', 'services', 'service', 'support',
  'tools', 'tool', 'process', 'processes', 'solutions', 'tracking', 'analysis',
  'reporting', 'handling', 'operations', 'coordination', 'optimization', 'planning',
  'administration', 'advanced', 'basic', 'core', 'modern', 'general', 'client',
  'customer', 'business', 'product', 'team', 'data', 'digital', 'online', 'pipeline',
  'pipelines', 'lead', 'leads', 'design', 'development', 'engineering', 'creation'
])

const TITLE_MODIFIERS = new Set([
  'senior', 'sr', 'junior', 'jr', 'associate', 'executive', 'assistant', 'intern',
  'trainee', 'staff', 'principal', 'head', 'chief', 'officer', 'specialist',
  'coordinator', 'representative', 'professional', 'member', 'general', 'lead',
  'manager', 'director', 'vp', 'engineer', 'developer', 'analyst', 'consultant'
])

/**
 * Scores how well a single required skill matches the CV text.
 * Returns 1 (full match), 0.5 (partial multi-word match), or 0 (no match).
 */
export function scoreSkillAgainstCV(skill, cvText) {
  if (!skill || !cvText) return 0
  const variants = expandSkillVariants(skill)
  for (const v of variants) {
    if (matchTermInText(v, cvText)) return 1
  }

  // Partial credit for multi-word skills — only when at least one distinctive non-generic domain token matches
  const tokens = String(skill)
    .toLowerCase()
    .replace(/[()]/g, ' ')
    .split(/[^a-z0-9+#.]+/)
    .filter(t => t.length >= 3 && !STOP_WORDS.has(t))

  if (tokens.length >= 2) {
    const matchedTokens = tokens.filter(tok => {
      const tokVariants = SYNONYM_LOOKUP.get(tok) || new Set([tok])
      return [...tokVariants].some(v => matchTermInText(v, cvText))
    })
    if (matchedTokens.length === tokens.length) return 1
    const distinctiveMatches = matchedTokens.filter(t => !GENERIC_SKILL_TOKENS.has(t))
    if (distinctiveMatches.length > 0 && matchedTokens.length / tokens.length >= 0.5) return 0.5
  }

  return 0
}

/**
 * Extracts skills from a JD even when section headers don't end with a colon
 * (e.g. "REQUIREMENTS (MUST HAVE)" as well as "Requirements:").
 */
export function extractSkillsFromJD(jd = '') {
  if (!jd || typeof jd !== 'string') return []
  const found = new Set()

  // 1. Scan JD against known skill catalog using strict boundaries
  for (const skill of KNOWN_SKILLS_CATALOG) {
    if (scoreSkillAgainstCV(skill, jd) === 1) {
      found.add(skill)
    }
  }

  // 2. Also parse explicit "Strong proficiency in: X, Y, Z" or "Skills: X, Y, Z" lines
  const lines = jd.split(/\r?\n/)
  for (const line of lines) {
    const trimmed = line.trim()
    const explicit = trimmed.match(/^(?:[-*•]\s*)?(?:key\s+skills(?:\s+required)?|required\s+skills|technical\s+skills|skills|strong\s+proficiency\s+in|proficient\s+in|must\s+have\s+skills)\s*[:\-]\s*(.+)$/i)
    if (explicit && explicit[1]) {
      explicit[1].split(/[,;]/).forEach(item => {
        const clean = item.replace(/\.$/, '').trim()
        if (clean.length >= 2 && clean.length <= 40 && !/^(?:not specified|n\/a|none)$/i.test(clean)) {
          found.add(clean)
        }
      })
    }
  }

  return [...found]
}

// ─── EXPERIENCE EXTRACTION (WORK-ONLY, INTERVAL-MERGED) ───────

/**
 * Strips Education / Academic sections from CV text before parsing work date ranges
 * so college years (e.g., "B.Tech 2016–2020") are never counted as work experience.
 */
function stripEducationSections(cvText) {
  if (!cvText) return ''
  const lines = cvText.split(/\r?\n/)
  const kept = []
  let inEducation = false

  const eduHeader = /^\s*(?:education|academic(?:\s+background|\s+qualifications)?|qualifications|educational\s+qualifications|schooling)\s*:?\s*$/i
  const otherHeader = /^\s*(?:work\s+experience|professional\s+experience|experience|employment(?:\s+history)?|career\s+history|projects|skills|technical\s+skills|certifications|achievements|awards|summary|profile|languages|internships)\s*:?\s*$/i
  const eduInlineLine = /\b(?:b\.?\s*tech|m\.?\s*tech|b\.?\s*e\.?|b\.?\s*sc|m\.?\s*sc|b\.?\s*com|m\.?\s*com|mba|bba|bca|mca|pgdm|bachelor|master|university|college|institute\s+of\s+technology|high\s+school|secondary\s+school|cbse|icse|gpa|cgpa|iit\b|nit\b|bits\b|iim\b)\b/i

  for (const line of lines) {
    if (eduHeader.test(line)) {
      inEducation = true
      continue
    }
    if (inEducation && otherHeader.test(line)) {
      inEducation = false
    }
    if (inEducation) continue
    // Even outside a dedicated section, skip single lines that are clearly a degree entry
    if (eduInlineLine.test(line) && !/\b(?:engineer|developer|manager|executive|analyst|consultant|specialist|lead|director|associate|coordinator|intern|designer|recruiter|accountant)\b/i.test(line)) {
      continue
    }
    kept.push(line)
  }

  return kept.join('\n')
}

function parseMonthYearToken(monthStr, yearStr, isEnd = false) {
  const now = new Date()
  const nowIdx = now.getFullYear() * 12 + now.getMonth()
  if (/^(?:present|current|now|till\s*date|ongoing|today)$/i.test((yearStr || monthStr || '').trim())) {
    return nowIdx
  }
  const yr = parseInt(yearStr, 10)
  if (!Number.isFinite(yr) || yr < 1975 || yr > now.getFullYear() + 1) return null
  const mKey = (monthStr || '').toLowerCase().replace(/\.$/, '')
  const month = mKey in MONTH_MAP ? MONTH_MAP[mKey] : (isEnd ? 11 : 0)
  return Math.min(yr * 12 + month, nowIdx)
}

/**
 * Extracts total professional work experience (in years, 1 decimal) from CV text.
 * - Excludes Education sections & degree lines
 * - Handles en-dash (–), em-dash (—), hyphen (-), "to", Month Year, MM/YYYY, and YYYY–Present
 * - Merges overlapping intervals so concurrent/duplicate roles are not double-counted
 */
export function extractCandidateExperienceYears(cvText = '') {
  if (!cvText || typeof cvText !== 'string') return 0
  const workText = stripEducationSections(cvText)
  const intervals = []

  // Pattern A: "Jan 2021 – Mar 2024" or "Feb 2022 - Present"
  const monthYearRange = /\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t|tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s*(20\d{2}|19\d{2})\s*(?:[-–—]|to|until)\s*(?:(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t|tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s*(20\d{2}|19\d{2})|(present|current|now|till\s*date|ongoing))\b/gi
  let m
  while ((m = monthYearRange.exec(workText)) !== null) {
    const start = parseMonthYearToken(m[1], m[2], false)
    const end = m[5] ? parseMonthYearToken(null, m[5], true) : parseMonthYearToken(m[3], m[4], true)
    if (start != null && end != null && end > start && (end - start) <= 25 * 12) {
      intervals.push([start, end])
    }
  }

  // Pattern B: "06/2020 - 08/2023" or "01/2022 – Present"
  const numMonthRange = /\b(0?[1-9]|1[0-2])[\/.-](20\d{2}|19\d{2})\s*(?:[-–—]|to)\s*(?:(0?[1-9]|1[0-2])[\/.-](20\d{2}|19\d{2})|(present|current|now|till\s*date|ongoing))\b/gi
  while ((m = numMonthRange.exec(workText)) !== null) {
    const startYr = parseInt(m[2], 10)
    const startMo = parseInt(m[1], 10) - 1
    const start = startYr * 12 + startMo
    const end = m[5]
      ? parseMonthYearToken(null, m[5], true)
      : (parseInt(m[4], 10) * 12 + (parseInt(m[3], 10) - 1))
    if (end != null && end > start && (end - start) <= 25 * 12) {
      intervals.push([start, end])
    }
  }

  // Pattern C: Year-only ranges "2021–Present", "2019 - 2022" (skip if already covered by Month Year)
  const maskedWorkText = workText.replace(monthYearRange, ' ').replace(numMonthRange, ' ')
  const yearRange = /\b(20\d{2}|19\d{2})\s*(?:[-–—]|to)\s*(20\d{2}|19\d{2}|present|current|now|till\s*date|ongoing)\b/gi
  while ((m = yearRange.exec(maskedWorkText)) !== null) {
    const startYr = parseInt(m[1], 10)
    const isPresent = /^(?:present|current|now|till\s*date|ongoing)$/i.test(m[2])
    const now = new Date()
    const endYr = isPresent ? now.getFullYear() : parseInt(m[2], 10)
    const start = startYr * 12
    const end = isPresent ? (now.getFullYear() * 12 + now.getMonth()) : (endYr * 12)
    if (end > start && (end - start) <= 25 * 12) {
      intervals.push([start, end])
    }
  }

  // Merge overlapping intervals
  let intervalYears = 0
  if (intervals.length > 0) {
    intervals.sort((a, b) => a[0] - b[0])
    const merged = [intervals[0]]
    for (let i = 1; i < intervals.length; i++) {
      const [s, e] = intervals[i]
      const last = merged[merged.length - 1]
      if (s <= last[1]) {
        last[1] = Math.max(last[1], e)
      } else {
        merged.push([s, e])
      }
    }
    const totalMonths = merged.reduce((sum, [s, e]) => sum + Math.max(0, e - s), 0)
    intervalYears = Math.round((totalMonths / 12) * 10) / 10
  }

  // Pattern D: Explicit experience statements ("4 years of experience", "3.5+ yrs", "Experience: 5 years")
  let explicitYears = 0
  const explicitPatterns = [
    /(?:total\s+|overall\s+|relevant\s+|professional\s+)?(?:experience|exp)\s*[:\-–]?\s*(\d+(?:\.\d+)?)\+?\s*(?:years?|yrs?)\b/gi,
    /(\d+(?:\.\d+)?)\+?\s*(?:years?|yrs?)\s*(?:of\s+)?(?:[\w\s/-]{0,30}\s+)?(?:experience|exp|in\s+|at\s+|of\s+working|hands[- ]on)/gi,
    /\bwith\s+(\d+(?:\.\d+)?)\+?\s*(?:years?|yrs?)\b/gi,
  ]
  for (const pat of explicitPatterns) {
    while ((m = pat.exec(workText)) !== null) {
      const val = parseFloat(m[1])
      if (Number.isFinite(val) && val > explicitYears && val <= 35) {
        explicitYears = val
      }
    }
  }

  // Prefer explicit statement when interval parsing is absent or lower, but avoid inflating unrealistically
  const best = Math.max(intervalYears, explicitYears)
  return Math.min(35, Math.round(best * 10) / 10)
}

/**
 * Parses required experience range { min, max, isFresher } from JD and/or job.experience field.
 * Properly handles "3-6 years" -> { min: 3, max: 6 } instead of taking only the upper bound!
 */
export function parseRequiredExperience(experienceField = '', jd = '') {
  const combined = `${experienceField || ''}\n${jd || ''}`

  // Explicit fresher / entry-level check (only if no higher minimum is stated)
  const isFresherOnly = /\b(?:fresher|entry[\s-]?level|0\s*[-–—to]+\s*[12]\s*(?:years?|yrs?))\b/i.test(experienceField || '')
  if (isFresherOnly) {
    const maxMatch = (experienceField || '').match(/0\s*[-–—to]+\s*(\d+)/i)
    return { min: 0, max: maxMatch ? parseInt(maxMatch[1], 10) : 1, isFresher: true }
  }

  // 1. Look for ranges first: "3-6 years", "2 to 5 yrs", "3 – 5 years"
  const rangeRegex = /(\d+(?:\.\d+)?)\s*(?:[-–—]|to)\s*(\d+(?:\.\d+)?)\s*\+?\s*(?:years?|yrs?)\b/i
  const fieldRange = (experienceField || '').match(rangeRegex)
  if (fieldRange) {
    const min = parseFloat(fieldRange[1])
    const max = parseFloat(fieldRange[2])
    return { min: Math.min(min, max), max: Math.max(min, max), isFresher: min === 0 }
  }

  const jdRange = (jd || '').match(rangeRegex)
  if (jdRange) {
    const min = parseFloat(jdRange[1])
    const max = parseFloat(jdRange[2])
    return { min: Math.min(min, max), max: Math.max(min, max), isFresher: min === 0 }
  }

  // 2. Look for single minimum value: "3+ years", "at least 2 years", "minimum 4 yrs"
  const singleRegex = /(?:at\s+least|minimum|min\.?)?\s*(\d+(?:\.\d+)?)\s*\+?\s*(?:years?|yrs?)\b/i
  const fieldSingle = (experienceField || '').match(singleRegex)
  if (fieldSingle) {
    const min = parseFloat(fieldSingle[1])
    if (min >= 0 && min <= 20) return { min, max: null, isFresher: min === 0 }
  }

  const jdSingle = (jd || '').match(singleRegex)
  if (jdSingle) {
    const min = parseFloat(jdSingle[1])
    if (min >= 0 && min <= 20) return { min, max: null, isFresher: min === 0 }
  }

  if (/\b(?:fresher|entry[\s-]?level|intern|graduate\s+trainee)\b/i.test(combined)) {
    return { min: 0, max: 1, isFresher: true }
  }

  return { min: 0, max: null, isFresher: false }
}

// ─── EDUCATION EXTRACTION & MATCHING (STRICT WORD BOUNDARIES) ─

export function extractEducationProfile(text = '') {
  if (!text) return { level: 0, labels: [], fields: [] }

  const checks = [
    { level: 4, label: 'PhD / Doctorate', regex: /\b(?:ph\.?\s*d\.?|doctorate)\b/i },
    { level: 3, label: 'MBA / PGDM', regex: /\b(?:m\.?\s*b\.?\s*a\.?|pgdm|pgdba)\b/i },
    { level: 3, label: 'M.Tech / M.E.', regex: /\b(?:m\.?\s*tech|mtech|m\.?\s*e\.?(?=\s|$|[,)]))\b/i },
    { level: 3, label: 'MCA / M.Sc / M.Com / Master\'s', regex: /\b(?:mca|m\.?\s*sc\.?|msc|m\.?\s*com\.?|mcom|master'?s\s+degree|post[\s-]?grad(?:uate)?)\b/i },
    { level: 3, label: 'CA / CPA / CFA / CS', regex: /\b(?:chartered\s+accountant|icai|icwa|cma|cfa|cpa|company\s+secretary|icsi)\b/i },
    { level: 2, label: 'B.Tech / B.E.', regex: /\b(?:b\.?\s*tech|btech|b\.?\s*e\.?(?=\s|$|[,)]))\b/i },
    { level: 2, label: 'B.Sc / BCA / B.Com / BBA / B.A.', regex: /\b(?:b\.?\s*sc\.?|bsc|bca|b\.?\s*com\.?|bcom|bba|b\.?\s*a\.?(?=\s|$|[,)])|bachelor'?s|undergraduate|graduat(?:e|ion)\s+degree|b\.?\s*arch|llb)\b/i },
    { level: 1, label: 'Diploma / Certification', regex: /\b(?:diploma|polytechnic|associate\s+degree|certified|certification)\b/i },
  ]

  let maxLevel = 0
  const labels = []
  for (const c of checks) {
    if (c.regex.test(text)) {
      maxLevel = Math.max(maxLevel, c.level)
      labels.push(c.label)
    }
  }

  // Fallback check for university / college / premier institute mention (level 2)
  if (maxLevel === 0 && /\b(?:university|college|iit\b|nit\b|iiit\b|iim\b|bits\s+pilani|sp\s*jain|institute\s+of\s+technology)\b/i.test(text)) {
    maxLevel = 2
    labels.push('University / College Degree')
  }

  return { level: maxLevel, labels }
}

function scoreEducation(cvText, jdText) {
  const cvEdu = extractEducationProfile(cvText)
  const jdEdu = extractEducationProfile(jdText)

  if (jdEdu.level > 0) {
    if (cvEdu.level >= jdEdu.level) return { score: 95, cvEdu }
    if (cvEdu.level === jdEdu.level - 1 && cvEdu.level >= 2) return { score: 75, cvEdu }
    if (cvEdu.level > 0) return { score: 55, cvEdu }
    return { score: 25, cvEdu }
  }

  // JD doesn't specify a strict degree
  if (cvEdu.level >= 3) return { score: 92, cvEdu }
  if (cvEdu.level === 2) return { score: 85, cvEdu }
  if (cvEdu.level === 1) return { score: 72, cvEdu }
  return { score: 50, cvEdu }
}

// ─── ROLE / DOMAIN RELEVANCE ──────────────────────────────────

function extractMeaningfulKeywords(text = '') {
  if (!text) return []
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9+#.\s-]/g, ' ')
    .split(/\s+/)
    .map(t => t.replace(/^[.-]+|[.-]+$/g, ''))
    .filter(t => t.length >= 3 && !STOP_WORDS.has(t) && !/^\d+$/.test(t))
  return [...new Set(tokens)]
}

export function computeRoleRelevance({ cvText, jd, jobTitle = '', jobDepartment = '' }) {
  const allTitleTokens = extractMeaningfulKeywords(`${jobTitle} ${jobDepartment}`)
  const domainTitleTokens = allTitleTokens.filter(t => !TITLE_MODIFIERS.has(t))
  const titleTokens = domainTitleTokens.length > 0 ? domainTitleTokens : allTitleTokens
  const jdKeywords = extractMeaningfulKeywords(jd).filter(t => !TITLE_MODIFIERS.has(t))

  // Title/Department overlap
  let titleScore = 0
  if (titleTokens.length > 0) {
    const matchedTitle = titleTokens.filter(t => {
      const variants = SYNONYM_LOOKUP.get(t) || new Set([t])
      return [...variants].some(v => matchTermInText(v, cvText))
    })
    titleScore = Math.round((matchedTitle.length / titleTokens.length) * 100)
  }

  // JD domain keyword overlap (top 30 most informative terms)
  const coreJdKeywords = jdKeywords.slice(0, 35)
  let jdOverlapScore = 0
  if (coreJdKeywords.length > 0) {
    const matchedJd = coreJdKeywords.filter(t => matchTermInText(t, cvText))
    // Reaching 45%+ overlap of unique JD vocabulary is a strong full match in resumes
    jdOverlapScore = Math.min(100, Math.round((matchedJd.length / Math.max(1, coreJdKeywords.length * 0.45)) * 100))
  }

  if (titleTokens.length > 0 && coreJdKeywords.length > 0) {
    return Math.round(titleScore * 0.55 + jdOverlapScore * 0.45)
  }
  return titleTokens.length > 0 ? titleScore : jdOverlapScore
}

// ─── DETERMINISTIC SCORER ─────────────────────────────────────

export function scoreResumeDeterministic({
  cvText = '',
  jd = '',
  candidateName = '',
  qualifyingQuestions = [],
  requiredSkills = [],
  jobTitle = '',
  jobDepartment = '',
  jobExperience = '',
}) {
  const cleanCV = (cvText || '').trim()

  // Guardrail: empty or unreadable CV
  if (cleanCV.length < 30) {
    return {
      score: 0,
      recommendation: 'reject',
      strengths: [],
      gaps: ['No readable CV text available to evaluate this candidate.'],
      summary: `${candidateName || 'Candidate'} could not be scored because the resume has no readable text.`,
      experienceMatch: 0,
      skillsMatch: 0,
      educationMatch: 0,
      qualifyingResults: (qualifyingQuestions || []).map(q => ({
        question: q.question,
        dealbreaker: !!q.dealbreaker,
        inferredAnswer: 'Cannot determine',
        confidence: 'low',
        notes: 'Resume text is empty or unreadable.',
      })),
    }
  }

  // 1. Resolve target required skills
  let targetSkills = []
  if (Array.isArray(requiredSkills)) {
    targetSkills = requiredSkills.map(s => String(s).trim()).filter(Boolean)
  } else if (typeof requiredSkills === 'string' && requiredSkills.trim()) {
    targetSkills = requiredSkills.split(',').map(s => s.trim()).filter(Boolean)
  }
  if (!targetSkills.length && jd) {
    targetSkills = extractSkillsFromJD(jd)
  }
  if (!targetSkills.length && (jobTitle || jobDepartment)) {
    targetSkills = extractMeaningfulKeywords(`${jobTitle} ${jobDepartment}`)
  }

  // 2. Skills match (synonym & boundary aware)
  const matchedSkills = []
  const partialSkills = []
  const missingSkills = []
  let skillPoints = 0

  for (const skill of targetSkills) {
    const s = scoreSkillAgainstCV(skill, cleanCV)
    skillPoints += s
    if (s >= 1) matchedSkills.push(skill)
    else if (s >= 0.5) partialSkills.push(skill)
    else missingSkills.push(skill)
  }

  const roleRelevance = computeRoleRelevance({ cvText: cleanCV, jd, jobTitle, jobDepartment })
  const skillsScore = targetSkills.length > 0
    ? Math.round((skillPoints / targetSkills.length) * 100)
    : roleRelevance

  // 3. Experience match (work-only, interval-merged, relevance-adjusted)
  const candExp = extractCandidateExperienceYears(cleanCV)
  const reqExp = parseRequiredExperience(jobExperience, jd)

  let rawExpScore = 70
  if (reqExp.min > 0) {
    if (candExp >= reqExp.min) {
      rawExpScore = (reqExp.max && candExp > reqExp.max + 6) ? 90 : 100
    } else if (candExp === 0) {
      rawExpScore = 10
    } else {
      rawExpScore = Math.max(15, Math.min(95, Math.round((candExp / reqExp.min) * 100)))
    }
  } else if (reqExp.isFresher) {
    rawExpScore = candExp <= (reqExp.max || 2) + 1 ? 95 : 85
  } else {
    rawExpScore = candExp >= 2 ? 90 : candExp > 0 ? 80 : 55
  }

  // Scale experience by domain relevance so irrelevant experience doesn't score 100%
  const relevanceRatio = (skillsScore * 0.65 + roleRelevance * 0.35) / 100
  const relevanceMultiplier = relevanceRatio >= 0.45
    ? 1
    : (0.20 + 0.80 * (relevanceRatio / 0.45))
  const expScore = Math.round(rawExpScore * relevanceMultiplier)

  // 4. Education match (strict word-boundary & requirement-aware)
  const { score: eduScore, cvEdu } = scoreEducation(cleanCV, jd)

  // 5. Evaluate qualifying questions
  let autoReject = false
  let passedQuestionsPoints = 0

  const qualifyingResults = (qualifyingQuestions || []).map(q => {
    const qRaw = q.question || ''
    const qText = qRaw.toLowerCase()
    let answer = 'Cannot determine'
    let confidence = 'low'
    let notes = 'Evaluated from resume evidence.'

    const isExpQuestion = /\b(?:years?|yrs?|experience)\b/i.test(qText) && /(\d+)\s*(?:\+|[-–—]|to)?\s*(\d+)?\s*(?:years?|yrs?)/i.test(qText)
    const isEduQuestion = /\b(?:degree|diploma|education|certification|graduate|bachelor|master|mba|b\.?tech)\b/i.test(qText)

    if (isExpQuestion) {
      const numMatch = qText.match(/(\d+(?:\.\d+)?)\s*(?:\+|[-–—]|to)?\s*(\d+(?:\.\d+)?)?\s*(?:years?|yrs?)/i)
      const qMinYears = parseFloat(numMatch[1])
      const hasRelevantDomain = Math.max(skillsScore, roleRelevance) >= 30

      if (!hasRelevantDomain) {
        answer = 'No'
        confidence = 'high'
        notes = `Resume lacks relevant domain alignment (${skillsScore}% skills match), even with ${candExp} yrs general experience.`
        if (q.dealbreaker) autoReject = true
      } else if (candExp >= qMinYears) {
        answer = 'Yes'
        confidence = 'high'
        notes = `Candidate has ~${candExp} years of relevant experience (meets ${qMinYears}+ yrs requirement).`
        passedQuestionsPoints += 1
      } else if (candExp >= Math.max(0.5, qMinYears - 1)) {
        answer = 'Partial'
        confidence = 'medium'
        notes = `Candidate has ~${candExp} years of experience (close to ${qMinYears} yrs required).`
        passedQuestionsPoints += 0.5
      } else {
        answer = 'No'
        confidence = 'high'
        notes = `Candidate has ~${candExp} years of experience (below ${qMinYears} yrs required).`
        if (q.dealbreaker) autoReject = true
      }
    } else if (isEduQuestion) {
      if (cvEdu.level > 0) {
        answer = 'Yes'
        confidence = 'high'
        notes = `Resume lists ${cvEdu.labels.slice(0, 2).join(', ')}.`
        passedQuestionsPoints += 1
      } else {
        answer = 'Cannot determine'
        confidence = 'low'
        notes = 'No specific degree or certification clearly stated in resume.'
        passedQuestionsPoints += 0.35
      }
    } else {
      // Extract skills explicitly referenced in the question (from parentheses + targetSkills)
      const qSkills = new Set()
      for (const s of targetSkills) {
        if (qText.includes(s.toLowerCase())) qSkills.add(s)
      }
      const parenMatch = qRaw.match(/\(([^)]+)\)/)
      if (parenMatch) {
        parenMatch[1].split(/[,/]/).forEach(item => {
          const clean = item.trim()
          if (clean.length >= 2 && clean.length <= 35) qSkills.add(clean)
        })
      }
      const qSkillList = [...qSkills]

      if (qSkillList.length > 0) {
        let qSkillPts = 0
        const found = []
        const missing = []
        for (const s of qSkillList) {
          const sc = scoreSkillAgainstCV(s, cleanCV)
          qSkillPts += sc
          if (sc >= 0.5) found.push(s)
          else missing.push(s)
        }
        const ratio = qSkillPts / qSkillList.length
        if (ratio >= 0.75) {
          answer = 'Yes'
          confidence = 'high'
          notes = `Resume demonstrates: ${found.join(', ')}.`
          passedQuestionsPoints += 1
        } else if (ratio >= 0.35) {
          answer = 'Partial'
          confidence = 'medium'
          notes = `Matches ${found.join(', ')}; missing: ${missing.join(', ')}.`
          passedQuestionsPoints += 0.5
        } else {
          answer = 'No'
          confidence = 'high'
          notes = `No evidence found for required skills: ${qSkillList.join(', ')}.`
          if (q.dealbreaker) autoReject = true
        }
      } else {
        // Check question's own meaningful keywords against CV
        const qKeywords = extractMeaningfulKeywords(qRaw)
        const matchedQKw = qKeywords.filter(k => {
          const variants = SYNONYM_LOOKUP.get(k) || new Set([k])
          return [...variants].some(v => matchTermInText(v, cleanCV))
        })
        const kwRatio = qKeywords.length > 0 ? matchedQKw.length / qKeywords.length : (skillsScore / 100)
        const blended = kwRatio * 0.6 + (Math.max(skillsScore, roleRelevance) / 100) * 0.4

        if (blended >= 0.55) {
          answer = 'Yes'
          confidence = 'medium'
          notes = matchedQKw.length > 0
            ? `Resume aligns with key terms (${matchedQKw.slice(0, 4).join(', ')}).`
            : 'Candidate background aligns with this requirement.'
          passedQuestionsPoints += 1
        } else if (blended >= 0.3) {
          answer = 'Partial'
          confidence = 'low'
          notes = 'Partial alignment found in resume.'
          passedQuestionsPoints += 0.5
        } else {
          answer = 'No'
          confidence = 'medium'
          notes = 'Insufficient evidence in resume for this requirement.'
          if (q.dealbreaker) autoReject = true
        }
      }
    }

    return {
      question: q.question,
      dealbreaker: !!q.dealbreaker,
      inferredAnswer: answer,
      confidence,
      notes,
    }
  })

  // 6. Final calibrated weighted score
  const questionsScore = qualifyingQuestions.length > 0
    ? Math.round((passedQuestionsPoints / qualifyingQuestions.length) * 100)
    : skillsScore

  let score = qualifyingQuestions.length > 0
    ? Math.round((skillsScore * 0.35) + (questionsScore * 0.30) + (expScore * 0.20) + (roleRelevance * 0.10) + (eduScore * 0.05))
    : Math.round((skillsScore * 0.45) + (expScore * 0.30) + (roleRelevance * 0.15) + (eduScore * 0.10))

  // Relevance guardrail: clearly wrong domain cannot sneak into "maybe"
  if (skillsScore < 20 && roleRelevance < 25) {
    score = Math.min(score, 32)
  }

  if (autoReject) {
    score = Math.min(score, 35)
  }

  score = Math.max(0, Math.min(100, score))

  let recommendation = 'maybe'
  if (autoReject || score < 45) recommendation = 'reject'
  else if (score >= 75) recommendation = 'shortlist'

  // 7. Specific strengths, gaps, and summary
  const strengths = []
  if (matchedSkills.length > 0) {
    strengths.push(`Strong match on required skills: ${matchedSkills.slice(0, 5).join(', ')}.`)
  }
  if (partialSkills.length > 0) {
    strengths.push(`Partial alignment with: ${partialSkills.slice(0, 3).join(', ')}.`)
  }
  if (candExp > 0 && expScore >= 60) {
    strengths.push(`~${candExp} years of relevant work experience${reqExp.min > 0 ? ` (requirement: ${reqExp.min}${reqExp.max ? `–${reqExp.max}` : '+'} yrs)` : ''}.`)
  }
  if (cvEdu.labels.length > 0 && eduScore >= 80) {
    strengths.push(`Relevant education: ${cvEdu.labels.slice(0, 2).join(', ')}.`)
  }
  if (strengths.length === 0) {
    strengths.push('Resume parsed, but limited direct alignment with this role.')
  }

  const gaps = []
  if (missingSkills.length > 0) {
    gaps.push(`Missing required skills: ${missingSkills.slice(0, 4).join(', ')}.`)
  }
  if (reqExp.min > 0 && candExp < reqExp.min) {
    gaps.push(`Work experience (~${candExp} yrs) is below the ${reqExp.min}${reqExp.max ? `–${reqExp.max}` : '+'} yrs requirement.`)
  }
  if (skillsScore < 20 && roleRelevance < 25) {
    gaps.push('Resume background appears to be from an unrelated domain/role.')
  }
  if (autoReject) {
    gaps.push('Did not meet a dealbreaker screening requirement.')
  }

  const summary = `${candidateName || 'Candidate'} scored ${score}% (${recommendation}) — matched ${matchedSkills.length}/${targetSkills.length} required skills${candExp > 0 ? ` with ~${candExp} yrs work experience` : ''}${roleRelevance < 30 ? ', but domain alignment is low' : ''}.`

  return {
    score,
    recommendation,
    strengths,
    gaps,
    summary,
    experienceMatch: Math.max(0, Math.min(100, expScore)),
    skillsMatch: Math.max(0, Math.min(100, skillsScore)),
    educationMatch: Math.max(0, Math.min(100, eduScore)),
    qualifyingResults,
  }
}

/**
 * Parses and calibrates Claude LLM screening output so:
 * - Numeric 0 is preserved (never replaced by 50 via `|| 50`)
 * - Dealbreaker failures enforce score <= 35 and recommendation = 'reject'
 * - Overall score stays consistent with sub-scores & recommendation thresholds
 */
export function normalizeLLMScreeningResult(parsed, fallbackResult, hasQQ) {
  const clampInt = (val, fallback) => {
    const n = Number(val)
    return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : fallback
  }

  const parsedQQ = hasQQ && Array.isArray(parsed.qualifyingResults)
    ? parsed.qualifyingResults.map(r => ({
        question:       r.question       || '',
        dealbreaker:    !!r.dealbreaker,
        inferredAnswer: r.inferredAnswer || 'Cannot determine',
        confidence:     ['high', 'medium', 'low'].includes(r.confidence) ? r.confidence : 'low',
        notes:          r.notes          || '',
      }))
    : fallbackResult.qualifyingResults

  const experienceMatch = clampInt(parsed.experienceMatch, fallbackResult.experienceMatch)
  const skillsMatch     = clampInt(parsed.skillsMatch, fallbackResult.skillsMatch)
  const educationMatch  = clampInt(parsed.educationMatch, fallbackResult.educationMatch)

  const dealbreakerFailed = parsedQQ.some(
    q => q.dealbreaker && /^no$/i.test(String(q.inferredAnswer || '').trim()) && q.confidence === 'high'
  )

  let score = clampInt(parsed.score, fallbackResult.score)

  // Keep LLM score grounded with its own sub-scores (prevent wild contradictions like 90 overall with 20 skills & 20 exp)
  const subWeighted = Math.round(skillsMatch * 0.50 + experienceMatch * 0.35 + educationMatch * 0.15)
  if (Math.abs(score - subWeighted) > 25) {
    score = Math.round(score * 0.5 + subWeighted * 0.5)
  }

  if (dealbreakerFailed) {
    score = Math.min(score, 35)
  }

  let recommendation = 'maybe'
  if (dealbreakerFailed || score < 45) recommendation = 'reject'
  else if (score >= 75) recommendation = 'shortlist'

  return {
    score,
    recommendation,
    strengths: Array.isArray(parsed.strengths) && parsed.strengths.length > 0 ? parsed.strengths : fallbackResult.strengths,
    gaps: Array.isArray(parsed.gaps) ? parsed.gaps : fallbackResult.gaps,
    summary: parsed.summary || fallbackResult.summary,
    experienceMatch,
    skillsMatch,
    educationMatch,
    qualifyingResults: parsedQQ,
  }
}
