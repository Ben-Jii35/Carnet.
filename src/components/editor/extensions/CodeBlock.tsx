import { CodeBlockLowlight } from "@tiptap/extension-code-block-lowlight";
import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from "@tiptap/react";
import { useState } from "react";
import { t } from "../../../i18n";

/** Langages proposés (sous-ensemble lisible de ceux que lowlight colore). */
export const CODE_LANGUAGES: [string, string][] = [
  ["", "Texte"],
  ["bash", "Bash"],
  ["c", "C"],
  ["cpp", "C++"],
  ["csharp", "C#"],
  ["css", "CSS"],
  ["diff", "Diff"],
  ["go", "Go"],
  ["java", "Java"],
  ["javascript", "JavaScript"],
  ["json", "JSON"],
  ["kotlin", "Kotlin"],
  ["markdown", "Markdown"],
  ["php", "PHP"],
  ["python", "Python"],
  ["ruby", "Ruby"],
  ["rust", "Rust"],
  ["sql", "SQL"],
  ["swift", "Swift"],
  ["typescript", "TypeScript"],
  ["xml", "HTML / XML"],
  ["yaml", "YAML"],
];

function CodeView({ node, updateAttributes, editor }: ReactNodeViewProps) {
  const [copied, setCopied] = useState(false);
  const lang = (node.attrs.language as string | null) ?? "";
  const known = CODE_LANGUAGES.some(([v]) => v === lang);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(node.textContent);
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch {
      /* presse-papiers indisponible */
    }
  };
  return (
    <NodeViewWrapper className="code-block">
      <div className="code-tools" contentEditable={false}>
        <select
          value={lang}
          disabled={!editor.isEditable}
          onChange={(e) => updateAttributes({ language: e.target.value || null })}
          aria-label={t("Langage du code")}
        >
          {!known && <option value={lang}>{lang}</option>}
          {CODE_LANGUAGES.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        <button type="button" onClick={() => void copy()}>
          {copied ? t("Copié") : t("Copier")}
        </button>
      </div>
      <pre>
        <NodeViewContent<"code"> as="code" className={lang ? `language-${lang}` : undefined} />
      </pre>
    </NodeViewWrapper>
  );
}

/** Bloc de code coloré, avec choix du langage et bouton Copier. */
export const CodeBlock = CodeBlockLowlight.extend({
  addNodeView() {
    return ReactNodeViewRenderer(CodeView);
  },
});
