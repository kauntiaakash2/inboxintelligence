import { expect, test, type Page, type Route } from '@playwright/test'
import { click, connect } from './fixtures/importMailbox'

const read = 'https://www.googleapis.com/auth/gmail.readonly'
const both = `${read} https://www.googleapis.com/auth/gmail.send`
const dialog = (page: Page) => page.locator('dialog.compose')

/** Fake Google and Gmail. Every other request is refused and recorded. */
async function mailbox(page: Page) {
  const state = {
    scopes: [] as string[],
    sent: [] as { token: string; mime: string; threadId?: string }[],
    unexpected: [] as string[],
    reply: (route: Route) => route.fulfill({ json: { id: 'sent1' } }),
  }
  await page.addInitScript(() => {
    Object.assign(window, { sendGrant: 'full', sendAccount: 'send-a' })
  })
  await page.exposeFunction('asked', (scope: string) => {
    state.scopes.push(scope)
  })
  await page.route('https://**/*', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.href === 'https://accounts.google.com/gsi/client')
      return route.fulfill({
        contentType: 'application/javascript',
        body: `window.google={accounts:{oauth2:{
          initTokenClient(config){return{requestAccessToken(){
            window.asked(config.scope)
            const sending=config.scope.includes('gmail.send')
            if(sending&&window.sendGrant==='denied')return config.callback({error:'access_denied'})
            config.callback({access_token:sending?window.sendAccount:'read-a',token_type:'Bearer',expires_in:3600,
              scope:sending&&window.sendGrant==='partial'?${JSON.stringify(read)}:config.scope})
          }}},
          hasGrantedAllScopes(response,...scopes){return scopes.every(s=>response.scope.split(' ').includes(s))},
          revoke(token,done){done({successful:true})}}}}`,
      })
    const token = (request.headers().authorization ?? '').replace('Bearer ', '')
    const path = url.pathname.replace('/gmail/v1/users/me/', '')
    if (url.origin !== 'https://gmail.googleapis.com') {
      state.unexpected.push(url.href)
      return route.abort()
    }
    if (request.method() === 'POST' && path === 'messages/send') {
      const body = request.postDataJSON() as { raw: string; threadId?: string }
      state.sent.push({
        token,
        mime: Buffer.from(body.raw, 'base64url').toString(),
        threadId: body.threadId,
      })
      return state.reply(route)
    }
    if (request.method() !== 'GET') {
      state.unexpected.push(request.method() + ' ' + path)
      return route.abort()
    }
    if (path === 'profile')
      return route.fulfill({
        json: {
          emailAddress:
            token === 'send-b' ? 'other@example.test' : 'me@example.test',
        },
      })
    if (path === 'messages')
      return route.fulfill({ json: { messages: [{ id: 'm1' }] } })
    const headers = [
      { name: 'From', value: 'Ann <ann@example.test>' },
      { name: 'Subject', value: 'Plan' },
      { name: 'To', value: 'me@example.test, bob@example.test' },
      { name: 'Message-ID', value: '<orig@example.test>' },
      { name: 'Reply-To', value: 'elsewhere@example.test' },
    ]
    return route.fulfill({
      json:
        url.searchParams.get('format') === 'full'
          ? {
              id: 'm1',
              threadId: 'thread1',
              payload: {
                mimeType: 'text/plain',
                headers,
                body: { data: Buffer.from('Original').toString('base64url') },
              },
            }
          : {
              id: 'm1',
              internalDate: '1793520000000',
              labelIds: ['INBOX'],
              payload: { headers: headers.slice(0, 2) },
            },
    })
  })
  await page.goto('/app/settings')
  await connect(page)
  await page
    .getByRole('button', { name: 'Inbox explorer', exact: true })
    .first()
    .click()
  await expect(page.locator('.mail-row')).toHaveCount(1)
  return state
}
async function write(page: Page) {
  await click(page, 'Compose')
  await dialog(page).getByLabel('To', { exact: true }).fill('a@example.test')
  await dialog(page).getByLabel('Subject').fill('Hello')
  await dialog(page).getByLabel('Message').fill('Hi')
  await click(page, 'Review')
}

test('sends one reviewed message after a separate permission', async ({
  page,
}) => {
  const state = await mailbox(page)
  await write(page)
  // Reading alone never asked for sending.
  expect(state.scopes).toEqual([read])
  await expect(
    dialog(page).getByRole('button', { name: 'Send', exact: true }),
  ).toHaveCount(0)
  await click(page, 'Allow sending')
  await expect(dialog(page)).toContainText('me@example.test')
  await dialog(page)
    .getByRole('button', { name: 'Send', exact: true })
    .dblclick()
  await expect(dialog(page)).toContainText('Sent. Gmail accepted')
  expect(state.scopes).toEqual([read, both])
  expect(state.sent).toHaveLength(1)
  expect(state.sent[0]!.token).toBe('send-a')
  expect(state.sent[0]!.mime).toContain('To: a@example.test\r\n')
  expect(state.unexpected).toEqual([])
})

test('a reply shows a redirected Reply-To and stays in its thread', async ({
  page,
}) => {
  const state = await mailbox(page)
  await page.locator('.mail-row').click()
  await click(page, 'Reply all')
  await expect(dialog(page)).toContainText(
    'replies to go to elsewhere@example.test',
  )
  await expect(dialog(page).getByLabel('Cc', { exact: true })).toHaveValue(
    'bob@example.test',
  )
  await click(page, 'Review')
  await expect(dialog(page)).toContainText(
    'replies to go to elsewhere@example.test',
  )
  await click(page, 'Allow sending')
  await click(page, 'Send')
  await expect(dialog(page)).toContainText('Sent. Gmail accepted')
  expect(state.sent[0]!.threadId).toBe('thread1')
  expect(state.sent[0]!.mime).toContain('In-Reply-To: <orig@example.test>')
})

for (const [grant, account, text] of [
  ['denied', 'send-a', 'was not granted'],
  ['partial', 'send-a', 'was not granted'],
  ['full', 'send-b', 'different Google account'],
])
  test(`no message leaves with grant ${grant} for ${account}`, async ({
    page,
  }) => {
    const state = await mailbox(page)
    await write(page)
    await page.evaluate(
      ([sendGrant, sendAccount]) =>
        Object.assign(window, { sendGrant, sendAccount }),
      [grant, account],
    )
    await click(page, 'Allow sending')
    await expect(dialog(page)).toContainText(text!)
    await expect(
      dialog(page).getByRole('button', { name: 'Send', exact: true }),
    ).toHaveCount(0)
    expect(state.sent).toEqual([])
    // Reading still works, and a second try can succeed.
    await page.evaluate(() =>
      Object.assign(window, { sendGrant: 'full', sendAccount: 'send-a' }),
    )
    await expect(async () => {
      await click(page, 'Allow sending')
      await expect(
        dialog(page).getByRole('button', { name: 'Send', exact: true }),
      ).toBeVisible({ timeout: 500 })
    }).toPass({ timeout: 5000 })
  })

test('a lost answer is never retried without confirmation', async ({
  page,
}) => {
  const state = await mailbox(page)
  state.reply = (route) => route.abort()
  await write(page)
  await click(page, 'Allow sending')
  await click(page, 'Send')
  await expect(dialog(page)).toContainText('may have been sent')
  expect(state.sent).toHaveLength(1)
  // Editing does not make the doubt disappear.
  await click(page, 'Edit draft')
  await click(page, 'Review')
  await expect(dialog(page)).toContainText('earlier version may have been sent')
  expect(state.sent).toHaveLength(1)
})

test('an ended session clears the draft and reports a send in progress', async ({
  page,
}) => {
  await page.clock.install()
  const state = await mailbox(page)
  let finish = () => {}
  const held = new Promise<void>((resolve) => (finish = resolve))
  state.reply = async (route) => {
    await held
    await route.abort().catch(() => {})
  }
  await write(page)
  await click(page, 'Allow sending')
  await click(page, 'Send')
  await expect.poll(() => state.sent.length).toBe(1)
  await page.clock.fastForward(3600000)
  await expect(dialog(page)).toHaveCount(0)
  await expect(page.getByText('session ended while a message')).toBeVisible()
  finish()
})
