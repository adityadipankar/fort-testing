/**
 * The privacy policy, terms and account-deletion page, shared by the public
 * website (apps/site) and the web app (apps/web/src/pages/LegalPage.tsx).
 * Google's sign-in consent screen and Google Play link to these pages on
 * rigg.design. Keep them in step with what the product really does.
 */

export const LEGAL_UPDATED = "19 December 2026";
export const CONTACT = "hey@rigg.design";
/** Who runs RiggStudio, as named in the terms and refund policy. */
export const LEGAL_NAME = "Aditya Dipankar, trading as RiggStudio";
const PADDLE_HELP = "https://paddle.net";

export const LEGAL_TITLES = {
  privacy: "Privacy policy",
  terms: "Terms of service",
  "delete-account": "Delete your RiggStudio account",
  refunds: "Refund policy",
} as const;

export function PrivacyContent() {
  return (
    <>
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
          voice notes and video taken in Rigg Survey are uploaded to private storage when the phone syncs, so your team can see them in RiggStudio;
          they're read only through links that expire within an hour.
        </li>
        <li>
          <strong>How the website and web app are used:</strong> with your consent where the law asks for it, Google Analytics and Microsoft
          Clarity record pages visited, buttons and features used, the kind of device and browser, an approximate location (country or city), and
          for Clarity, recordings of clicks, scrolls and mouse movement on the page. Text you type into fields is hidden from these recordings. If
          you're signed in we attach a random account number, never your name or email address, so we can see how the product is used over
          time.
        </li>
        <li>
          <strong>Sign-in sessions:</strong> a random session code, when it expires, and your browser or app name, so we can keep you logged in and
          spot misuse.
        </li>
      </ul>
      <p>We use analytics only to improve RiggStudio. We don't run ads, use advertising trackers, or sell or rent your information to anyone.</p>

      <h2 id="cookies">Cookies</h2>
      <p>
        The web app sets one cookie to keep you logged in, and a short-lived cookie during Google sign-in to protect it from forgery. A{" "}
        <code>rigg_consent</code> cookie remembers your analytics choice.
      </p>
      <p>
        Analytics cookies (Google Analytics' <code>_ga</code> cookies and Microsoft Clarity's <code>_clck</code> and <code>_clsk</code>) count
        visits and link page views together. Visitors in the European Economic Area, the UK and Switzerland are asked first, and these cookies
        stay off unless they accept. Elsewhere they are on unless your browser sends a Global Privacy Control signal. You can change your choice
        at any time with "Cookie settings" at the bottom of the website or in the web app's account menu.
      </p>

      <h2>Who else handles it</h2>
      <ul>
        <li>Our hosting and database providers (currently Vercel and Amazon Web Services) store and serve the app and its data for us.</li>
        <li>Google, when you choose Sign in with Google.</li>
        <li>
          Google (Google Analytics) and Microsoft (Microsoft Clarity), which measure how the website and web app are used, as described above.
          Google Analytics keeps it for 14 months; Clarity keeps recordings for 30 days and summaries for 13 months.
        </li>
        <li>
          Paddle (Paddle.com Market Ltd), our reseller, when your team buys a paid plan. Paddle takes the payment and keeps your billing name,
          email, address and payment details; we never see your full card number. Its own privacy notice covers what it does with them.
        </li>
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
    </>
  );
}

export function TermsContent() {
  return (
    <>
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

      <h2>Paid plans</h2>
      <p>
        RiggStudio is offered by {LEGAL_NAME} (a sole proprietor). Paid plans are sold through our reseller Paddle.com, which is the Merchant of Record for every
        order: Paddle takes the payment, charges any sales tax or VAT, and handles invoices, receipts and refunds. Paddle's{" "}
        <a href="https://www.paddle.com/legal/checkout-buyer-terms">buyer terms</a> apply to your purchase.
      </p>
      <p>
        Paid plans are priced per editor (a member of your team with an editor seat) and billed monthly or yearly in advance until you cancel. Adding or removing an
        editor changes the charge straight away, prorated for the rest of the period. People you share a project with, and team members on a viewer seat, are free.
        Prices are on the <a href="https://rigg.design/pricing">pricing page</a>; we'll tell you at least 30 days before a price change applies to
        your plan.
      </p>
      <p>
        You can cancel at any time under Plan and billing, Manage billing. Your plan stays active until the end of the period you've paid for,
        and then your team moves to the Free plan. Nothing is deleted. Cancelling doesn't refund or prorate the rest of that period. You can get a
        full refund within 14 days of your first payment or of a yearly renewal: see the{" "}
        <a href="https://rigg.design/refunds">refund policy</a>.
      </p>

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
    </>
  );
}

/** Linked from Google Play's data safety form ("account deletion URL"). */
export function DeleteAccountContent() {
  return (
    <>
      <p>
        This page explains how to delete an account you use in the <strong>Rigg Survey</strong> app (Android and iPhone) or the RiggStudio web app,
        both made by RiggStudio.
      </p>

      <h2>Delete it yourself</h2>
      <ul>
        <li>
          <strong>In Rigg Survey</strong> (iPhone and Android): open <strong>Account</strong>, tap your name to open <strong>Profile</strong>, then
          tap <strong>Delete account</strong>.
        </li>
        <li>
          <strong>In the RiggStudio web app</strong>: open the menu under your initials at the top right and choose <strong>Delete account</strong>.
        </li>
      </ul>
      <p>
        The app shows what will be deleted, then asks you to type DELETE to confirm. The account is deleted straight away. If you're the only owner
        of a team that has other members, make one of them an owner first. If you're the only member of a team with a paid plan, its subscription
        is cancelled with it.
      </p>

      <h2>Or ask us</h2>
      <p>
        Can't sign in? Email <a href={`mailto:${CONTACT}?subject=Delete%20my%20account`}>{CONTACT}</a> from the address you sign in with, with the
        subject "Delete my account". We reply to confirm it's you, then delete the account within 30 days and tell you when it's done.
      </p>

      <h2>What gets deleted</h2>
      <ul>
        <li>Your name, email address, password hash, and Google or Apple account link.</li>
        <li>All your sign-in sessions, so every device is logged out.</li>
        <li>Your team memberships, projects shared with your email, and invites to your email.</li>
      </ul>

      <h2>What stays</h2>
      <ul>
        <li>
          Projects, surveys, maps and bills of materials that belong to a team stay with that team, because other members rely on them. Your projects in a team pass to its owner. If
          you're the only member of a team, the team and its work are deleted too.
        </li>
        <li>
          Photos, voice notes and video you took in Rigg Survey are part of the team's surveys and stay with them. The phone's own copies go when you
          remove the app.
        </li>
        <li>Server backups that contain your data are overwritten within 30 days.</li>
      </ul>

      <h2>Only want some data removed?</h2>
      <p>
        You can delete projects and surveys yourself in the app, or email <a href={`mailto:${CONTACT}`}>{CONTACT}</a> and tell us what to
        remove without closing your account.
      </p>
    </>
  );
}

export function RefundContent() {
  return (
    <>
      <p>
        We want RiggStudio to be worth what you pay for it. If it isn't, here's how to get your money back. Paid plans are sold by our reseller
        Paddle.com, which processes every refund.
      </p>

      <h2>14-day refunds</h2>
      <p>
        If you're not happy with RiggStudio, ask for a refund within 14 days of your first payment for a paid plan and we'll refund it in full.
        The same goes for a yearly renewal: ask within 14 days of the renewal payment. No questions asked, and you don't have to have used it.
      </p>

      <h2>After 14 days</h2>
      <p>
        Monthly renewals, and payments older than 14 days, aren't refunded, and we don't prorate the unused part of a period. You can cancel at
        any time under Plan and billing, Manage billing, and you won't be charged again. Your plan stays active until the end of the period you've
        paid for. If something went wrong on our side, such as a long outage or a charge you didn't expect, write to us and we'll put it right.
      </p>

      <h2>Removing editors</h2>
      <p>
        When an editor leaves your team or moves to a viewer seat, the unused part of their seat is credited to your next bill automatically. This is a credit, not a
        refund, and you don't need to ask.
      </p>

      <h2>How to ask</h2>
      <ul>
        <li>
          Email <a href={`mailto:${CONTACT}`}>{CONTACT}</a> from your account's email address, with your order number (on your receipt from
          Paddle), or
        </li>
        <li>
          Find your order at <a href={PADDLE_HELP}>paddle.net</a> and ask Paddle for a refund there.
        </li>
      </ul>
      <p>
        Refunds go back to the card or account you paid with, usually within 5 to 10 business days depending on your bank. Sales tax or VAT is
        refunded with the payment.
      </p>

      <h2>What happens to your projects</h2>
      <p>
        A refunded plan ends straight away and your team moves to the Free plan. Nothing is deleted or locked: you can still open, share and export
        every project.
      </p>

      <h2>Your legal rights</h2>
      <p>
        This policy doesn't take away any rights you have under the consumer law where you live. If you're a consumer in the EU or UK, you can
        also cancel a purchase within 14 days for a full refund under your statutory right to cancel.
      </p>

      <h2>Contact</h2>
      <p>
        {LEGAL_NAME}, <a href={`mailto:${CONTACT}`}>{CONTACT}</a>
      </p>
    </>
  );
}
