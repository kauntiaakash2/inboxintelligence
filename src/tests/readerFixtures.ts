import { Buffer } from 'node:buffer'
export const encoded = (text: string) =>
  Buffer.from(text, 'utf8').toString('base64url')
export const plain = (
  text = 'Synthetic readable content\n\nSecond paragraph.',
) => ({
  mimeType: 'text/plain',
  headers: [{ name: 'Content-Type', value: 'text/plain; charset=UTF-8' }],
  body: { data: encoded(text) },
})
export const fullMessage = (id = 'message1', payload: unknown = plain()) => ({
  id,
  payload,
})
