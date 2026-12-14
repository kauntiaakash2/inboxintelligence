import { encoded } from './readerFixtures'
/** Entirely synthetic, Coursera-like layout; no owner mail, identity or tracking token. */
export const marketingUrl = `https://click.example.test/course?utm_campaign=synthetic&token=${'x'.repeat(240)}`
export const marketingPlain = `.offer { color: #333; font-size: 16px; }
.email-table { display: block; padding: 24px; }
${'\u200c\u00a0\u034f\u200b'.repeat(96)}
Build your next skill
Explore courses ${marketingUrl}
Explore courses ${marketingUrl}
Learning plan ₹1,499 — offer ends 30 November.
Terms apply. Unsubscribe.`
export const marketingHtml = `<!doctype html><html><head><title>Hidden subject</title><style>.offer{color:#333;font-size:16px}.email-table{padding:24px}</style></head><body>
<div style="display:none!important">Hidden inbox preview ${'&#8204;&nbsp;&#847;'.repeat(96)}</div>
<div style="opacity:0;max-height:0;overflow:hidden">Hidden preheader</div>
<table role="presentation"><tr><td>&nbsp;&zwnj;&nbsp;</td><td><table role="presentation"><tr><td>
<h1>Build your next skill</h1><p>नमस्ते! Choose a learning plan.</p>
<table><tr><th>Plan</th><th>Price</th></tr><tr><td>Learning plan</td><td>₹1,499</td></tr></table>
<p>Offer ends <strong>30 November</strong>.</p><ul><li>Learn at your pace</li><li>Keep access to your notes</li></ul>
<p><a href="${marketingUrl}">Explore courses</a> <a href="${marketingUrl}">Explore courses</a></p>
<p><a href="javascript:alert(1)">Suspicious offer</a></p>
</td></tr></table></td><td>&nbsp;</td></tr></table>
<footer><p>Terms apply. Prices include applicable taxes.</p><p><a href="https://preferences.example.test/unsubscribe?token=synthetic">Unsubscribe</a></p></footer>
<img width="1" height="1" alt="Tracking pixel" src="https://pixel.example.test/open"><script>globalThis.marketingAttack=true</script>
</body></html>`
export const marketingMime = () => ({
  mimeType: 'multipart/alternative',
  parts: [
    { mimeType: 'text/plain', body: { data: encoded(marketingPlain) } },
    { mimeType: 'text/html', body: { data: encoded(marketingHtml) } },
  ],
})
