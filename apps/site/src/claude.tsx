/**
 * Rigg with Claude (Aditya, 2026-12-23). Two real examples from the sample project, both read back through the connector:
 * a flowmap Claude made from one request (24 December), and its answer about cable lengths (23 December). The request,
 * names, ports and lengths are the project's own; don't edit them by hand. No Claude logo and no word of a partnership:
 * Anthropic's directory terms allow neither. Claude reads, and adds new flowmaps; it never touches what is there already.
 */
import { CLAUDE_LISTING } from "./content";
import { Arrow } from "./icons";
import { app, breadcrumbs, CtaBand, href, type Page, PageHero, type SiteConfig } from "./pages";

const TITLE = "Make AV flowmaps with Claude | RiggStudio";
const DESCRIPTION = "Describe a room to Claude and get a first flowmap in Rigg, with its devices and cables. Then ask about your AV projects in plain words. See two real examples.";
const PATH = "/claude";

/** What Claude was asked on 2026-12-24 (a second sentence naming the room and project is left out), and the cables on the flowmap it made. */
export const REQUEST = "In Rigg, create a flowmap for a 10-person boardroom with a display, a video bar and a table mic.";
export const MADE_CABLES = [
  { id: "C-001", from: "Video bar", to: "86\" display", signal: "HDMI" },
  { id: "C-002", from: "Video bar", to: "Table mic", signal: "PoE" },
  { id: "C-003", from: "Network wall plate", to: "Video bar", signal: "Ethernet" },
  { id: "C-004", from: "Power outlet", to: "86\" display", signal: "Power" },
  { id: "C-005", from: "Power outlet", to: "Video bar", signal: "Power" },
];

export const QUESTION = { flowmap: "Option A", room: "Conference Room 4.02", limit: 15, cables: 11 };

/** Every cable on the flowmap over the limit, longest first. */
export const LONG_CABLES = [
  { id: "C-005", from: "DSP", to: "Ceiling speaker", cable: "Belden 5000UE", meters: 30 },
  { id: "C-002", from: "Network switch", to: "Flat panel display", cable: "Belden 10GXS12", meters: 22 },
  { id: "C-007", from: "Floor box", to: "Matrix switcher", cable: "HDMI AOC", meters: 20 },
  { id: "C-008", from: "Matrix switcher", to: "Projector", cable: "HDMI AOC", meters: 20 },
  { id: "C-010", from: "Network switch", to: "Wireless access point", cable: "Belden 10GXS12", meters: 20 },
  { id: "C-006", from: "Network switch", to: "PTZ camera", cable: "Belden 10GXS12", meters: 18 },
];

const ASKS = [
  { title: "Catch up on a job", ask: "Which rooms in the Frankfurt job have a flowmap, and which are approved?" },
  { title: "Explain a price", ask: "What are the five most expensive lines on the boardroom BOM?" },
  { title: "Find a product", ask: "Which ceiling microphones are in our team catalog, and what do they cost?" },
];

const FAQ = [
  { q: "Which plan do I need?", a: "Pro or Team, or the 14-day Pro trial every new team starts with. You also need your own Claude account." },
  { q: "What can Claude see?", a: "What you can open yourself, in the one team you pick. If your seat doesn't include BOMs, Claude can't read them for you." },
  { q: "Can Claude change my work?", a: "No. It can add new flowmaps to projects you can edit, but it can't change, share or delete the work you already have." },
  { q: "How do I disconnect it?", a: "Open Connect your agent in RiggStudio and click Disconnect next to Claude. It stops working straight away." },
];

function ClaudePage(c: SiteConfig) {
  return (
    <>
      <PageHero title="Describe the room, get a first flowmap" intro="Connect Claude to Rigg. It adds the devices and cables to your project as a new flowmap, and answers questions about the jobs you already have.">
        <div className="ctas">
          <a className="btn btn-primary" href={app(c, "/?signup")}>
            Get started free <Arrow />
          </a>
          <a className="btn btn-quiet" href={href(c, "/help/connect-claude")}>
            Connect Claude
          </a>
        </div>
      </PageHero>
      <section className="section wrap" aria-labelledby="made">
        <h2 id="made" className="sr-only">
          A real request and the flowmap Claude made
        </h2>
        <figure className="ask-claude">
          <div className="ask-claude-card">
            <p className="ask-claude-q">{REQUEST}</p>
            <p>Claude added a new flowmap with five devices and these five cables. The wall plate and the power outlet weren't in the request, but the room needs them.</p>
            <div className="table-scroll">
              <table className="calc-table">
                <thead>
                  <tr>
                    <th scope="col">Cable</th>
                    <th scope="col">From</th>
                    <th scope="col">To</th>
                    <th scope="col">Signal</th>
                  </tr>
                </thead>
                <tbody>
                  {MADE_CABLES.map((x) => (
                    <tr key={x.id}>
                      <td>{x.id}</td>
                      <td>{x.from}</td>
                      <td>{x.to}</td>
                      <td>{x.signal}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <figcaption>A real request, shortened, and its result from a Rigg sample project, December 2026, in our own layout. Check the flowmap as you would a colleague's first draft.</figcaption>
        </figure>
      </section>
      <section className="section wrap grid-band" aria-labelledby="example">
        <h2 id="example" className="section-title">
          Get answers from the live job
        </h2>
        <figure className="ask-claude">
          <div className="ask-claude-card">
            <p className="ask-claude-q">
              Which cables in the {QUESTION.flowmap} flowmap for {QUESTION.room} are longer than {QUESTION.limit} meters, and what do they connect?
            </p>
            <p>
              Six of the flowmap's {QUESTION.cables} cables are longer than {QUESTION.limit} meters. The longest is the {LONG_CABLES[0]!.meters} m speaker cable.
            </p>
            <div className="table-scroll">
              <table className="calc-table">
                <thead>
                  <tr>
                    <th scope="col">Cable</th>
                    <th scope="col">From</th>
                    <th scope="col">To</th>
                    <th scope="col" className="ask-claude-type">
                      Type
                    </th>
                    <th scope="col">Length</th>
                  </tr>
                </thead>
                <tbody>
                  {LONG_CABLES.map((x) => (
                    <tr key={x.id}>
                      <td>{x.id}</td>
                      <td>{x.from}</td>
                      <td>{x.to}</td>
                      <td className="ask-claude-type">{x.cable}</td>
                      <td>{x.meters} m</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <figcaption>A real question and answer from a Rigg sample project, December 2026, in our own layout. Claude can make mistakes, so check lengths before you order.</figcaption>
        </figure>
      </section>
      <section className="section wrap grid-band" aria-labelledby="ask">
        <h2 id="ask" className="section-title">
          Ask in your own words
        </h2>
        <ul className="compare-claims cards cards-3">
          {ASKS.map((x) => (
            <li key={x.title}>
              <h3>{x.title}</h3>
              <p>“{x.ask}”</p>
            </li>
          ))}
        </ul>
      </section>
      <section className="section wrap grid-band" aria-labelledby="connect">
        <h2 id="connect" className="section-title">
          Connect it once, then ask
        </h2>
        <ol className="compare-claims cards cards-3">
          <li>
            <h3>Add Rigg to Claude</h3>
            <p>
              Open <a href={CLAUDE_LISTING}>Rigg in Claude's connector directory</a> and connect it.
            </p>
          </li>
          <li>
            <h3>Pick your team</h3>
            <p>Log in to Rigg, choose the team Claude can work in, and click Allow.</p>
          </li>
          <li>
            <h3>Ask</h3>
            <p>Turn Rigg on for the chat, then describe a room or ask about a project.</p>
          </li>
        </ol>
        <a className="next-link" href={href(c, "/help/connect-claude")}>
          Read the setup guide <Arrow />
        </a>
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
        <p className="ask-claude-note">
          Anthropic handles what you ask Claude and what it reads to answer. <a href={href(c, "/privacy#ai-assistants")}>Read our privacy policy</a>. Claude is a trademark of
          Anthropic, which isn't affiliated with Rigg and doesn't endorse it.
        </p>
      </section>
      <CtaBand c={c} />
    </>
  );
}

export const CLAUDE_PAGE: Page = {
  path: PATH,
  file: "claude",
  title: TITLE,
  crumb: "Rigg with Claude",
  description: DESCRIPTION,
  render: ClaudePage,
  jsonLd: (c) => [
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
    },
    breadcrumbs(c, [{ name: "Rigg with Claude", path: PATH }]),
  ],
};
