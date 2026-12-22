import { colors } from "@signal/tokens";
import { readFileSync } from "node:fs";
import type { ReactNode } from "react";
import { PAID_PLANS, PLANS, TRIAL_DAYS, TRIAL_PLAN } from "@signal/core";
import { COMPARE, COMPARE_CHECKED, COMPARE_CLAIMS, COMPARE_PRICE, COMPARE_TEAM, DESCRIPTION, VERDICT, FAQ, FEATURE_GROUPS, type FeatureGroup, HERO_TITLE, HERO_NOTES, HOME_POINTS, MOBILE_APPS, type Product, PRODUCTS, SITE_NAME, SITE_UPDATED, STEPS, WHY } from "./content";
import { Apple, Arrow, ArrowUpRight, Caret, GooglePlay, Icon, PlatformIcons, Tick } from "./icons";
import { TOOL_PAGES } from "./tools/pages";
import { CONTACT, DeleteAccountContent, DpaContent, LEGAL_TITLES, LEGAL_UPDATED, PrivacyContent, RefundContent, SubprocessorsContent, TermsContent } from "./legal";
import { DevelopersContent } from "./developers";
import { SOLUTION_PAGES } from "./solutions";
import { HELP_PAGES } from "./help";
import { SOLUTIONS } from "./solutions-content";
import { STUDIO_WORDMARK } from "./wordmark";

/** How one build of the site links: where it lives and where the app is. */
export type SiteConfig = {
  /** Path prefix of the pages: "" at rigg.design, "/site" for previews on other hosts. */
  base: string;
  /** Where "Log in" and "Get started" go, e.g. https://app.rigg.design ("" = this host). */
  appUrl: string;
  /** Canonical origin of the public site. */
  origin: string;
  /** Previews are kept out of search engines. */
  indexable: boolean;
  /** Google Analytics / Clarity ids: production site only (see analytics-client.ts). */
  analytics?: { gaId?: string; clarityId?: string };
};

/** Static files (CSS, fonts, pictures) are served from here on every host. */
export const ASSETS = "/site-assets";
export const BRAND_PATH =
  "M21 4.13672H12.2842C7.78453 4.13672 4.13672 7.78456 4.13672 12.2842V21H3V12.2842C3 7.15671 7.15667 3 12.2842 3H21V4.13672ZM21 6.97949H12.2842C9.35426 6.97949 6.97866 9.35432 6.97852 12.2842V21H5.46289V12.2842C5.46303 8.51718 8.51712 5.46387 12.2842 5.46387H21V6.97949ZM21 8.11523H12.2842C9.98208 8.11529 8.11621 9.98208 8.11621 12.2842V21H7.3584V12.2842C7.3584 9.56352 9.56351 7.35748 12.2842 7.35742H21V8.11523ZM21 9.44141H12.2842C10.7147 9.44143 9.44263 10.7138 9.44238 12.2832V20.999H8.30566V12.2832C8.30591 10.0859 10.0869 8.30471 12.2842 8.30469H21V9.44141ZM21 5.08301H12.2842C8.30774 5.08301 5.08398 8.3068 5.08398 12.2832V20.998H4.32617V12.2832C4.32617 7.88823 7.88917 4.3252 12.2842 4.3252H21V5.08301Z";

export type Page = {
  /** URL path at the site root, e.g. "/features". */
  path: string;
  /** Output file name without extension. */
  file: string;
  title: string;
  description: string;
  render: (c: SiteConfig) => ReactNode;
  /** A bundled script to inline at the end of the page (see build.tsx). */
  script?: "tools" | "download" | "home" | "help";
  /** Structured data for this page (the site-wide Organization and WebSite are added to every page). */
  jsonLd?: (c: SiteConfig) => object[];
  /** When the page's content last changed (YYYY-MM-DD), for sitemap.xml. Defaults to SITE_UPDATED. */
  updated?: string;
  /** Name in breadcrumbs; pages without one (and with no jsonLd of their own) get no BreadcrumbList. */
  crumb?: string;
};

// ------------------------------------------------------------------ pieces

function BrandMark({ size = 36, inset = false }: { size?: number; inset?: boolean }) {
  return (
    <svg className="brand-mark" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <rect className="brand-mark-tile" width="24" height="24" rx="5" />
      {/* inset: the R drawn smaller, with more of the tile around it (the mini header, Aditya 2026-12-21). */}
      <path className="brand-mark-lines" d={BRAND_PATH} transform={inset ? "translate(12 12) scale(0.7) translate(-12 -12)" : undefined} />
    </svg>
  );
}

const NAV = [
  { path: "/features", label: "Features" },
  { path: "/pricing", label: "Pricing" },
  { path: "/download", label: "Download" },
];

export const href = (c: SiteConfig, path: string) => (path === "/" ? `${c.base}/` : `${c.base}${path}`);
export const app = (c: SiteConfig, path = "/") => `${c.appUrl}${path}`;

/** The main links (Products menu + NAV). The header shows them; on the homepage they sit on the hero's logo row instead. */
function MainNav({ c, current, className = "", label = "Main", login = false }: { c: SiteConfig; current: string; className?: string; label?: string; login?: boolean }) {
  return (
        <nav className={`site-nav ${className}`} aria-label={label}>
          {/* Products: opens on hover or focus, no script needed. */}
          <div className="nav-products">
            <a href={href(c, `/products/${PRODUCTS[0]!.slug}`)} aria-current={current.startsWith("/products/") ? "page" : undefined} aria-haspopup="true">
              Products <Caret />
            </a>
            <div className="nav-panel">
              {PRODUCTS.map((p) => (
                <a key={p.slug} href={href(c, `/products/${p.slug}`)} aria-current={current === `/products/${p.slug}` ? "page" : undefined}>
                  <span className="feature-icon">
                    <Icon name={p.icon} />
                  </span>
                  <span>
                    <b>{p.name}</b>
                    <small>{p.line}</small>
                  </span>
                </a>
              ))}
            </div>
          </div>
          {NAV.map((n) => (
            <a key={n.path} href={href(c, n.path)} aria-current={current === n.path ? "page" : undefined}>
              {n.label}
            </a>
          ))}
        {login && (
          <a className="btn btn-quiet btn-head nav-login" href={app(c, "/login")}>
            Log in
          </a>
        )}
        </nav>
  );
}

function Header({ c, current }: { c: SiteConfig; current: string }) {
  return (
    <header className={current === "/" ? "site-head is-home" : "site-head"}>
      <div className="wrap site-head-row">
        <a href={href(c, "/")} className="site-brand" aria-label="RiggStudio home">
          <BrandMark inset />
        </a>
        <MainNav c={c} current={current} />
        <div className="site-head-ctas">
          <a className="btn btn-quiet btn-head" href={app(c, "/login")}>
            Log in
          </a>
          <a className="btn btn-primary btn-head" href={app(c, "/?signup")}>
            Get started <Arrow />
          </a>
          {/* Small screens: the nav folds into a menu (no script needed). */}
          <details className="site-menu">
            <summary aria-label="Menu">
              <span />
              <span />
            </summary>
            <nav aria-label="Main">
              {PRODUCTS.map((p) => (
                <a key={p.slug} href={href(c, `/products/${p.slug}`)}>
                  {p.name}
                </a>
              ))}
              {NAV.map((n) => (
                <a key={n.path} href={href(c, n.path)} aria-current={current === n.path ? "page" : undefined}>
                  {n.label}
                </a>
              ))}
              <a href={app(c, "/login")}>Log in</a>
            </nav>
          </details>
        </div>
      </div>
    </header>
  );
}

function Footer({ c }: { c: SiteConfig }) {
  return (
    <footer className="site-foot">
      <div className="wrap site-foot-grid">
        <div className="site-foot-brand">
          <a href={href(c, "/")} className="site-brand" aria-label="RiggStudio home">
            <BrandMark size={24} />
            <svg className="site-word" viewBox={STUDIO_WORDMARK.viewBox} aria-hidden="true">
              {STUDIO_WORDMARK.paths.map((d) => (
                <path key={d} d={d} />
              ))}
            </svg>
          </a>
          <p>Site survey, signal flow and BOM for AV teams.</p>
          <StoreBadges />
        </div>
        <div>
          <h2>Product</h2>
          <a href={href(c, "/features")}>Features</a>
          {PRODUCTS.map((p) => (
            <a key={p.slug} href={href(c, `/products/${p.slug}`)}>
              {p.name}
            </a>
          ))}
          <a href={href(c, "/pricing")}>Pricing</a>
          <a href={href(c, "/download")}>Mac app</a>
          <a href={href(c, "/developers")}>API and webhooks</a>
          {SOLUTIONS.map((x) => (
            <a key={x.path} href={href(c, x.path)}>
              {x.name}
            </a>
          ))}
          <a href={app(c, "/login")}>Log in</a>
        </div>
        <div>
          <h2>Free tools</h2>
          <a href={href(c, "/tools/display-size-calculator")}>Display size</a>
          <a href={href(c, "/tools/speaker-spacing-calculator")}>Speaker spacing</a>
          <a href={href(c, "/tools/voltage-drop-calculator")}>Voltage drop</a>
          <a href={href(c, "/tools")}>All tools</a>
        </div>
        <div>
          <h2>Company</h2>
          <a href={href(c, "/about")}>About</a>
          <a href={href(c, "/help")}>Help centre</a>
          <a href={href(c, "/contact")}>Contact</a>
          <a href={`mailto:${CONTACT}`}>{CONTACT}</a>
        </div>
        <div>
          <h2>Legal</h2>
          <a href={href(c, "/privacy")}>Privacy</a>
          <a href={href(c, "/terms")}>Terms</a>
          <a href={href(c, "/refunds")}>Refunds</a>
          <a href={href(c, "/delete-account")}>Delete account</a>
          <a href={href(c, "/dpa")}>DPA</a>
          <a href={href(c, "/subprocessors")}>Subprocessors</a>
          {c.analytics && (
            <a href={href(c, "/privacy#cookies")} data-consent-settings="">
              Cookie settings
            </a>
          )}
        </div>
      </div>
      <div className="wrap site-foot-base">© 2026 RiggStudio</div>
    </footer>
  );
}

/** A product screenshot in a quiet window frame, light or dark to match the visitor's theme. */
export function Shot({ name, alt, wide = false, eager = false, w = 1440, h = 900 }: { name: string; alt: string; wide?: boolean; eager?: boolean; w?: number; h?: number }) {
  return (
    <figure className={`shot${wide ? " shot-wide" : ""}`}>
      <div className="shot-bar" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
      <picture>
        <img
          src={`${ASSETS}/shot-${name}-light.webp`}
          alt={alt}
          width={w}
          height={h}
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          {...(eager ? { fetchPriority: "high" as const } : {})}
        />
      </picture>
    </figure>
  );
}

export function CtaBand({ c }: { c: SiteConfig }) {
  return (
    <section className="cta-band">
      <div className="wrap cta-band-inner card-solo">
        <h2>Bring your next AV project into RiggStudio</h2>
        <p>Try Pro free for 14 days, no card needed.</p>
        <div className="ctas">
          <a className="btn btn-primary" href={app(c, "/?signup")}>
            Get started free <Arrow />
          </a>
          <a className="btn btn-quiet" href={href(c, "/help")}>
            See how it works
          </a>
        </div>
      </div>
    </section>
  );
}

export function FeatureGrid({ group }: { group: FeatureGroup }) {
  return (
    <ul className="feature-grid cards cards-3">
      {group.features.map((f) => (
        <li key={f.title} className="feature">
          <span className="feature-icon">
            <Icon name={f.icon} />
          </span>
          <h3>{f.title}</h3>
          <p>{f.text}</p>
        </li>
      ))}
    </ul>
  );
}

export function PageHero({ title, intro }: { eyebrow?: string; title: string; intro: ReactNode }) {
  return (
    <section className="page-hero wrap">
      {/* No eyebrow above the title, as on the homepage (Aditya, 2026-12-21). */}
      <h1>{title}</h1>
      <p className="lede">{intro}</p>
    </section>
  );
}

// ------------------------------------------------------------------ pages

/** The R's silhouette in the mark's 24-unit box, traced before the mark fills (as on the splash). */
const R_OUTLINE = "M3 21 V12.2842 A9.2842 9.2842 0 0 1 12.2842 3 H21 V9.44141 H12.2842 A2.84279 2.84279 0 0 0 9.44141 12.2842 V21 Z";

/**
 * Something placed on the canvas, like a frame in Figma: its name above it and,
 * when `selected`, a selection outline with handles and its size below.
 */
function Frame({ name, size, selected = false, className = "", children }: { name: string; size?: string; selected?: boolean; className?: string; children: ReactNode }) {
  return (
    <div className={`frame${selected ? " is-selected" : ""}${className ? ` ${className}` : ""}`}>
      <span className="frame-name" aria-hidden="true">
        {name}
      </span>
      {children}
      {selected && (
        <span className="frame-sel" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
          {size && <b>{size}</b>}
        </span>
      )}
    </div>
  );
}

/** Rigg Survey's store badges; a store that isn't live yet shows "Coming soon" instead of a link. */
export function StoreBadges({ only }: { only?: "App Store" | "Google Play" } = {}) {
  return (
    <div className="stores">
      {MOBILE_APPS.filter((a) => !only || a.store === only).map((a) => {
        const inner = (
          <>
            {a.store === "App Store" ? <Apple /> : <GooglePlay />}
            <span>
              <small>{a.live ? (a.store === "App Store" ? "Download on the" : "Get it on") : "Coming soon to"}</small>
              {a.store}
            </span>
          </>
        );
        return a.live && a.url ? (
          <a key={a.store} className="store" href={a.url} rel="noopener">
            {inner}
          </a>
        ) : (
          <span key={a.store} className="store is-soon" title={`Rigg Survey for ${a.platform} is in review`}>
            {inner}
          </span>
        );
      })}
    </div>
  );
}

/**
 * An iPhone 17 Pro Max, from the device frame in the iPhone 17 community
 * file Aditya picked in Figma (public/iphone-17-frame.webp, Cosmic Orange).
 * The frame is 1470 × 3000 with a transparent 1320 × 2868 screen at 75, 66;
 * the screenshot sits under it, so the frame's own bezel rounds its corners
 * and the frame's Dynamic Island covers the screenshot's.
 */
const FRAME = { w: 1470, h: 3000, x: 75, y: 66, sw: 1320, sh: 2868, r: 160 } as const;
function IPhone({ name, alt, demo }: { name: string; alt: string; demo?: readonly string[] }) {
  const id = `scr-${name}${demo ? "-demo" : ""}`;
  const screens = demo ?? [name];
  return (
    // ramp-exempt: device geometry in the frame's own pixels (an SVG viewport)
    <svg className={demo ? "iphone is-demo" : "iphone"} viewBox={`0 0 ${FRAME.w} ${FRAME.h}`} role="img" aria-label={alt} style={demo ? { ["--demo-n" as string]: demo.length } : undefined}>
      <defs>
        <clipPath id={id}>
          <rect x={FRAME.x} y={FRAME.y} width={FRAME.sw} height={FRAME.sh} rx={FRAME.r} />
        </clipPath>
      </defs>
      {screens.map((s, i) => (
        <image
          key={s}
          href={`${ASSETS}/shot-${s}.webp`}
          x={FRAME.x}
          y={FRAME.y}
          width={FRAME.sw}
          height={FRAME.sh}
          preserveAspectRatio="xMidYMin slice"
          clipPath={`url(#${id})`}
          className={demo ? "demo-screen" : undefined}
          style={demo ? { ["--demo-i" as string]: i } : undefined}
        />
      ))}
      <image href={`${ASSETS}/iphone-17-frame.webp`} width={FRAME.w} height={FRAME.h} />
    </svg>
  );
}

/**
 * A short silent recording, looped by loops.ts while it is on screen. The
 * poster shows until then, and stays for visitors who ask for reduced motion.
 */
function Loop({ name, w, h, alt }: { name: string; w: number; h: number; alt: string }) {
  return <video data-loop src={`${ASSETS}/${name}.mp4`} poster={`${ASSETS}/${name}.webp`} width={w} height={h} muted loop playsInline preload="none" aria-label={alt} />;
}

/** A recording in a plain device outline: a phone, but no make of phone. */
function DeviceLoop({ name, w, h, alt }: { name: string; w: number; h: number; alt: string }) {
  return (
    <div className="bento-device">
      <Loop name={name} w={w} h={h} alt={alt} />
    </div>
  );
}

/**
 * The product itself on each bento card (Aditya, 2026-12-22), by the point's
 * `art`. Captured from the apps with the sample project. The line drawings
 * these replaced are still in living.ts, and the approval form is still in
 * public/bento-approval.webp, and the Share window in bento-share.webp.
 */
/** North wall and floor of the sample flowmap, drawn by the product's own SVG export (flowSvg in packages/report). */
const FLOWMAP_SVG = readFileSync(new URL("./bento-flowmap.svg", import.meta.url), "utf8");

/** The sample project's cables, as the app's Cables page lists them (its Cable and Note columns left out). */
const CABLES: [id: string, from: [string, string, string], to: [string, string, string], signal: string, metres: string][] = [
  ["C-001", ["FB-01", "Floor Box", "OUT 2 · Floor"], ["FP-01", "Flat Panel Display", "HDMI 1 · North Wall"], "HDMI", "3.6"],
  ["C-002", ["SW-01", "Network Switch", "P12 · RK-01 Main Rack U12"], ["FP-01", "Flat Panel Display", "LAN 1 · North Wall"], "PoE", "22"],
  ["C-003", ["FP-01", "Flat Panel Display", "CEC 1 · North Wall"], ["DS-01", "DSP", "IN 3 · RK-01 Main Rack U17"], "CEC", "18.2"],
  ["C-004", ["SW-01", "Network Switch", "P1 · RK-01 Main Rack U12"], ["MI-01", "Ceiling Mic Array", "PoE 1 · Ceiling"], "PoE", "15"],
  ["C-005", ["DS-01", "DSP", "OUT 1 · RK-01 Main Rack U17"], ["SP-01", "Ceiling Speaker", "SPK 1 · Ceiling"], "Speaker", "30"],
];

/** The Cables page's table in the app's own type and colours, as text, so it stays sharp at any zoom. */
function CableSchedule() {
  const end = ([ref, name, port]: [string, string, string]) => (
    <span>
      <code>{ref}</code> {name}
      <small>{port}</small>
    </span>
  );
  return (
    <div className="bento-shot bento-cables" role="img" aria-label="The cable schedule: each cable's ID, the devices and ports it runs between, its signal and its length.">
      <div aria-hidden="true">
        <b>Cable schedule</b>
        <div>
          <span>ID</span>
          <span>From</span>
          <span>To</span>
          <span>Signal</span>
          <span>Length (m)</span>
        </div>
        {CABLES.map(([id, from, to, signal, metres]) => (
          <div key={id}>
            <code>{id}</code>
            {end(from)}
            {end(to)}
            <span>{signal}</span>
            <code>{metres}</code>
          </div>
        ))}
      </div>
    </div>
  );
}

/** A browser window, as wide as its picture. */
function BentoWindow({ children }: { children: ReactNode }) {
  return (
    <div className="bento-window">
      <div className="bento-window-bar" aria-hidden="true">
        <i />
        <i />
        <i />
        <span>app.rigg.design</span>
      </div>
      {children}
    </div>
  );
}

const LIVE_ALT = "Three people working on one flowmap, each with a named cursor, one of them typing a message.";
const BENTO_SHOTS: Record<string, ReactNode> = {
  install: <CableSchedule />,
  flowmap: <div className="bento-shot" role="img" aria-label="Part of a flowmap: a display and a camera on the north wall, a floor box and a floor core below, joined by an HDMI cable." dangerouslySetInnerHTML={{ __html: FLOWMAP_SVG }} />,
  survey: <DeviceLoop name="bento-survey" w={1320} h={2704} alt="Rigg Survey on a phone: a room is drawn, then a wall device is placed and turned." />,
  // Phones get a closer view of the same screen, so both read at their size.
  calm: (
    <>
      <BentoWindow>
        <img src={`${ASSETS}/bento-templates.webp`} width={2919} height={1500} loading="lazy" alt="The templates screen in RiggStudio, with rooms to start from: meeting room, auditorium, video wall." />
      </BentoWindow>
      <img className="bento-shot is-small" src={`${ASSETS}/bento-templates-small.webp`} width={1410} height={1200} loading="lazy" alt="Templates in RiggStudio: meeting room, auditorium, classroom and video wall." />
    </>
  ),
  proposals: (
    <div className="bento-pages">
      <iframe src={`${ASSETS}/bento-proposal.html`} title="A proposal scrolling from its cover to the summary, drawings and bill of materials." loading="lazy" tabIndex={-1} inert />
    </div>
  ),
  team: (
    <>
      <BentoWindow>
        <Loop name="bento-live" w={2160} h={1260} alt={LIVE_ALT} />
      </BentoWindow>
      <div className="bento-shot is-small">
        <Loop name="bento-live-small" w={1000} h={1000} alt={LIVE_ALT} />
      </div>
    </>
  ),
};

/** Desktop pictures on the canvas as a frame; with several, they play through on a loop. */
function ScreenDemo({ shots, alt }: { shots: readonly string[]; alt: string }) {
  return (
    <div className={`screen-demo${shots.length > 1 ? " is-demo" : ""}${shots.every((f) => f.startsWith("sheet-")) ? " is-pages" : ""}`} role="img" aria-label={alt || undefined} aria-hidden={alt ? undefined : true} style={shots.length > 1 ? { ["--demo-n" as string]: shots.length } : undefined}>
      {shots.map((f, i) => (
        <img key={f} src={`${ASSETS}/${f}`} alt="" loading="lazy" className={shots.length > 1 ? "demo-screen" : undefined} style={shots.length > 1 ? { ["--demo-i" as string]: i } : undefined} />
      ))}
    </div>
  );
}

/**
 * A homepage product card opened full width on the dot grid: the pitch and a
 * live demo, then a chapter per step with its screen, then the features.
 * Rendered closed; home-client.ts opens it from the card it belongs to.
 */
function ProductStoryPanel({ p, c }: { p: Product; c: SiteConfig }) {
  const st = p.story!;
  return (
    <div className="story" id={`story-${p.slug}`} role="region" aria-labelledby={`story-${p.slug}-title`} inert>
      <div className="story-inner">
      <div className="story-bar">
        <span className="story-name">
          <Icon name={p.icon} />
          {p.name}
          <PlatformIcons platforms={p.platforms} />
        </span>
        <button type="button" className="story-close" aria-label={`Close ${p.name}`}>
          <Icon name="close" />
        </button>
      </div>
      <div className="story-body">
        <div className="story-head">
          <div className="story-copy">
            <p className="eyebrow">{p.kind}</p>
            <h2 id={`story-${p.slug}-title`} className="section-title">
              {p.title}
            </h2>
            <p className="lede">{st.lede}</p>
            {p.platforms.some((x) => x === "iphone" || x === "android") ? <StoreBadges /> : null}
          </div>
          <div className={`story-demo is-${st.device}`}>
            {st.device === "phone" ? (
              <IPhone name={st.demo[0]!} alt={`${p.name} in use`} demo={st.demo} />
            ) : (
              <ScreenDemo shots={st.demo} alt={`${p.name} in use`} />
            )}
          </div>
        </div>
        <ol className="story-chapters">
          {st.chapters.map((ch) => (
            <li key={ch.title} className={`is-${st.device}`}>
              {ch.shot.startsWith("sheet-") ? (
                <div className="chapter-shot is-page">
                  <img src={`${ASSETS}/${ch.shot}`} alt="" loading="lazy" />
                </div>
              ) : (
                <div className="chapter-shot" style={st.device === "screen" ? { backgroundImage: `url(${ASSETS}/${ch.shot})`, backgroundPosition: ch.at ?? "0% 0%" } : undefined}>
                  {st.device === "phone" ? <IPhone name={ch.shot} alt="" /> : null}
                </div>
              )}
              <h3>{ch.title}</h3>
              <p>{ch.text}</p>
            </li>
          ))}
        </ol>
        <p className="story-more">
          <a className="btn btn-quiet" href={href(c, `/products/${p.slug}`)}>
            More about {p.name} <Arrow />
          </a>
        </p>
      </div>
      </div>
    </div>
  );
}

/** A screenshot without window chrome: it sits on the canvas as a frame. */
function Screen({ name, alt, w, h, eager = false, phone = false }: { name: string; alt: string; w: number; h: number; eager?: boolean; phone?: boolean }) {
  return (
    <picture className={phone ? "screen screen-phone" : "screen"}>
      <img
        src={`${ASSETS}/shot-${name}${phone ? "" : "-light"}.webp`}
        alt={alt}
        width={w}
        height={h}
        loading={eager ? "eager" : "lazy"}
        decoding="async"
        {...(eager ? { fetchPriority: "high" as const } : {})}
      />
    </picture>
  );
}

/** The picture a product page puts on its canvas. */
function ProductScene({ p }: { p: Product }) {
  if (p.slug === "rigg-survey")
    return (
      <div className="phones">
        <IPhone name="phone-object" alt="Rigg Survey: the details of one AV object placed in a room sketch" />
        <IPhone name="phone-sketch" alt="Rigg Survey: a room sketched on the phone with AV objects in it" />
        <IPhone name="phone-objects" alt="Rigg Survey: the objects palette for placing AV devices in a room" />
      </div>
    );
  if (p.slug === "rigg-proposals")
    return (
      <div className="sheets">
        {(
          [
            ["cover", "The proposal cover: the project name, client and the room sketches"],
            ["summary", "The proposal's contents and summary: rooms, flowmaps, devices, cable runs and a list of its pages"],
            ["bom", "The bill of materials page of a proposal, with line items, quantities and prices"],
          ] as const
        ).map(([n, alt], i) => (
          <Frame key={n} name={`Proposal / page ${[1, 3, 6][i]}`} className={`sheet sheet-${i + 1}`}>
            <img src={`${ASSETS}/sheet-proposal-${n}.webp`} alt={alt} width={1120} height={792} loading="eager" decoding="async" />
          </Frame>
        ))}
      </div>
    );
  const shot = p.slug === "rigg-flowmap" ? { name: "flowmapzoom", w: 811, h: 750, frame: "Flowmap / Rack and table box" } : { name: "bom", w: 1120, h: 780, frame: "BOM / Boardroom, Option A" };
  return (
    <Frame name={shot.frame} className="product-frame">
      <Screen name={shot.name} w={shot.w} h={shot.h} eager alt={`${p.name}: ${p.title}`} />
    </Frame>
  );
}

function ProductPage(p: Product) {
  return (c: SiteConfig) => {
    const group = p.group ? FEATURE_GROUPS.find((g) => g.id === p.group) : undefined;
    const features = p.features ?? group?.features ?? [];
    const i = PRODUCTS.indexOf(p);
    return (
      <>
        <section className="hero product-hero">
          <div className="wrap hero-grid">
            <div className="hero-copy">
              <h1>{p.title}</h1>
              <p className="lede">{p.intro}</p>
              {p.slug === "rigg-survey" ? (
                <StoreBadges />
              ) : (
                <div className="ctas">
                  <a className="btn btn-primary" href={app(c, "/?signup")}>
                    Get started free <Arrow />
                  </a>
                  <a className="btn btn-quiet" href={href(c, MAC_DOWNLOAD_START)}>
                    <Apple /> Download for Mac
                  </a>
                </div>
              )}
              <p className="hero-note">
                <Tick /> Try Pro free for 14 days, no card needed.
              </p>
            </div>
            <div className="hero-scene">
              <ProductScene p={p} />
            </div>
          </div>
        </section>
        <section className="section wrap" aria-labelledby="what">
          <h2 id="what" className="section-title">
            {group?.intro ?? "Everything you need to win and hand over the job"}
          </h2>
          <ul className="feature-grid cards cards-3">
            {features.map((f) => (
              <li key={f.title} className="feature">
                <span className="feature-icon">
                  <Icon name={f.icon} />
                </span>
                <h3>{f.title}</h3>
                <p>{f.text}</p>
              </li>
            ))}
          </ul>
        </section>
        <section className="section wrap" aria-labelledby="flow">
          <h2 id="flow" className="section-title">
            {i === 0 ? "Where the project starts" : i === PRODUCTS.length - 1 ? "Where the project lands" : "Picks up where the last step stopped"}
          </h2>
          <ol className="steps products cards cards-4">
            {PRODUCTS.map((q, n) => (
              <li key={q.slug} className={`step${q === p ? " is-current" : ""}`}>
                <span className="step-n">{String(n + 1).padStart(2, "0")}</span>
                <span className="product-kind">
                  <PlatformIcons platforms={q.platforms} />
                  {q.kind}
                </span>
                <h3>
                  <a href={href(c, `/products/${q.slug}`)} aria-current={q === p ? "page" : undefined}>
                    {q.name}
                  </a>
                </h3>
                <p>{q.line}</p>
              </li>
            ))}
          </ol>
        </section>
        <CtaBand c={c} />
      </>
    );
  };
}

/** Figma-style comment pins on the hero screens: a pin, and a bubble whose sharp corner sits on it. */
function HeroNotes({ on }: { on: "flowmap" | "phone" }) {
  return (
    <>
      {HERO_NOTES.filter((n) => n.on === on).map((n, i) => (
        <figure key={n.who} className={n.flip ? "note is-flipped" : "note"} style={{ left: `${n.x}%`, top: `${n.y}%`, ["--i" as string]: i }}>
          <figcaption>{n.who}</figcaption>
          <p>{n.text}</p>
        </figure>
      ))}
    </>
  );
}

function Home(c: SiteConfig) {
  return (
    <>
      <section className="hero">
        <script dangerouslySetInnerHTML={{ __html: `matchMedia("(prefers-reduced-motion: reduce)").matches||document.currentScript.parentNode.classList.add("is-playing")` }} />
        {/* The splash, played once on the page's own dot grid: dots, guides, the R traced and filled, then the name. */}
        <svg className="hero-stage" aria-hidden="true" />
        {/* The abstract hero: blocks drawn on the dot grid behind everything, kept clear of the copy and logo (src/blocks.ts). */}
        <canvas className="hero-blocks" data-blocks="" data-avoid=".hero-logo > svg, .hero-nav, .hero-copy > :not(h1)" data-over=".hero-title" aria-hidden="true" />
        <div className="wrap">
          <div className="hero-logo">
            <svg className="hero-mark" viewBox="0 0 24 24" aria-hidden="true">
              <path className="hero-mark-trace" d={R_OUTLINE} pathLength={1} />
              <path className="hero-mark-fill" d={BRAND_PATH} />
            </svg>
            <svg className="hero-word" viewBox={STUDIO_WORDMARK.viewBox} role="img" aria-label="RiggStudio">
              {STUDIO_WORDMARK.paths.map((d) => (
                <path key={d} d={d} />
              ))}
            </svg>
            <MainNav c={c} current="/" className="hero-nav" label="Products and pages" login />
          </div>
        </div>
        <div className="wrap hero-grid">
          <div className="hero-copy">
            <h1 className="hero-title">
              {/* The part after the comma a step lighter (Aditya, 2026-12-21). */}
              {HERO_TITLE.split(", ")[0]},<span className="hero-title-rest"> {HERO_TITLE.split(", ").slice(1).join(", ")}</span>
            </h1>
            <div className="ctas">
              <a className="btn btn-primary" href={app(c, "/?signup")}>
                Get started free <Arrow />
              </a>
              {/* The trial line beside the button, centred on it (Aditya, 2026-12-21). */}
              <p className="hero-note">
                <Tick /> Try Pro free for 14 days, no card needed.
              </p>
            </div>
          </div>
          <div className="hero-scene hero-living">
            <canvas data-living="hero" aria-hidden="true" />
          </div>
        </div>
      </section>

      <section className="section wrap grid-band products-band" aria-labelledby="products">
        <h2 id="products" className="section-title">
          Win the job, and get it right the first time
        </h2>
        <ul className="steps products">
          {HOME_POINTS.map((x) => (
            <li key={x.title} className={`step is-${x.art}`}>
              <div className="product-shot">{BENTO_SHOTS[x.art]}</div>
              <h3>
                <a href={href(c, x.path)}>{x.title}</a>
              </h3>
            </li>
          ))}
        </ul>
      </section>

      <section className="section wrap grid-band why-band" aria-labelledby="why">
        <h2 id="why" className="section-title">
          Infrastructure for the whole job
        </h2>
        <ul className="why">
          {WHY.map((w) => (
            <li key={w.title}>
              <div className="why-shot">
                <canvas data-living={w.art} aria-hidden="true" />
              </div>
              <h3>{w.title}</h3>
            </li>
          ))}
        </ul>
      </section>

      <section className="section wrap grid-band download-band" aria-labelledby="get">
        <h2 id="get" className="section-title">
          In the office, on the road, on site
        </h2>
        <ul className="downloads">
          <li>
            <PlatformIcons platforms={["web"]} />
            <h3>RiggStudio on the web</h3>
            <p>Nothing to install, just a browser.</p>
            <a className="btn btn-primary" href={app(c, "/?signup")}>
              Get started free <Arrow />
            </a>
          </li>
          <li>
            <PlatformIcons platforms={["mac"]} />
            <h3>RiggStudio for Mac</h3>
            <p>The whole studio as a desktop app.</p>
            <a className="btn btn-quiet" href={href(c, MAC_DOWNLOAD_START)}>
              <Apple /> Download for Mac
            </a>
          </li>
          <li>
            <PlatformIcons platforms={["iphone"]} />
            <h3>Rigg Survey for iPhone</h3>
            <p>Survey the site, even with no signal.</p>
            <StoreBadges only="App Store" />
          </li>
          <li>
            <PlatformIcons platforms={["android"]} />
            <h3>Rigg Survey for Android</h3>
            <p>Survey the site, even with no signal.</p>
            <StoreBadges only="Google Play" />
          </li>
        </ul>
      </section>

      <section className="section wrap grid-band" aria-labelledby="faq">
        <h2 id="faq" className="section-title">
          Frequently asked
        </h2>
        <dl className="faq">
          {FAQ.map((f) => (
            <div key={f.q}>
              <dt>{f.q}</dt>
              <dd>{f.a}</dd>
            </div>
          ))}
        </dl>
      </section>

      <CtaBand c={c} />
    </>
  );
}

function Features(c: SiteConfig) {
  return (
    <>
      <PageHero
        eyebrow="Features"
        title="Everything an AV project needs, from the first site walk to the final invoice"
        intro="Rigg Survey on the phone and RiggStudio in the browser share one project, so every survey object becomes a device on the flowmap and a line on the BOM."
      />
      {/* Every feature at a glance, moved here from the homepage (Aditya, 2026-12-21); each group jumps to its section below. */}
      <section className="section wrap grid-band" aria-labelledby="all">
        <h2 id="all" className="section-title">
          All the features, at a glance
        </h2>
        <div className="all-features">
          {FEATURE_GROUPS.map((g) => (
            <div key={g.id} className="all-group">
              <h3>
                <a href={`#${g.id}`}>{g.eyebrow}</a>
              </h3>
              <ul>
                {g.features.map((f) => (
                  <li key={f.title}>
                    <Icon name={f.icon} size={16} />
                    {f.title}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
      {/* Rigg next to XTEN-AV and D-Tools Cloud (Aditya, 2026-12-21): facts from their public pages, dated. */}
      <section className="section wrap grid-band compare-band" aria-labelledby="compare">
        <h2 id="compare" className="section-title">
          How Rigg compares
        </h2>
        <ul className="compare-claims cards cards-3">
          {COMPARE_CLAIMS.map((k) => (
            <li key={k.title}>
              <h3>{k.title}</h3>
              <p>{k.text}</p>
            </li>
          ))}
        </ul>
        <div className="table-scroll">
          <table className="compare">
            <thead>
              <tr>
                <th scope="col">
                  <span className="sr-only">Feature</span>
                </th>
                <th scope="col" className="is-rigg">
                  Rigg
                </th>
                <th scope="col">XTEN-AV</th>
                <th scope="col">D-Tools Cloud</th>
              </tr>
            </thead>
            <tbody>
              {COMPARE.map((r) => (
                <tr key={r.area}>
                  <th scope="row">{r.area}</th>
                  {([r.rigg, r.xten, r.dtools] as const).map((cell, i) => (
                    <td key={i} className={i === 0 ? "is-rigg" : undefined}>
                      <span className={`verdict is-${cell.v}`}>{VERDICT[cell.v]}</span>
                      {cell.note && <span className="verdict-note">{cell.note}</span>}
                    </td>
                  ))}
                </tr>
              ))}
              <tr className="compare-cost">
                <th scope="row">Cost per year, team of 10</th>
                {([COMPARE_TEAM.rigg, COMPARE_TEAM.xten, COMPARE_TEAM.dtools] as const).map((c, i) => (
                  <td key={i} className={i === 0 ? "is-rigg" : undefined}>
                    <strong className="cost">{c.total}</strong>
                    <span className="verdict-note">{c.how}</span>
                  </td>
                ))}
              </tr>
              <tr>
                <th scope="row">List price</th>
                <td className="is-rigg">{COMPARE_PRICE.rigg}</td>
                <td>{COMPARE_PRICE.xten}</td>
                <td>{COMPARE_PRICE.dtools}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="compare-note">
          From each company's public website and help pages, checked {COMPARE_CHECKED}. Prices in US dollars before tax and subject to change. The team of 10 is
          10 people who all design and quote, on each company's cheapest yearly plan that fits them. Setup fees come on top. "Not listed" means we
          found no public mention. XTEN-AV and D-Tools are trademarks of their owners. See <a href={href(c, "/pricing")}>Rigg's plans</a>.
        </p>
      </section>
      {FEATURE_GROUPS.map((g) => (
        <section key={g.id} id={g.id} className="section wrap feature-section" aria-labelledby={`h-${g.id}`}>
          <h2 id={`h-${g.id}`} className="section-title">
            {g.title}
          </h2>
          <p className="body-lg measure">{g.intro}</p>
          {g.id === "workspace" && <Shot name="dashboard" alt="The RiggStudio dashboard with recent sketches and flowmaps" w={1440} h={520} />}
          <FeatureGrid group={g} />
        </section>
      ))}
      <CtaBand c={c} />
    </>
  );
}

function Pricing(c: SiteConfig) {
  const paid = PAID_PLANS.map((id) => PLANS[id]);
  return (
    <>
      <PageHero
        eyebrow="Pricing"
        title="Pay for the people who design. Everyone else is free."
        intro="Try Pro free for 14 days, no card needed. After that, only editors need a paid seat. Viewers and clients you share projects with never do; anyone who edits, surveyors included, takes an editor seat."
      />
      <section className="section wrap pricing cards cards-4">
        <div className="plan">
          <h2>{PLANS.free.name}</h2>
          <p className="price">
            <b>$0</b> <span>forever</span>
          </p>
          <p>{PLANS.free.blurb}.</p>
          <ul className="ticks">
            {PLANS.free.features.map((x) => (
              <li key={x}>
                <Tick />
                {x}
              </li>
            ))}
          </ul>
          <a className="btn btn-quiet btn-block" href={app(c, "/?signup")} data-track="plan-free">
            Get started free
          </a>
        </div>
        {paid.map((p) => (
          <div key={p.id} className={`plan${p.id === "pro" ? " plan-main" : ""}`}>
            <h2>{p.name}</h2>
            <p className="price">
              <b>${p.price.year}</b> <span>per editor / month, billed yearly</span>
            </p>
            <p className="price-alt">or ${p.price.month} billed monthly</p>
            <p>{p.blurb}.</p>
            <ul className="ticks">
              {p.features.map((x) => (
                <li key={x}>
                  <Tick />
                  {x}
                </li>
              ))}
            </ul>
            <a className={`btn btn-block ${p.id === "pro" ? "btn-primary" : "btn-quiet"}`} href={app(c, "/?signup")} data-track={`plan-${p.id}`}>
              {p.id === TRIAL_PLAN ? `Start ${TRIAL_DAYS}-day free trial` : `Start with ${p.name}`} <Arrow />
            </a>
          </div>
        ))}
        <div className="plan">
          <h2>Enterprise</h2>
          <p className="price">
            <b>Let's talk</b>
          </p>
          <p>Rolling RiggStudio out across offices, or need help bringing in your products and drawings?</p>
          <ul className="ticks">
            <li>
              <Tick />
              Volume pricing for many editors
            </li>
            <li>
              <Tick />
              Invoicing and purchase orders
            </li>
            <li>
              <Tick />
              Help importing your products and prices
            </li>
            <li>
              <Tick />A direct line to the people building it
            </li>
          </ul>
          <a className="btn btn-quiet btn-block" href={`mailto:${CONTACT}?subject=RiggStudio%20for%20our%20team`}>
            Email us
          </a>
        </div>
      </section>
      <p className="wrap pricing-note">Prices in US dollars. Sales tax or VAT is added at checkout where it applies. Payments are handled by Paddle, our reseller. 14-day refunds: see the{" "}
        <a href={href(c, "/refunds")}>refund policy</a>.
      </p>
      <section className="section wrap grid-band cost-band" aria-labelledby="cost">
        <h2 id="cost" className="section-title">
          A team of 10, per year
        </h2>
        <ul className="cost-strip cards cards-3">
          {([
            ["Rigg", COMPARE_TEAM.rigg],
            ["XTEN-AV", COMPARE_TEAM.xten],
            ["D-Tools Cloud", COMPARE_TEAM.dtools],
          ] as const).map(([name, x], i) => (
            <li key={name} className={i === 0 ? "is-rigg" : undefined}>
              <span className="cost-name">{name}</span>
              <strong className="cost">{x.total}</strong>
              <span className="verdict-note">{x.how}</span>
            </li>
          ))}
        </ul>
        <p className="compare-note">
          10 people who all design and quote, on each company's cheapest yearly plan that fits them, checked {COMPARE_CHECKED}. Setup fees come on top.{" "}
          <a href={`${href(c, "/features")}#compare`}>See the full comparison</a>.
        </p>
      </section>
      <section className="section wrap">
        <dl className="faq">
          <div>
            <dt>How does the free trial work?</dt>
            <dd>
              Every new team gets Pro free for {TRIAL_DAYS} days, with no card needed. Upgrade any time from Plan and billing; if you don't, your team moves
              to the Free plan when the trial ends. Nothing is deleted or locked.
            </dd>
          </div>
          <div>
            <dt>What happens if I stop paying?</dt>
            <dd>Your team moves to the Free plan. Nothing is deleted or locked: you can still open, share and export every project. You just can't add more than the Free plan allows.</dd>
          </div>
          <div>
            <dt>Who counts as an editor?</dt>
            <dd>Everyone in your team. People you share a single project with, such as clients and consultants with view access, are free. Add or remove a teammate and the bill follows, prorated.</dd>
          </div>
          <div>
            <dt>Where is my data stored?</dt>
            <dd>
              On our hosting and database providers, Vercel and Amazon Web Services. Read the <a href={href(c, "/privacy")}>privacy policy</a> for
              the details.
            </dd>
          </div>
        </dl>
      </section>
    </>
  );
}

function About(c: SiteConfig) {
  return (
    <>
      <PageHero
        eyebrow="About"
        title="We're building the design tool AV projects never had"
        intro="Designers have Figma. Architects have BIM. AV teams still pass a project between a surveyor, an engineer and an estimator through photos, sketches, Visio files and spreadsheets."
      />
      <section className="section wrap prose">
        <h2>Why Rigg</h2>
        <p>
          Every AV installation starts with someone standing in an empty room, working out what goes on each wall, in the floor and in the ceiling.
          That knowledge then gets redrawn as a signal flow diagram, recounted into a bill of materials, and rechecked every time the client
          changes their mind. Each handover loses detail, and each copy drifts from the others.
        </p>
        <p>
          Rigg keeps it as one model. The object a surveyor places on site is the same device the engineer wires up and the same line the client
          approves on the BOM. Change it once and everything downstream follows.
        </p>
        <h2>What we believe</h2>
        <ul className="ticks">
          <li>
            <Tick />
            <span>
              <b>Start where the work starts.</b> On site, on a phone, often with no signal.
            </span>
          </li>
          <li>
            <Tick />
            <span>
              <b>One source of truth.</b> Survey, flowmap and BOM are views of the same project, not three files.
            </span>
          </li>
          <li>
            <Tick />
            <span>
              <b>Built for the whole team.</b> Surveyors, engineers, project managers and clients, working together live.
            </span>
          </li>
          <li>
            <Tick />
            <span>
              <b>Calm, precise tools.</b> Software that feels as considered as a well-dressed rack.
            </span>
          </li>
        </ul>
        <h2>Talk to us</h2>
        <p>
          RiggStudio is in early access and shaped by the teams using it. If you design or install AV systems, we'd love to hear how you work:{" "}
          <a href={`mailto:${CONTACT}`}>{CONTACT}</a>, or see the <a href={href(c, "/contact")}>contact page</a>.
        </p>
      </section>
      <CtaBand c={c} />
    </>
  );
}

function Contact(c: SiteConfig) {
  const cards = [
    { title: "Book a demo", text: "See RiggStudio on one of your own projects, with someone from the team.", subject: "Demo request" },
    { title: "Get help", text: "Stuck on something, or found a bug? Tell us what happened and we'll sort it out.", subject: "Help with RiggStudio" },
    { title: "Partners and press", text: "Manufacturers, distributors, trade press and integrator networks.", subject: "Partnership" },
  ];
  return (
    <>
      <PageHero
        eyebrow="Contact"
        title="Talk to the team building Rigg"
        intro={
          <>
            Email <a href={`mailto:${CONTACT}`}>{CONTACT}</a>. We read every message.
          </>
        }
      />
      <section className="section wrap contact-grid cards cards-3">
        {cards.map((k) => (
          <a key={k.title} className="contact-card" href={`mailto:${CONTACT}?subject=${encodeURIComponent(k.subject)}`}>
            <h2>{k.title}</h2>
            <p>{k.text}</p>
            <span className="text-link">
              Email us <Arrow />
            </span>
          </a>
        ))}
      </section>
      <section className="section wrap prose">
        <h2>Already using RiggStudio?</h2>
        <p>
          <a href={app(c, "/login")}>Log in</a> to your team. To close your account, see <a href={href(c, "/delete-account")}>Delete your account</a>.
        </p>
      </section>
    </>
  );
}

/** Where the Mac app downloads from: rigg.design/download/mac redirects to the newest release (scripts/vercel-build.mjs). */
export const MAC_DOWNLOAD_PATH = "/download/mac";
/** The download page that starts the download itself and shows what to do next (src/download-client.ts). */
export const MAC_DOWNLOAD_START = "/download?start";
/**
 * False while the Mac app isn't notarized by Apple: macOS then blocks the
 * first open, so the page shows how to allow it. Set true once releases are
 * signed with a Developer ID (apps/desktop/README.md).
 */
const MAC_APP_NOTARIZED = true;

function Download(c: SiteConfig) {
  const file = `${c.origin}${MAC_DOWNLOAD_PATH}`;
  return (
    <>
      <section className="page-hero wrap download-start">
        <h1>RiggStudio for Mac</h1>
        <p className="lede">
          All of RiggStudio in its own window, with a Dock icon, a proper menu bar and the shortcuts you expect. It runs the same RiggStudio as your
          browser, so it is always up to date.
        </p>
        <div className="ctas">
          <a className="btn btn-primary" href={file} data-mac-download>
            <Apple /> Download for Mac <Arrow />
          </a>
          <a className="btn btn-quiet" href={app(c, "/")}>
            Open in the browser
          </a>
        </div>
        <p className="download-note">For macOS 12 Monterey or later, on Apple silicon and Intel Macs.</p>
      </section>
      {/* Shown by src/download-client.ts once the download starts. */}
      <section className="page-hero wrap download-next" id="next-steps" hidden>
        <h2 className="page-title">Almost there</h2>
        <p className="lede">RiggStudio is on its way to your Downloads. Three steps and you're in, then one to tidy up.</p>
        <p className="download-pointer">
          <ArrowUpRight /> Your download is here, at the top right of your browser
        </p>
        <ol className="steps install-steps cards cards-4">
          <li className="step">
            <span className="step-n">1</span>
            <h3>Open the download</h3>
            <p>Click the downloads button at the top right of your browser, then click RiggStudio.</p>
          </li>
          <li className="step">
            <span className="step-n">2</span>
            <h3>Drag it into Applications</h3>
            <p>In the window that opens, drag the RiggStudio icon onto the Applications folder.</p>
          </li>
          <li className="step">
            <span className="step-n">3</span>
            <h3>Open RiggStudio</h3>
            <p>Find it in Applications or Launchpad, open it and log in to your team.</p>
          </li>
          <li className="step">
            <span className="step-n">4</span>
            <h3>Clear the installer</h3>
            <p>In Finder, click the eject button next to RiggStudio in the sidebar. Then move RiggStudio-mac.dmg from Downloads to the Trash.</p>
          </li>
        </ol>
        <p className="download-note">
          Download didn't start?{" "}
          <a href={file} data-mac-download>
            Try again
          </a>
        </p>
      </section>
      <section className="section wrap prose download-more">
        <h2>Install</h2>
        <ol>
          <li>Open the downloaded RiggStudio file.</li>
          <li>Drag RiggStudio into your Applications folder.</li>
          <li>Open RiggStudio from Applications or Launchpad and log in to your team.</li>
          <li>In Finder, eject RiggStudio from the sidebar, then move RiggStudio-mac.dmg from Downloads to the Trash.</li>
        </ol>
        {!MAC_APP_NOTARIZED && (
          <>
            <h2>If macOS says it can't check the app</h2>
            <p>
              This early version isn't notarized by Apple yet, so macOS asks before the first open. Open System Settings, go to Privacy &amp; Security,
              scroll down and click Open Anyway next to RiggStudio. You only need to do this once.
            </p>
          </>
        )}
        <h2>Survey on site</h2>
        <p>
          The Rigg Survey app runs on your phone or tablet. Sketch the room there, then design the flowmap and BOM in RiggStudio. See{" "}
          <a href={href(c, "/features#survey")}>Rigg Survey</a>.
        </p>
      </section>
    </>
  );
}

function Legal(title: string, body: ReactNode) {
  return (
    <section className="section wrap prose legal-doc">
      <h1>{title}</h1>
      <p className="legal-updated">Last updated {LEGAL_UPDATED}</p>
      {body}
    </section>
  );
}

// ------------------------------------------------------------------ registry

/** "19 December 2026" -> "2026-12-19". */
const LEGAL_UPDATED_ISO = new Date(`${LEGAL_UPDATED} UTC`).toISOString().slice(0, 10);

const PRODUCT_PAGES: Page[] = PRODUCTS.map((p) => ({
  path: `/products/${p.slug}`,
  file: `products-${p.slug}`,
  title: `${p.name}: ${p.title} | RiggStudio`,
  crumb: p.name,
  description: `${p.name} (${p.kind}). ${p.intro}`.slice(0, 300),
  render: ProductPage(p),
}));

export const PAGES: Page[] = [
  { path: "/", file: "index", title: `${SITE_NAME}: project infrastructure and design software for AV integrators`, description: DESCRIPTION, render: Home, jsonLd: homeJsonLd, script: "home" },
  {
    path: "/features",
    file: "features",
    title: "Features: AV site surveys, signal flow and BOMs | RiggStudio",
    crumb: "Features",
    description:
      "Every feature of RiggStudio and Rigg Survey: offline site surveys, signal flowmaps with ports, cables and racks, automatic BOMs, live co-editing, comments and sharing.",
    render: Features,
  },
  {
    path: "/pricing",
    file: "pricing",
    title: "Pricing: free plan, Pro and Team per editor | RiggStudio",
    crumb: "Pricing",
    description: "RiggStudio pricing: Free for 1 editor, Pro from $29 and Team from $49 per editor a month. Viewers and clients are always free, and new teams get a 14-day Pro trial with no card needed.",
    render: Pricing,
  },
  {
    path: "/about",
    file: "about",
    title: "About Rigg: why we build AV design software | RiggStudio",
    crumb: "About",
    description: "Why we're building Rigg: one model for the AV site survey, the signal flow design and the bill of materials.",
    render: About,
  },
  {
    path: "/contact",
    file: "contact",
    title: "Contact RiggStudio: demos, help and partnerships",
    crumb: "Contact",
    description: `Book a demo, get help or talk partnerships. Email ${CONTACT}.`,
    render: Contact,
  },
  {
    path: "/download",
    file: "download",
    title: "Download RiggStudio for Mac",
    crumb: "Download",
    description: "RiggStudio for Mac: the AV design app in its own window, for Apple silicon and Intel Macs on macOS 12 or later.",
    render: Download,
    script: "download",
  },
  ...PRODUCT_PAGES,
  ...SOLUTION_PAGES,
  ...TOOL_PAGES,
  ...HELP_PAGES,
  {
    path: "/developers",
    file: "developers",
    title: "API and webhooks | RiggStudio",
    crumb: "API and webhooks",
    description: "Read RiggStudio projects, sketches, flowmaps and BOMs with a team API key, and get signed webhooks when sketch versions are kept and flowmaps approved.",
    render: () => (
      <section className="section wrap prose legal-doc">
        <h1>API and webhooks</h1>
        <DevelopersContent />
      </section>
    ),
  },
  {
    path: "/privacy",
    file: "privacy",
    updated: LEGAL_UPDATED_ISO,
    title: "Privacy policy | RiggStudio",
    description: "What RiggStudio and Rigg Survey collect, why, and what you can ask us to do with it.",
    render: () => Legal(LEGAL_TITLES.privacy, <PrivacyContent />),
  },
  {
    path: "/terms",
    file: "terms",
    updated: LEGAL_UPDATED_ISO,
    title: "Terms of service | RiggStudio",
    description: "The terms for using RiggStudio, the Rigg Survey app and the RiggStudio web app.",
    render: () => Legal(LEGAL_TITLES.terms, <TermsContent />),
  },
  {
    path: "/delete-account",
    file: "delete-account",
    updated: LEGAL_UPDATED_ISO,
    title: "Delete your account | RiggStudio",
    description: "How to delete a Rigg Survey or RiggStudio account, and what gets deleted.",
    render: () => Legal(LEGAL_TITLES["delete-account"], <DeleteAccountContent />),
  },
  {
    path: "/refunds",
    file: "refunds",
    updated: LEGAL_UPDATED_ISO,
    title: "Refund policy | RiggStudio",
    description: "Full refunds within 14 days of your first payment or a yearly renewal, how to cancel, and how to ask for a refund.",
    render: () => Legal(LEGAL_TITLES.refunds, <RefundContent />),
  },
  {
    path: "/dpa",
    file: "dpa",
    updated: LEGAL_UPDATED_ISO,
    title: "Data processing agreement | RiggStudio",
    description: "RiggStudio's data processing agreement (GDPR Article 28), with the EU Standard Contractual Clauses and the UK addendum built in.",
    render: () => Legal(LEGAL_TITLES.dpa, <DpaContent />),
  },
  {
    path: "/subprocessors",
    file: "subprocessors",
    updated: LEGAL_UPDATED_ISO,
    title: "Subprocessors | RiggStudio",
    description: "The companies that handle personal data for RiggStudio, what each does, and where.",
    render: () => Legal(LEGAL_TITLES.subprocessors, <SubprocessorsContent />),
  },
];

/** Who we are, on every page, so search engines and AI answers tie all pages to one brand. */
function siteJsonLd(c: SiteConfig) {
  return [
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      "@id": `${c.origin}/#org`,
      name: SITE_NAME,
      alternateName: ["Rigg", "Rigg Survey"],
      url: `${c.origin}/`,
      logo: { "@type": "ImageObject", url: `${c.origin}${ASSETS}/icon-512.png`, width: 512, height: 512 },
      email: CONTACT,
      contactPoint: { "@type": "ContactPoint", contactType: "customer support", email: CONTACT, availableLanguage: ["en"] },
    },
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      "@id": `${c.origin}/#website`,
      name: SITE_NAME,
      url: `${c.origin}/`,
      inLanguage: "en",
      publisher: { "@id": `${c.origin}/#org` },
    },
  ];
}

/** The product and the FAQ, on the home page. */
function homeJsonLd(c: SiteConfig) {
  const paid = PAID_PLANS.map((id) => PLANS[id]);
  return [
    {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      "@id": `${c.origin}/#app`,
      name: SITE_NAME,
      alternateName: "Rigg",
      applicationCategory: "DesignApplication",
      applicationSubCategory: "AV system design",
      operatingSystem: "Web, iOS, Android, macOS",
      description: DESCRIPTION,
      url: `${c.origin}/`,
      image: `${c.origin}${ASSETS}/og.png`,
      screenshot: ["flowmap", "survey", "bom"].map((n) => `${c.origin}${ASSETS}/shot-${n}-light.webp`),
      featureList: FEATURE_GROUPS.flatMap((g) => g.features.map((f) => f.title)),
      publisher: { "@id": `${c.origin}/#org` },
      offers: [
        { "@type": "Offer", name: PLANS.free.name, price: "0", priceCurrency: "USD", url: `${c.origin}/pricing` },
        ...paid.map((p) => ({ "@type": "Offer", name: p.name, price: String(p.price.month), priceCurrency: "USD", url: `${c.origin}/pricing` })),
      ],
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
    },
  ];
}

/** A BreadcrumbList from the home page down to `trail`. */
export function breadcrumbs(c: SiteConfig, trail: { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [{ name: "RiggStudio", path: "/" }, ...trail].map((t, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: t.name,
      item: `${c.origin}${t.path}`,
    })),
  };
}

/** Every page's structured data: the site-wide pieces, then the page's own (or its breadcrumb). */
export function pageJsonLd(page: Page, c: SiteConfig): object[] {
  const own = page.jsonLd?.(c) ?? (page.crumb ? [breadcrumbs(c, [{ name: page.crumb, path: page.path }])] : []);
  return [...siteJsonLd(c), ...own];
}

// Pick light or dark before first paint, with the same stored choice as the web app.

/** The whole HTML document for one page. */
export function Document({ page, c, css, scripts = {} }: { page: Page; c: SiteConfig; css: string; scripts?: Record<string, string> }) {
  const ld = pageJsonLd(page, c);
  const script = page.script && scripts[page.script];
  const url = `${c.origin}${page.path === "/" ? "/" : page.path}`;
  return (
    <html lang="en" data-theme="light">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{page.title}</title>
        <meta name="description" content={page.description} />
        <meta name="robots" content={c.indexable ? "index, follow, max-image-preview:large, max-snippet:-1" : "noindex"} />
        <link rel="canonical" href={url} />
        <meta name="theme-color" content={colors("light")["bg-action-primary"]} />
        <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
        <link rel="apple-touch-icon" href={`${ASSETS}/icon-512.png`} />
        <link rel="alternate" type="text/plain" href={`${c.origin}/llms.txt`} title="RiggStudio for AI assistants" />
        <meta property="og:type" content="website" />
        <meta property="og:locale" content="en_US" />
        <meta property="og:site_name" content={SITE_NAME} />
        <meta property="og:title" content={page.title} />
        <meta property="og:description" content={page.description} />
        <meta property="og:url" content={url} />
        <meta property="og:image" content={`${c.origin}${ASSETS}/og.png`} />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta property="og:image:alt" content="RiggStudio: site survey, signal flow and bill of materials for AV teams" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={page.title} />
        <meta name="twitter:description" content={page.description} />
        <meta name="twitter:image" content={`${c.origin}${ASSETS}/og.png`} />
        <link rel="preload" href={`${ASSETS}/geist-latin-wght-normal.woff2`} as="font" type="font/woff2" crossOrigin="" />
        <style dangerouslySetInnerHTML={{ __html: css }} />
        {ld.length > 0 && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />}
      </head>
      <body>
        <a className="skip" href="#main">
          Skip to content
        </a>
        <Header c={c} current={page.path} />
        <main id="main">{page.render(c)}</main>
        <Footer c={c} />
        {script && <script dangerouslySetInnerHTML={{ __html: script }} />}
        {/* Every other page puts its text and buttons on the dot grid too (the homepage's script includes this). */}
        {page.script !== "home" && scripts.grid && <script data-grid="" dangerouslySetInnerHTML={{ __html: scripts.grid }} />}
        {c.analytics && scripts.analytics && (
          <script dangerouslySetInnerHTML={{ __html: `window.__RIGG_ANALYTICS__=${JSON.stringify(c.analytics).replace(/</g, "\\u003c")};${scripts.analytics}` }} />
        )}
      </body>
    </html>
  );
}
