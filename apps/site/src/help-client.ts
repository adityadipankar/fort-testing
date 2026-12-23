/** Help center search: filters the article list as you type (help.tsx renders every article, hidden, with its text). */
import { searchable } from "./spelling";

const input = document.querySelector<HTMLInputElement>("[data-help-search]");
const results = document.querySelector<HTMLElement>("[data-help-results]");
const browse = document.querySelector<HTMLElement>("[data-help-browse]");
const empty = document.querySelector<HTMLElement>("[data-help-empty]");
const items = Array.from(document.querySelectorAll<HTMLElement>("[data-help-item]"), (el) => ({ el, text: searchable(el.dataset.helpItem ?? "") }));

function search() {
  const words = (input?.value ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  if (results) results.hidden = words.length === 0;
  if (browse) browse.hidden = words.length > 0;
  let shown = 0;
  for (const { el, text } of items) {
    const hit = words.every((w) => text.includes(w));
    el.hidden = !hit;
    if (hit) shown++;
  }
  if (empty) empty.hidden = shown > 0;
}

input?.addEventListener("input", search);
// A search link such as /help?q=rack opens with its results showing.
const q = new URLSearchParams(location.search).get("q");
if (input && q) {
  input.value = q;
  search();
}
