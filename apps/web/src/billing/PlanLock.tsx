import { PAID_FEATURES, featurePlans, type PaidFeature } from "@signal/core";
import { linkProps } from "../router";

/** In place of controls the team's plan doesn't include: what they do, which plans have them, and the way there. */
export function PlanLock({ feature, keeps }: { feature: PaidFeature; /** What the team already has that goes on working. */ keeps?: string }) {
  const { name, does } = PAID_FEATURES[feature];
  return (
    <section className="card-block">
      <h3>
        {name} is on {featurePlans(feature)}
      </h3>
      <p className="muted text-caption">
        Upgrade to {does}.{keeps && ` ${keeps}`}
      </p>
      <a className="btn primary" {...linkProps("/billing")}>
        See plans
      </a>
    </section>
  );
}
