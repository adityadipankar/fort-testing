import { KindTile, type FileKind } from "./KindTile";

/**
 * While an editor loads: only its kind's logo, centred on the app background,
 * with no text. It fades in after a moment, so a quick load shows nothing.
 */
export function EditorLoading({ kind }: { kind: FileKind }) {
  return (
    <div className="editor-loading" aria-busy="true">
      <KindTile kind={kind} size="lg" />
    </div>
  );
}
