import type { TeamSettings } from "@signal/client";
import { useSession } from "../session";
import { DEFAULT_PAGE_FOOTER, DEFAULT_PAGE_HEADER, PAGE_PART_KINDS, type PageFooter, type PageHeader, type PagePart, type PagePartKind } from "@signal/core";
import { useState } from "react";
import { api } from "../api";
import { Select } from "../ui/Select";

const KIND_LABEL: Record<PagePartKind, string> = {
  project: "Project name",
  section: "Section",
  sectionPage: "Section and page number",
  page: "Page number",
  year: "Year",
  date: "Date",
  client: "Client name",
  company: "Company name",
  custom: "Custom",
};

/** One part: a tick to show it, what it shows, and a box to type in for "Custom". */
function PartField({ label, name, value, canEdit, onChange }: { label: string; name: string; value: PagePart; canEdit: boolean; onChange: (v: PagePart) => void }) {
  return (
    <div className="page-part">
      <label className="check-label">
        <input type="checkbox" checked={value.show} disabled={!canEdit} onChange={(e) => onChange({ ...value, show: e.target.checked })} />
        {label}
      </label>
      <Select aria-label={`${name} shows`} value={value.kind} disabled={!canEdit || !value.show} onChange={(e) => onChange({ ...value, kind: e.target.value as PagePartKind })}>
        {PAGE_PART_KINDS.map((k) => (
          <option key={k} value={k}>
            {KIND_LABEL[k]}
          </option>
        ))}
      </Select>
      {value.show && value.kind === "custom" && (
        <input className="input" value={value.text} maxLength={200} disabled={!canEdit} placeholder="Type your text" aria-label={`${name} text`} onChange={(e) => onChange({ ...value, text: e.target.value })} />
      )}
    </div>
  );
}

/** The header's left, middle and right. */
export function PageHeaderFields({ value, canEdit, onChange }: { value: PageHeader; canEdit: boolean; onChange: (v: PageHeader) => void }) {
  return (
    <>
      {(["left", "middle", "right"] as const).map((k) => (
        <PartField key={k} label={{ left: "Left", middle: "Middle", right: "Right" }[k]} name={`Header ${k}`} value={value[k]} canEdit={canEdit} onChange={(part) => onChange({ ...value, [k]: part })} />
      ))}
    </>
  );
}

/** The footer's website, on the left, and one more part on the right. */
export function PageFooterFields({ value, website, canEdit, onChange }: { value: PageFooter; website?: string | null; canEdit: boolean; onChange: (v: PageFooter) => void }) {
  // With no website saved there is nothing to show, and only owners and admins can add one.
  const isAdmin = useSession()?.role !== "member";
  return (
    <>
      {(website || isAdmin) && <div className="page-part">
        <label className="check-label">
          <input type="checkbox" checked={value.website} disabled={!canEdit} onChange={(e) => onChange({ ...value, website: e.target.checked })} />
          Website
        </label>
        <span className="faint">{website || "Add it in your team's company details"}</span>
      </div>}
      <PartField label="Right" name="Footer right" value={value.other} canEdit={canEdit} onChange={(other) => onChange({ ...value, other })} />
    </>
  );
}

const samePart = (a: PagePart, b: PagePart) => a.show === b.show && a.kind === b.kind && a.text === b.text;
const sameHeader = (a: PageHeader, b: PageHeader) => samePart(a.left, b.left) && samePart(a.middle, b.middle) && samePart(a.right, b.right);
const sameFooter = (a: PageFooter, b: PageFooter) => a.website === b.website && samePart(a.other, b.other);

/** Team › the header and footer new proposals start with. Proposals already made keep theirs. */
export function ProposalHeaderFooterBlock({ settings, canEdit, run }: { settings?: TeamSettings; canEdit: boolean; run: (f: () => Promise<unknown>) => Promise<void> }) {
  const [draft, setDraft] = useState<{ header: PageHeader; footer: PageFooter } | null>(null);
  const saved = { header: settings?.proposalHeader ?? DEFAULT_PAGE_HEADER, footer: settings?.proposalFooter ?? DEFAULT_PAGE_FOOTER };
  const v = draft ?? saved;
  const changed = !sameHeader(v.header, saved.header) || !sameFooter(v.footer, saved.footer);
  return (
    <div className="card-block">
      <h3>Proposal header and footer</h3>
      <p className="muted text-caption">New proposals start with these, and each proposal can change its own. Proposals already made don't change.</p>
      <h4>Header</h4>
      <PageHeaderFields value={v.header} canEdit={canEdit} onChange={(header) => setDraft({ ...v, header })} />
      <h4>Footer</h4>
      <PageFooterFields value={v.footer} website={settings?.company?.website} canEdit={canEdit} onChange={(footer) => setDraft({ ...v, footer })} />
      {canEdit && changed && (
        <div className="row mt-sm">
          <span className="grow" />
          <button type="button" className="btn" onClick={() => setDraft(null)}>
            Cancel
          </button>
          <button
            type="button"
            className="btn primary"
            onClick={() =>
              run(async () => {
                await api.updateTeamSettings({
                  proposalHeader: sameHeader(v.header, DEFAULT_PAGE_HEADER) ? null : v.header,
                  proposalFooter: sameFooter(v.footer, DEFAULT_PAGE_FOOTER) ? null : v.footer,
                });
                setDraft(null);
              })
            }
          >
            Save
          </button>
        </div>
      )}
    </div>
  );
}
