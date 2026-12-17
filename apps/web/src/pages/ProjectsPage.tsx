import type { Project } from "@signal/client";
import { useEffect, useState } from "react";
import { api } from "../api";
import { linkProps } from "../router";
import { AccountMenu } from "../ui/AccountMenu";
import { Icon } from "../ui/Icon";

export function ProjectsPage() {
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    api.projects().then(setProjects, () => setError(true));
  }, []);
  return (
    <div style={{ maxWidth: 880, margin: "0 auto", padding: "40px 24px" }}>
      <div className="row" style={{ marginBottom: 20, gap: 10 }}>
        <span className="tile flow" style={{ width: 32, height: 32 }}>
          <Icon name="flow" />
        </span>
        <div>
          <h1 style={{ margin: 0, fontSize: 22 }}>Signal Mapping</h1>
          <div className="muted" style={{ fontSize: 13 }}>Projects surveyed on site, ready for mapping and BOM.</div>
        </div>
        <span className="grow" />
        <AccountMenu />
      </div>
      {error && <div className="gaps">Couldn't reach the server. Refresh to try again.</div>}
      {!projects && !error && <div className="empty">Loading projects…</div>}
      {projects && (
        <div className="list">
          {projects.map((p) => (
            <a key={p.id} className="list-row" style={{ color: "inherit" }} {...linkProps(`/projects/${p.id}`)}>
              <span className="tile sketch">
                <Icon name="folder" size={14} />
              </span>
              <div className="grow">
                <div className="title">{p.name}</div>
                <div className="sub">{[p.client, p.site].filter(Boolean).join(" · ")}</div>
              </div>
              <Icon name="right" />
            </a>
          ))}
          {projects.length === 0 && <div className="list-row">No projects yet. Create one from the mobile survey app.</div>}
        </div>
      )}
    </div>
  );
}
