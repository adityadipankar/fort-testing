import type { ReactNode } from "react";
import { DeleteAccountContent, DpaContent, LEGAL_TITLES, LEGAL_UPDATED, PrivacyContent, RefundContent, SubprocessorsContent, TermsContent } from "../../../site/src/legal";
import { BrandMark } from "../ui/Brand";

/**
 * Public privacy policy and terms (no login needed), inside the web app.
 * The text lives in apps/site/src/legal.tsx, shared with the public website
 * at rigg.design, which Google's consent screen and Google Play link to.
 */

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
        <p className="legal-updated">Last updated {LEGAL_UPDATED}</p>
        {children}
      </main>
    </div>
  );
}

export function PrivacyPage() {
  return (
    <LegalLayout title={LEGAL_TITLES.privacy}>
      <PrivacyContent />
    </LegalLayout>
  );
}

export function TermsPage() {
  return (
    <LegalLayout title={LEGAL_TITLES.terms}>
      <TermsContent />
    </LegalLayout>
  );
}

export function DeleteAccountPage() {
  return (
    <LegalLayout title={LEGAL_TITLES["delete-account"]}>
      <DeleteAccountContent />
    </LegalLayout>
  );
}

export function RefundsPage() {
  return (
    <LegalLayout title={LEGAL_TITLES.refunds}>
      <RefundContent />
    </LegalLayout>
  );
}

export function DpaPage() {
  return (
    <LegalLayout title={LEGAL_TITLES.dpa}>
      <DpaContent />
    </LegalLayout>
  );
}

export function SubprocessorsPage() {
  return (
    <LegalLayout title={LEGAL_TITLES.subprocessors}>
      <SubprocessorsContent />
    </LegalLayout>
  );
}
