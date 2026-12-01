import React from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, FileText, ArrowLeft } from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';

const LAST_UPDATED = 'December 1, 2026';
const CONTACT_EMAIL = 'privacy@keylenta.com';
const SUPPORT_EMAIL = 'support@keylenta.com';

export function PrivacyPolicyPage() {
  return (
    <AppShell>
      <div className="mx-auto max-w-3xl py-6 space-y-6">
        <div className="flex items-center justify-between gap-4">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#526579] hover:text-[#243B53]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Keylenta</span>
          </Link>
          <Link
            to="/terms"
            className="text-xs font-medium text-[#287D7D] hover:underline"
          >
            Terms of Service →
          </Link>
        </div>

        <article className="rounded-md border border-[#E2E8F0] bg-white p-6 sm:p-10 space-y-8">
          <header className="border-b border-[#E2E8F0] pb-6 space-y-2">
            <div className="inline-flex items-center gap-1.5 rounded border border-[#E2E8F0] bg-[#F7F9FB] px-2.5 py-1 text-[11px] font-semibold text-[#243B53]">
              <ShieldCheck className="h-3.5 w-3.5 text-[#287D7D]" />
              <span>Keylenta Legal</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#1F2937]">
              Privacy Policy
            </h1>
            <p className="text-xs text-[#64748B]">
              Effective &amp; Last Updated: {LAST_UPDATED} · Applies to{' '}
              <span className="font-medium text-[#1F2937]">keylenta.com</span>
            </p>
          </header>

          <div className="space-y-6 text-sm leading-relaxed text-[#334155]">
            <section className="space-y-2">
              <h2 className="text-base font-semibold text-[#1F2937]">1. Overview</h2>
              <p>
                Keylenta (&ldquo;we,&rdquo; &ldquo;our,&rdquo; or &ldquo;us&rdquo;) operates the
                Keylenta professional networking, company announcements, and three-level messaging
                platform at <span className="font-medium text-[#1F2937]">https://keylenta.com</span>{' '}
                (the &ldquo;Service&rdquo;). This Privacy Policy explains what information we
                collect, how we use and protect it, and the choices you have regarding your data,
                including when you sign in using Google OAuth.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-semibold text-[#1F2937]">
                2. Information We Collect
              </h2>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  <strong className="text-[#1F2937]">Account &amp; Profile Information:</strong>{' '}
                  When you create an account, we collect your name, email address, hashed password
                  (if registering with email), and optional professional profile details you choose
                  to provide—such as your headline, biography, company, job title, industry,
                  location, website, social links, expertise tags, career highlights, and avatar.
                </li>
                <li>
                  <strong className="text-[#1F2937]">Google Sign-In (Google OAuth) Data:</strong> If
                  you choose to sign in or sign up with Google, we request only the basic OpenID
                  Connect scopes (<code className="font-mono text-xs text-[#243B53]">openid</code>,{' '}
                  <code className="font-mono text-xs text-[#243B53]">email</code>, and{' '}
                  <code className="font-mono text-xs text-[#243B53]">profile</code>). From Google,
                  we receive your email address, email verification status, display name, and
                  profile photo URL.
                </li>
                <li>
                  <strong className="text-[#1F2937]">Messages &amp; Access Controls:</strong> We
                  store messages you send and receive, your directional access-level grants (Level
                  1 General, Level 2 Recognized, Level 3 Direct, or Blocked), and any email
                  forwarding preferences you configure.
                </li>
                <li>
                  <strong className="text-[#1F2937]">Company Profiles &amp; Announcements:</strong>{' '}
                  Information you submit when creating or administering company profiles and
                  publishing factual business announcements.
                </li>
                <li>
                  <strong className="text-[#1F2937]">Technical &amp; Session Data:</strong> When
                  you sign in, we record basic session metadata (IP address, browser user agent,
                  and session expiration) to keep your account secure and prevent abuse and spam.
                </li>
              </ul>
            </section>

            <section className="space-y-2 rounded border border-[#E2E8F0] bg-[#F7F9FB] p-4">
              <h2 className="text-base font-semibold text-[#1F2937]">
                3. Google User Data Disclosure &amp; Limited Use
              </h2>
              <p>
                Keylenta&rsquo;s use of information received from Google APIs adheres to the{' '}
                <a
                  href="https://developers.google.com/terms/api-services-user-data-policy"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-[#287D7D] hover:underline"
                >
                  Google API Services User Data Policy
                </a>
                , including the Limited Use requirements:
              </p>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  <strong className="text-[#1F2937]">Purpose of Access:</strong> We use your Google
                  email address, name, and profile picture strictly to authenticate your identity,
                  create or sign you into your Keylenta account, verify your email, and pre-fill
                  your Keylenta display name and avatar.
                </li>
                <li>
                  <strong className="text-[#1F2937]">No Restricted Scopes or Stored Tokens:</strong>{' '}
                  Keylenta does not request access to your Gmail, Google Drive, Calendar, Contacts,
                  or other Google services. We do not persist Google OAuth access tokens or refresh
                  tokens after completing your sign-in.
                </li>
                <li>
                  <strong className="text-[#1F2937]">No Sale or Advertising Use:</strong> We never
                  sell your Google user data, share it with data brokers or advertisers, or use it
                  to train machine learning or AI models.
                </li>
                <li>
                  <strong className="text-[#1F2937]">Revoking Google Access:</strong> You may revoke
                  Keylenta&rsquo;s access to your Google account at any time via your{' '}
                  <a
                    href="https://myaccount.google.com/permissions"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-[#287D7D] hover:underline"
                  >
                    Google Account Permissions
                  </a>{' '}
                  page.
                </li>
              </ul>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-semibold text-[#1F2937]">
                4. How We Use Your Information
              </h2>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>Provide, operate, and maintain your Keylenta profile, directory listing, and company pages.</li>
                <li>Deliver messages according to each recipient&rsquo;s three-level access controls and send transactional notifications you opt into.</li>
                <li>Enforce anti-spam rate limits, prevent unauthorized access, and protect platform integrity.</li>
                <li>Support optional Model Context Protocol (MCP) integrations that you explicitly authorize via OAuth or personal access tokens in Settings.</li>
              </ul>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-semibold text-[#1F2937]">
                5. Cookies &amp; Analytics
              </h2>
              <p>
                We use strictly necessary HTTP-only, <code className="font-mono text-xs text-[#243B53]">SameSite=Lax</code>{' '}
                cookies to maintain authenticated sessions and protect against cross-site request
                forgery (CSRF), as well as a short-lived state cookie during Google Sign-In. We
                also use Google Tag Manager to understand aggregate site traffic and improve the
                Service.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-semibold text-[#1F2937]">
                6. Data Sharing &amp; Infrastructure
              </h2>
              <p>
                Public profile details (when your profile visibility is set to public) and
                published company announcements are visible to other users and visitors on
                Keylenta. Private messages are only visible to the participating sender and
                recipient (or authorized company inbox administrators for company messages).
              </p>
              <p>
                We do not sell your personal information. We use trusted infrastructure providers
                (such as Cloudflare Workers and Cloudflare D1) to host and secure the Service, and
                we may disclose information if required by applicable law or to protect the rights
                and safety of our users.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-semibold text-[#1F2937]">
                7. Data Security &amp; Retention
              </h2>
              <p>
                We protect your account with salted PBKDF2-SHA256 password hashing, encrypted
                HTTPS transport, HTTP-only session cookies, and CSRF token verification. We retain
                your account information for as long as your account remains active or as needed to
                provide the Service and comply with legal obligations.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-semibold text-[#1F2937]">
                8. Your Rights &amp; Account Deletion
              </h2>
              <p>
                You can review, update, or control your profile visibility, messaging permissions,
                email forwarding preferences, and connected MCP tokens at any time from your{' '}
                <Link to="/settings" className="font-medium text-[#287D7D] hover:underline">
                  Settings
                </Link>{' '}
                page. You may also delete your account directly in Settings or request data export
                or deletion by emailing{' '}
                <a
                  href={`mailto:${CONTACT_EMAIL}`}
                  className="font-medium text-[#287D7D] hover:underline"
                >
                  {CONTACT_EMAIL}
                </a>
                .
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-semibold text-[#1F2937]">
                9. Changes &amp; Contact Us
              </h2>
              <p>
                We may update this Privacy Policy from time to time. When we make material changes,
                we will update the &ldquo;Last Updated&rdquo; date at the top of this page. If you
                have questions about this Privacy Policy or our data practices, contact us at{' '}
                <a
                  href={`mailto:${CONTACT_EMAIL}`}
                  className="font-medium text-[#287D7D] hover:underline"
                >
                  {CONTACT_EMAIL}
                </a>{' '}
                or{' '}
                <a
                  href={`mailto:${SUPPORT_EMAIL}`}
                  className="font-medium text-[#287D7D] hover:underline"
                >
                  {SUPPORT_EMAIL}
                </a>
                .
              </p>
            </section>
          </div>
        </article>
      </div>
    </AppShell>
  );
}

export function TermsOfServicePage() {
  return (
    <AppShell>
      <div className="mx-auto max-w-3xl py-6 space-y-6">
        <div className="flex items-center justify-between gap-4">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#526579] hover:text-[#243B53]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Keylenta</span>
          </Link>
          <Link
            to="/privacy"
            className="text-xs font-medium text-[#287D7D] hover:underline"
          >
            Privacy Policy →
          </Link>
        </div>

        <article className="rounded-md border border-[#E2E8F0] bg-white p-6 sm:p-10 space-y-8">
          <header className="border-b border-[#E2E8F0] pb-6 space-y-2">
            <div className="inline-flex items-center gap-1.5 rounded border border-[#E2E8F0] bg-[#F7F9FB] px-2.5 py-1 text-[11px] font-semibold text-[#243B53]">
              <FileText className="h-3.5 w-3.5 text-[#287D7D]" />
              <span>Keylenta Legal</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#1F2937]">
              Terms of Service
            </h1>
            <p className="text-xs text-[#64748B]">
              Effective &amp; Last Updated: {LAST_UPDATED} · Applies to{' '}
              <span className="font-medium text-[#1F2937]">keylenta.com</span>
            </p>
          </header>

          <div className="space-y-6 text-sm leading-relaxed text-[#334155]">
            <section className="space-y-2">
              <h2 className="text-base font-semibold text-[#1F2937]">
                1. Acceptance of Terms
              </h2>
              <p>
                By accessing or using Keylenta (<span className="font-medium text-[#1F2937]">https://keylenta.com</span>),
                creating an account, or signing in with Google, you agree to be bound by these
                Terms of Service and our{' '}
                <Link to="/privacy" className="font-medium text-[#287D7D] hover:underline">
                  Privacy Policy
                </Link>
                . If you do not agree to these Terms, do not use the Service.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-semibold text-[#1F2937]">
                2. Eligibility &amp; Accounts
              </h2>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  You must be at least 18 years old (or the age of majority in your jurisdiction)
                  and legally able to enter into these Terms to use Keylenta.
                </li>
                <li>
                  You agree to provide accurate, truthful professional identity information and to
                  keep your account credentials secure. You are responsible for all activity under
                  your account, including activity performed via personal API tokens or authorized
                  MCP/OAuth clients.
                </li>
                <li>
                  You may register using an email and password or via Google Sign-In. We reserve
                  the right to suspend or terminate accounts that impersonate others or violate
                  these Terms.
                </li>
              </ul>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-semibold text-[#1F2937]">
                3. Professional Conduct &amp; Messaging Access Rules
              </h2>
              <p>
                Keylenta is designed for high-credibility professional communication and factual
                company announcements. You agree not to:
              </p>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  Send unsolicited bulk messages, automated spam, phishing links, or abusive,
                  harassing, or deceptive content.
                </li>
                <li>
                  Attempt to bypass or circumvent recipient access controls (Level 1, Level 2,
                  Level 3, or Blocked status), rate limits, or anti-spam safeguards.
                </li>
                <li>
                  Publish false, misleading, or defamatory company announcements, or claim
                  administrative authority over a company you are not authorized to represent.
                </li>
                <li>
                  Scrape, probe, disrupt, or attempt unauthorized access to Keylenta&rsquo;s
                  servers, APIs, or other users&rsquo; data.
                </li>
              </ul>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-semibold text-[#1F2937]">
                4. User Content &amp; Licenses
              </h2>
              <p>
                You retain ownership of the profile information, company announcements, and
                messages you submit to Keylenta. By posting content on the Service, you grant
                Keylenta a non-exclusive, worldwide, royalty-free license to host, store, display,
                and transmit that content solely as necessary to operate and provide the Service
                (for example, displaying your public profile and company announcements or
                delivering messages to intended recipients).
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-semibold text-[#1F2937]">
                5. Third-Party Services &amp; MCP Integrations
              </h2>
              <p>
                Keylenta supports optional third-party authentication (such as Google Sign-In) and
                user-authorized integrations via our Model Context Protocol (MCP) server. Your use
                of third-party services is subject to their respective terms and privacy policies.
                You can revoke MCP tokens or OAuth authorizations at any time in{' '}
                <Link to="/settings" className="font-medium text-[#287D7D] hover:underline">
                  Settings
                </Link>
                .
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-semibold text-[#1F2937]">
                6. Suspension &amp; Termination
              </h2>
              <p>
                You may stop using Keylenta and delete your account at any time through{' '}
                <Link to="/settings" className="font-medium text-[#287D7D] hover:underline">
                  Settings
                </Link>
                . We may suspend or terminate your access to the Service if you violate these
                Terms, abuse messaging limits, or engage in conduct that harms other users or the
                platform.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-semibold text-[#1F2937]">
                7. Disclaimers &amp; Limitation of Liability
              </h2>
              <p>
                The Service is provided on an &ldquo;AS IS&rdquo; and &ldquo;AS AVAILABLE&rdquo;
                basis without warranties of any kind, whether express or implied. To the fullest
                extent permitted by law, Keylenta shall not be liable for any indirect, incidental,
                special, consequential, or punitive damages, or any loss of data, revenue, or
                business opportunities arising from your use of the Service.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-semibold text-[#1F2937]">
                8. Changes to These Terms &amp; Contact
              </h2>
              <p>
                We may modify these Terms from time to time. Continued use of Keylenta after
                updated Terms are posted constitutes acceptance of the revised Terms. For
                questions about these Terms, please contact{' '}
                <a
                  href={`mailto:${SUPPORT_EMAIL}`}
                  className="font-medium text-[#287D7D] hover:underline"
                >
                  {SUPPORT_EMAIL}
                </a>
                .
              </p>
            </section>
          </div>
        </article>
      </div>
    </AppShell>
  );
}
