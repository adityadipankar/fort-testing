/**
 * Google Analytics 4 + Microsoft Clarity on rigg.design (see packages/analytics).
 * build.tsx bundles this and inlines it, with the ids, on every page of the
 * production site only. Sends the page view and the clicks that matter:
 * Get started / Log in, pricing plans, contact links, FAQ opens, and the
 * calculators being used. GA's enhanced measurement adds scrolls, outbound
 * links and file downloads by itself.
 */
import { initAnalytics, track, trackPage, type Params } from "@signal/analytics";

declare global {
  interface Window {
    __RIGG_ANALYTICS__?: { gaId?: string; clarityId?: string };
  }
}

/** Where on the page a link sits: its [data-track] label, else header, footer, or the section's id/class. */
export function placeOf(el: Element): string {
  const tagged = el.closest<HTMLElement>("[data-track]");
  if (tagged) return tagged.dataset.track!;
  if (el.closest("header")) return "header";
  if (el.closest("footer")) return "footer";
  const section = el.closest("section");
  if (section) return section.id || section.className.split(/\s+/)[0] || "section";
  return "page";
}

/** The event for a clicked link, or null for links we don't count separately. */
export function linkEvent(href: string, text: string, place: string): [string, Params] | null {
  const label = text.trim().replace(/\s+/g, " ").slice(0, 60);
  if (href.startsWith("mailto:")) {
    const subject = new URL(href.replace(/^mailto:[^?]*/, "https://x/")).searchParams.get("subject") ?? undefined;
    return ["contact_click", { place, subject }];
  }
  let url: URL;
  try {
    url = new URL(href, location.href);
  } catch {
    return null;
  }
  if (url.searchParams.has("signup")) return ["sign_up_click", { place, label, plan: place.startsWith("plan-") ? place.slice(5) : undefined }];
  if (url.pathname === "/login") return ["login_click", { place }];
  if (url.pathname.startsWith("/tools/")) return ["tool_open", { tool: url.pathname.slice(7), place }];
  if (/\/download\b|\.dmg$/.test(url.pathname)) return ["download_click", { place, label }];
  return null;
}

function start() {
  const ids = window.__RIGG_ANALYTICS__ ?? {};
  if (!initAnalytics({ app: "site", gaId: ids.gaId, clarityId: ids.clarityId })) return;
  trackPage(location.pathname, document.title);

  document.addEventListener("click", (e) => {
    const a = (e.target as Element | null)?.closest?.("a[href]");
    if (!a) return;
    const ev = linkEvent(a.getAttribute("href")!, a.textContent ?? "", placeOf(a));
    if (ev) track(ev[0], ev[1]);
  });

  // FAQ answers opened (details/summary).
  document.querySelectorAll("details").forEach((d) =>
    d.addEventListener("toggle", () => {
      if (d.open) track("faq_open", { question: d.querySelector("summary")?.textContent?.trim().slice(0, 100) });
    }),
  );

  // A calculator used: once per page, on the first change to its inputs.
  document.querySelectorAll<HTMLFormElement>("form[data-calc]").forEach((form) => {
    let used = false;
    form.addEventListener("input", () => {
      if (used) return;
      used = true;
      track("calculator_use", { tool: form.dataset.calc });
    });
  });
}

if (typeof document !== "undefined") start();
