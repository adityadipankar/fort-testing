import type { ReactNode } from "react";
import { BrandMark } from "../ui/Brand";

/**
 * Public privacy policy and terms (no login needed). Google's sign-in consent
 * screen links here. Keep these in step with what the product really does.
 */

const UPDATED = "17 December 2026";
const CONTACT = "hey@rigg.design";

function LegalLayout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="legal">
      <header className="legal-head">
        <a href="/" className="legal-brand" aria-label="RiggStudio home">
          <BrandMark size={28} />
          <span>RiggStudio</span>
        </a>
        <nav className="legal-nav">
          <a href="/privacy">Privacy</a>
          <a href="/terms">Terms</a>
          <a href="/delete-account">Delete account</a>
        </nav>
      </header>
      <main className="legal-body">
        <h1>{title}</h1>
        <p className="legal-updated">Last updated {UPDATED}</p>
        {children}
      </main>
    </div>
  );
}

export function PrivacyPage() {
  return (
    <LegalLayout title="Privacy policy">
      <p>
        RiggStudio makes software for AV teams: the Rigg Survey app for site surveys and the RiggStudio web app for signal flow maps and bills of
        materials. This policy explains what we collect when you use them, why, and what you can ask us to do with it.
      </p>

      <h2>What we collect</h2>
      <ul>
        <li>
          <strong>Your account:</strong> your name, email address and a scrambled (hashed) form of your password. We never store the password itself.
        </li>
        <li>
          <strong>Sign in with Google:</strong> if you choose it, Google tells us your name, email address and an account id. We don't get your
          Google password, contacts, files or anything else.
        </li>
        <li>
          <strong>Your team's work:</strong> projects, rooms, surveys, maps, products and bills of materials you or your teammates create. Photos,
          audio and video taken in the survey app stay on your device unless a later version says otherwise.
        </li>
        <li>
          <strong>Sign-in sessions:</strong> a random session code, when it expires, and your browser or app name, so we can keep you logged in and
          spot misuse.
        </li>
      </ul>
      <p>We don't use advertising or analytics trackers, and we don't sell or rent your information to anyone.</p>

      <h2>Cookies</h2>
      <p>
        The web app sets one cookie to keep you logged in, and a short-lived cookie during Google sign-in to protect it from forgery. Neither is used
        for tracking.
      </p>

      <h2>Who else handles it</h2>
      <ul>
        <li>Our hosting and database providers (currently Vercel and Amazon Web Services) store and serve the app and its data for us.</li>
        <li>Google, when you choose Sign in with Google.</li>
        <li>
          When you create a password, we check it against the Have I Been Pwned list of leaked passwords. Only the first 5 characters of a
          scrambled form of the password are sent, never the password.
        </li>
      </ul>
      <p>We share information beyond this only if the law requires it.</p>

      <h2>Your team</h2>
      <p>Everything in a team is visible to its members. Team owners and admins can invite and remove people.</p>

      <h2>How long we keep it</h2>
      <p>
        We keep your account and your team's work while the account is open. Expired sessions are removed. If you ask us to delete your account,
        we delete your personal details; work that belongs to a team stays with that team.
      </p>

      <h2>Your choices</h2>
      <p>
        You can ask us for a copy of your information, to correct it, or to delete your account, by writing to{" "}
        <a href={`mailto:${CONTACT}`}>{CONTACT}</a>. We'll answer within 30 days.
      </p>

      <h2>Security</h2>
      <p>
        Data travels over encrypted connections, passwords are hashed, and sessions can be ended by logging out. No system is perfectly secure; if
        something goes wrong that affects you, we'll tell you.
      </p>

      <h2>Changes</h2>
      <p>If we change this policy we'll update the date above, and tell you in the app for anything significant.</p>

      <h2>Contact</h2>
      <p>
        Questions: <a href={`mailto:${CONTACT}`}>{CONTACT}</a>
      </p>
    </LegalLayout>
  );
}

export function TermsPage() {
  return (
    <LegalLayout title="Terms of service">
      <p>These terms apply when you use RiggStudio, the Rigg Survey app and the RiggStudio web app. By creating an account you agree to them.</p>

      <h2>Your account</h2>
      <p>
        Keep your login to yourself and tell us if you think someone else is using it. You're responsible for what happens in your account. The
        person who creates a team is its owner and decides who joins.
      </p>

      <h2>Your content</h2>
      <p>
        What you and your team put into RiggStudio stays yours. You let us store and process it only to run the service for you. Don't upload
        anything you don't have the right to share.
      </p>

      <h2>Fair use</h2>
      <p>Don't try to break, overload or get around the security of the service, or use it to harm others.</p>

      <h2>Product information and prices</h2>
      <p>
        Catalog products and prices in RiggStudio are examples or come from you. Check specifications and prices with the manufacturer or
        supplier before you rely on them.
      </p>

      <h2>The service</h2>
      <p>
        RiggStudio is new and still changing. We work to keep it available and your data safe, but we provide it "as is", without warranties, and
        we aren't liable for indirect losses or lost data, as far as the law allows. Keep your own copies of anything critical.
      </p>

      <h2>Ending</h2>
      <p>
        You can stop using RiggStudio at any time and ask us to delete your account. We may suspend accounts that break these terms. We'll give
        notice before closing the service and a chance to export your data.
      </p>

      <h2>Changes</h2>
      <p>We may update these terms. We'll change the date above, and tell you in the app for anything significant.</p>

      <h2>Contact</h2>
      <p>
        <a href={`mailto:${CONTACT}`}>{CONTACT}</a>
      </p>
    </LegalLayout>
  );
}

/** Linked from Google Play's data safety form ("account deletion URL"). */
export function DeleteAccountPage() {
  return (
    <LegalLayout title="Delete your RiggStudio account">
      <p>
        This page explains how to delete an account you use in the <strong>Rigg Survey</strong> app (Android and iPhone) or the RiggStudio web app,
        both made by RiggStudio.
      </p>

      <h2>How to ask</h2>
      <ol>
        <li>
          Email <a href={`mailto:${CONTACT}?subject=Delete%20my%20account`}>{CONTACT}</a> from the address you sign in with, with the subject
          "Delete my account".
        </li>
        <li>We reply to confirm it's you, then delete the account within 30 days and tell you when it's done.</li>
      </ol>

      <h2>What gets deleted</h2>
      <ul>
        <li>Your name, email address, password hash and Google account link.</li>
        <li>All your sign-in sessions, so every device is logged out.</li>
        <li>Your team memberships and any invite links you created.</li>
      </ul>

      <h2>What stays</h2>
      <ul>
        <li>
          Projects, surveys, maps and bills of materials that belong to a team stay with that team, because other members rely on them. If you're
          the only member of a team, the team and its work are deleted too.
        </li>
        <li>Photos, audio and video you took in Rigg Survey were never uploaded; delete them by removing the app from your phone.</li>
        <li>Server backups that contain your data are overwritten within 30 days.</li>
      </ul>

      <h2>Only want some data removed?</h2>
      <p>
        You can delete projects and surveys yourself in the app, or email <a href={`mailto:${CONTACT}`}>{CONTACT}</a> and tell us what to
        remove without closing your account.
      </p>
    </LegalLayout>
  );
}
