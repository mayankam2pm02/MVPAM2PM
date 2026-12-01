import test from 'node:test'
import assert from 'node:assert/strict'
import { extractCandidateEmail, buildEmailDraft, getCleanCandidateEmail, isLikelyEmail } from './emailUtils.js'

test('extractCandidateEmail prefers a real address over placeholder text', () => {
  const text = `Name: John Doe\nEmail: john.doe@example.org\nPhone: 9876543210`
  assert.equal(extractCandidateEmail(text, 'cv.import.1@noemail.local'), 'john.doe@example.org')
})

test('extractCandidateEmail handles spaced email patterns from OCR-style text', () => {
  const text = `Contact \n john . doe @ domain . com \n Skills: React`
  assert.equal(extractCandidateEmail(text, null), 'john.doe@domain.com')
})

test('extractCandidateEmail handles mailto links in extracted PDF text', () => {
  const text = `Abhishek Singh\nSales Executive\nEmail: mailto:abhisheksingh.se@gmail.com\nPhone: 9899020043`
  assert.equal(extractCandidateEmail(text, null), 'abhisheksingh.se@gmail.com')
})

test('getCleanCandidateEmail recovers email from cv_text if stored email is placeholder', () => {
  const cand = {
    email: 'cv.import.1781252604946.1@noemail.local',
    cv_text: 'Resume of Abhishek Singh\nContact: abhishek.s@gmail.com\nPhone: 9899020043'
  }
  assert.equal(getCleanCandidateEmail(cand), 'abhishek.s@gmail.com')
})

test('getCleanCandidateEmail returns empty string if placeholder and no email found in cv_text', () => {
  const cand = {
    email: 'cv.import.1781252604946.1@noemail.local',
    cv_text: 'Resume without email'
  }
  assert.equal(getCleanCandidateEmail(cand), '')
})

test('getCleanCandidateEmail keeps existing real email', () => {
  const cand = {
    email: 'real.user@company.com',
    cv_text: 'Other text'
  }
  assert.equal(getCleanCandidateEmail(cand), 'real.user@company.com')
})

test('buildEmailDraft creates a hiring-specific subject and body', () => {
  const draft = buildEmailDraft({ type: 'hiring', recipientEmail: 'john.doe@company.com', name: 'John Doe', jobTitle: 'Frontend Engineer' })
  assert.match(draft.subject, /Frontend Engineer/i)
  assert.match(draft.body, /consent/i)
  assert.match(draft.body, /job/i)
})

import { sanitizeManualEmail, makePlaceholderEmail, formatNameFromEmail, resolveSenderName, setCurrentEmailSender } from './emailUtils.js'

test('formatNameFromEmail derives a readable name from an email address', () => {
  assert.equal(formatNameFromEmail('priya.sharma@acme.com'), 'Priya Sharma')
  assert.equal(formatNameFromEmail('rahul_verma23@gmail.com'), 'Rahul Verma')
  assert.equal(formatNameFromEmail('hr@am2pmsupport.com'), 'HR')
  assert.equal(formatNameFromEmail('mayank@am2pmsupport.com'), 'Mayank')
})

test('resolveSenderName prefers sender name, cleans role badges, derives from email, and never returns Mr. Manager', () => {
  setCurrentEmailSender(null)
  assert.equal(resolveSenderName({ senderName: 'Priya Sharma', senderEmail: 'priya@acme.com' }), 'Priya Sharma')
  assert.equal(resolveSenderName({ senderName: 'Mayank (Super Admin)', senderEmail: 'mayank@am2pmsupport.com' }), 'Mayank')
  assert.equal(resolveSenderName({ senderName: 'sujay.dey', senderEmail: 'sujay.dey@am2pmsupport.com' }), 'Sujay Dey')
  assert.equal(resolveSenderName({ senderName: 'Mr. Manager', senderEmail: 'priya.sharma@acme.com' }), 'Priya Sharma')
  assert.equal(resolveSenderName({ senderName: '', senderEmail: 'anita_desai@acme.com' }), 'Anita Desai')

  setCurrentEmailSender({ name: 'Rahul Verma', email: 'rahul@acme.com', companyName: 'Acme Corp' })
  assert.equal(resolveSenderName(), 'Rahul Verma')
  setCurrentEmailSender(null)
})

test('buildEmailDraft signs off with sender name instead of Mr. Manager Team', () => {
  setCurrentEmailSender(null)
  const draftWithSender = buildEmailDraft({
    type: 'hiring',
    recipientEmail: 'cand@example.org',
    name: 'Arjun',
    jobTitle: 'Sales Executive',
    senderName: 'Priya Sharma',
    senderEmail: 'priya@acme.com',
  })
  assert.match(draftWithSender.body, /Best regards,\nPriya Sharma$/)
  assert.doesNotMatch(draftWithSender.body, /Mr\. Manager/i)

  const draftFromEmailOnly = buildEmailDraft({
    type: 'interview',
    recipientEmail: 'cand@example.org',
    name: 'Arjun',
    jobTitle: 'Sales Executive',
    senderEmail: 'sujay.dey@am2pmsupport.com',
  })
  assert.match(draftFromEmailOnly.body, /Best regards,\nSujay Dey$/)
})

test('extractCandidateEmail strips a phone number glued in front of the address', () => {
  assert.equal(extractCandidateEmail('Phone: 9876543210john.doe@gmail.com'), 'john.doe@gmail.com')
})

test('extractCandidateEmail strips a word glued after the TLD (PDF text)', () => {
  assert.equal(extractCandidateEmail('john.doe@gmail.comLinkedIn: linkedin.com/in/x'), 'john.doe@gmail.com')
  assert.equal(extractCandidateEmail('jane@yahoo.comSkills'), 'jane@yahoo.com')
})

test('extractCandidateEmail keeps legitimate long TLDs', () => {
  assert.equal(extractCandidateEmail('Email: hr@acme.company'), 'hr@acme.company')
})

test('sanitizeManualEmail accepts typed emails and rejects garbage', () => {
  assert.equal(sanitizeManualEmail('  John.Doe@Gmail.com '), 'john.doe@gmail.com')
  assert.equal(sanitizeManualEmail('mailto:a@b.co.in'), 'a@b.co.in')
  assert.equal(sanitizeManualEmail('not-an-email'), '')
  assert.equal(sanitizeManualEmail('a@b'), '')
})

test('makePlaceholderEmail is unique and never treated as a real email', async () => {
  const a = makePlaceholderEmail(0), b = makePlaceholderEmail(0)
  assert.notEqual(a, b)
  assert.equal(extractCandidateEmail('', a), '')
})
