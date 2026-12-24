import type { ReactNode } from "react";

/**
 * The privacy policy, terms and account-deletion page, shared by the public
 * website (apps/site) and the web app (apps/web/src/pages/LegalPage.tsx).
 * Google's sign-in consent screen and Google Play link to these pages on
 * rigg.design. Keep them in step with what the product really does.
 */

export const LEGAL_UPDATED = "23 December 2026";
/** The privacy policy changed later than the other legal pages. */
export const PRIVACY_UPDATED = "24 December 2026";
export const CONTACT = "hey@rigg.design";
/** Who runs RiggStudio, as named in the terms and refund policy. */
export const LEGAL_NAME = "Aditya Dipankar, trading as RiggStudio";
/** Postal address of the controller, shown in the privacy policy (who we are, contact) and the DPA. */
export const LEGAL_ADDRESS = "2523 Prestige Kew Gardens, Yamlur, Bangalore 560037, Karnataka, India";
const PADDLE_HELP = "https://paddle.net";

export const LEGAL_TITLES = {
  privacy: "Privacy policy",
  terms: "Terms of service",
  "delete-account": "Delete your RiggStudio account",
  refunds: "Refund policy",
  dpa: "Data processing agreement",
  subprocessors: "Subprocessors",
} as const;

/**
 * The services that handle personal data for RiggStudio. Shown on
 * /subprocessors and referred to by the privacy policy and the DPA: add a
 * row here (and tell team owners 30 days ahead) before using a new one.
 */
export const SUBPROCESSORS: { name: string; purpose: string; data: string; location: string }[] = [
  { name: "Neon", purpose: "Database", data: "Everything stored in RiggStudio", location: "Singapore (on AWS)" },
  { name: "Amazon Web Services", purpose: "API servers and file storage", data: "Everything stored in RiggStudio; uploaded photos, video, voice notes, plans, logos and fonts", location: "Singapore" },
  { name: "Cloud 66", purpose: "Deploys and runs the API servers", data: "Server access and logs", location: "United Kingdom (company); servers in Singapore" },
  { name: "Vercel", purpose: "Hosts the website and web app, passes requests to the API", data: "Requests, IP addresses, request logs", location: "United States (company); global network" },
  { name: "Postmark (ActiveCampaign)", purpose: "Account emails: invites, password resets, notifications", data: "Names, email addresses, email content", location: "United States" },
  { name: "Sentry (Functional Software)", purpose: "Error reports", data: "Account id, the failing page or request, technical details", location: "United States" },
  { name: "Google", purpose: "Google Analytics (with consent where required), Sign in with Google, our email", data: "Usage events and device data; sign-in profile; emails you send us", location: "United States and global" },
  { name: "Microsoft", purpose: "Microsoft Clarity (with consent where required)", data: "Masked session recordings and device data", location: "United States" },
  { name: "Brevo", purpose: "Product news emails", data: "Names and email addresses of people who get them", location: "European Union (France)" },
];

/** A table on the legal pages (styled by `.legal-table` on the site and in the app). */
function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="table-scroll">
      <table className="calc-table legal-table">
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((cell, j) => (
                <td key={j}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const mail = <a href={`mailto:${CONTACT}`}>{CONTACT}</a>;

export function PrivacyContent() {
  return (
    <>
      <p>
        RiggStudio makes software for AV teams: the Rigg Survey app for site surveys and the RiggStudio web app for signal flow maps, bills of
        materials and proposals. This policy explains what we collect, why, how long we keep it, who else handles it, and what you can ask us to
        do with it.
      </p>

      <h2 id="who">Who we are</h2>
      <p>
        RiggStudio is run by {LEGAL_NAME}{LEGAL_ADDRESS ? `, ${LEGAL_ADDRESS}` : ", in India"}. For information about you as a RiggStudio user or
        a visitor to rigg.design, we are the <strong>controller</strong>. Write to us about anything in this policy at {mail}.
      </p>
      <p>
        What a team puts into its projects (surveys, drawings, photos, bills of materials, proposals, and the details of its own clients) belongs to
        that team. For that, the team's company is the controller and we are its <strong>processor</strong>: we handle it only to run RiggStudio
        for them, under our <a href="https://rigg.design/dpa">data processing agreement</a>.
      </p>

      {/* The GDPR mark in the website's footer links here. A summary of what we do, never a claim of certification or an audit. */}
      <h2 id="gdpr">GDPR: how we handle EU data</h2>
      <p>
        The GDPR is the European Union's data protection law, and the UK has its own version. This is what we do for people and teams in both. It's our
        own summary, not a certification or the result of an outside audit.
      </p>
      <ul>
        <li>
          <strong>Say what we collect and why:</strong> this policy lists the data, our <a href="#why">legal basis</a> for each use and{" "}
          <a href="#retention">how long we keep it</a>.
        </li>
        <li>
          <strong>Ask first:</strong> in the EEA, the UK and Switzerland, <a href="#cookies">analytics</a> load only after you accept, and you can
          change your mind at any time.
        </li>
        <li>
          <strong>Give every team a data processing agreement:</strong> <a href="https://rigg.design/dpa">ours</a> is part of the terms, with the EU
          Standard Contractual Clauses and the UK addendum built in.
        </li>
        <li>
          <strong>Name our vendors:</strong> the <a href="https://rigg.design/subprocessors">subprocessors page</a> lists each one, and we email team
          owners at least 30 days before adding another.
        </li>
        <li>
          <strong>Delete for good:</strong> you can <a href="https://rigg.design/delete-account">delete your account</a> yourself, and deleted
          data leaves our backups within 30 days.
        </li>
        <li>
          <strong>Answer you:</strong> ask for a copy, a correction or a deletion, and we'll reply within one month. See <a href="#rights">your rights</a>.
        </li>
      </ul>

      <h2>What we collect</h2>
      <ul>
        <li>
          <strong>Your account:</strong> your name, email address, profile picture if you add one, and a scrambled (hashed) form of your password.
          We never store the password itself.
        </li>
        <li>
          <strong>Sign in with Google or Apple:</strong> if you choose it, they tell us your name, email address and an account id. We don't get
          your password, contacts, files or anything else.
        </li>
        <li>
          <strong>Sign-in sessions:</strong> a random session code (stored only in scrambled form), when it expires, your browser or app name, the
          IP address it was last used from and the approximate place that address belongs to, so you can see and end your sessions and we can spot
          misuse.
        </li>
        <li>
          <strong>Your team's work:</strong> projects, rooms, surveys, maps, products, bills of materials, proposals and invoices you or your
          teammates create, and comments on them. Photos, voice notes and video taken in Rigg Survey are uploaded to private storage when the phone
          syncs, so your team can see them in RiggStudio; they're read only through links that expire within an hour.
        </li>
        <li>
          <strong>Team activity:</strong> a log of who did what in a team (created, shared, approved, exported, removed), which owners and admins
          can see, and notifications of comments and mentions.
        </li>
        <li>
          <strong>Your answers when you start:</strong> your role and your team's size, so the app can set itself up for you.
        </li>
        <li>
          <strong>How the website and web app are used:</strong> with your consent where the law asks for it, Google Analytics and Microsoft
          Clarity record pages visited, buttons and features used, the kind of device and browser, an approximate location (country or city), and
          for Clarity, recordings of clicks, scrolls and mouse movement. Inside the web app, Clarity's recordings hide all text and images, so your
          projects never appear in them. If you're signed in we attach a random account number, never your name or email address.
        </li>
        <li>
          <strong>Error reports:</strong> when something breaks, the page or request that failed, your account number and technical details. Never
          what you typed, your files or your email address.
        </li>
        <li>
          <strong>Emails with us:</strong> what you write to {CONTACT}, and our replies.
        </li>
      </ul>
      <p>We don't run ads, use advertising trackers, or sell or rent your information to anyone. We make no automated decisions about you.</p>

      <h2 id="why">Why we use it, and on what legal basis</h2>
      <Table
        head={["What for", "Legal basis"]}
        rows={[
          ["Running your account and your team's workspace, and taking payment for paid plans", "Our contract with you"],
          ["Account emails: invites, password resets, verification, and the notifications you choose", "Our contract with you"],
          ["Keeping accounts secure: sessions, IP addresses, the activity log, leaked-password checks, rate limits", "Our legitimate interest in a secure service"],
          ["Finding and fixing errors", "Our legitimate interest in a working service"],
          ["Analytics in the EEA, UK and Switzerland", "Your consent, which you can withdraw at any time"],
          ["Analytics elsewhere", "Our legitimate interest in improving RiggStudio; you can turn it off at any time"],
          ["Occasional product news to people who use RiggStudio for work", "Our legitimate interest; every email has an unsubscribe link"],
          ["Answering lawful requests from authorities, and keeping records the law requires", "Legal obligation"],
        ]}
      />

      <h2 id="cookies">Cookies</h2>
      <p>
        The web app sets one cookie to keep you logged in, and a short-lived cookie during Google sign-in to protect it from forgery. A{" "}
        <code>rigg_consent</code> cookie remembers your analytics choice.
      </p>
      <p>
        Analytics cookies (Google Analytics' <code>_ga</code> cookies and Microsoft Clarity's <code>_clck</code> and <code>_clsk</code>) count
        visits and link page views together. Visitors in the European Economic Area, the UK and Switzerland are asked first: until they accept,
        Google Analytics and Clarity aren't loaded at all, so nothing is sent to them. Elsewhere they are on unless your browser sends a Global
        Privacy Control signal, in which case they aren't loaded either. You can change your choice at any time with "Cookie settings" at the
        bottom of the website or in the web app's account menu.
      </p>

      <h2>Who else handles it</h2>
      <p>
        We use a small number of companies to run RiggStudio: hosting, the database, file storage, email, error reports and analytics. Each one
        handles data only on our instructions and under a data processing agreement. The current list, with what each one does and where, is on our{" "}
        <a href="https://rigg.design/subprocessors">subprocessors page</a>.
      </p>
      <ul>
        <li>
          Paddle (Paddle.com Market Ltd) sells our paid plans as Merchant of Record. Paddle takes the payment and keeps your billing name, email,
          address and payment details under its own privacy notice; we never see your full card number.
        </li>
        <li>Google and Apple, when you choose to sign in with them, under their own privacy policies.</li>
        <li>
          When you create a password, we check it against the Have I Been Pwned list of leaked passwords. Only the first 5 characters of a
          scrambled form of the password are sent, never the password.
        </li>
      </ul>
      <p>We share information beyond this only if the law requires it, or if you connect another tool yourself, as below.</p>

      <h2 id="ai-assistants">AI assistants you connect</h2>
      <p>
        You can connect an AI assistant, such as Claude or ChatGPT, to RiggStudio. Nothing is sent to one unless you or your team connects it.
        When you ask it something, it can read what you can open in the team you chose: projects, sketches, flowmaps with their comments, bills of
        materials, cable schedules and the team library, including the names of project owners, surveyors and people who commented. If you allow it, it can also add new flowmaps, and rooms for them, to projects
        you can edit. It can't change or delete anything that's already there.
      </p>
      <p>
        The company behind the assistant handles what it reads under its own terms and privacy policy, not as our subprocessor. We don't receive
        your conversation, only the requests the assistant makes to us. We keep the assistant's name, the team it reads, and when it was connected
        and last used. Disconnect it at any time under "Connect your agent" in RiggStudio, and it can't read or add anything more. A team can also connect
        a tool with an API key, which reads every project in the team until an owner or admin revokes it.
      </p>

      <h2 id="transfers">Where it's stored</h2>
      <p>
        RiggStudio's database, files and servers are in Singapore. Some of the services above are in the United States, and we work from India.
        When information about people in the EEA, the UK or Switzerland goes to a country without an adequacy decision, it is protected by the
        European Commission's Standard Contractual Clauses (with the UK and Swiss addenda), or by the EU-US Data Privacy Framework where the
        company is certified under it. Ask us at {CONTACT} for a copy of the safeguards.
      </p>

      <h2 id="retention">How long we keep it</h2>
      <Table
        head={["What", "How long"]}
        rows={[
          ["Your account details", "While your account is open; deleted straight away when you delete it"],
          ["Your team's work", "Until the team deletes it. Deleted items stay in Recently Deleted for 30 days, then go for good; their files leave storage within 7 days after"],
          ["Sign-in sessions, with IP address and place", "Until you log out or the session expires after 30 days without use"],
          ["The team activity log", "As long as the team exists. When you delete your account, your name and email in it become \"Deleted user\""],
          ["Notifications", "As long as your account exists"],
          ["Connections to AI assistants", "Until you disconnect them or leave the team; they stop working after 90 days without use"],
          ["Client approvals and signed proposals", "As long as the project they belong to"],
          ["Error reports", "Up to 90 days"],
          ["Google Analytics", "14 months"],
          ["Microsoft Clarity", "Recordings 30 days, summaries 13 months"],
          ["Email sending records at Postmark", "Up to 45 days"],
          ["Emails with us", "Up to 2 years after the conversation ends"],
          ["Database backups", "They roll over, so deleted data leaves them within 30 days"],
        ]}
      />

      <h2 id="rights">Your rights</h2>
      <p>Wherever you live, you can ask us to:</p>
      <ul>
        <li>give you a copy of the information we hold about you, in a format you can take elsewhere;</li>
        <li>correct it, or delete it (you can delete your account yourself: see <a href="https://rigg.design/delete-account">how</a>);</li>
        <li>stop or limit using it, or object to a use that relies on our legitimate interests;</li>
        <li>withdraw a consent you gave, such as for analytics, without affecting what was done before.</li>
      </ul>
      <p>
        Write to {mail} from your account's email address. We'll answer within one month. If you're in the EEA, the UK or Switzerland, you can
        also complain to your data protection authority (in the UK, the Information Commissioner's Office), though we'd like the chance to put it
        right first.
      </p>

      <h2 id="clients">If an AV company sent you a proposal or a design</h2>
      <p>
        When you approve a design or sign a proposal through a RiggStudio link, your name, email, initials, signature, the time, your IP address
        and your browser are recorded for the company that sent it, as proof of your decision. That company decides how this is used and how long
        it's kept, and is the one to ask about it; we keep it for them and will help them answer you. You can also write to {mail}.
      </p>

      <h2>Children</h2>
      <p>RiggStudio is a tool for businesses and isn't meant for anyone under 16.</p>

      <h2 id="security">Security</h2>
      <p>
        Data travels over encrypted connections and is encrypted where it's stored. Passwords and session codes are kept only in scrambled form,
        files are private, and access to our systems is limited to the people who run them. If a breach puts your information at risk, we'll tell
        the authorities within 72 hours where the law requires it, and tell you without undue delay. Report a security problem to {mail}.
      </p>

      <h2>Changes</h2>
      <p>If we change this policy we'll update the date above, and tell you in the app or by email for anything significant.</p>

      <h2>Contact</h2>
      <p>
        {LEGAL_NAME}
        {LEGAL_ADDRESS ? `, ${LEGAL_ADDRESS}` : ""}: {mail}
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

      <h2>Data protection</h2>
      <p>
        Our <a href="https://rigg.design/privacy">privacy policy</a> explains how we handle information about you. For personal data in your
        team's work, our <a href="https://rigg.design/dpa">data processing agreement</a> is part of these terms: by accepting them, the company
        your team works for accepts it too, with the EU Standard Contractual Clauses it includes. You're responsible for having a lawful basis
        for what your team puts into RiggStudio, including your clients' details and anyone who appears in site photos, video or voice notes.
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
        and then your team moves to the Free plan. Nothing is deleted. Canceling doesn't refund or prorate the rest of that period. You can get a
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
        is canceled with it.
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
        <li>Your profile picture, and the files of any team deleted with your account, which leave storage within 7 days.</li>
        <li>
          Your name and email in other teams' activity logs and in other people's notifications: the entries stay, shown as "Deleted user".
        </li>
      </ul>

      <h2>What stays</h2>
      <ul>
        <li>
          Projects, surveys, maps, bills of materials and comments that belong to a team stay with that team, because other members rely on them. Your projects in a team pass to its owner. If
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

/** rigg.design/dpa: the processor terms customers accept with the terms of service. */
export function DpaContent() {
  return (
    <>
      <p>
        This agreement is part of the RiggStudio <a href="https://rigg.design/terms">terms of service</a>. It applies when RiggStudio processes
        personal data on behalf of a customer: the company whose team uses RiggStudio ("you"). {LEGAL_NAME} ("we") is the processor; you are the
        controller. You accept it by accepting the terms; no signature is needed, but we'll countersign a copy if you ask at {mail}.
      </p>

      <h2>1. What we process and why</h2>
      <p>
        We process the personal data in your team's work only to provide RiggStudio to you, as described in Annex 1, and only on your documented
        instructions: the terms, this agreement, and what your team does in the app. If we think an instruction breaks data protection law, we'll
        tell you. If the law makes us process data otherwise, we'll tell you first unless the law forbids it.
      </p>

      <h2>2. Confidentiality and security</h2>
      <p>
        Everyone who can reach your data is bound to keep it confidential and reaches it only as needed to run, support or fix the service. We keep
        the technical and organizational measures in Annex 2 and may improve them, but won't make them weaker.
      </p>

      <h2>3. Subprocessors</h2>
      <p>
        You authorize the subprocessors listed on our <a href="https://rigg.design/subprocessors">subprocessors page</a>. We'll tell team owners by
        email at least 30 days before adding or replacing one. If you object on reasonable data protection grounds and we can't resolve it, you
        may end your subscription and get a refund of any prepaid period after the change. Each subprocessor is bound by data protection terms at
        least as protective as these, and we remain responsible for them.
      </p>

      <h2>4. Helping you</h2>
      <p>
        We'll help you answer requests from people exercising their rights, mostly through the app itself (export, edit and delete), and pass on
        any request we receive directly. We'll give you the information you reasonably need for data protection impact assessments and
        consultations with authorities.
      </p>

      <h2>5. Personal data breaches</h2>
      <p>
        We'll tell team owners without undue delay, and aim to within 48 hours, after becoming aware of a breach affecting your data, with what we
        know: what happened, the data and people affected, likely consequences, and what we're doing about it. We'll keep you updated as we learn
        more.
      </p>

      <h2>6. Deletion at the end</h2>
      <p>
        You can export your projects at any time. When your team is deleted, its data is deleted at once, files leave storage within 7 days, and
        backups roll over within 30 days, unless the law requires us to keep something.
      </p>

      <h2>7. Audits</h2>
      <p>
        We'll answer reasonable security questionnaires and give you the information needed to show we comply with this agreement. Where that
        isn't enough, you may audit us once a year on 30 days' notice, at your cost, during business hours, under confidentiality.
      </p>

      <h2>8. Transfers outside the EEA, UK and Switzerland</h2>
      <p>
        We work from India and store data in Singapore, and some subprocessors are in the United States. Where your data is transferred from the
        EEA to us, the Standard Contractual Clauses in Commission Decision (EU) 2021/914, Module Two (controller to processor), are incorporated
        into this agreement, with you as data exporter and us as data importer. For them: clause 7 (docking) applies; clause 9 option 2 (general
        authorization, with the notice period in section 3); the optional wording in clause 11 does not apply; clauses 17 and 18 choose the law and
        courts of Ireland; Annexes I to III are Annexes 1 and 2 below and the subprocessors page. For the UK, the UK International Data Transfer
        Addendum (version B1.0) applies alongside them; for Switzerland, the clauses apply with references to the Swiss Federal Act on Data
        Protection and its authority. Onward transfers to subprocessors use Module Three or another lawful safeguard.
      </p>

      <h2>9. Everything else</h2>
      <p>
        This agreement lasts as long as we process your data. If it conflicts with the terms, this agreement wins; if it conflicts with the
        Standard Contractual Clauses, they win. Liability follows the terms, as far as the law allows.
      </p>

      <h2 id="annex-1">Annex 1: the processing</h2>
      <Table
        head={["Item", "Details"]}
        rows={[
          ["Parties", <>Data exporter: the customer, contact the team's owner. Data importer: {LEGAL_NAME}{LEGAL_ADDRESS ? `, ${LEGAL_ADDRESS}` : ""}, {CONTACT}.</>],
          ["People concerned", "The customer's staff and contractors who use RiggStudio; the customer's clients and their contacts; people who appear in site photos, video or voice notes"],
          ["Personal data", "Names, email addresses, roles, phone numbers and addresses typed into projects; signatures, initials and IP addresses on approvals and accepted proposals; photos, video and voice recordings; comments"],
          ["Special categories", "None intended. The customer shouldn't upload them"],
          ["Nature and purpose", "Storing, showing, sharing, exporting and deleting the customer's projects so its team can survey sites, design systems and send proposals and invoices"],
          ["How often", "Continuously, while the customer uses RiggStudio"],
          ["How long", "As section 6 describes"],
          ["Supervisory authority", "The authority of the EU country where the customer is established, or the Irish Data Protection Commission where the customer has no EU establishment"],
        ]}
      />

      <h2 id="annex-2">Annex 2: security measures</h2>
      <ul>
        <li>Encryption in transit (TLS) everywhere, and at rest in the database and file storage.</li>
        <li>Passwords stored with scrypt; session codes, invite codes and sign-in links stored only as SHA-256 hashes; leaked-password checks.</li>
        <li>Every team's data is separated by the application; other teams' records can't be reached. Roles and seats limit who can edit.</li>
        <li>Files in a private bucket with all public access blocked, read through links that expire within an hour.</li>
        <li>An activity log per team of shares, approvals, exports, deletions and member changes.</li>
        <li>Production access limited to the people who run RiggStudio, each with their own account.</li>
        <li>Point-in-time database restore, tested restores, uptime monitoring and error alerts. Error reports carry no request content.</li>
        <li>Security updates applied to servers and dependencies; a written incident response procedure.</li>
        <li>Subprocessors chosen for their security and bound by data protection terms.</li>
      </ul>
    </>
  );
}

/** rigg.design/subprocessors: who handles personal data for RiggStudio. */
export function SubprocessorsContent() {
  return (
    <>
      <p>
        These companies handle personal data for RiggStudio, each under a data processing agreement. Our{" "}
        <a href="https://rigg.design/dpa">data processing agreement</a> lets us use them, and we email team owners at least 30 days before adding
        or replacing one.
      </p>
      <Table head={["Company", "What for", "Data", "Where"]} rows={SUBPROCESSORS.map((s) => [<strong key="n">{s.name}</strong>, s.purpose, s.data, s.location])} />
      <p>
        Not on this list because they act on their own account, under their own privacy policies: Paddle, which sells our paid plans as Merchant of
        Record, and Google and Apple when you choose to sign in with them.
      </p>
      <p>Questions: {mail}</p>
    </>
  );
}
