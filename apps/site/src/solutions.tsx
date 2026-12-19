/** The landing pages' layout and structured data; their words are in solutions-content.ts. */
import { Fragment } from "react";
import { Arrow, Tick } from "./icons";
import { app, breadcrumbs, CtaBand, FeatureGrid, href, type Page, PageHero, Shot, type SiteConfig } from "./pages";
import { FEATURE_GROUPS } from "./content";
import { type Solution, SOLUTIONS } from "./solutions-content";

function SolutionPage(s: Solution) {
  return (c: SiteConfig) => {
    const group = s.group ? FEATURE_GROUPS.find((g) => g.id === s.group) : undefined;
    const others = SOLUTIONS.filter((o) => o.path !== s.path);
    return (
      <>
        <PageHero eyebrow={s.eyebrow} title={s.h1} intro={s.lede} />
        <section className="section wrap feature-section quick" aria-label="Quick answer">
          <p className="body-lg measure">
            <strong>Quick answer: </strong>
            {s.quick}
          </p>
          <div className="ctas">
            <a className="btn btn-primary" href={app(c, "/?signup")}>
              Get started free <Arrow />
            </a>
            <a className="btn btn-quiet" href={href(c, "/contact")}>
              Book a demo
            </a>
          </div>
          <Shot name={s.shot.name} alt={s.shot.alt} w={s.shot.w} h={s.shot.h} />
        </section>
        <section className="section wrap prose">
          {s.sections.map((x) => (
            <Fragment key={x.h2}>
              <h2>{x.h2}</h2>
              <p>{x.text}</p>
              {x.bullets && (
                <ul className="ticks">
                  {x.bullets.map((b) => (
                    <li key={b}>
                      <Tick />
                      {b}
                    </li>
                  ))}
                </ul>
              )}
            </Fragment>
          ))}
        </section>
        {group && (
          <section className="section wrap feature-section" aria-labelledby={`h-${group.id}`}>
            <p className="eyebrow">{group.eyebrow}</p>
            <h2 id={`h-${group.id}`} className="section-title">
              {group.title}
            </h2>
            <FeatureGrid group={group} />
          </section>
        )}
        <section className="section wrap" aria-labelledby="faq">
          <p className="eyebrow">Questions</p>
          <h2 id="faq" className="section-title">
            Frequently asked
          </h2>
          <dl className="faq">
            {s.faq.map((f) => (
              <div key={f.q}>
                <dt>{f.q}</dt>
                <dd>{f.a}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section className="section wrap prose" aria-labelledby="more">
          <h2 id="more">More from RiggStudio</h2>
          <ul>
            {others.map((o) => (
              <li key={o.path}>
                <a href={href(c, o.path)}>{o.name}</a>
              </li>
            ))}
            <li>
              <a href={href(c, "/features")}>Every feature</a>
            </li>
            <li>
              <a href={href(c, "/tools")}>Free AV calculators</a>
            </li>
          </ul>
        </section>
        <CtaBand c={c} />
      </>
    );
  };
}

function solutionJsonLd(s: Solution) {
  return (c: SiteConfig) => [
    {
      "@context": "https://schema.org",
      "@type": "WebPage",
      name: s.title,
      url: `${c.origin}${s.path}`,
      description: s.description,
      inLanguage: "en",
      isPartOf: { "@type": "WebSite", name: "RiggStudio", url: `${c.origin}/` },
      about: { "@type": "SoftwareApplication", name: "RiggStudio", url: `${c.origin}/` },
      primaryImageOfPage: `${c.origin}/site-assets/shot-${s.shot.name}-light.webp`,
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: s.faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
    },
    breadcrumbs(c, [{ name: s.name, path: s.path }]),
  ];
}

export const SOLUTION_PAGES: Page[] = SOLUTIONS.map((s) => ({
  path: s.path,
  file: s.file,
  title: s.title,
  description: s.description,
  render: SolutionPage(s),
  jsonLd: solutionJsonLd(s),
}));
