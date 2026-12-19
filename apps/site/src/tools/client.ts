/**
 * The only script on rigg.design: recalculates a calculator page as the
 * visitor types. Bundled by build.tsx and inlined into the calculator pages.
 * Without it the page still shows a worked example.
 */
import { FT, type Units } from "./calc";
import { type ToolId, VIEWS } from "./views";

const UNITS_KEY = "rigg-tools-units";

function setup(form: HTMLFormElement) {
  const view = VIEWS[form.dataset.calc as ToolId];
  if (!view) return;
  const root: HTMLElement = form.closest<HTMLElement>("[data-tool]") ?? document.body;
  const units = (): Units => ((form.elements.namedItem("units") as RadioNodeList | null)?.value === "imperial" ? "imperial" : "metric");
  const field = (name: string) => {
    const el = form.elements.namedItem(name) as HTMLInputElement | RadioNodeList | null;
    return el ? String(el.value) : "";
  };

  const update = () => {
    const u = units();
    root.querySelectorAll<HTMLElement>("[data-unit]").forEach((el) => (el.textContent = u === "imperial" ? "ft" : "m"));
    root.querySelectorAll<HTMLElement>("[data-show-when]").forEach((el) => {
      const [name, value] = el.dataset.showWhen!.split("=");
      el.hidden = !value!.split("|").includes(field(name!));
    });
    const out = view.outputs(field, u);
    root.toggleAttribute("data-invalid", !out);
    if (!out) return;
    for (const [key, value] of Object.entries(out)) {
      root.querySelectorAll<HTMLElement>(`[data-out="${key}"]`).forEach((el) => {
        if (key.endsWith("Html")) el.innerHTML = value;
        else el.textContent = value;
      });
    }
  };

  const convert = (to: Units) => {
    for (const name of view.lengths) {
      const el = form.elements.namedItem(name) as HTMLInputElement | null;
      const v = Number(el?.value);
      if (!el || !Number.isFinite(v) || el.value === "") continue;
      const next = to === "imperial" ? v / FT : v * FT;
      el.value = String(Math.round(next * 10) / 10);
    }
  };

  form.addEventListener("input", (e) => {
    const t = e.target as HTMLInputElement;
    if (t.name === "units") {
      convert(units());
      try {
        localStorage.setItem(UNITS_KEY, units());
      } catch {}
    }
    update();
  });
  form.addEventListener("submit", (e) => e.preventDefault());

  // First visit from the US (or a saved choice): start in feet.
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(UNITS_KEY);
  } catch {}
  const wanted: Units = saved === "imperial" || saved === "metric" ? saved : navigator.language === "en-US" ? "imperial" : "metric";
  const radio = form.querySelector<HTMLInputElement>(`input[name="units"][value="${wanted}"]`);
  if (radio && !radio.checked) {
    radio.checked = true;
    convert(wanted);
  }
  update();
}

document.querySelectorAll<HTMLFormElement>("form[data-calc]").forEach(setup);
