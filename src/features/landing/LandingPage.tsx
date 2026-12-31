import { sendingEnabled } from '../../services/sendingEnabled'
import { useState } from 'react'
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Check,
  Eye,
  Layers3,
  Mail,
  Menu,
  ScanLine,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import { ProductPreview } from './ProductPreview'
import privacyNotice from '../../../docs/security/PRIVACY.md?url'
import './landing.css'
const navigation = [
  { name: 'Features', id: 'features' },
  { name: 'How it works', id: 'how-it-works' },
  { name: 'Privacy', id: 'privacy' },
  { name: 'FAQ', id: 'faq' },
]
const features = [
  {
    icon: Layers3,
    title: 'Categories with context',
    description:
      'Sender patterns, subject keywords and existing labels bring structure to your messages. ',
    status: '',
  },
  {
    icon: Eye,
    title: 'Priority explanations',
    description:
      'Open a message to see which rule matched and how it affected the priority.',
    status: '',
  },
  {
    icon: BarChart3,
    title: 'Sender trends',
    description:
      'Explore category distribution, frequent senders and message trends across the messages you have loaded.',
    status: '',
  },
  {
    icon: SlidersHorizontal,
    title: 'Personalized views',
    description:
      'Declare your goals, review suggested categories and adjust the display. Setup is optional, and every message stays searchable.',
    status: '',
  },
  {
    icon: Mail,
    title: 'Read-only Gmail access',
    description:
      'Connect to see headers from up to 100 recent messages. Spam and Trash are excluded.',
    status: '',
  },
  {
    icon: ScanLine,
    title: 'Adaptive retrieval',
    description:
      'We plan to use recurring patterns to decide when a message needs a closer look.',
    status: 'Planned',
  },
]
const steps = [
  [
    'Start with a sample',
    'Explore the demo first, or explicitly authorize Gmail with read-only permission.',
  ],
  [
    'Start with metadata',
    'Scan senders, subjects and dates. The reader loads the message body when you open it.',
  ],
  [
    'Find important mail',
    'Filter by category or priority. Select a message to see why it was flagged.',
  ],
  [
    'Choose your priorities',
    'Optionally choose goals and categories to emphasize, without changing what gets indexed.',
  ],
  [
    'Review recurring senders',
    'Check Insights to see which senders account for the most messages in your sample.',
  ],
]
const faqs = [
  [
    'What permission does Gmail need?',
    (sendingEnabled
      ? 'Reading needs gmail.readonly, granted through Google after an explicit action in the app. Sending a message you wrote asks separately for gmail.send. '
      : 'Only gmail.readonly, granted through Google after an explicit action in the app. There is no send operation. ') +
      'There is no archive, delete or relabel operation. Read-only scope can authorize broader reads than this app uses. Inbox sync requests metadata. The app requests message content when you open a message.',
  ],
  [
    'Where does my data go?',
    'Authorized requests go directly from your browser to Google. Access tokens, message bodies and diagnostics stay in page memory. Your browser saves display and setup preferences. Local mailbox storage is off unless you turn it on in Settings. It then saves sender, subject, date and label details for messages you import. Disconnect clears live mail, locks any local storage and asks Google to revoke access.',
  ],
  [
    'Which accounts are supported?',
    'The initial integration targets one Gmail account at a time. Google consent, test-user eligibility and the owner-managed OAuth configuration determine access. Other email providers, multi-account workspaces and SaaS sign-in are not implemented.',
  ],
  [
    'Is Inbox Intelligence free?',
    'This is a development prototype. No paid plan, payment flow or commercial pricing has been launched. You can explore the synthetic demo without connecting an account.',
  ],
  [
    'Does this organize my entire mailbox automatically?',
    'No. Live mode loads up to the newest 100 selected messages, excluding Spam and Trash, and displays partial coverage and failures. Classification uses deterministic rules and can be wrong. Historical sync, a cached inbox, user corrections and adaptive processing remain planned.',
  ],
  [
    'Do I need to complete personalized setup?',
    'No. You may skip every question, turn off all suggested categories, revisit setup or clear preferences in Settings. Choices affect presentation, not Gmail labels, permissions or message discovery.',
  ],
]
export function LandingPage() {
  const [menuOpen, setMenuOpen] = useState(false)
  return (
    <div className="landing-page">
      <a className="skip-link" href="#public-content">
        Skip to content
      </a>
      <header className="landing-header">
        <a
          className="landing-wordmark"
          href="/"
          aria-label="Inbox Intelligence home"
        >
          <span className="brand-mark">
            <Mail size={21} />
          </span>
          inbox<span>intelligence</span>
        </a>
        <button
          className="mobile-menu-button button"
          aria-label={menuOpen ? 'Close navigation' : 'Open navigation'}
          aria-expanded={menuOpen}
          aria-controls="public-navigation"
          onClick={() => setMenuOpen(!menuOpen)}
        >
          {menuOpen ? <X size={20} /> : <Menu size={20} />}
        </button>
        <nav
          id="public-navigation"
          aria-label="Public navigation"
          className={menuOpen ? 'is-open' : ''}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              setMenuOpen(false)
              document
                .querySelector<HTMLButtonElement>('.mobile-menu-button')
                ?.focus()
            }
          }}
        >
          {navigation.map((item) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              onClick={() => setMenuOpen(false)}
            >
              {item.name}
            </a>
          ))}
        </nav>
        <a className="button setup-primary landing-open" href="/app">
          Open app <ArrowUpRight size={16} />
        </a>
      </header>
      <main id="public-content" tabIndex={-1}>
        <section className="landing-hero" aria-labelledby="hero-title">
          <h1 id="hero-title">
            Understand your inbox.
            <br />
            <span>Focus on what matters.</span>
          </h1>
          <p>
            Find deadlines, interviews and bills in a busy inbox. See why each
            message was flagged before you open it.{' '}
          </p>
          <div className="hero-actions">
            <a className="button setup-primary" href="/app">
              Explore the demo <ArrowRight size={18} />
            </a>
            <a className="button" href="#how-it-works">
              See how it works <ArrowDown size={17} />
            </a>
          </div>
        </section>
        <div className="preview-stage" id="product-preview">
          <ProductPreview />
        </div>
        <section
          className="landing-section"
          id="features"
          aria-labelledby="features-title"
        >
          <div className="section-heading">
            <div>
              <span className="section-kicker">FEATURES</span>
              <h2 id="features-title">What needs your attention?</h2>
            </div>
            <p>
              A deadline and a discount can arrive a minute apart. See the
              difference before you open either message.
            </p>
          </div>
          <div className="landing-feature-grid">
            {features.map(({ icon: Icon, title, description, status }) => (
              <article className="feature-card" key={title}>
                <div className="feature-top">
                  <span className="feature-icon">
                    <Icon size={22} />
                  </span>
                  {status && (
                    <span
                      className={`feature-status ${status === 'Planned' ? 'is-planned' : ''}`}
                    >
                      {status}
                    </span>
                  )}
                </div>
                <h3>{title}</h3>
                <p>{description}</p>
              </article>
            ))}
          </div>
        </section>
        <section
          className="landing-section how-section"
          id="how-it-works"
          aria-labelledby="how-title"
        >
          <div className="section-heading">
            <div>
              <span className="section-kicker">HOW IT WORKS</span>
              <h2 id="how-title">How to get started</h2>
            </div>
            <a className="inline-link" href="/app">
              Try the demo <ArrowUpRight size={17} />
            </a>
          </div>
          <ol className="steps-list">
            {steps.map(([title, description], index) => (
              <li key={title}>
                <span className="step-number">0{index + 1}</span>
                <h3>{title}</h3>
                <p>{description}</p>
              </li>
            ))}
          </ol>
        </section>
        <section
          className="landing-section privacy-section"
          id="privacy"
          aria-labelledby="privacy-title"
        >
          <div>
            <span className="section-kicker">PRIVACY</span>
            <h2 id="privacy-title">
              {sendingEnabled
                ? 'You decide what Gmail allows.'
                : 'Your Gmail stays read-only.'}
            </h2>
            <p>
              Try the demo with synthetic mail. If you connect Gmail, you decide
              when to disconnect.
            </p>
          </div>
          <div>
            <ul className="privacy-points">
              <li>
                <Check size={18} /> Tokens and message bodies stay in page
                memory.
              </li>
              <li>
                <Check size={18} /> Sender, subject and date details are saved
                in your browser only if you turn on storage and start an import.
              </li>
              <li>
                <Check size={18} /> Remote images stay blocked until you choose
                to load them. Their hosts may learn when you opened the
                message.{' '}
              </li>
              <li>
                <Check size={18} /> No external AI or analytics service.
              </li>
            </ul>
            <p className="privacy-caveat">
              Metadata is still sensitive. Browser storage is not encryption,
              and same-origin scripts or device access remain risks. Imports
              cover up to 5,000 messages, not a full mailbox.
            </p>
            <a className="inline-link" href={privacyNotice}>
              Read the development privacy notice <ArrowUpRight size={16} />
            </a>
          </div>
        </section>
        <section
          className="landing-section faq-section"
          id="faq"
          aria-labelledby="faq-title"
        >
          <div>
            <span className="section-kicker">FAQ</span>
            <h2 id="faq-title">Common questions</h2>
          </div>
          <div className="faq-list">
            {faqs.map(([question, answer]) => (
              <details key={question}>
                <summary>
                  {question}
                  <span aria-hidden="true">+</span>
                </summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </section>
        <section className="landing-cta" aria-labelledby="cta-title">
          <div>
            <h2 id="cta-title">Try a sample inbox</h2>
            <p>Explore all 96 messages without connecting an account.</p>
          </div>
          <a className="button setup-primary" href="/app">
            Explore the demo <ArrowRight size={18} />
          </a>
        </section>
      </main>
      <footer className="landing-footer">
        <div>
          <a className="landing-wordmark" href="/">
            <Mail size={22} /> inbox<span>intelligence</span>
          </a>
          <p>Read-only insights for Gmail.</p>
        </div>
        <nav aria-label="Footer navigation">
          <a href="#features">Features</a>
          <a href="#privacy">Privacy approach</a>
          <a href={privacyNotice}>Development privacy notice</a>
          <a href="/app/settings">App settings</a>
        </nav>
        <p className="footer-status">
          Development prototype. Pricing and finalized legal terms have not been
          launched.
        </p>
      </footer>
    </div>
  )
}
