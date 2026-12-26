import { AppLoading } from "./ui/EditorLoading";
import { useEffect } from "react";
import { identifySession, pageView, track } from "./analytics";
import { api } from "./api";
import { AuthPage } from "./pages/AuthPage";
import { DesktopAuthPage } from "./pages/DesktopAuthPage";
import { GalleryPage } from "./pages/GalleryPage";
import { DeleteAccountPage, DpaPage, PrivacyPage, RefundsPage, SubprocessorsPage, TermsPage } from "./pages/LegalPage";
import { OptionPage } from "./pages/OptionPage";
import { VersionPage } from "./pages/VersionPage";
import { HomePage } from "./pages/HomePage";
import { OnboardingPage } from "./pages/OnboardingPage";
import { SurveyPage } from "./pages/SurveyPage";
import { ForgotPage, ResetPage, VerifyPage } from "./pages/RecoverPages";
import { JoinPage, TEAM_SECTIONS, TeamPage, type TeamSection } from "./pages/TeamPage";
import { TopStrips } from "./billing/BillingStrip";
import { BillingPage, PayPage } from "./pages/BillingPage";
import { FeedbackPage } from "./pages/FeedbackPage";
import { AdminPage } from "./pages/AdminPage";
import { match, navigate, useLocation } from "./router";
import { OAuthPage } from "./pages/OAuthPage";
import { AGENT_SIGN_IN_PATH, rememberAgentSignIn, takeAgentSignIn } from "./pages/agentReturn";
import { setSession, useSession } from "./session";
import { ToastHost } from "./ui/Toast";
import { ShareHost } from "./ui/ShareDialog";
import { PricingHost } from "./ui/PricingDialog";
import { MoveHost } from "./ui/MoveDialog";
import { ClientProposalPage } from "./pages/ClientProposalPage";
import { ClientChoicePage } from "./pages/ClientChoicePage";
import { ClientInvoicePage } from "./invoice/ClientInvoicePage";
import { InvoicePage } from "./invoice/InvoicePage";
import { NewProposalHost } from "./proposal/newProposal";
import { DialogHost } from "./ui/Dialog";
import { ExportHost } from "./ui/ExportDialog";
import { RevisionsHost } from "./ui/RevisionsDialog";
import { SharedPackagePage } from "./pages/SharedPackagePage";
import { ReviewPage } from "./pages/ReviewPage";
import { DrawingsPage } from "./drawings/DrawingsPage";
import { ProposalPage } from "./proposal/ProposalPage";
import { BomSheetPage } from "./bom/BomSheetPage";
import { ApprovalHost } from "./ui/ApprovalDialog";
import { SettingsHost } from "./ui/SettingsDialog";
import { startInbox } from "./ui/Inbox";
import { loadTeamFonts } from "./ui/teamFonts";

/** Pages anyone can open, signed in or not. */
const PUBLIC = new Set(["/privacy", "/terms", "/delete-account", "/refunds", "/dpa", "/subprocessors", "/pay", "/checkout", "/forgot", "/reset", "/verify", "/desktop-auth"]);

export function App() {
  const { path, query } = useLocation();
  const session = useSession();
  useEffect(() => {
    // Preview builds (VITE_PREVIEW_DEMO, set by scripts/vercel-build.mjs only for Vercel previews)
    // open straight into the demo account instead of the sign-in page.
    api.me().then(setSession, () =>
      import.meta.env.VITE_PREVIEW_DEMO === "1" ? api.demoLogin().then((r) => setSession(r.session), () => setSession(null)) : setSession(null),
    );
  }, []);
  // Analytics: who is signed in, and one page view per screen.
  useEffect(() => {
    if (session !== undefined) identifySession(session);
  }, [session]);
  // Inbox polling (desktop notifications) and the team's fonts, once signed in.
  const signedIn = session ? `${session.user.id}/${session.team.id}` : "";
  useEffect(() => {
    if (!signedIn) return;
    startInbox();
    loadTeamFonts();
  }, [signedIn]);
  const screen = session === null && !PUBLIC.has(path) && !path.startsWith("/review/") && !path.startsWith("/p/") && !path.startsWith("/i/") && !path.startsWith("/c/") && !path.startsWith("/d/") ? (query.has("signup") || query.has("invite") ? "Sign up" : "Log in") : session && session.user.onboarded === false && path !== "/join" && path !== AGENT_SIGN_IN_PATH ? "Onboarding" : undefined;
  useEffect(() => {
    if (session === undefined && !PUBLIC.has(path) && !path.startsWith("/review/") && !path.startsWith("/p/") && !path.startsWith("/i/") && !path.startsWith("/c/") && !path.startsWith("/d/")) return;
    pageView(path, screen);
  }, [path, screen, session === undefined]);
  // Back from Google sign-in: the API marks whether it was a sign-up.
  useEffect(() => {
    const how = query.get("signed_in");
    if (!how) return;
    track(how === "google_signup" ? "sign_up" : "login", { method: "google" });
    const u = new URL(location.href);
    u.searchParams.delete("signed_in");
    history.replaceState(history.state, "", u.pathname + u.search + u.hash);
  }, [query.get("signed_in")]);
  // Sign in with Rigg: logging in with Google comes back to the dashboard, so go on to the request from there.
  useEffect(() => {
    if (session === null && path === AGENT_SIGN_IN_PATH) rememberAgentSignIn(location.search);
    if (!signedIn) return;
    const waiting = takeAgentSignIn();
    if (waiting && path === "/") navigate(waiting, { replace: true });
  }, [signedIn, session === null, path]);
  // Public pages, readable without an account (Google's consent screen links here).
  if (path === "/privacy") return <PrivacyPage />;
  if (path === "/terms") return <TermsPage />;
  if (path === "/delete-account") return <DeleteAccountPage />;
  if (path === "/refunds") return <RefundsPage />;
  if (path === "/dpa") return <DpaPage />;
  if (path === "/subprocessors") return <SubprocessorsPage />;
  // Paddle's payment link for emailed invoices; works signed out.
  if (path === "/pay") return <PayPage />;
  if (path === "/checkout") return <PayPage returnToApp />;
  // Links from emails and "Forgot password?".
  if (path === "/forgot") return <ForgotPage />;
  if (path === "/reset") return <ResetPage />;
  if (path === "/verify") return <VerifyPage />;
  // Where a Google sign-in for the Mac app ends in the browser.
  if (path === "/desktop-auth") return <DesktopAuthPage />;
  // A client approval link: no account needed, signed in or not.
  const review = match("/review/:token", path);
  if (review) return <ReviewPage token={review.token!} />;
  // A proposal's client link: read it and accept it, no account needed.
  const clientLink = match("/p/:token", path);
  if (clientLink) return <ClientProposalPage token={clientLink.token!} />;
  // Where a proposal's client chooses between budget tiers, no account needed.
  const choice = match("/c/:token", path);
  if (choice) return <ClientChoicePage token={choice.token!} />;
  // An invoice's client link: read it and download it, no account needed.
  const clientInvoice = match("/i/:token", path);
  if (clientInvoice) return <ClientInvoicePage token={clientInvoice.token!} />;
  // A drawing package shared with a client: they sign in there with a link or a code from their email.
  const shared = match("/d/:id", path);
  if (shared) return <SharedPackagePage key={shared.id} id={shared.id!} />;
  if (session === undefined) return <AppLoading />;
  if (session === null) return <AuthPage />;
  // ChatGPT, Claude or another agent asking to read this person's team; new accounts answer this before the questions.
  if (path === AGENT_SIGN_IN_PATH) return <OAuthPage key={session.user.id} search={location.search} />;
  // New accounts answer a few questions first (once; "Skip for now" counts).
  // Not on /join: accepting a teammate's invite skips the questions.
  if (session.user.onboarded === false && path !== "/join") return <OnboardingPage />;
  // Keyed by team so switching teams reloads every page's data.
  return (
    <>
      <TopStrips />
      <Routes key={session.team.id} path={path} />
      <ShareHost />
      <ExportHost />
      <RevisionsHost />
      <PricingHost />
      <MoveHost />
      <NewProposalHost />
      <DialogHost />
      <ApprovalHost />
      <SettingsHost />
      <ToastHost />
    </>
  );
}

function Routes({ path }: { path: string }) {
  let m: Record<string, string> | null;
  if (path === "/join") return <JoinPage />;
  if (path === "/team") return <TeamPage section="overview" />;
  if ((m = match("/team/:section", path)) && TEAM_SECTIONS.includes(m.section as TeamSection)) return <TeamPage section={m.section as TeamSection} />;
  if (path === "/feedback") return <FeedbackPage />;
  if (path === "/billing") return <BillingPage />;
  if (path === "/admin") return <AdminPage section="overview" />;
  if (path === "/admin/users") return <AdminPage section="users" />;
  if ((m = match("/projects/:id", path))) return <GalleryPage projectId={m.id!} />;
  if ((m = match("/rooms/:id/survey", path))) return <SurveyPage roomId={m.id!} />;
  if ((m = match("/proposals/:id", path))) return <ProposalPage key={m.id} proposalId={m.id!} />;
  if ((m = match("/drawings/:id", path))) return <DrawingsPage key={m.id} packageId={m.id!} />;
  if ((m = match("/invoices/:id", path))) return <InvoicePage key={m.id} invoiceId={m.id!} />;
  if ((m = match("/boms/:id", path))) return <BomSheetPage key={m.id} sheetId={m.id!} />;
  if ((m = match("/options/:id", path))) return <OptionPage optionId={m.id!} view="map" />;
  if ((m = match("/options/:id/bom", path))) return <OptionPage optionId={m.id!} view="bom" />;
  if ((m = match("/options/:id/bom/:bom", path))) return <OptionPage optionId={m.id!} view="bom" bomId={m.bom!} />;
  if ((m = match("/options/:id/cables", path))) return <OptionPage optionId={m.id!} view="cables" />;
  // The old wall elevations page: its sheets are in the drawing package now.
  if ((m = match("/options/:id/elevations", path))) return <OptionPage optionId={m.id!} view="map" />;
  if ((m = match("/options/:id/versions/:version", path))) return <VersionPage key={m.version} optionId={m.id!} versionId={m.version!} />;
  // The old Sketch tab: now the Site panel beside the map.
  if ((m = match("/options/:id/sketch", path))) return <OptionPage optionId={m.id!} view="map" site />;
  if (path === "/projects") return <HomePage view="projects" />;
  if (path === "/favorites") return <HomePage view="favorites" />;
  if (path === "/invoices") return <HomePage view="invoices" />;
  if (path === "/search") return <HomePage view="search" />;
  if (path === "/trash") return <HomePage view="trash" />;
  if (path === "/library/rigg-catalog") return <HomePage view="library" riggCatalog />;
  if ((m = match("/library/items/:id", path))) return <HomePage key={m.id} view="library" libraryItem={m.id!} />;
  if (path === "/library") return <HomePage view="library" />;
  if (path === "/library/tiers") return <HomePage view="library" librarySection="tiers" />;
  if (path === "/library/device-types") return <HomePage view="library" librarySection="device-types" />;
  if (path === "/templates") return <HomePage view="templates" />;
  if (path === "/connect-agent") return <HomePage view="agent" />;
  if (path === "/shared") return <HomePage view="shared" />;
  return <HomePage view="recent" />;
}
