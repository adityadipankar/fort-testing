import { useEffect } from "react";
import { desktopAuthLink } from "../desktopApp";
import { AuthLayout } from "./AuthPage";

// Read once as the page loads, and taken out of the address before analytics start (main.tsx).
const onPage = typeof location !== "undefined" && location.pathname === "/desktop-auth";
const link = onPage ? desktopAuthLink(location.search) : null;
const failed = onPage && new URLSearchParams(location.search).has("auth_error");
if (link) history.replaceState(history.state, "", location.pathname);

/** Where a Google sign-in for the Mac app ends in the browser: hands it to the app (apps/desktop/src/signin.ts). */
export function DesktopAuthPage() {
  useEffect(() => {
    if (link) location.assign(link);
  }, []);

  if (!link)
    return (
      <AuthLayout>
        <h1 className="auth-title">Go back to RiggStudio</h1>
        <p className="auth-sub">This sign-in link has been used. If you're not signed in, choose Continue with Google in the Mac app again.</p>
      </AuthLayout>
    );
  return (
    <AuthLayout>
      <h1 className="auth-title">{failed ? "Google sign-in didn't finish" : "You're signed in with Google"}</h1>
      <p className="auth-sub">{failed ? "Go back to the Mac app to try again." : "Your browser may ask to open RiggStudio. You can close this tab afterwards."}</p>
      <div className="auth-actions">
        <a className="auth-submit" href={link}>
          Open RiggStudio
        </a>
      </div>
    </AuthLayout>
  );
}
