import type { InsightCount, InsightRange, Insights, InsightSubscription, InsightUser } from "@signal/client";
import { PLANS } from "@signal/core";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, ApiError } from "../api";
import { timeAgo } from "../editor/Comments";
import { linkProps } from "../router";
import { useSession } from "../session";
import { AccountMenu } from "../ui/AccountMenu";
import { BrandMark } from "../ui/Brand";
import { downloadFile } from "../ui/download";
import { Icon } from "../ui/Icon";
import { toast } from "../ui/Toast";

/**
 * RiggStudio's own admin dashboard: sign-ups, paying teams and revenue across
 * every team. Only staff (the server's ADMIN_EMAILS) can load it; for anyone
 * else the API answers 404 and this page says there's nothing here.
 */

const RANGES: { days: InsightRange; label: string }[] = [
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
  { days: 365, label: "12 months" },
];

const usd = (n: number) => `$${n.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
const pct = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : "–");
const fmtDay = (iso: string, withYear = false) =>
  new Date(`${iso.length === 10 ? `${iso}T00:00:00Z` : iso}`).toLocaleDateString(undefined, { day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}), timeZone: iso.length === 10 ? "UTC" : undefined });

const STATUS_LABEL: Record<string, string> = {
  active: "Active",
  trialing: "Trial",
  past_due: "Past due",
  paused: "Paused",
  canceled: "Cancelled",
};

/** "+3 vs previous 30 days", with the direction as a word for screen readers. */
function Delta({ now, before, days, invert = false }: { now: number; before: number; days: number; invert?: boolean }) {
  const d = now - before;
  if (!now && !before) return <span className="faint">No change</span>;
  const good = invert ? d < 0 : d > 0;
  const word = d === 0 ? "Same as" : `${d > 0 ? "+" : "−"}${Math.abs(d).toLocaleString()} vs`;
  return (
    <span className={d === 0 ? "faint" : good ? "admin-delta up" : "admin-delta down"}>
      {d !== 0 && <Icon name={d > 0 ? "arrowUp" : "arrowDown"} size="xs" />}
      {word} prior {days === 365 ? "year" : `${days} days`}
    </span>
  );
}

function Stat({ label, value, children }: { label: string; value: string; children?: React.ReactNode }) {
  return (
    <div className="admin-stat">
      <div className="admin-stat-label">{label}</div>
      <div className="admin-stat-value">{value}</div>
      <div className="admin-stat-foot">{children}</div>
    </div>
  );
}

/**
 * Bars over time, one measure (or two side by side) per chart. Hovering a bar
 * shows its numbers in the chart's head; the totals show otherwise.
 */
function BarChart({
  series,
  bars,
  step,
  stacked = false,
}: {
  series: Insights["series"];
  bars: { key: "signups" | "subscriptions" | "cancellations"; label: string; tone: string }[];
  step: number;
  /** Stack the measures in one bar (for narrow charts), first at the bottom. */
  stacked?: boolean;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const top = Math.max(1, ...series.flatMap((s) => (stacked ? [bars.reduce((sum, b) => sum + s[b.key], 0)] : bars.map((b) => s[b.key]))));
  const nice = top <= 4 ? 4 : Math.ceil(top / 4) * 4;
  const totals = bars.map((b) => series.reduce((sum, s) => sum + s[b.key], 0));
  const at = hover === null ? null : series[hover]!;
  const when = (i: number) => (step === 7 ? `Week of ${fmtDay(series[i]!.date)}` : fmtDay(series[i]!.date, true));
  return (
    <div className="admin-chart">
      <div className="admin-chart-readout">
        {bars.map((b, i) => (
          <span key={b.key} className="admin-legend">
            {bars.length > 1 && <span className={`admin-swatch ${b.tone}`} aria-hidden />}
            <span className="admin-legend-value">{(at ? at[b.key] : totals[i]!).toLocaleString()}</span>
            <span className="faint">{b.label.toLowerCase()}</span>
          </span>
        ))}
        <span className="faint ml-auto">{at ? when(hover!) : "Total in range"}</span>
      </div>
      <div className="admin-plot" onMouseLeave={() => setHover(null)}>
        <div className="admin-gridlines" aria-hidden>
          {[nice, nice / 2, 0].map((v) => (
            <div key={v} className="admin-gridline">
              <span>{v}</span>
            </div>
          ))}
        </div>
        <div className="admin-bars" role="img" aria-label={bars.map((b, i) => `${totals[i]} ${b.label.toLowerCase()}`).join(", ")}>
          {series.map((s, i) => (
            <div key={s.date} className={`admin-slot ${stacked ? "stacked" : ""} ${hover === i ? "on" : ""}`} onMouseEnter={() => setHover(i)}>
              {bars.map((b) => (
                <div key={b.key} className={`admin-bar ${b.tone}`} style={{ height: `${(s[b.key] / nice) * 100}%` }} hidden={stacked && !s[b.key]} />
              ))}
            </div>
          ))}
        </div>
      </div>
      <div className="admin-axis faint" aria-hidden>
        <span>{fmtDay(series[0]!.date)}</span>
        <span>{fmtDay(series[Math.floor(series.length / 2)]!.date)}</span>
        <span>{step === 7 ? fmtDay(series.at(-1)!.date) : "Today"}</span>
      </div>
    </div>
  );
}

/** A horizontal bar per answer, for "who signs up". */
function Breakdown({ title, items, total }: { title: string; items: InsightCount[]; total: number }) {
  const answered = items.reduce((s, i) => s + i.count, 0);
  const top = Math.max(1, ...items.map((i) => i.count));
  return (
    <div className="admin-breakdown">
      <div className="row admin-breakdown-head">
        <h4 className="grow">{title}</h4>
        <span className="faint text-caption">{total ? `${pct(answered, total)} answered` : ""}</span>
      </div>
      {items
        .slice()
        .sort((a, b) => b.count - a.count)
        .map((i) => (
          <div key={i.value} className="admin-hbar-row">
            <span className="admin-hbar-label ellipsis">{i.label}</span>
            <span className="admin-hbar-track">
              <span className="admin-hbar" style={{ width: `${(i.count / top) * 100}%` }} />
            </span>
            <span className="admin-hbar-value">{i.count.toLocaleString()}</span>
          </div>
        ))}
    </div>
  );
}

function StatusChip({ s }: { s: InsightSubscription }) {
  if (s.cancelAt && s.effective !== "free") return <span className="chip warn">Ends {fmtDay(s.cancelAt)}</span>;
  const status = s.status ?? "none";
  const tone = status === "active" || status === "trialing" ? "ok" : status === "past_due" ? "warn" : "";
  return <span className={`chip ${tone}`}>{STATUS_LABEL[status] ?? status}</span>;
}

function Funnel({ steps }: { steps: { label: string; n: number }[] }) {
  const first = steps[0]?.n ?? 0;
  return (
    <div className="admin-funnel">
      {steps.map((s, i) => (
        <div key={s.label} className="admin-funnel-step">
          <div className="row">
            <span className="grow">{s.label}</span>
            <span className="admin-legend-value">{s.n.toLocaleString()}</span>
            <span className="faint admin-funnel-pct">{i === 0 ? "" : pct(s.n, first)}</span>
          </div>
          <span className="admin-hbar-track">
            <span className="admin-hbar" style={{ width: first ? `${(s.n / first) * 100}%` : "0%" }} />
          </span>
        </div>
      ))}
    </div>
  );
}

/** Sign-ups listed before "Show more". */
const PAGE = 25;

const METHOD_LABEL: Record<InsightUser["method"], string> = { password: "Email", google: "Google", both: "Email + Google" };

export type AdminSection = "overview" | "users";

const SECTIONS: { section: AdminSection; label: string; path: string; icon: "chart" | "users" }[] = [
  { section: "overview", label: "Overview", path: "/admin", icon: "chart" },
  { section: "users", label: "Users", path: "/admin/users", icon: "users" },
];

export function AdminPage({ section }: { section: AdminSection }) {
  const session = useSession();
  const [days, setDays] = useState<InsightRange>(30);
  const [includeInternal, setIncludeInternal] = useState(false);
  const [data, setData] = useState<Insights | null>(null);
  const [error, setError] = useState("");
  const [notStaff, setNotStaff] = useState(false);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setData(await api.insights(days, includeInternal));
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setNotStaff(true);
      else setError(e instanceof ApiError ? e.message : "Couldn't load the numbers. Try again.");
    } finally {
      setLoading(false);
    }
  }, [days, includeInternal]);
  useEffect(() => {
    void load();
  }, [load]);

  const exportCsv = async () => {
    try {
      downloadFile(`riggstudio-accounts-${new Date().toISOString().slice(0, 10)}.csv`, await api.accountsCsv(includeInternal), "text/csv");
    } catch {
      toast("Couldn't export the accounts. Try again.");
    }
  };

  if (notStaff || (session && session.staff === false))
    return (
      <div className="page-narrow">
        <div className="empty">There's nothing here.</div>
      </div>
    );

  const current = SECTIONS.find((s) => s.section === section)!;
  return (
    <div className="home admin-page" data-clarity-mask="true">
      <aside className="side home-side">
        <div className="side-brand">
          <span className="brand-box" role="img" aria-label="RiggStudio" title="RiggStudio">
            <BrandMark size={28} />
          </span>
          <span className="grow ellipsis w-semibold">Admin</span>
          <AccountMenu />
        </div>
        <nav className="side-nav" aria-label="Admin">
          {SECTIONS.map((s) => (
            <a key={s.section} className={`nav-item ${section === s.section ? "on" : ""}`} aria-current={section === s.section ? "page" : undefined} {...linkProps(s.path)}>
              <Icon name={s.icon} /> <span className="grow">{s.label}</span>
              {s.section === "users" && data && <span className="faint">{data.totals.users.toLocaleString()}</span>}
            </a>
          ))}
        </nav>
        <div className="grow" />
        <a className="nav-item admin-back" {...linkProps("/")}>
          <Icon name="back" /> <span className="grow">Back to RiggStudio</span>
        </a>
      </aside>
      <main className="main">
        <div className="admin-main">
          <div className="main-head row admin-head">
            <h1 className="text-h4 grow ellipsis">{current.label}</h1>
            {data && <span className="faint text-caption">{loading ? "Updating…" : `Updated ${timeAgo(data.generatedAt)}`}</span>}
            <button className="icon-btn" title="Refresh" onClick={() => void load()} disabled={loading}>
              <Icon name="rotate" />
            </button>
            {section === "users" && (
              <button className="btn" onClick={() => void exportCsv()}>
                <Icon name="download" /> Export accounts
              </button>
            )}
          </div>

          <div className="row admin-filters">
            <div className="seg" role="radiogroup" aria-label="Time range">
              {RANGES.map((r) => (
                <button key={r.days} role="radio" aria-checked={days === r.days} className={days === r.days ? "on" : ""} onClick={() => setDays(r.days)}>
                  {r.label}
                </button>
              ))}
            </div>
            <label className="row admin-toggle" title="Staff and test accounts: the admin emails and INTERNAL_EMAILS on the server">
              <input type="checkbox" checked={includeInternal} onChange={(e) => setIncludeInternal(e.target.checked)} />
              Include internal accounts
              {data && !includeInternal && data.internalHidden > 0 && <span className="chip">{data.internalHidden} hidden</span>}
            </label>
          </div>

          {error && (
            <div className="auth-error" role="alert">
              <Icon name="alert" />
              <span>{error}</span>
            </div>
          )}
          {!data && !error && <div className="empty">Loading…</div>}
          {data && section === "overview" && <Overview data={data} days={days} />}
          {data && section === "users" && <Users data={data} days={days} />}
        </div>
      </main>
    </div>
  );
}

const rangeWords = (days: number) => (days === 365 ? "12 months" : `${days} days`);

/** Revenue, growth and paying teams at a glance. */
function Overview({ data, days }: { data: Insights; days: InsightRange }) {
  const t = data.totals;
  const p = data.period;
  const step = days === 365 ? 7 : 1;
  const paying = data.subscriptions.filter((s) => s.effective !== "free");
  const lapsed = data.subscriptions.filter((s) => s.effective === "free");
  const risk = paying.filter((s) => s.status === "past_due" || s.cancelAt);
  return (
    <>
      <div className="admin-stats">
        <Stat label="Monthly revenue (est.)" value={usd(t.mrr)}>
          <span className="faint">{usd(t.mrr * 12)} a year at list price</span>
        </Stat>
        <Stat label="Paying teams" value={t.payingTeams.toLocaleString()}>
          <span className="faint">
            {pct(t.payingTeams, t.teams)} of {t.teams.toLocaleString()} teams · {t.paidSeats} seats
          </span>
        </Stat>
        <Stat label="Sign-ups" value={p.signups.toLocaleString()}>
          <Delta now={p.signups} before={p.signupsPrev} days={days} />
        </Stat>
        <Stat label="New subscriptions" value={p.newSubscriptions.toLocaleString()}>
          <Delta now={p.newSubscriptions} before={p.newSubscriptionsPrev} days={days} />
        </Stat>
      </div>

      <div className="admin-grid">
        <section className="card-block admin-span-2">
          <h3>Sign-ups</h3>
          <BarChart series={data.series} step={step} bars={[{ key: "signups", label: "Sign-ups", tone: "primary" }]} />
        </section>
        <section className="card-block">
          <h3>Subscriptions</h3>
          <BarChart
            series={data.series}
            step={step}
            stacked
            bars={[
              { key: "subscriptions", label: "Started", tone: "good" },
              { key: "cancellations", label: "Cancelled", tone: "bad" },
            ]}
          />
        </section>
      </div>

      <div className="admin-grid">
        <section className="card-block">
          <h3>From sign-up to paying</h3>
          <p className="text-caption">People who signed up in this range.</p>
          <Funnel
            steps={[
              { label: "Signed up", n: p.signups },
              { label: "Confirmed their email", n: p.signupsVerified },
              { label: "Got past the sign-up questions", n: p.signupsOnboarded },
              { label: "On a paid team", n: data.signups.filter((u) => u.team && u.team.plan !== "free").length },
            ]}
          />
        </section>
        <section className="card-block">
          <h3>Plans</h3>
          <p className="text-caption">Paying teams now. Revenue is list price in USD, before tax and Paddle's fee.</p>
          {data.plans.length ? (
            <table className="admin-table compact">
              <thead>
                <tr>
                  <th>Plan</th>
                  <th className="num">Teams</th>
                  <th className="num">Seats</th>
                  <th className="num">MRR</th>
                </tr>
              </thead>
              <tbody>
                {data.plans.map((r) => (
                  <tr key={`${r.plan}:${r.interval}`}>
                    <td>
                      {PLANS[r.plan].name} <span className="faint">{r.interval === "year" ? "yearly" : "monthly"}</span>
                    </td>
                    <td className="num">{r.teams}</td>
                    <td className="num">{r.seats}</td>
                    <td className="num">{usd(r.mrr)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="empty compact">No paying teams yet.</div>
          )}
          {p.cancellations > 0 && (
            <p className="text-caption mt-sm">
              {p.cancellations} cancelled in this range. <Delta now={p.cancellations} before={p.cancellationsPrev} days={days} invert />
            </p>
          )}
        </section>
        <section className="card-block">
          <h3>Activity</h3>
          <p className="text-caption">What people are doing in RiggStudio.</p>
          <div className="admin-mini-stats">
            <div>
              <div className="admin-legend-value">{p.activeUsers.toLocaleString()}</div>
              <div className="faint text-caption">active in the last {rangeWords(days)}</div>
            </div>
            <div>
              <div className="admin-legend-value">{p.projectsCreated.toLocaleString()}</div>
              <div className="faint text-caption">{p.projectsCreated === 1 ? "project" : "projects"} started</div>
              <Delta now={p.projectsCreated} before={p.projectsCreatedPrev} days={days} />
            </div>
            <div>
              <div className="admin-legend-value">{t.projects.toLocaleString()}</div>
              <div className="faint text-caption">projects in all</div>
            </div>
          </div>
        </section>
      </div>

      <section className="card-block">
        <div className="row">
          <h3 className="grow">
            Paying teams <span className="chip">{paying.length}</span>
          </h3>
          {risk.length > 0 && <span className="chip warn">{risk.length} need attention</span>}
        </div>
        {paying.length ? <SubscriptionTable rows={paying} /> : <div className="empty compact">No paying teams yet. They'll show here as soon as someone upgrades.</div>}
        {lapsed.length > 0 && (
          <>
            <h4 className="mt-md">Lapsed</h4>
            <SubscriptionTable rows={lapsed} />
          </>
        )}
      </section>
    </>
  );
}

/** Who has an account: numbers, who they are, and the newest sign-ups. */
function Users({ data, days }: { data: Insights; days: InsightRange }) {
  const t = data.totals;
  const p = data.period;
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);
  const signups = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? data.signups.filter((u) => `${u.name} ${u.email} ${u.team?.name ?? ""}`.toLowerCase().includes(q)) : data.signups;
  }, [data, query]);
  return (
    <>
      <div className="admin-stats">
        <Stat label="Accounts" value={t.users.toLocaleString()}>
          <span className="faint">{pct(t.verified, t.users)} confirmed their email</span>
        </Stat>
        <Stat label="Sign-ups" value={p.signups.toLocaleString()}>
          <Delta now={p.signups} before={p.signupsPrev} days={days} />
        </Stat>
        <Stat label="Active people" value={p.activeUsers.toLocaleString()}>
          <span className="faint">
            {t.activeUsers7.toLocaleString()} this week · {pct(p.activeUsers, t.users)} of accounts
          </span>
        </Stat>
        <Stat label="Answered the sign-up questions" value={pct(t.answered, t.users)}>
          <span className="faint">{t.answered.toLocaleString()} people</span>
        </Stat>
      </div>

      <section className="card-block">
        <h3>Who signs up</h3>
        <p className="text-caption">Every account, from the questions after sign-up and how they signed in.</p>
        <div className="admin-breakdowns">
          <Breakdown title="Organisation" items={data.onboarding.organization} total={t.users} />
          <Breakdown title="Team size" items={data.onboarding.teamSize} total={t.users} />
          <Breakdown title="Wanted to try first" items={data.onboarding.explore} total={t.users} />
          <Breakdown title="Signs in with" items={data.signupMethods} total={0} />
        </div>
      </section>

      <section className="card-block">
        <div className="row admin-table-head">
          <h3 className="grow">
            Sign-ups in the last {rangeWords(days)} <span className="chip">{p.signups}</span>
          </h3>
          <div className="search admin-search">
            <span className="search-icon">
              <Icon name="search" size="sm" />
            </span>
            <input className="input" placeholder="Search name, email or team" value={query} onChange={(e) => (setQuery(e.target.value), setShown(PAGE))} aria-label="Search sign-ups" />
          </div>
        </div>
        {signups.length ? (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Person</th>
                  <th>Team</th>
                  <th>Plan</th>
                  <th>Organisation</th>
                  <th>Signed in with</th>
                  <th>Signed up</th>
                  <th>Last seen</th>
                </tr>
              </thead>
              <tbody>
                {signups.slice(0, shown).map((u) => (
                  <tr key={u.id}>
                    <td>
                      <div className="ellipsis">
                        {u.name || u.email} {u.internal && <span className="chip">Internal</span>}
                      </div>
                      <div className="faint ellipsis text-caption">
                        {u.email}
                        {!u.verified && " · not confirmed"}
                      </div>
                    </td>
                    <td>
                      <div className="ellipsis">{u.team?.name ?? "–"}</div>
                      {u.team && <div className="faint text-caption">{u.team.projects} projects</div>}
                    </td>
                    <td>{u.team ? <span className={`chip ${u.team.plan !== "free" ? "ok" : ""}`}>{PLANS[u.team.plan].name}</span> : "–"}</td>
                    <td className="ellipsis">{orgLabel(data, u.organization) ?? <span className="faint">{u.onboarded ? "Skipped" : "Not yet"}</span>}</td>
                    <td>{METHOD_LABEL[u.method]}</td>
                    <td title={new Date(u.createdAt).toLocaleString()}>{fmtDay(u.createdAt)}</td>
                    <td>{u.lastSeenAt ? timeAgo(u.lastSeenAt) : <span className="faint">–</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty compact">{query ? "No sign-ups match." : "No sign-ups in this range."}</div>
        )}
        {signups.length > shown && (
          <button className="btn admin-more" onClick={() => setShown((n) => n + PAGE * 4)}>
            Show more ({(signups.length - shown).toLocaleString()} left)
          </button>
        )}
        {p.signups > data.signups.length && <p className="text-caption mt-sm">Showing the newest {data.signups.length}. Export accounts for everyone.</p>}
      </section>
    </>
  );
}

const orgLabel = (data: Insights, value: string | null) => (value ? (data.onboarding.organization.find((o) => o.value === value)?.label ?? value) : null);

function SubscriptionTable({ rows }: { rows: InsightSubscription[] }) {
  return (
    <div className="admin-table-wrap">
      <table className="admin-table">
        <thead>
          <tr>
            <th>Team</th>
            <th>Plan</th>
            <th>Status</th>
            <th className="num">Seats</th>
            <th className="num">MRR</th>
            <th>Customer since</th>
            <th>Renews</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((s) => (
            <tr key={s.teamId}>
              <td>
                <div className="ellipsis">
                  {s.teamName} {s.internal && <span className="chip">Internal</span>}
                </div>
                <div className="faint ellipsis text-caption">{s.owner ? s.owner.email : "No owner"} · {s.members} people · {s.projects} projects</div>
              </td>
              <td>
                {PLANS[s.plan].name} <span className="faint">{s.interval === "year" ? "yearly" : s.interval === "month" ? "monthly" : ""}</span>
              </td>
              <td>
                <StatusChip s={s} />
              </td>
              <td className="num">{s.seats}</td>
              <td className="num">{usd(s.mrr)}</td>
              <td>{s.since ? fmtDay(s.since, true) : "–"}</td>
              <td>{s.cancelAt ? "–" : s.currentPeriodEnd ? fmtDay(s.currentPeriodEnd, true) : "–"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
