import { useEffect, useMemo, useRef, useState } from "react";
import type { FlowmapVersion, Option, Product } from "@signal/client";
import { designLookup, drawnLookup, productLookup } from "@signal/core";
import { ApiError, api } from "../api";
import { useTabTitle } from "../desktopTabs";
import type { CanvasControls } from "../editor/Canvas";
import { VersionCanvas, loadVersion, versionMeta, versionTitle } from "../editor/VersionHistory";
import { linkProps, navigate } from "../router";
import { EditorHeader } from "../ui/EditorHeader";
import { EditorLoading } from "../ui/EditorLoading";
import { Icon } from "../ui/Icon";
import { toast } from "../ui/Toast";

/** An older version of a flowmap in a tab of its own (/options/:id/versions/:version): to look at, save as a copy or restore. */
export function VersionPage({ optionId, versionId }: { optionId: string; versionId: string }) {
  const [data, setData] = useState<{ option: Option; version: FlowmapVersion; legacy: Product[] } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const zoom = useRef<CanvasControls | null>(null);
  useEffect(() => {
    Promise.all([api.option(optionId), loadVersion(optionId, versionId), api.products().catch(() => [])]).then(
      ([option, version, legacy]) => setData({ option, version, legacy }),
      (e) => setError(e instanceof ApiError && e.status === 404 ? "This version doesn't exist, or you don't have access to it." : "Couldn't reach the server. Check the connection and reload the page."),
    );
  }, [optionId, versionId]);
  const lookup = useMemo(() => (data ? designLookup(data.version.design, productLookup(data.legacy)) : () => undefined), [data]);
  const drawn = useMemo(() => (data ? drawnLookup(data.version.design, lookup, data.option.pricing) : lookup), [data, lookup]);
  useTabTitle(data && `${data.option.name} · ${versionTitle(data.version)}`);

  if (error)
    return (
      <div className="center">
        <div className="col gap-md" style={{ alignItems: "center" }}>
          <div>{error}</div>
          <a className="btn" {...linkProps(`/options/${optionId}`)}>
            Open the flowmap
          </a>
        </div>
      </div>
    );
  if (!data) return <EditorLoading kind="flowmap" />;
  const { option, version } = data;
  const rights = option.access?.rights;
  const canEdit = option.access?.role !== "view" && (!rights || rights.flowmap === "edit");
  const act = async (f: () => Promise<void>, otherwise: string) => {
    setBusy(true);
    try {
      await f();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : otherwise);
      setBusy(false);
    }
  };
  const copy = () =>
    act(async () => {
      const made = await api.copyFlowmapVersion(optionId, versionId);
      toast(`Saved as "${made.name}"`);
      navigate(`/options/${made.id}`, { here: true });
    }, "Couldn't save the copy. Check the connection and try again.");
  const restore = () =>
    act(async () => {
      await api.restoreFlowmapVersion(optionId, versionId);
      toast("Restored. The version before it is in the version history.");
      navigate(`/options/${optionId}`);
    }, "Couldn't restore that version. Check the connection and try again.");
  return (
    <div className="shell">
      <EditorHeader
        left={
          <div className="file-name">
            <div className="file-title">
              <span className="ellipsis">{option.name}</span>
            </div>
            <span className="file-project">{[versionTitle(version), versionMeta(version)].filter(Boolean).join(" · ")}</span>
          </div>
        }
        right={
          <>
            <span className="chip">
              <Icon name="eye" size="xs" /> View only
            </span>
            <a className="btn" {...linkProps(`/options/${optionId}`)}>
              Open current version
            </a>
            {canEdit && option.status !== "approved" && (
              <button type="button" className="btn" disabled={busy} onClick={() => void restore()}>
                Restore
              </button>
            )}
            {canEdit && (
              <button type="button" className="btn primary" disabled={busy} onClick={() => void copy()}>
                Save as copy
              </button>
            )}
          </>
        }
      />
      <div className="stage">
        <VersionCanvas version={version} lookup={drawn} kinds={drawn !== lookup} zoomRef={zoom} />
        <div className="review-zoom" role="group" aria-label="Zoom">
          <button className="icon-btn" onClick={() => zoom.current?.zoomBy(1 / 1.25)} title="Zoom out" aria-label="Zoom out">
            <Icon name="zoomOut" />
          </button>
          <button className="icon-btn" onClick={() => zoom.current?.fit()} title="Fit to screen" aria-label="Fit to screen">
            <Icon name="fit" />
          </button>
          <button className="icon-btn" onClick={() => zoom.current?.zoomBy(1.25)} title="Zoom in" aria-label="Zoom in">
            <Icon name="zoomIn" />
          </button>
        </div>
      </div>
    </div>
  );
}
