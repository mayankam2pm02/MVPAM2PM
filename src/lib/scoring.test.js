import test from 'node:test'
import assert from 'node:assert/strict'
import {
  matchTermInText,
  scoreSkillAgainstCV,
  extractCandidateExperienceYears,
  parseRequiredExperience,
  extractEducationProfile,
  scoreResumeDeterministic,
  normalizeLLMScreeningResult,
} from './scoring.js'

test('matchTermInText prevents short-token false positives (Java vs JavaScript, SQL vs NoSQL, Git vs digital)', () => {
  assert.equal(matchTermInText('java', 'Senior JavaScript and TypeScript developer'), false)
  assert.equal(matchTermInText('java', 'Backend engineer skilled in Java, Spring Boot'), true)
  assert.equal(matchTermInText('sql', 'Experience with NoSQL databases like MongoDB'), false)
  assert.equal(matchTermInText('sql', 'Proficient in SQL queries and PostgreSQL'), true)
  assert.equal(matchTermInText('git', 'Digital marketing specialist'), false)
  assert.equal(matchTermInText('git', 'Version control with Git and GitHub'), true)
})

test('scoreSkillAgainstCV handles composite preset skills and real-world synonyms', () => {
  assert.equal(scoreSkillAgainstCV('CRM (Salesforce / HubSpot)', 'Managed pipeline in HubSpot and closed enterprise deals'), 1)
  assert.equal(scoreSkillAgainstCV('PPC / Google Ads', 'Ran Google Ads campaigns with 4x ROAS'), 1)
  assert.equal(scoreSkillAgainstCV('Node.js', 'Built RESTful APIs using NodeJS and Express'), 1)
  assert.equal(scoreSkillAgainstCV('React', 'Frontend engineering with ReactJS and Tailwind'), 1)
  assert.equal(scoreSkillAgainstCV('Tally Prime / ERP', 'Daily bookkeeping and GST filing in Tally'), 1)
})

test('extractCandidateExperienceYears ignores Education dates, supports en-dashes & months, and merges overlaps', () => {
  const cv = `
    Arjun Kapoor — Software Engineer
    EXPERIENCE
    Senior Software Engineer — TechStart Pvt Ltd (Jan 2022 – Dec 2024)
    Software Engineer — WebLabs (Jan 2020 - Dec 2021)

    EDUCATION
    B.Tech Computer Science — IIT Delhi (2016–2020)
  `
  const yrs = extractCandidateExperienceYears(cv)
  assert.ok(yrs >= 4.5 && yrs <= 5.5, `Expected ~5 yrs (excluding 2016-2020 B.Tech), got ${yrs}`)

  // Overlapping concurrent roles should not double count
  const overlapCv = `
    EXPERIENCE
    Lead Dev — Acme (Jan 2021 - Dec 2023)
    Part-time Advisor — Beta (Jan 2022 - Dec 2023)
  `
  const overlapYrs = extractCandidateExperienceYears(overlapCv)
  assert.ok(overlapYrs >= 2.8 && overlapYrs <= 3.2, `Expected ~3 yrs after interval merge, got ${overlapYrs}`)
})

test('parseRequiredExperience extracts minimum bound from ranges like 3-6 years and handles fresher roles', () => {
  const range = parseRequiredExperience('3-6 years', '')
  assert.equal(range.min, 3)
  assert.equal(range.max, 6)
  assert.equal(range.isFresher, false)

  const jdRange = parseRequiredExperience('', 'We need 2 to 5 yrs of B2B sales experience.')
  assert.equal(jdRange.min, 2)
  assert.equal(jdRange.max, 5)

  const fresher = parseRequiredExperience('0-1 years (Fresher)', '')
  assert.equal(fresher.min, 0)
  assert.equal(fresher.isFresher, true)
})

test('extractEducationProfile does not false-match CA/CS inside common words', () => {
  const noEduCV = 'I can manage sales calls, campaigns, analytics, metrics, logistics, and customer communication.'
  const profile = extractEducationProfile(noEduCV)
  assert.equal(profile.level, 0)
  assert.equal(profile.labels.length, 0)

  const mbaCV = 'MBA Marketing — SP Jain Institute (2017–2019)'
  assert.equal(extractEducationProfile(mbaCV).level, 3)
})

test('scoreResumeDeterministic ranks strong match high, partial match medium, and unrelated domain low', () => {
  const salesJD = `
    Role: Senior Sales Executive
    Department: Sales
    We are looking for a driven Senior Sales Executive with 3-6 years B2B sales experience.
    Requirements:
    - 3-6 years B2B sales experience
    - Strong CRM (Salesforce / HubSpot), lead generation, pipeline management, and negotiation skills
  `
  const salesSkills = ['B2B Sales', 'CRM (Salesforce / HubSpot)', 'Lead Generation', 'Pipeline Management', 'Negotiation']
  const salesQQ = [
    { question: 'Does the candidate have at least 3 years of relevant professional experience as a Senior Sales Executive?', dealbreaker: true },
    { question: 'Does the candidate have hands-on experience with CRM (Salesforce / HubSpot) and B2B Sales?', dealbreaker: true },
  ]

  const strongSalesCV = `
    Sneha Iyer — Senior Sales Executive
    Email: sneha.iyer@outlook.com | Mumbai
    EXPERIENCE
    Senior Sales Executive — CloudSoft India (Jan 2021 – Dec 2025)
    - Closed Rs 2.1 Cr in ARR through B2B sales, outbound lead generation, and contract negotiation
    - Managed enterprise sales pipeline and forecasting in Salesforce CRM
    EDUCATION
    MBA Marketing — SP Jain Institute (2017–2019)
  `

  const juniorSalesCV = `
    Rohan Mehta — Junior Sales Associate
    EXPERIENCE
    Sales Associate — LocalBiz (Jan 2024 – Dec 2024)
    - Assisted with cold calling, lead generation, and updating CRM spreadsheets
    EDUCATION
    BBA — Mumbai University (2020–2023)
  `

  const unrelatedDevCV = `
    Arjun Kapoor — Senior Software Engineer
    EXPERIENCE
    Senior Software Engineer — TechStart (Jan 2020 – Dec 2025)
    - Built React, TypeScript, Node.js, PostgreSQL, and Docker microservices on AWS
    - Led code reviews, CI/CD pipelines, and system architecture
    EDUCATION
    B.Tech Computer Science — IIT Delhi (2016–2020)
  `

  const strong = scoreResumeDeterministic({
    cvText: strongSalesCV,
    jd: salesJD,
    candidateName: 'Sneha Iyer',
    requiredSkills: salesSkills,
    qualifyingQuestions: salesQQ,
    jobTitle: 'Senior Sales Executive',
    jobDepartment: 'Sales',
    jobExperience: '3-6 years',
  })

  const junior = scoreResumeDeterministic({
    cvText: juniorSalesCV,
    jd: salesJD,
    candidateName: 'Rohan Mehta',
    requiredSkills: salesSkills,
    qualifyingQuestions: salesQQ,
    jobTitle: 'Senior Sales Executive',
    jobDepartment: 'Sales',
    jobExperience: '3-6 years',
  })

  const unrelated = scoreResumeDeterministic({
    cvText: unrelatedDevCV,
    jd: salesJD,
    candidateName: 'Arjun Kapoor',
    requiredSkills: salesSkills,
    qualifyingQuestions: salesQQ,
    jobTitle: 'Senior Sales Executive',
    jobDepartment: 'Sales',
    jobExperience: '3-6 years',
  })

  assert.ok(strong.score >= 85, `Expected strong match >= 85, got ${strong.score}`)
  assert.equal(strong.recommendation, 'shortlist')

  assert.ok(junior.score < strong.score, `Expected junior (${junior.score}) < strong (${strong.score})`)
  assert.equal(junior.recommendation, 'reject') // failed 3+ yrs dealbreaker

  assert.ok(unrelated.score <= 35, `Expected unrelated software engineer <= 35 for sales role, got ${unrelated.score}`)
  assert.equal(unrelated.recommendation, 'reject')
  assert.ok(unrelated.experienceMatch <= 35, `Expected unrelated experienceMatch <= 35, got ${unrelated.experienceMatch}`)
})

test('scoreResumeDeterministic returns 0 / reject for empty or unreadable CVs', () => {
  const res = scoreResumeDeterministic({ cvText: '', jd: 'React Developer', candidateName: 'Empty CV' })
  assert.equal(res.score, 0)
  assert.equal(res.recommendation, 'reject')
})

test('normalizeLLMScreeningResult preserves 0 scores and enforces dealbreaker caps', () => {
  const fallback = {
    score: 20, recommendation: 'reject', strengths: [], gaps: ['Missing skills'],
    summary: 'Low match', experienceMatch: 15, skillsMatch: 10, educationMatch: 50, qualifyingResults: []
  }

  const zeroRes = normalizeLLMScreeningResult(
    { score: 0, experienceMatch: 0, skillsMatch: 0, educationMatch: 0, recommendation: 'reject', strengths: [], gaps: ['Unrelated'] },
    fallback,
    false
  )
  assert.equal(zeroRes.score, 0)
  assert.equal(zeroRes.skillsMatch, 0)
  assert.equal(zeroRes.experienceMatch, 0)

  const dealbreakerRes = normalizeLLMScreeningResult(
    {
      score: 78,
      experienceMatch: 40,
      skillsMatch: 80,
      educationMatch: 80,
      recommendation: 'shortlist',
      qualifyingResults: [
        { question: '3+ years experience?', dealbreaker: true, inferredAnswer: 'No', confidence: 'high', notes: 'Only 1 year.' }
      ]
    },
    fallback,
    true
  )
  assert.ok(dealbreakerRes.score <= 35, `Expected dealbreaker cap <= 35, got ${dealbreakerRes.score}`)
  assert.equal(dealbreakerRes.recommendation, 'reject')
})
