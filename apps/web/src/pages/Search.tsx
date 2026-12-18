import type { SearchHit, SearchKind, SearchResults } from "@signal/client";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { api } from "../api";
import { linkProps, navigate } from "../router";
import { Icon, type IconName } from "../ui/Icon";

/** Suggestions shown under the box; "See all results" lists the rest. */
const SUGGEST_LIMIT = 8;
const ALL_LIMIT = 300;
const DEBOUNCE_MS = 120;

export const searchPath = (q: string) => `/search?q=${encodeURIComponent(q.trim())}`;

/** Where a hit opens. Objects open their survey or flowmap with the thing selected. */
export function hitPath(h: SearchHit): string {
  switch (h.kind) {
    case "project":
      return `/projects/${h.id}`;
    case "survey":
      return `/rooms/${h.id}/survey`;
    case "flowmap":
      return `/options/${h.id}`;
    case "object":
      if (h.source === "flowmap") return `/options/${h.optionId}?select=${h.objectKind === "device" ? "object" : h.objectKind}:${encodeURIComponent(h.id)}`;
      return `/rooms/${h.roomId}/survey${h.objectKind === "rack" ? "" : `?select=${h.objectKind === "area" ? "area" : "object"}:${encodeURIComponent(h.id)}`}`;
  }
}

const KIND_ICON: Record<SearchKind, IconName> = { project: "folder", survey: "pencil", flowmap: "flow", object: "device" };
export function hitIcon(h: SearchHit): IconName {
  if (h.kind !== "object") return KIND_ICON[h.kind];
  return h.objectKind === "area" ? "area" : h.objectKind === "rack" ? "rack" : "device";
}

export const KIND_LABEL: Record<SearchKind, string> = { project: "Project", survey: "Survey", flowmap: "Flowmap", object: "Object" };
const hitKindLabel = (h: SearchHit) => (h.kind === "object" ? (h.objectKind === "area" ? "Area" : h.objectKind === "rack" ? "Rack" : "Object") : KIND_LABEL[h.kind]);

/** The query's words in bold where they appear. */
export function Highlight({ text, query }: { text: string; query: string }) {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return <>{text}</>;
  const lower = text.toLowerCase();
  const marks = new Array<boolean>(text.length).fill(false);
  for (const t of terms) for (let i = lower.indexOf(t); i >= 0; i = lower.indexOf(t, i + 1)) marks.fill(true, i, i + t.length);
  const parts: ReactNode[] = [];
  let start = 0;
  for (let i = 1; i <= text.length; i++) {
    if (i === text.length || marks[i] !== marks[start]) {
      const chunk = text.slice(start, i);
      parts.push(marks[start] ? <mark key={start}>{chunk}</mark> : chunk);
      start = i;
    }
  }
  return <>{parts}</>;
}

/** Fetch results for a query, a little after typing stops; stale answers are dropped. */
function useSearch(q: string, limit: number, delay: number) {
  const [results, setResults] = useState<SearchResults | null>(null);
  const [error, setError] = useState(false);
  const seq = useRef(0);
  useEffect(() => {
    const query = q.trim();
    const mine = ++seq.current;
    if (!query) {
      setResults(null);
      return;
    }
    const t = setTimeout(() => {
      api.search(query, limit).then(
        (r) => mine === seq.current && (setResults(r), setError(false)),
        () => mine === seq.current && setError(true),
      );
    }, delay);
    return () => clearTimeout(t);
  }, [q, limit, delay]);
  return { results: results && results.query === q.trim() ? results : null, stale: results, error };
}

/**
 * The search box in the dashboard's left navigation. Typing lists the best
 * matches under it; Enter (or "See all results") opens the results page.
 */
export function DashboardSearch({ initial }: { initial: string }) {
  const [q, setQ] = useState(initial);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const { results, stale, error } = useSearch(q, SUGGEST_LIMIT, DEBOUNCE_MS);
  const shown = results ?? stale;
  const hits = shown?.hits ?? [];
  const more = !!shown && shown.total > hits.length;

  // Coming back to the results page (or leaving it) puts its query in the box.
  useEffect(() => setQ(initial), [initial]);
  useEffect(() => setActive(-1), [results]);

  // "/" or ⌘K anywhere on the dashboard jumps to the box.
  const focusKey = useCallback((e: globalThis.KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    const typing = !!t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));
    if ((e.key === "/" && !typing) || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k")) {
      e.preventDefault();
      input.current?.focus();
      input.current?.select();
    }
  }, []);
  useEffect(() => {
    window.addEventListener("keydown", focusKey);
    return () => window.removeEventListener("keydown", focusKey);
  }, [focusKey]);

  const seeAll = () => {
    if (!q.trim()) return;
    setOpen(false);
    input.current?.blur();
    navigate(searchPath(q));
  };
  const go = (h: SearchHit) => {
    setOpen(false);
    input.current?.blur();
    navigate(hitPath(h));
  };
  // Rows: the hits, then "See all results" when there are more.
  const rows = hits.length + (more ? 1 : 0);
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setOpen(true);
      if (!rows) return;
      setActive((a) => (e.key === "ArrowDown" ? (a + 1) % rows : a <= 0 ? rows - 1 : a - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (active >= 0 && active < hits.length) go(hits[active]!);
      else seeAll();
    } else if (e.key === "Escape") {
      if (open && q) setOpen(false);
      else {
        setQ("");
        input.current?.blur();
      }
    }
  };

  const showPanel = open && !!q.trim() && (!!shown || error);
  return (
    <div
      ref={box}
      className="search home-search"
      onBlur={(e) => {
        if (!box.current?.contains(e.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <span className="search-icon">
        <Icon name="search" />
      </span>
      <input
        ref={input}
        className="input"
        type="search"
        placeholder="Search"
        aria-label="Search projects, surveys, flowmaps and objects"
        role="combobox"
        aria-expanded={showPanel}
        aria-controls="home-search-list"
        aria-activedescendant={active >= 0 ? `home-search-${active}` : undefined}
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKey}
        maxLength={100}
      />
      {!q && <kbd className="search-kbd">/</kbd>}
      {showPanel && (
        <div className="search-suggest" role="listbox" id="home-search-list" aria-label="Suggestions">
          {error && !shown && <div className="search-empty muted">Couldn't reach the server.</div>}
          {shown && !hits.length && (
            <div className="search-empty muted">
              No matches for “{q.trim()}”
            </div>
          )}
          {hits.map((h, i) => (
            <a
              key={h.key}
              id={`home-search-${i}`}
              role="option"
              aria-selected={i === active}
              className={`search-row${i === active ? " on" : ""}`}
              tabIndex={-1}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => e.preventDefault()}
              {...linkProps(hitPath(h))}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey) return;
                e.preventDefault();
                go(h);
              }}
            >
              <span className="search-row-icon">
                <Icon name={hitIcon(h)} size="sm" />
              </span>
              <span className="search-row-text">
                <span className="ellipsis">
                  <Highlight text={h.title} query={q} />
                </span>
                <span className="ellipsis faint text-caption">{h.detail || hitKindLabel(h)}</span>
              </span>
              <span className="search-row-kind faint text-caption">{hitKindLabel(h)}</span>
            </a>
          ))}
          {more && (
            <button
              type="button"
              id={`home-search-${hits.length}`}
              role="option"
              aria-selected={active === hits.length}
              className={`search-all${active === hits.length ? " on" : ""}`}
              tabIndex={-1}
              onMouseEnter={() => setActive(hits.length)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={seeAll}
            >
              <span className="grow">See all results</span>
              <span className="faint">{shown!.total}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}

const FILTERS: { value: "" | SearchKind; label: string }[] = [
  { value: "", label: "All" },
  { value: "project", label: "Projects" },
  { value: "survey", label: "Surveys" },
  { value: "flowmap", label: "Flowmaps" },
  { value: "object", label: "Objects" },
];

/** The dashboard's right pane after "See all results": every match, filterable by kind. */
export function SearchResultsView({ q, ago }: { q: string; ago: (iso: string) => string }) {
  const [kind, setKind] = useState<"" | SearchKind>("");
  const { results, error } = useSearch(q, ALL_LIMIT, 0);
  useEffect(() => setKind(""), [q]);
  if (!q.trim())
    return (
      <div className="home-empty">
        <span className="tile lg sketch">
          <Icon name="search" />
        </span>
        <strong>Search everything</strong>
        <p className="muted">Type in the search box to find projects, surveys, flowmaps and the objects, areas and racks inside them.</p>
      </div>
    );
  if (error && !results) return <div className="gaps">Couldn't reach the server. Try again.</div>;
  if (!results) return <div className="empty">Searching…</div>;
  const hits = kind ? results.hits.filter((h) => h.kind === kind) : results.hits;
  return (
    <>
      <div className="seg search-filters" role="tablist" aria-label="Show">
        {FILTERS.map((f) => {
          const n = f.value ? results.counts[f.value] : results.total;
          return (
            <button key={f.value} type="button" role="tab" aria-selected={kind === f.value} className={kind === f.value ? "on" : ""} onClick={() => setKind(f.value)} disabled={!n && !!f.value}>
              {f.label}
              <span className="faint">{n}</span>
            </button>
          );
        })}
      </div>
      {!results.total ? (
        <div className="home-empty">
          <span className="tile lg sketch">
            <Icon name="search" />
          </span>
          <strong>No matches for “{q}”</strong>
          <p className="muted">Try fewer words, a product brand or model, or an object reference like FP-01.</p>
        </div>
      ) : (
        <div className="search-results" role="list">
          {hits.map((h) => (
            <a key={h.key} role="listitem" className="search-result" {...linkProps(hitPath(h))}>
              <span className="search-row-icon">
                <Icon name={hitIcon(h)} />
              </span>
              <span className="search-row-text">
                <span className="ellipsis w-medium">
                  <Highlight text={h.title} query={q} />
                </span>
                <span className="ellipsis muted text-caption">{h.detail}</span>
              </span>
              <span className="search-result-kind faint text-caption">{hitKindLabel(h)}</span>
              <span className="search-result-when faint text-caption">Edited {ago(h.editedAt)}</span>
            </a>
          ))}
          {results.total > results.hits.length && (
            <p className="faint text-caption search-cap">
              Showing the best {results.hits.length} of {results.total}. Add a word to narrow it down.
            </p>
          )}
        </div>
      )}
    </>
  );
}
