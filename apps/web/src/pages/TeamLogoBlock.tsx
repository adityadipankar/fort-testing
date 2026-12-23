import { useRef, useState } from "react";
import { api, ApiError } from "../api";
import { confirmDialog } from "../ui/Dialog";
import { Icon } from "../ui/Icon";
import { toast } from "../ui/Toast";

const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"];

/** The team's logo: shown bottom right on the acceptance page of its proposals. */
export function TeamLogoBlock({ logoUrl, canEdit, run }: { logoUrl: string | null; canEdit: boolean; run: (f: () => Promise<unknown>) => Promise<void> }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const upload = async (file: File) => {
    setError("");
    const svg = file.type === "image/svg+xml" || /\.svg$/i.test(file.name);
    if (!svg && !LOGO_TYPES.includes(file.type)) return setError("Use an SVG, PNG, JPG or WebP image. An SVG or a PNG with a transparent background looks best.");
    setBusy(true);
    try {
      if (svg) {
        if (file.size > 1024 * 1024) throw new Error("SVG logos can be up to 1 MB.");
        const text = await file.text();
        await run(() => api.setTeamSvgLogo(text));
        toast("Logo saved");
        return;
      }
      const form = await api.teamLogoUpload(file.type);
      if (file.size > form.maxBytes) throw new Error(`Logos can be up to ${Math.round(form.maxBytes / 1024 / 1024)} MB.`);
      const data = new FormData();
      for (const [k, v] of Object.entries(form.fields)) data.append(k, v);
      data.append("file", file);
      const res = await fetch(form.url, { method: "POST", body: data });
      if (!res.ok) throw new Error("The upload failed. Try again.");
      await run(() => api.setTeamLogo(form.key));
      toast("Logo saved");
    } catch (e) {
      setError(e instanceof ApiError || e instanceof Error ? e.message : "The upload failed. Try again.");
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!(await confirmDialog({ title: "Remove the team logo?", body: "Proposals show the team's name in its place.", action: "Remove logo", danger: true }))) return;
    setBusy(true);
    await run(() => api.setTeamLogo(null));
    setBusy(false);
  };
  return (
    <div className="card-block">
      <h3>Logo</h3>
      <p className="text-caption">Shown bottom right on the acceptance page of your proposals. Without one, they show the team's name. SVG, PNG, JPG or WebP; SVGs are cleaned of scripts and links when you upload them.</p>
      <div className="team-logo">
        <div className="team-logo-preview">{logoUrl ? <img src={logoUrl} alt="Team logo" /> : <span className="text-caption">No logo</span>}</div>
        {canEdit && (
          <div className="row">
            <input ref={input} type="file" accept={[...LOGO_TYPES, ".svg"].join(",")} hidden onChange={(e) => (e.target.files?.[0] && void upload(e.target.files[0]), (e.target.value = ""))} />
            <button className="btn" disabled={busy} onClick={() => input.current?.click()}>
              <Icon name="plan" size="sm" /> {busy ? "Saving…" : logoUrl ? "Change logo" : "Upload logo"}
            </button>
            {logoUrl && (
              <button className="btn ghost danger" disabled={busy} onClick={() => void remove()}>
                Remove
              </button>
            )}
          </div>
        )}
      </div>
      {error && (
        <div className="auth-error mt-sm" role="alert">
          {error}
        </div>
      )}
    </div>
  );
}
