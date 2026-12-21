import { KindTile, type FileKind } from "./KindTile";
import { BrandMark } from "./Brand";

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

/** While the app or a page without its own kind loads: the Rigg mark alone, centred, as in index.html. */
export function AppLoading() {
  return (
    <div className="editor-loading" aria-busy="true">
      <BrandMark size={48} />
    </div>
  );
}
