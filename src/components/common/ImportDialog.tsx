import { create } from "zustand";
import { importCsv } from "../database/importCsv";
import { importFolder, importMarkdownFiles } from "../../stores/vaultExport";
import { useApp } from "../../stores/app";
import { displayTitle } from "../../stores/tree";
import { Icon, type IconName } from "./Icon";
import { Modal } from "./Modal";
import { t } from "../../i18n";

const useImport = create<{ open: boolean; parentId: string | null }>(() => ({ open: false, parentId: null }));

/** `parentId` : le dossier où ranger ce qui est importé. */
export const openImportDialog = (parentId: string | null = null) => useImport.setState({ open: true, parentId });

const SOURCES: { key: string; icon: IconName; title: string; hint: string; run: (parentId: string | null) => unknown }[] = [
  {
    key: "notion",
    icon: "archive",
    title: t("Notion"),
    hint: t("Archive .zip exportée en « Markdown & CSV ». Sous-pages, images, liens et bases de données sont repris."),
    run: (parentId) => importFolder("notion", parentId),
  },
  {
    key: "obsidian",
    icon: "folder",
    title: t("Obsidian"),
    hint: t("Dossier du coffre. Les [[liens]], ![[images]], encadrés et en-têtes YAML sont convertis."),
    run: (parentId) => importFolder("obsidian", parentId),
  },
  { key: "folder", icon: "folder", title: t("Dossier Markdown"), hint: t("Un dossier de fichiers .md (Logseq, Bear, Typora…), arborescence gardée."), run: (parentId) => importFolder("folder", parentId) },
  { key: "files", icon: "file", title: t("Fichiers Markdown"), hint: t("Un ou plusieurs fichiers .md, une page pour chacun."), run: importMarkdownFiles },
  { key: "csv", icon: "table", title: t("Tableau Excel ou CSV"), hint: t("Devient une base de données, une par feuille pour un classeur Excel (.xlsx)."), run: importCsv },
];

/** Choix de la source d'import. */
export function ImportDialogHost() {
  const { open, parentId } = useImport();
  const folder = useApp((s) => s.pages.find((p) => p.id === parentId));
  if (!open) return null;
  const close = () => useImport.setState({ open: false });
  return (
    <Modal title={folder ? t("Importer dans « {0} »", displayTitle(folder)) : t("Importer")} onClose={close}>
      <ul className="import-list">
        {SOURCES.map((s) => (
          <li key={s.key}>
            <button
              className="import-item"
              onClick={() => {
                close();
                void s.run(parentId);
              }}
            >
              <Icon name={s.icon} size={18} />
              <span>
                <strong>{s.title}</strong>
                <span className="muted small">{s.hint}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
