import { colors } from "@signal/tokens";
import { Fragment, type ReactNode } from "react";
import { LAUNCH_OFFER, PAID_PLANS, PLANS, TRIAL_DAYS, TRIAL_PLAN, firstYearPrice, launchOfferOn, usd, type PaidPlanId } from "@signal/core";
import { COMPARE, COMPARE_CHECKED, COMPARE_CLAIMS, COMPARE_PRICE, COMPARE_TEAM, DESCRIPTION, VERDICT, FAQ, FEATURE_GROUPS, type Feature, HERO_LEAD, HERO_LINES, HERO_NOTES, HOME_POINTS, MOBILE_APPS, PACKAGE_PARTS, type Product, PRODUCTS, SITE_NAME, SITE_UPDATED, STEPS, WHY } from "./content";
import { Lock, Apple, Arrow, ArrowUpRight, Caret, Close, PlatformIcons, Tick, PauseMark, PlayMark } from "./icons";
import { Phone } from "./phone";
import { TOOL_PAGES } from "./tools/pages";
import { CONTACT, DeleteAccountContent, DpaContent, LEGAL_TITLES, LEGAL_UPDATED, PRIVACY_UPDATED, PrivacyContent, RefundContent, SubprocessorsContent, TermsContent } from "./legal";
import { DevelopersContent } from "./developers";
import { SOLUTION_PAGES } from "./solutions";
import { HELP_PAGES } from "./help";
import { CLAUDE_PAGE } from "./claude";
import { SOLUTIONS } from "./solutions-content";
import { STUDIO_WORDMARK } from "./wordmark";
import { DraftingSheets, sheetTitle } from "./sheets";
import { Zoom } from "./zoom";
import { Parts, Scenes } from "./scenes";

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
                  <b>{p.name}</b>
                  <small>{p.line}</small>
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

/** One five-pointed star, 4 units from its center to its tips. */
const STAR = Array.from({ length: 10 }, (_, i) => {
  const r = i % 2 ? 1.6 : 4;
  return `${(r * Math.sin((i * Math.PI) / 5)).toFixed(2)},${(-r * Math.cos((i * Math.PI) / 5)).toFixed(2)}`;
}).join(" ");

/**
 * GDPR in a ring of twelve upright stars, the usual form of this mark. Drawn here, not taken from another site.
 * It opens our own summary of what we do. Never word it as a certification: we don't hold one.
 */
function GdprMark({ c }: { c: SiteConfig }) {
  return (
    <a className="trust-mark" href={href(c, "/privacy#gdpr")}>
      <span className="trust-seal">
        <svg className="trust-ring" viewBox="7 7 58 58" aria-hidden="true">
          {Array.from({ length: 12 }, (_, i) => (
            <polygon key={i} points={STAR} transform={`translate(${(36 + 25 * Math.sin((i * Math.PI) / 6)).toFixed(2)} ${(36 - 25 * Math.cos((i * Math.PI) / 6)).toFixed(2)})`} />
          ))}
        </svg>
        <strong>GDPR</strong>
      </span>
      <span>How we handle EU data</span>
    </a>
  );
}

/**
 * Who takes the payment: Paddle, our merchant of record. Its terms (5.1) let sellers show its current logo
 * on their site for the checkout. The file is paddle.com/svg/paddle-logo.svg unchanged: it is drawn for dark
 * backgrounds, and site.css inverts it for ours, as paddle.com does on its own light pages.
 */
function PaddleMark() {
  return (
    <a className="trust-mark" href="https://www.paddle.com" rel="noopener">
      <span className="trust-seal">
        <Lock />
      </span>
      <span>
        Payments secured by <img className="paddle-logo" src={`${ASSETS}/badges/paddle.svg`} alt="Paddle" width={175} height={51} />
      </span>
    </a>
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
          <div className="trust-marks">
            <GdprMark c={c} />
            <PaddleMark />
          </div>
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
          <a href={href(c, "/claude")}>Rigg with Claude</a>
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
          <a href={href(c, "/help")}>Help center</a>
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
      <div className="wrap site-foot-base">
        <p>© 2026 RiggStudio</p>
        <p>
          Apple, the Apple logo and App Store are trademarks of Apple Inc., registered in the U.S. and other countries. Google Play and the Google
          Play logo are trademarks of Google LLC.
        </p>
      </div>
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
        <h2>Start your next job with the site walk</h2>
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

/** Features by name, several across, each linked to its help guide where one covers it. */
export function Names({ c, items }: { c: SiteConfig; items: readonly Feature[] }) {
  return (
    <ul className="names">
      {items.map((f) => (
        <li key={f.name}>{f.guide ? <a href={href(c, `/help/${f.guide}`)}>{f.name}</a> : f.name}</li>
      ))}
    </ul>
  );
}

export function PageHero({ title, intro, children }: { title: string; intro: ReactNode; children?: ReactNode }) {
  return (
    <section className="page-hero wrap">
      {/* No eyebrow above the title, as on the homepage (Aditya, 2026-12-21). */}
      <h1>{title}</h1>
      <p className="lede">{intro}</p>
      {children}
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

/**
 * The stores' own badges, as they supply them. Apple's and Google's rules: never recolor, restyle, animate or crop one;
 * at least 40px tall, both the same height, Apple's first, a quarter of the height clear all round (.stores in site.css).
 * Artwork: developer.apple.com/app-store/marketing/guidelines and Google's Partner Marketing Hub.
 */
const STORE_BADGES = {
  "App Store": { file: "app-store.svg", alt: "Download on the App Store", width: 120, height: 40 },
  "Google Play": { file: "google-play.png", alt: "Get it on Google Play", width: 134, height: 40 },
};

/** Rigg Survey's store badges, for the stores it is live in. */
export function StoreBadges({ only }: { only?: "App Store" | "Google Play" } = {}) {
  return (
    <div className="stores">
      {MOBILE_APPS.filter((a) => a.live && (!only || a.store === only)).map((a) => {
        const b = STORE_BADGES[a.store];
        return (
          <a key={a.store} className="store" href={a.url} rel="noopener">
            <img src={`${ASSETS}/badges/${b.file}`} alt={b.alt} width={b.width} height={b.height} />
          </a>
        );
      })}
    </div>
  );
}

/**
 * A short silent recording, looped by loops.ts while it is on screen. The
 * poster shows until then, and stays for visitors who ask for reduced motion.
 */
export function Loop({ name, w, h, alt }: { name: string; w: number; h: number; alt: string }) {
  return <video data-loop src={`${ASSETS}/${name}.mp4`} poster={`${ASSETS}/${name}.webp`} width={w} height={h} muted loop playsInline preload="none" aria-label={alt} />;
}

/** A recording in a plain device outline: a phone, but no make of phone. */
function DeviceLoop({ name, w, h, alt }: { name: string; w: number; h: number; alt: string }) {
  return (
    <div className="device">
      <Loop name={name} w={w} h={h} alt={alt} />
    </div>
  );
}

/** A browser window, as wide as its picture. */
export function BentoWindow({ children }: { children: ReactNode }) {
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

/**
 * The product itself on each bento card (Aditya, 2026-12-22), by the point's
 * `art`. Captured from the apps with the sample project. The line drawings
 * these replaced are still in living.ts, and the approval form is still in
 * public/bento-approval.webp, and the Share window in bento-share.webp.
 */
const LIVE_ALT = "Three people working on one flowmap, each with a named cursor, one of them typing a message.";
export const bentoShot = (art: string) => BENTO_SHOTS[art];
const BENTO_SHOTS: Record<string, ReactNode> = {
  install: (
    <div className="bento-shot">
      <iframe src={`${ASSETS}/bento-rack.html`} title="An equipment rack on the flowmap: a DSP, a video endpoint, a network switch and a power strip in their slots, with the rack's power, heat and weight, and each cable running from its port into a labeled bundle." loading="lazy" tabIndex={-1} inert />
    </div>
  ),
  flowmap: (
    <div className="bento-shot">
      <iframe src={`${ASSETS}/bento-drawing.html`} title="A survey sketch of a room, with a display on the north wall and a floor box in the table, then the same two devices on the flowmap in the same two areas, joined by an HDMI cable." loading="lazy" tabIndex={-1} inert />
    </div>
  ),
  survey: <DeviceLoop name="bento-survey" w={880} h={1802} alt="Rigg Survey on a phone: a room is drawn, then a wall device is placed and turned." />,
  change: (
    <div className="bento-shot">
      <iframe src={`${ASSETS}/bento-swap.html`} title="A display swapped on the flowmap, from an NEC P501 to a Sony FW-65BZ40L, and the bill of materials following: the new line at $2,600.00, and the grand total going from $21,690.25 to $21,800.25." loading="lazy" tabIndex={-1} inert />
    </div>
  ),
  // Phones get a closer view of the same screen, so both read at their size.
  calm: (
    <>
      <BentoWindow>
        <img src={`${ASSETS}/bento-templates.webp`} width={2919} height={1540} loading="lazy" alt="The templates screen in RiggStudio, with rooms to start from: meeting room, town hall, focus room and huddle room." />
      </BentoWindow>
      <img className="bento-shot is-small" src={`${ASSETS}/bento-templates-small.webp`} width={1410} height={1236} loading="lazy" alt="Templates in RiggStudio: meeting room, auditorium, classroom and video wall." />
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
        <Loop name="bento-live" w={1920} h={1120} alt={LIVE_ALT} />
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
          {p.name}
          <PlatformIcons platforms={p.platforms} />
        </span>
        <button type="button" className="story-close" aria-label={`Close ${p.name}`}>
          <Close />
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
              <Phone src={`${ASSETS}/shot-${st.demo[0]}.webp`} alt={`${p.name} in use`} />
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
                  {st.device === "phone" ? <Phone src={`${ASSETS}/shot-${ch.shot}.webp`} alt="" /> : null}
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
function Screen({ name, alt, w, h, eager = false }: { name: string; alt: string; w: number; h: number; eager?: boolean }) {
  return (
    <picture className="screen">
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
  );
}

/** The picture a product page puts on its canvas. */
function ProductScene({ p }: { p: Product }) {
  if (p.slug === "rigg-survey")
    return (
      <div className="phones">
        <Phone src={`${ASSETS}/shot-phone-sketch.webp`} eager alt="Rigg Survey on a phone: Conference Room 4.02 sketched to scale, with a display, a camera and an access point on the north wall, boxes in the floor, and a projector, speakers and microphones on the ceiling." />
      </div>
    );
  if (p.slug === "rigg-proposals")
    return (
      <Frame name="Proposal / page 1" className="product-frame is-page">
        <img src={`${ASSETS}/sheet-proposal-cover-large.webp`} alt="A proposal's cover: the project's name, who it is for, and the system drawn with its displays, cameras, floor box, rack and cables labeled." width={1400} height={990} loading="eager" decoding="async" fetchPriority="high" />
      </Frame>
    );
  const shot = p.slug === "rigg-flowmap" ? { name: "map-hero", w: 1200, h: 690, frame: "Flowmap / Conference Room 4.02" } : { name: "bom-full", w: 1280, h: 1168, frame: "BOM / Conference Room 4.02" };
  return (
    <Frame name={shot.frame} className="product-frame">
      <Screen name={shot.name} w={shot.w} h={shot.h} eager alt={`${p.name}: ${p.title}`} />
    </Frame>
  );
}

function ProductPage(p: Product) {
  return (c: SiteConfig) => {
    return (
      <>
        <section className={`hero product-hero${p.slug === "rigg-survey" ? " is-phone" : ""}`}>
          <div className="wrap hero-grid">
            <div className="hero-copy">
              <h1>{p.h1}</h1>
              <p className="lede">{p.lede}</p>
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
        <section className="section wrap grid-band" aria-label={p.name}>
          <Parts slug={p.slug} parts={p.parts} />
        </section>
        <section className="section wrap grid-band" aria-labelledby="included">
          <h2 id="included" className="section-title">
            What's included
          </h2>
          <Names c={c} items={p.included.map((name) => ({ name }))} />
          <a className="next-link" href={p.next.path ? href(c, p.next.path) : app(c, "/?signup")}>
            {p.next.label} <Arrow />
          </a>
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

/** A headline ending as its two halves: "from X" and "to Y.". */
const heroLine = (line: string) => {
  const at = line.indexOf(" to ");
  return [line.slice(0, at), line.slice(at + 1)] as const;
};

function Home(c: SiteConfig) {
  return (
    <>
      <section className="hero home-hero">
        <script dangerouslySetInnerHTML={{ __html: `matchMedia("(prefers-reduced-motion: reduce)").matches||document.currentScript.parentNode.classList.add("is-playing")` }} />
        {/* The splash, played once on the page's own dot grid: dots, guides, the R traced and filled, then the name. */}
        <svg className="hero-stage" aria-hidden="true" />
        {/* The abstract hero: blocks drawn on the dot grid behind everything, kept clear of the copy and logo (src/blocks.ts). */}
        <canvas className="hero-blocks" data-blocks="" data-avoid=".hero-logo > svg, .hero-nav, .hero-copy > :not(h1), .hero-pause" data-over=".hero-title" data-clear=".hero-title-rest" aria-hidden="true" />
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
              <span className="hero-title-lead">{HERO_LEAD}</span>{" "}
              {/* The first ending; headline.ts drafts and wires it, then the others in turn. Empty copies of those hold the space of the longest at every width. */}
              <span className="hero-title-rest">
                <span className="hero-line">
                  {heroLine(HERO_LINES[0]).map((half, i) => {
                    const [word, ...end] = half.split(" ");
                    return (
                      <Fragment key={half}>
                        {i ? " " : ""}
                        <span>
                          {word} <span className="hero-end">{end.join(" ")}</span>
                        </span>
                      </Fragment>
                    );
                  })}
                </span>
                {HERO_LINES.slice(1).map((line) => (
                  <span key={line} className="hero-line-space" aria-hidden="true" data-from={heroLine(line)[0]} data-to={heroLine(line)[1]} />
                ))}
              </span>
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
            {/* One quiet line, not a section (Aditya, 2026-12-24). Words only: no Claude logo. */}
            <a className="hero-news" href={href(c, "/claude")}>
              Now in Claude: describe a room, get a first flowmap <Arrow />
            </a>
          </div>
          <div className="hero-scene hero-living">
            <canvas data-living="hero" aria-hidden="true" />
          </div>
        </div>
        {/* Shown by headline.ts once the headline starts to change. */}
        <button type="button" className="hero-pause" aria-label="Pause the changing headline">
          <PauseMark />
          <PlayMark />
        </button>
      </section>

      <section className="section wrap grid-band products-band" aria-labelledby="products">
        <h2 id="products" className="section-title">
          Win the job, and get it right the first time
        </h2>
        <ul className="steps products">
          {HOME_POINTS.map((x) => (
            <li key={x.sheet} className={`step is-${x.art}`}>
              <div className="product-shot">{BENTO_SHOTS[x.art]}</div>
              <h3>
                <a href={href(c, x.path)} data-opens-sheet={x.sheet}>
                  {sheetTitle(x.sheet)}
                </a>
              </h3>
            </li>
          ))}
        </ul>
        <DraftingSheets assets={ASSETS} pages={Object.fromEntries(HOME_POINTS.map((x) => [x.sheet, { href: href(c, x.path), more: x.more }]))} />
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
            <a className="btn btn-primary" href={app(c, "/?signup")}>
              Get started free <Arrow />
            </a>
          </li>
          <li>
            <PlatformIcons platforms={["mac"]} />
            <h3>RiggStudio for Mac</h3>
            <a className="btn btn-quiet" href={href(c, MAC_DOWNLOAD_START)}>
              <Apple /> Download for Mac
            </a>
          </li>
          <li>
            <PlatformIcons platforms={["iphone"]} />
            <h3>Rigg Survey for iPhone</h3>
            <StoreBadges only="App Store" />
          </li>
          <li>
            <PlatformIcons platforms={["android"]} />
            <h3>Rigg Survey for Android</h3>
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

/** Column names, repeated on each value where the table stacks on a phone. */
const COMPARED = ["Rigg", "XTEN-AV", "D-Tools Cloud"] as const;

function Features(c: SiteConfig) {
  return (
    <>
      <PageHero
        title="Everything in Rigg"
        intro="One project, from site walk to invoice."
      />
      {FEATURE_GROUPS.map((g) => (
        <section key={g.id} id={g.id} className="section wrap grid-band" aria-labelledby={`h-${g.id}`}>
          <h2 id={`h-${g.id}`} className="section-title">
            {g.title}
          </h2>
          <Names c={c} items={g.features} />
          <Scenes id={g.id} plain />
          {g.id === "drawing-package" && <Parts slug={g.id} parts={PACKAGE_PARTS} sub />}
        </section>
      ))}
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
                    <td key={i} data-who={COMPARED[i]} className={i === 0 ? "is-rigg" : undefined}>
                      <span className={`verdict is-${cell.v}`}>{VERDICT[cell.v]}</span>
                      {cell.note && <span className="verdict-note">{cell.note}</span>}
                    </td>
                  ))}
                </tr>
              ))}
              <tr className="compare-cost">
                <th scope="row">Cost per year, team of 10</th>
                {([COMPARE_TEAM.rigg, COMPARE_TEAM.xten, COMPARE_TEAM.dtools] as const).map((c, i) => (
                  <td key={i} data-who={COMPARED[i]} className={i === 0 ? "is-rigg" : undefined}>
                    <strong className="cost">{c.total}</strong>
                    <span className="verdict-note">{c.how}</span>
                  </td>
                ))}
              </tr>
              <tr>
                <th scope="row">List price</th>
                <td data-who={COMPARED[0]} className="is-rigg">{COMPARE_PRICE.rigg}</td>
                <td data-who={COMPARED[1]}>{COMPARE_PRICE.xten}</td>
                <td data-who={COMPARED[2]}>{COMPARE_PRICE.dtools}</td>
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
      <CtaBand c={c} />
    </>
  );
}

/** The launch offer's words: left out of pages built after it ends, and taken off older ones by grid-client.ts. */
const offerUntil = launchOfferOn() ? { "data-until": LAUNCH_OFFER.ends } : null;

function Pricing(c: SiteConfig) {
  const paid = PAID_PLANS.map((id) => PLANS[id]);
  return (
    <>
      <PageHero
        title="Pay for the people who design. Everyone else is free."
        intro="Try Pro free for 14 days, no card needed."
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
            <p className="price-alt">
              or ${p.price.month} billed monthly
              {offerUntil && (
                <span className="price-offer" {...offerUntil}>
                  {usd(firstYearPrice(p.id as PaidPlanId))} for your first year, then {usd(p.price.year)}
                </span>
              )}
            </p>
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
              <Tick />
              Email support from the people building it
            </li>
          </ul>
          <a className="btn btn-quiet btn-block" href={`mailto:${CONTACT}?subject=RiggStudio%20for%20our%20team`}>
            Email us
          </a>
        </div>
      </section>
      {offerUntil && (
        <p className="wrap pricing-note" {...offerUntil}>
          Launch offer: {LAUNCH_OFFER.percent}% off your first year when you pay yearly and haven't had a paid plan before, until {LAUNCH_OFFER.lastDay}, 2027. It
          comes off at checkout, and the plan renews at the full price.
        </p>
      )}
      <p className="wrap pricing-note">Prices in US dollars. Depending on your country, sales tax, VAT or GST is included in the price or added at checkout. Payments are handled by Paddle, our reseller. 14-day refunds: see the{" "}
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
            <dd>Pro is free for {TRIAL_DAYS} days. After that you move to Free unless you upgrade.</dd>
          </div>
          <div>
            <dt>What happens if I stop paying?</dt>
            <dd>You move to Free. Nothing is deleted or locked, and every project still opens.</dd>
          </div>
          <div>
            <dt>Who counts as an editor?</dt>
            <dd>Anyone who edits, surveyors included. Viewers and clients are free.</dd>
          </div>
          <div>
            <dt>Where is my data stored?</dt>
            <dd>
              In Singapore, in our database at Neon and file storage at Amazon Web Services. Read the <a href={href(c, "/privacy")}>privacy policy</a> for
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
        title="AV projects deserve one drawing, not four files"
        intro="Survey photos, a Visio file, a spreadsheet and a Word proposal. Every hand-off gets retyped, and every copy drifts."
      >
        <p className="lede">In Rigg, the object placed on site is the device the engineer wires and the line the client approves.</p>
      </PageHero>
      <section className="section wrap grid-band" aria-labelledby="believe">
        <h2 id="believe" className="section-title">
          What we believe
        </h2>
        <Scenes id="about" />
      </section>
      <section className="section wrap prose">
        <p className="lede">
          Tell us how you work: <a href={`mailto:${CONTACT}`}>{CONTACT}</a>
        </p>
      </section>
      <CtaBand c={c} />
    </>
  );
}

function Contact(c: SiteConfig) {
  const cards = [
    { title: "See how it works", text: "Step-by-step guides to every part of Rigg.", to: href(c, "/help"), link: "Open the help center" },
    { title: "Get help", text: "Stuck, or found a bug? Tell us what happened.", to: `mailto:${CONTACT}?subject=${encodeURIComponent("Help with RiggStudio")}`, link: "Email us" },
    { title: "Partners and press", text: "Manufacturers, distributors, trade press and integrator networks.", to: `mailto:${CONTACT}?subject=${encodeURIComponent("Partnership")}`, link: "Email us" },
  ];
  return (
    <>
      <PageHero
        title="Talk to the team building Rigg"
        intro={
          <>
            Email <a href={`mailto:${CONTACT}`}>{CONTACT}</a>. We read every message.
          </>
        }
      />
      <section className="section wrap contact-grid cards cards-3">
        {cards.map((k) => (
          <a key={k.title} className="contact-card" href={k.to}>
            <h2>{k.title}</h2>
            <p>{k.text}</p>
            <span className="text-link">
              {k.link} <Arrow />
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
          All of RiggStudio in its own window, with the shortcuts you expect. It is the same RiggStudio as in your browser, so it is always up to date.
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
      <section className="wrap download-more download-scene" aria-label="RiggStudio">
        <Shot name="flowmap" alt="RiggStudio in its own window, with a flowmap open" />
      </section>
      <section className="section wrap grid-band download-more" aria-labelledby="install">
        <h2 id="install" className="section-title">
          Up and running on your Mac
        </h2>
        <ol className="steps install-steps cards cards-4">
          <li className="step">
            <h3>Open the download</h3>
            <p>Click the RiggStudio file in your Downloads.</p>
          </li>
          <li className="step">
            <h3>Drag it into Applications</h3>
            <p>Drop the RiggStudio icon onto the Applications folder.</p>
          </li>
          <li className="step">
            <h3>Open RiggStudio</h3>
            <p>Find it in Applications or Launchpad, and log in to your team.</p>
          </li>
          <li className="step">
            <h3>Then tidy up</h3>
            <p>In Finder, eject RiggStudio from the sidebar, then move RiggStudio-mac.dmg from Downloads to the Trash.</p>
          </li>
        </ol>
      </section>
      <section className="section wrap prose download-more">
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
          Sketch the room on your phone, then design the flowmap and BOM in RiggStudio. See <a href={href(c, "/products/rigg-survey")}>Rigg Survey</a>.
        </p>
      </section>
    </>
  );
}

function Legal(title: string, body: ReactNode, updated = LEGAL_UPDATED) {
  return (
    <section className="section wrap prose legal-doc">
      <h1>{title}</h1>
      <p className="legal-updated">Last updated {updated}</p>
      {body}
    </section>
  );
}

// ------------------------------------------------------------------ registry

/** "19 December 2026" -> "2026-12-19". */
const isoDay = (day: string) => new Date(`${day} UTC`).toISOString().slice(0, 10);
const LEGAL_UPDATED_ISO = isoDay(LEGAL_UPDATED);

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
    description: `RiggStudio pricing: Free for 1 editor, Pro from $${PLANS.pro.price.year} and Team from $${PLANS.team.price.year} per editor a month. Viewers and clients are always free, and new teams get a 14-day Pro trial with no card needed.`,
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
    title: "Contact RiggStudio: help and partnerships",
    crumb: "Contact",
    description: `Get help or talk partnerships. Email ${CONTACT}.`,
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
  CLAUDE_PAGE,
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
    updated: isoDay(PRIVACY_UPDATED),
    title: "Privacy policy | RiggStudio",
    description: "What RiggStudio and Rigg Survey collect, why, and what you can ask us to do with it.",
    render: () => Legal(LEGAL_TITLES.privacy, <PrivacyContent />, PRIVACY_UPDATED),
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
      featureList: FEATURE_GROUPS.flatMap((g) => g.features.map((f) => f.name)),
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
        <meta property="og:image:alt" content="RiggStudio: Project infrastructure for AV teams, from site walk to sign-off, beside a flowmap with its rack and cables" />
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
        <Zoom />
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
