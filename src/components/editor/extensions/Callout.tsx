import { createBlockMarkdownSpec, mergeAttributes, Node } from "@tiptap/core";
import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from "@tiptap/react";
import { t } from "../../../i18n";

export const CALLOUT_VARIANTS = ["note", "conseil", "attention", "danger"] as const;
type Variant = (typeof CALLOUT_VARIANTS)[number];
const LABEL: Record<Variant, string> = { note: t("Note"), conseil: t("Conseil"), attention: t("Attention"), danger: "Danger" };

function CalloutView({ node, updateAttributes, editor }: ReactNodeViewProps) {
  const variant = (node.attrs.variant as Variant) ?? "note";
  const next = CALLOUT_VARIANTS[(CALLOUT_VARIANTS.indexOf(variant) + 1) % CALLOUT_VARIANTS.length];
  return (
    <NodeViewWrapper className={`callout callout-${variant}`} data-variant={variant}>
      <button
        type="button"
        contentEditable={false}
        className="callout-label"
        title={t("Changer le type")}
        disabled={!editor.isEditable}
        onClick={() => updateAttributes({ variant: next })}
      >
        {LABEL[variant]}
      </button>
      <NodeViewContent className="callout-body" />
    </NodeViewWrapper>
  );
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    callout: { setCallout: (variant?: string) => ReturnType };
  }
}

/** Encadré mis en valeur (note, conseil, attention, danger). */
export const Callout = Node.create({
  name: "callout",
  group: "block",
  content: "block+",
  defining: true,
  addAttributes() {
    return {
      variant: {
        default: "note",
        parseHTML: (el) => el.getAttribute("data-variant") ?? "note",
        renderHTML: (a) => ({ "data-variant": a.variant }),
      },
    };
  },
  parseHTML: () => [{ tag: 'div[data-type="callout"]' }],
  renderHTML: ({ HTMLAttributes }) => ["div", mergeAttributes(HTMLAttributes, { "data-type": "callout" }), 0],
  addNodeView() {
    return ReactNodeViewRenderer(CalloutView);
  },
  addCommands() {
    return {
      setCallout:
        (variant = "note") =>
        ({ commands }) =>
          commands.wrapIn(this.name, { variant }),
    };
  },
  ...createBlockMarkdownSpec({ nodeName: "callout", defaultAttributes: { variant: "note" } }),
});
