import type { CompanyDetails } from "@signal/core";
import { useSession } from "../session";
import { Icon } from "./Icon";
import { openSettings } from "./SettingsDialog";

/**
 * The company details a proposal or invoice prints, in its right pane. They're
 * the team's, so they are changed in Settings, not per document. Only the
 * team's owners and admins can change them, so nobody else sees this section.
 */
export function CompanyPanel({ name, logo, details, teamId }: { name: string; logo?: string | null; details: CompanyDetails; teamId?: string | null }) {
  const session = useSession();
  const canEdit = !!teamId && session?.team.id === teamId && session.role !== "member";
  if (!canEdit) return null;
  const lines = [details.address, details.phone, details.email, details.website, details.taxNumber && `Tax no. ${details.taxNumber}`].filter(Boolean);
  return (
    <div className="section">
      <div className="row">
        <h3 className="grow">Your company</h3>
        <button type="button" className="btn" onClick={() => openSettings("company")}>
          <Icon name="pencil" size="sm" /> Edit
        </button>
      </div>
      <div className="team-logo-preview">{logo ? <img src={logo} alt="Team logo" /> : <span className="text-caption">No logo</span>}</div>
      <p className="company-lines">
        <strong>{details.legalName || name}</strong>
        {lines.length > 0 && `\n${lines.join("\n")}`}
      </p>
      <p className="faint pp-note">
        {lines.length ? "From your team's settings, so a change applies everywhere. Invoices print all of it; proposals print the logo, name, address and website." : "Add your logo, address and contact details once, and every proposal and invoice uses them."}
      </p>
    </div>
  );
}
