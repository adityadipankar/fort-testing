/**
 * The help centre at rigg.design/help, laid out after Figma's: a home page
 * with search and topics, a page per topic, and one page per task with a
 * "Who can use this feature" block, a video and short steps.
 * The words are in help-content.ts.
 */
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Fragment, type ReactNode } from "react";
import { EnvelopeSimpleIcon, InfoIcon, LightbulbIcon, MagnifyingGlassIcon, PlayIcon } from "@phosphor-icons/react";
import { ARTICLES, type Article, type Block, SECTIONS, type SectionId, type VideoId, VIDEOS } from "./help-content";
import { SHOTS, type ShotId } from "./help-shots";
import { CONTACT } from "./legal";
import { Arrow } from "./icons";
import { ASSETS, breadcrumbs, href, type Page, type SiteConfig } from "./pages";

const here = dirname(fileURLToPath(import.meta.url));

export const HELP_PATH = "/help";
const sectionPath = (id: SectionId) => `${HELP_PATH}/topics/${id}`;
const articlePath = (a: Article) => `${HELP_PATH}/${a.slug}`;
const sectionOf = (id: SectionId) => SECTIONS.find((s) => s.id === id)!;
const articlesIn = (id: SectionId) => ARTICLES.filter((a) => a.section === id);

/** A recorded video is in public/help-videos/<id>.mp4; until then its slot shows a placeholder. */
export function videoFile(id: VideoId): { src: string; poster?: string } | undefined {
  const dir = join(here, "../public/help-videos");
  if (!existsSync(join(dir, `${id}.mp4`))) return undefined;
  return { src: `${ASSETS}/help-videos/${id}.mp4`, poster: existsSync(join(dir, `${id}.jpg`)) ? `${ASSETS}/help-videos/${id}.jpg` : undefined };
}

// ------------------------------------------------------------------ inline markup

/** **bold** for UI names, `key` for keys, [text](/path) for links. */
export function inline(text: string, c: SiteConfig): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\*\*(.+?)\*\*|`(.+?)`|\[(.+?)\]\((.+?)\)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const k = out.length;
    if (m[1] !== undefined) out.push(<strong key={k}>{m[1]}</strong>);
    else if (m[2] !== undefined) out.push(<kbd key={k}>{m[2]}</kbd>);
    else out.push(<a key={k} href={m[4]!.startsWith("/") ? href(c, m[4]!) : m[4]}>{m[3]}</a>);
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** The same text without markup, for search and descriptions. */
export const plain = (text: string) => text.replace(/\*\*(.+?)\*\*/g, "$1").replace(/`(.+?)`/g, "$1").replace(/\[(.+?)\]\(.+?\)/g, "$1");

// ------------------------------------------------------------------ pieces

export function VideoSlot({ id }: { id: VideoId }) {
  const v = VIDEOS[id];
  const file = videoFile(id);
  return (
    <figure className={`help-video help-video-${v.device}`} data-video={id}>
      {file ? (
        <video controls preload="metadata" playsInline poster={file.poster} src={file.src} aria-label={v.title} />
      ) : (
        <div className="help-video-slot" role="img" aria-label={`Video coming soon: ${v.title}`}>
          <span className="help-video-play" aria-hidden="true">
            <PlayIcon size={20} weight="fill" />
          </span>
          <span className="help-video-title">{v.title}</span>
          <span className="help-video-meta">
            {v.device === "phone" ? "Rigg Survey" : "RiggStudio"} · {v.length} · Video coming soon
          </span>
        </div>
      )}
    </figure>
  );
}

/** A real piece of the UI, no taller or wider than it is in the app. Click it for full size. */
export function ShotFigure({ id }: { id: ShotId }) {
  const s = SHOTS[id];
  const src = `${ASSETS}/help-shots/${id}.webp`;
  return (
    <figure className="help-shot">
      <a href={src} target="_blank" rel="noopener" aria-label={`Open full size: ${s.alt}`}>
        <img src={src} alt={s.alt} width={s.width} height={s.height} loading="lazy" decoding="async" />
      </a>
    </figure>
  );
}

/** The words in one block, without markup, for search. */
export const blockText = (b: Block) => plain("shot" in b ? SHOTS[b.shot].alt : Object.values(b).flat().join(" "));

function Blocks({ body, c }: { body: Block[]; c: SiteConfig }) {
  return (
    <>
      {body.map((b, i) => {
        if ("h2" in b) return <h2 key={i}>{b.h2}</h2>;
        if ("p" in b) return <p key={i}>{inline(b.p, c)}</p>;
        if ("steps" in b)
          return (
            <ol key={i} className="help-steps">
              {b.steps.map((s) => (
                <li key={s}>{inline(s, c)}</li>
              ))}
            </ol>
          );
        if ("bullets" in b)
          return (
            <ul key={i}>
              {b.bullets.map((s) => (
                <li key={s}>{inline(s, c)}</li>
              ))}
            </ul>
          );
        if ("shot" in b) return <ShotFigure key={i} id={b.shot} />;
        const tip = "tip" in b;
        return (
          <p key={i} className={`help-callout${tip ? " help-tip" : ""}`}>
            {tip ? <LightbulbIcon size={20} aria-hidden="true" /> : <InfoIcon size={20} aria-hidden="true" />}
            <span>
              <strong>{tip ? "Tip:" : "Note:"}</strong> {inline(tip ? b.tip : b.note, c)}
            </span>
          </p>
        );
      })}
    </>
  );
}

function Crumbs({ c, trail }: { c: SiteConfig; trail: { name: string; path?: string; current?: boolean }[] }) {
  return (
    <nav className="help-crumbs" aria-label="Breadcrumb">
      <a href={href(c, HELP_PATH)}>Help centre</a>
      {trail.map((t) => (
        <Fragment key={t.name}>
          <span aria-hidden="true">/</span>
          {t.path ? <a href={href(c, t.path)}>{t.name}</a> : <span aria-current={t.current ? "page" : undefined}>{t.name}</span>}
        </Fragment>
      ))}
    </nav>
  );
}

/** Figma's left rail: every topic, with the current one open. */
function Sidebar({ c, current, article }: { c: SiteConfig; current: SectionId; article?: string }) {
  return (
    <nav className="help-side" aria-label="Help topics">
      {SECTIONS.map((s) => (
        <div key={s.id} className="help-side-group">
          <a href={href(c, sectionPath(s.id))} aria-current={s.id === current && !article ? "page" : undefined}>
            {s.title}
          </a>
          {s.id === current &&
            s.categories.map((cat) => (
              <div key={cat} className="help-side-cat">
                <span>{cat}</span>
                <ul>
                  {articlesIn(s.id)
                    .filter((a) => a.category === cat)
                    .map((a) => (
                      <li key={a.slug}>
                        <a href={href(c, articlePath(a))} aria-current={a.slug === article ? "page" : undefined}>
                          {a.title}
                        </a>
                      </li>
                    ))}
                </ul>
              </div>
            ))}
        </div>
      ))}
    </nav>
  );
}

function StillStuck() {
  return (
    <aside className="help-stuck">
      <EnvelopeSimpleIcon size={20} aria-hidden="true" />
      <p>
        <strong>Still stuck?</strong> Email <a href={`mailto:${CONTACT}`}>{CONTACT}</a> and tell us what you were trying to do. We read every message.
      </p>
    </aside>
  );
}

function ArticleCards({ c, list }: { c: SiteConfig; list: Article[] }) {
  return (
    <ul className="help-cards">
      {list.map((a) => (
        <li key={a.slug}>
          <a className="help-card" href={href(c, articlePath(a))}>
            <span className="help-card-title">
              {a.title}
              {a.video && <PlayIcon size={14} weight="fill" aria-label="Has a video" />}
            </span>
            <span className="help-card-text">{a.summary}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

// ------------------------------------------------------------------ pages

function HelpHome(c: SiteConfig) {
  const groups = ["Product documentation", "For everyone", "Administration", "Help"] as const;
  return (
    <>
      <section className="page-hero wrap help-hero">
        <h1>How can we help?</h1>
        <p className="lede">Short guides and videos for RiggStudio and Rigg Survey, from your first room to a signed proposal.</p>
        <label className="fld-input help-search">
          <span className="fld-icon">
            <MagnifyingGlassIcon size={20} aria-hidden="true" />
          </span>
          <input type="search" placeholder="Search the help centre" aria-label="Search the help centre" data-help-search="" autoComplete="off" />
        </label>
      </section>
      <section className="section wrap help-results" data-help-results="" hidden aria-live="polite">
        <h2 className="section-title">Results</h2>
        <ul className="help-cards">
          {ARTICLES.map((a) => (
            <li key={a.slug} data-help-item={`${a.title} ${a.summary} ${sectionOf(a.section).title} ${a.body.map(blockText).join(" ")}`.toLowerCase()}>
              <a className="help-card" href={href(c, articlePath(a))}>
                <span className="help-card-title">{a.title}</span>
                <span className="help-card-text">{a.summary}</span>
              </a>
            </li>
          ))}
        </ul>
        <p className="help-empty" data-help-empty="" hidden>
          Nothing matches that yet. Try another word, or email <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.
        </p>
      </section>
      <div data-help-browse="">
        <section className="section wrap help-group" aria-labelledby="h-start">
          <h2 id="h-start" className="section-title">
            Get started
          </h2>
          <div className="help-start">
            <VideoSlot id="tour" />
            <ArticleCards c={c} list={articlesIn("get-started")} />
          </div>
        </section>
        {groups.map((g) => (
          <section key={g} className="section wrap help-group" aria-label={g}>
            <h2 className="section-title">{g}</h2>
            <ul className="help-topics">
              {SECTIONS.filter((s) => s.group === g).map((s) => (
                <li key={s.id}>
                  <a className="help-topic" href={href(c, sectionPath(s.id))}>
                    <span className="help-card-title">{s.title}</span>
                    <span className="help-card-text">{s.blurb}</span>
                    <span className="text-link">
                      {articlesIn(s.id).length === 1 ? "1 article" : `${articlesIn(s.id).length} articles`} <Arrow />
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <section className="section wrap help-group">
        <StillStuck />
      </section>
    </>
  );
}

function SectionPage(id: SectionId) {
  return (c: SiteConfig) => {
    const s = sectionOf(id);
    return (
      <div className="wrap help-layout">
        <Sidebar c={c} current={id} />
        <div className="help-main">
          <Crumbs c={c} trail={[{ name: s.title, current: true }]} />
          <h1 className="help-title">{s.title}</h1>
          <p className="lede">{s.blurb}</p>
          {s.categories.map((cat) => (
            <section key={cat} className="help-cat" aria-label={cat}>
              <h2>{cat}</h2>
              <ArticleCards c={c} list={articlesIn(id).filter((a) => a.category === cat)} />
            </section>
          ))}
          <StillStuck />
        </div>
      </div>
    );
  };
}

function ArticlePage(a: Article) {
  return (c: SiteConfig) => {
    const s = sectionOf(a.section);
    const others = articlesIn(a.section).filter((x) => x.slug !== a.slug);
    const next = [...others.filter((x) => x.category === a.category), ...others.filter((x) => x.category !== a.category)].slice(0, 4);
    return (
      <div className="wrap help-layout">
        <Sidebar c={c} current={a.section} article={a.slug} />
        <article className="help-main prose">
          <Crumbs c={c} trail={[{ name: s.title, path: sectionPath(s.id) }, { name: a.category }, { name: a.title, current: true }]} />
          <h1 className="help-title">{a.title}</h1>
          <dl className="help-who">
            <dt>Who can use this feature</dt>
            <dd>{a.who.plans}</dd>
            <dd>{a.who.access}</dd>
            <dd>Available on {a.who.on.join(", ")}</dd>
          </dl>
          {a.video && <VideoSlot id={a.video} />}
          <Blocks body={a.body} c={c} />
          {next.length > 0 && (
            <section className="help-related" aria-labelledby={`more-${a.slug}`}>
              <h2 id={`more-${a.slug}`}>More in {s.title}</h2>
              <ul>
                {next.map((x) => (
                  <li key={x.slug}>
                    <a href={href(c, articlePath(x))}>{x.title}</a>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <StillStuck />
        </article>
      </div>
    );
  };
}

// ------------------------------------------------------------------ registry

function articleJsonLd(a: Article) {
  return (c: SiteConfig) => {
    const s = sectionOf(a.section);
    return [
      {
        "@context": "https://schema.org",
        "@type": "TechArticle",
        headline: a.title,
        description: a.summary,
        url: `${c.origin}${articlePath(a)}`,
        inLanguage: "en",
        isPartOf: { "@type": "WebSite", name: "RiggStudio", url: `${c.origin}/` },
        about: { "@type": "SoftwareApplication", name: "RiggStudio", url: `${c.origin}/` },
      },
      breadcrumbs(c, [
        { name: "Help centre", path: HELP_PATH },
        { name: s.title, path: sectionPath(s.id) },
        { name: a.title, path: articlePath(a) },
      ]),
    ];
  };
}

export const HELP_PAGES: Page[] = [
  {
    path: HELP_PATH,
    file: "help",
    title: "Help centre | RiggStudio",
    crumb: "Help centre",
    description: "Guides and videos for RiggStudio and Rigg Survey: surveys, sketches, flowmaps, BOMs, proposals, sharing, seats and billing.",
    render: HelpHome,
    script: "help",
  },
  ...SECTIONS.map(
    (s): Page => ({
      path: sectionPath(s.id),
      file: `help-topics-${s.id}`,
      title: `${s.title} | RiggStudio Help`,
      description: `${s.blurb} Guides for ${s.title} in RiggStudio.`,
      render: SectionPage(s.id),
      jsonLd: (c) => [breadcrumbs(c, [{ name: "Help centre", path: HELP_PATH }, { name: s.title, path: sectionPath(s.id) }])],
    }),
  ),
  ...ARTICLES.map(
    (a): Page => ({
      path: articlePath(a),
      file: `help-${a.slug}`,
      title: `${a.title} | RiggStudio Help`,
      description: a.summary,
      render: ArticlePage(a),
      jsonLd: articleJsonLd(a),
    }),
  ),
];
