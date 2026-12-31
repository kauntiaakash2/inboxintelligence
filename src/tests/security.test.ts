import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { contentSecurityPolicy } from '../services/contentSecurityPolicy'
import {
  hydrateMetadata,
  normalizeGmailMetadata,
} from '../repositories/gmailMetadata'

const overrides = '\u202a\u202b\u202c\u202d\u202e\u2066\u2067\u2068\u2069'
const raw = {
  id: 'm1',
  internalDate: '1700000000000',
  labelIds: ['INBOX'],
  payload: {
    headers: [
      { name: 'From', value: `Bank\u202emoc.live <a@example.test>` },
      { name: 'Subject', value: `Invoice \u202efdp.exe${overrides}` },
    ],
  },
}
describe('spoofed display text', () => {
  it('removes direction overrides from live senders and subjects', () => {
    const message = normalizeGmailMetadata(raw, 'm1')
    expect(message.sender.name).toBe('Bankmoc.live')
    expect(message.subject).toBe('Invoice fdp.exe')
  })
  it('keeps right-to-left languages and marks intact', () => {
    const subject = 'مرحبا \u200fשלום'
    const headers = [{ name: 'Subject', value: subject }]
    expect(
      normalizeGmailMetadata({ ...raw, payload: { headers } }, 'm1').subject,
    ).toBe(subject)
  })
  it('names a subject made only of overrides', () => {
    const headers = [{ name: 'Subject', value: overrides }]
    expect(
      normalizeGmailMetadata({ ...raw, payload: { headers } }, 'm1').subject,
    ).toBe('(No subject)')
  })
  it('cleans rows saved before this protection existed', () => {
    const message = hydrateMetadata({
      id: 'm1',
      senderName: 'Bank\u202emoc',
      senderAddress: 'a@example.test',
      subject: overrides,
      internalMs: 1,
      labels: [],
    })
    expect(message.sender.name).toBe('Bankmoc')
    expect(message.subject).toBe('(No subject)')
  })
})
describe('content security policy', () => {
  const directive = (name: string) =>
    contentSecurityPolicy
      .split('; ')
      .find((part) => part.startsWith(name + ' '))
      ?.split(' ')
      .slice(1)
  it('denies by default and runs no inline or evaluated script', () => {
    expect(directive('default-src')).toEqual(["'none'"])
    expect(directive('script-src')).toEqual([
      "'self'",
      'https://accounts.google.com/gsi/client',
    ])
    for (const name of ['object-src', 'base-uri', 'form-action'])
      expect(directive(name)).toEqual(["'none'"])
  })
  it('sends data only to the app and approved Google endpoints', () => {
    expect(directive('connect-src')).toEqual([
      "'self'",
      'https://gmail.googleapis.com',
      'https://oauth2.googleapis.com',
      'https://accounts.google.com/gsi/',
    ])
  })
  it('contains no secret in the committed example files', () => {
    expect(readFileSync('index.html', 'utf8')).not.toMatch(/AIza|GOCSPX/)
  })
})
