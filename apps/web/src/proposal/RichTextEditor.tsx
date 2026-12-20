import { useEffect, useRef } from "react";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import TextAlign from "@tiptap/extension-text-align";
import Image from "@tiptap/extension-image";
import type { RichNode } from "@signal/core";
import { promptDialog } from "../ui/Dialog";
import { Icon, type IconName } from "../ui/Icon";
import { toast } from "../ui/Toast";

/** A proposal image node keeps its storage key; the editor shows it through a signed link. */
const ProposalImage = Image.extend({
  addAttributes() {
    return { ...this.parent?.(), key: { default: null } };
  },
});

/**
 * Rich text for a proposal's text pages: headings, bold, italic, underline,
 * strike, lists, quotes, links, rules, alignment and pictures. The document
 * is kept as ProseMirror JSON (core RichNode) and the PDF draws it with the
 * report's print type, so formatting here is structure, not looks.
 */
export function RichTextEditor({
  value,
  onChange,
  readOnly,
  uploadImage,
  imageUrl,
}: {
  value: RichNode;
  onChange: (v: RichNode) => void;
  readOnly?: boolean;
  /** Upload a picture; resolves its storage key. */
  uploadImage?: (file: File) => Promise<string>;
  /** A link to show an uploaded picture. */
  imageUrl: (key: string) => string | undefined;
}) {
  const changed = useRef(onChange);
  changed.current = onChange;
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3] }, code: false, codeBlock: false, link: { openOnClick: false, autolink: true, protocols: ["mailto"] } }),
      TextAlign.configure({ types: ["heading", "paragraph"], alignments: ["left", "center", "right", "justify"] }),
      ProposalImage,
    ],
    content: value as object,
    editable: !readOnly,
    editorProps: { attributes: { class: "rich-editor", "aria-label": "Page text" } },
    onUpdate: ({ editor: e }) => changed.current(e.getJSON() as RichNode),
  });

  // A different text page was picked: load its text.
  const shown = useRef(value);
  useEffect(() => {
    if (!editor || value === shown.current) return;
    const mine = JSON.stringify(editor.getJSON()) === JSON.stringify(value);
    if (!mine) editor.commands.setContent(value as object, { emitUpdate: false });
    shown.current = value;
  }, [editor, value]);
  useEffect(() => editor?.setEditable(!readOnly), [editor, readOnly]);

  // Pictures show through signed links: fill in their src from the key.
  useEffect(() => {
    if (!editor) return;
    editor.state.doc.descendants((n, pos) => {
      if (n.type.name !== "image" || !n.attrs.key) return;
      const url = imageUrl(n.attrs.key as string);
      if (url && n.attrs.src !== url) editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...n.attrs, src: url }).setMeta("addToHistory", false));
    });
  });

  const state = useEditorState({
    editor,
    selector: ({ editor: e }) =>
      e
        ? {
            h1: e.isActive("heading", { level: 1 }),
            h2: e.isActive("heading", { level: 2 }),
            h3: e.isActive("heading", { level: 3 }),
            bold: e.isActive("bold"),
            italic: e.isActive("italic"),
            underline: e.isActive("underline"),
            strike: e.isActive("strike"),
            bullet: e.isActive("bulletList"),
            ordered: e.isActive("orderedList"),
            quote: e.isActive("blockquote"),
            link: e.isActive("link"),
            center: e.isActive({ textAlign: "center" }),
            right: e.isActive({ textAlign: "right" }),
            justify: e.isActive({ textAlign: "justify" }),
          }
        : null,
  });
  const fileInput = useRef<HTMLInputElement>(null);
  if (!editor || !state) return null;
  const chain = () => editor.chain().focus();

  const link = async () => {
    if (state.link) return void chain().unsetLink().run();
    const href = await promptDialog({ title: "Add a link", label: "Web address", value: "https://", action: "Add link" });
    if (!href?.trim()) return;
    const url = /^(https?:|mailto:)/i.test(href.trim()) ? href.trim() : `https://${href.trim()}`;
    chain().extendMarkRange("link").setLink({ href: url }).run();
  };
  const pickImage = async (file: File | undefined) => {
    if (!file || !uploadImage) return;
    try {
      const key = await uploadImage(file);
      chain()
        .setImage({ src: URL.createObjectURL(file), alt: file.name } as { src: string; alt: string })
        .updateAttributes("image", { key })
        .run();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't add the picture. Try again.");
    }
  };

  const B = ({ icon, label, on, run, text }: { icon?: IconName; label: string; on?: boolean; run: () => void; text?: string }) => (
    <button type="button" className={`icon-btn${on ? " on" : ""}`} title={label} aria-label={label} aria-pressed={on} disabled={readOnly} onMouseDown={(e) => e.preventDefault()} onClick={run}>
      {icon ? <Icon name={icon} size="sm" /> : <span className="rich-tool-text">{text}</span>}
    </button>
  );
  return (
    <div className="rich-wrap">
      {!readOnly && (
        <div className="rich-toolbar" role="toolbar" aria-label="Formatting">
          <B text="H1" label="Large heading" on={state.h1} run={() => chain().toggleHeading({ level: 1 }).run()} />
          <B text="H2" label="Heading" on={state.h2} run={() => chain().toggleHeading({ level: 2 }).run()} />
          <B text="H3" label="Small heading" on={state.h3} run={() => chain().toggleHeading({ level: 3 }).run()} />
          <span className="rich-sep" />
          <B icon="bold" label="Bold (⌘B)" on={state.bold} run={() => chain().toggleBold().run()} />
          <B icon="italic" label="Italic (⌘I)" on={state.italic} run={() => chain().toggleItalic().run()} />
          <B icon="underline" label="Underline (⌘U)" on={state.underline} run={() => chain().toggleUnderline().run()} />
          <B icon="strike" label="Strikethrough" on={state.strike} run={() => chain().toggleStrike().run()} />
          <B icon="link" label={state.link ? "Remove link" : "Add link"} on={state.link} run={() => void link()} />
          <span className="rich-sep" />
          <B icon="list" label="Bulleted list" on={state.bullet} run={() => chain().toggleBulletList().run()} />
          <B icon="listNumbers" label="Numbered list" on={state.ordered} run={() => chain().toggleOrderedList().run()} />
          <B icon="quote" label="Quote" on={state.quote} run={() => chain().toggleBlockquote().run()} />
          <B icon="divider" label="Divider line" run={() => chain().setHorizontalRule().run()} />
          <span className="rich-sep" />
          <B icon="textLeft" label="Align left" on={!state.center && !state.right && !state.justify} run={() => chain().setTextAlign("left").run()} />
          <B icon="textCenter" label="Centre" on={state.center} run={() => chain().setTextAlign("center").run()} />
          <B icon="textRight" label="Align right" on={state.right} run={() => chain().setTextAlign("right").run()} />
          <B icon="textJustify" label="Justify" on={state.justify} run={() => chain().setTextAlign("justify").run()} />
          {uploadImage && (
            <>
              <span className="rich-sep" />
              <B icon="plan" label="Add a picture" run={() => fileInput.current?.click()} />
              <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => (void pickImage(e.target.files?.[0]), (e.target.value = ""))} />
            </>
          )}
        </div>
      )}
      <EditorContent editor={editor} className="rich-body" />
    </div>
  );
}
