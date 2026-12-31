# Private deployment on Cloudflare

Status: prepared and tested in Cloudflare's local runtime on 2026-12-31. **Nothing is deployed.** No Cloudflare account, address or Google setting was touched.

The app is a set of static files, so it runs on Workers static assets with no server code, database or secret. Cloudflare's documentation says static asset requests are free. Check the current terms before you rely on that.

## What the files do

- `wrangler.jsonc` publishes `dist/` and creates **no public address**.
- The build writes `dist/_headers` from `src/services/hostingHeaders.ts`. Cloudflare applies it and does not publish it.

## Before you deploy

- Pass the [real-Gmail test](../quality/PHASE_4E_ACCEPTANCE.md) locally.
- Merge what you want to deploy and work from a clean `main`.
- Leave `VITE_GMAIL_SEND` unset.

## Test locally

Needs no account:

```bash
npm run build
```

```bash
npx playwright test --config playwright.cloudflare.config.ts
```

## Deploy

1. **Google.** Create a separate OAuth web client for this site. Put its public client ID in `.env.production.local`, which Git ignores:

   ```
   VITE_GOOGLE_CLIENT_ID=your-production-client-id
   ```

2. **Cloudflare sign-in.** This opens your browser:

   ```bash
   npx wrangler@4.177.0 login
   ```

3. **Upload with no address.**

   ```bash
   npm ci && npm run build && npx wrangler@4.177.0 deploy
   ```

4. **Add the login.** In the Cloudflare dashboard, open the Worker's Access settings. Protect **all traffic** and allow only your email address. Cloudflare may first ask you to set up Zero Trust. If you cannot protect the Worker, stop here.

5. **Turn on the address.** Set `workers_dev` to `true` in `wrangler.jsonc` and run the deploy command from step 3 again.

6. **Check the lock before anything else.** Open the address in a private window. Expect Cloudflare's login, not the app. If the app appears, set `workers_dev` to `false`, deploy again and stop.

7. **Google again.** Add the exact address, such as `https://inbox-intelligence.<your-subdomain>.workers.dev`, to the new client's authorized JavaScript origins. No path and no trailing slash.

8. **Try it.** Open the demo, connect Gmail, open a message, disconnect and delete saved data. Then repeat the import test at 100 messages.

Leave Cloudflare Web Analytics and other script-adding features off. The security policy blocks them.

## Go back

```bash
npx wrangler@4.177.0 rollback
```

To take the site offline, set `workers_dev` to `false` and deploy. A rollback does not change mail saved in your browser. If an older version cannot read it, the app locks it and offers deletion, and you can import again.

## Limits

- The local runtime does not test Cloudflare Access, HTTPS certificates or Google's real sign-in window.
- Access keeps strangers out of the page. It does not protect mail saved in your browser from someone using your computer.
- The build is not private by itself. It contains the public client ID and no mail or secrets.
- Inviting other people needs Google's review requirements to be checked first (decision D11).

## Sources

[Static assets](https://developers.cloudflare.com/workers/static-assets/), [headers](https://developers.cloudflare.com/workers/static-assets/headers/), [Access for Workers](https://developers.cloudflare.com/workers/configuration/cloudflare-access/), [pricing](https://developers.cloudflare.com/workers/platform/pricing/), [Google client setup](https://developers.google.com/identity/oauth2/web/guides/get-google-api-clientid).
