import { create } from "zustand";
import { importCsv } from "../database/importCsv";
import { importFolder, importMarkdownFiles } from "../../stores/vaultExport";
import { Icon, type IconName } from "./Icon";
import { Modal } from "./Modal";
import { t } from "../../i18n";

const useImport = create<{ open: boolean }>(() => ({ open: false }));

export const openImportDialog = () => useImport.setState({ open: true });

const SOURCES: { key: string; icon: IconName; title: string; hint: string; run: () => unknown }[] = [
  {
    key: "notion",
    icon: "archive",
    title: t("Notion"),
    hint: t("Archive .zip exportée en « Markdown & CSV ». Sous-pages, images, liens et bases de données sont repris."),
    run: () => importFolder("notion"),
  },
  {
    key: "obsidian",
    icon: "folder",
    title: t("Obsidian"),
    hint: t("Dossier du coffre. Les [[liens]], ![[images]], encadrés et en-têtes YAML sont convertis."),
    run: () => importFolder("obsidian"),
  },
  { key: "folder", icon: "folder", title: t("Dossier Markdown"), hint: t("Un dossier de fichiers .md (Logseq, Bear, Typora…), arborescence gardée."), run: () => importFolder("folder") },
  { key: "files", icon: "file", title: t("Fichiers Markdown"), hint: t("Un ou plusieurs fichiers .md, à la racine du coffre."), run: importMarkdownFiles },
  { key: "csv", icon: "table", title: t("Tableau CSV"), hint: t("Devient une base de données (Excel, LibreOffice, Notion)."), run: () => importCsv() },
];

/** Choix de la source d'import. */
export function ImportDialogHost() {
  const open = useImport((s) => s.open);
  if (!open) return null;
  const close = () => useImport.setState({ open: false });
  return (
    <Modal title={t("Importer")} onClose={close}>
      <ul className="import-list">
        {SOURCES.map((s) => (
          <li key={s.key}>
            <button
              className="import-item"
              onClick={() => {
                close();
                void s.run();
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
