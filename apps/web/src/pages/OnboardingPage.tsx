import { useState, type FormEvent } from "react";
import {
  EXPLORE_FIRST,
  FIRST_DESIGN_ROOMS,
  ORGANIZATION_TYPES,
  TEAM_SIZES,
  type ExploreFirst,
  type FirstDesignRoom,
  type OnboardingAnswers,
  type OrganizationType,
  type TeamSize,
} from "@signal/core";
import { api } from "../api";
import { navigate } from "../router";
import { setSession } from "../session";
import { Icon, type IconName } from "../ui/Icon";
import { AuthLayout } from "./AuthPage";

const EXPLORE_ICONS: Record<ExploreFirst, IconName> = { sketch: "sketch", flowmap: "flow", bom: "bom" };

type Step = {
  key: keyof OnboardingAnswers;
  title: string;
  sub: string;
  layout: "row" | "grid" | "list";
  options: readonly { value: string; label: string; hint?: string; icon?: IconName }[];
};

const STEPS: Step[] = [
  { key: "teamSize", title: "How big is your team?", sub: "Counting everyone who will design or survey in RiggStudio.", layout: "row", options: TEAM_SIZES },
  { key: "organization", title: "What best describes your organization?", sub: "We'll use this to tailor RiggStudio to how you work.", layout: "grid", options: ORGANIZATION_TYPES },
  {
    key: "explore",
    title: "What would you like to explore first?",
    sub: "You can switch any time from inside a project.",
    layout: "list",
    options: EXPLORE_FIRST.map((o) => ({ ...o, icon: EXPLORE_ICONS[o.value] })),
  },
  { key: "roomType", title: "Let's create your first design", sub: "What would you like that design to be?", layout: "grid", options: FIRST_DESIGN_ROOMS },
];

/**
 * Asked once, right after sign-up: team size, organization type, what to
 * explore first, and the room their first design is for. Finishing creates
 * that design and opens its sketch, flowmap or BOM. "Skip for now" goes to
 * the dashboard; either way they aren't asked again.
 */
export function OnboardingPage() {
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<OnboardingAnswers>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const current = STEPS[step]!;
  const picked = answers[current.key];
  const last = step === STEPS.length - 1;

  const finish = async (body: OnboardingAnswers & { skipped?: boolean }) => {
    setBusy(true);
    setError("");
    try {
      const { session, next } = await api.saveOnboarding(body);
      navigate(next, { replace: true });
      setSession(session);
    } catch {
      setError("Couldn't save that. Check the connection and try again.");
      setBusy(false);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!picked || busy) return;
    if (last) void finish(answers);
    else setStep(step + 1);
  };

  const pick = (value: string) =>
    setAnswers((a) => ({ ...a, [current.key]: value as TeamSize & OrganizationType & ExploreFirst & FirstDesignRoom }));

  return (
    <AuthLayout>
      <p className="onb-step" aria-live="polite">
        Step {step + 1} of {STEPS.length}
      </p>
      <h1 className="auth-title">{current.title}</h1>
      <p className="auth-sub">{current.sub}</p>
      <form className="auth-form" onSubmit={submit}>
        <div className={`onb-choices onb-${current.layout}`} role="radiogroup" aria-label={current.title}>
          {current.options.map((o) => (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={picked === o.value}
              className="onb-choice"
              onClick={() => pick(o.value)}
            >
              {o.icon && <Icon name={o.icon} />}
              <span className="onb-choice-text">
                <span className="onb-choice-label">{o.label}</span>
                {o.hint && <span className="onb-choice-hint">{o.hint}</span>}
              </span>
              {picked === o.value && current.layout !== "row" && <Icon name="check" />}
            </button>
          ))}
        </div>
        {error && (
          <div className="auth-error" role="alert">
            <Icon name="alert" />
            <span>{error}</span>
          </div>
        )}
        <button className="auth-submit" disabled={!picked || busy}>
          {busy && <span className="auth-spinner" aria-hidden="true" />}
          {last ? "Create design" : "Continue"}
        </button>
      </form>
      <p className="auth-switch onb-nav">
        {step > 0 ? (
          <button type="button" className="auth-link" onClick={() => setStep(step - 1)} disabled={busy}>
            Back
          </button>
        ) : (
          <span />
        )}
        <button type="button" className="auth-link" onClick={() => void finish({ skipped: true })} disabled={busy}>
          Skip for now
        </button>
      </p>
    </AuthLayout>
  );
}
