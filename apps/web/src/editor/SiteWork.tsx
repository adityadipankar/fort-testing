import { INTEGRATOR, PARTIES, changeSiteNeeds, type OtherParty, type SiteNeeds } from "@signal/core";
import { Select } from "../ui/Select";
import { Field, TextField } from "./PropertiesPanel";

type Parties = { suppliedBy?: OtherParty; installedBy?: OtherParty };

/** Who supplies and who installs a device or rack: the integrator until someone says otherwise. */
export function PartyFields({ value, readOnly, onChange }: { value: Parties; readOnly: boolean; onChange: (patch: Parties) => void }) {
  const pick = (key: keyof Parties, label: string, title: string) => (
    <Field label={label}>
      <Select disabled={readOnly} value={value[key] ?? ""} title={title} aria-label={label} onChange={(e) => onChange({ [key]: (e.target.value || undefined) as OtherParty | undefined })}>
        <option value="">{INTEGRATOR}</option>
        {PARTIES.map((x) => (
          <option key={x.id} value={x.id}>
            {x.label}
          </option>
        ))}
      </Select>
    </Field>
  );
  return (
    <>
      {pick("suppliedBy", "Supplied by", "What someone else supplies stays on the BOM without a price.")}
      {pick("installedBy", "Installed by", "What someone else installs has no labor on the BOM.")}
    </>
  );
}

/** What it needs from the building. Empty fields show what is usual. */
export function NeedsFields({ own, usual, readOnly = false, onChange }: { own?: SiteNeeds; usual: SiteNeeds; readOnly?: boolean; onChange: (patch: SiteNeeds) => void }) {
  const count = (key: "outlets" | "data", label: string) => (
    <Field label={label}>
      <TextField
        value={own?.[key] === undefined ? "" : String(own[key])}
        mono
        disabled={readOnly}
        placeholder={usual[key] ? `${usual[key]} usual` : "None"}
        onCommit={(v) => {
          const n = Number(v);
          if (!v.trim()) onChange({ [key]: undefined });
          else if (Number.isInteger(n) && n >= 0 && n <= 99) onChange({ [key]: n });
        }}
      />
    </Field>
  );
  return (
    <>
      {count("outlets", "Power outlets")}
      {count("data", "Data points")}
      <Field label="Box or plate">
        <TextField
          value={own?.plate === "" ? "None" : (own?.plate ?? "")}
          disabled={readOnly}
          placeholder={usual.plate ? `${usual.plate}, usual` : "None"}
          onCommit={(v) => onChange({ plate: !v.trim() ? undefined : /^none$/i.test(v.trim()) ? "" : v.trim().slice(0, 40) })}
        />
      </Field>
      <Field label="Wall backing">
        <Select disabled={readOnly} aria-label="Wall backing" value={own?.backing === undefined ? "" : own.backing ? "yes" : "no"} onChange={(e) => onChange({ backing: e.target.value ? e.target.value === "yes" : undefined })}>
          <option value="">{usual.backing ? "Needed, usual" : "Not needed, usual"}</option>
          <option value="yes">Needed</option>
          <option value="no">Not needed</option>
        </Select>
      </Field>
    </>
  );
}

/** Both, as a section of a device's or rack's card. `usual` is left out for what sits in a rack: it is fed there. */
export function SiteWorkSection({ value, usual, readOnly, onChange }: { value: Parties & { siteNeeds?: SiteNeeds }; usual?: SiteNeeds; readOnly: boolean; onChange: (patch: Parties & { siteNeeds?: SiteNeeds }) => void }) {
  return (
    <div className="section">
      <h3>{usual ? "Supply and site" : "Supply"}</h3>
      <PartyFields value={value} readOnly={readOnly} onChange={onChange} />
      {usual && <NeedsFields own={value.siteNeeds} usual={usual} readOnly={readOnly} onChange={(patch) => onChange({ siteNeeds: changeSiteNeeds(value.siteNeeds, patch) })} />}
    </div>
  );
}
