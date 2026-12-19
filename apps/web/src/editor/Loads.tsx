import { formatLoad, type LoadTotals } from "@signal/core";

/** PoE as "draw / budget", or just the draw while no switch has a budget. */
export function poeText(t: LoadTotals): string | null {
  if (!t.poeBudgetW && !t.poeDrawW) return null;
  return t.poeBudgetW ? `${formatLoad(t.poeDrawW, "W")} of ${formatLoad(t.poeBudgetW, "W")}` : `${formatLoad(t.poeDrawW, "W")}, no budget set`;
}

/** What the totals leave out, e.g. "2 devices have no power figure". */
export function missingText(t: LoadTotals): string | null {
  const parts = [
    t.missingPower ? `${t.missingPower} without a power figure` : "",
    t.missingWeight ? `${t.missingWeight} without a weight` : "",
  ].filter(Boolean);
  return parts.length ? `Not counted: ${parts.join(", ")}. Add them on each device.` : null;
}

/** Key-value rows for the right-hand panel: rack space, power, heat, weight and PoE. */
export function LoadRows({ totals: t, title }: { totals: LoadTotals; title: string }) {
  const poe = poeText(t);
  const missing = missingText(t);
  return (
    <div className="section">
      <h3>{title}</h3>
      {t.totalU > 0 && (
        <div className="kv">
          <span>Rack space</span>
          <span className="mono">
            {t.usedU}U of {t.totalU}U
          </span>
        </div>
      )}
      <div className="kv">
        <span>Power</span>
        <span className="mono">{formatLoad(t.powerW, "W")}</span>
      </div>
      <div className="kv">
        <span>Heat</span>
        <span className="mono">{formatLoad(t.heatBtuH, "BTU/h")}</span>
      </div>
      <div className="kv">
        <span>Weight</span>
        <span className="mono">{formatLoad(t.weightKg, "kg")}</span>
      </div>
      {poe && (
        <div className={`kv ${t.poeDrawW > t.poeBudgetW ? "over" : ""}`}>
          <span>PoE</span>
          <span className="mono">{poe}</span>
        </div>
      )}
      {missing && <p className="hint">{missing}</p>}
    </div>
  );
}
