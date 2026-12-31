import type { EmailMessage } from './models'
// A runtime boundary makes malformed adapter data fail before it reaches the UI.
export function validateMessages(input: unknown): EmailMessage[] {
  if (!Array.isArray(input)) throw new Error('Expected a message collection')
  const ids = new Set<string>()
  for (const item of input) {
    if (
      typeof item !== 'object' ||
      item === null ||
      typeof item.id !== 'string' ||
      !item.id ||
      ids.has(item.id) ||
      typeof item.subject !== 'string' ||
      typeof item.snippet !== 'string' ||
      typeof item.receivedAt !== 'string' ||
      !Number.isFinite(Date.parse(item.receivedAt)) ||
      typeof item.unread !== 'boolean' ||
      !Array.isArray(item.labels) ||
      !item.labels.every((label: unknown) => typeof label === 'string') ||
      typeof item.sender !== 'object' ||
      item.sender === null ||
      typeof item.sender.id !== 'string' ||
      typeof item.sender.name !== 'string' ||
      typeof item.sender.address !== 'string' ||
      (item.sender.address !== '' &&
        !/^[^@\s]+@[^@\s]+$/.test(item.sender.address)) ||
      [item.body, item.to, item.cc].some(
        (text) => text !== undefined && typeof text !== 'string',
      )
    )
      throw new Error('Invalid or duplicate message data')
    ids.add(item.id)
  }
  return input as EmailMessage[]
}
