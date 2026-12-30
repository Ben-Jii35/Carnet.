// Cellule « Fichier ou image » : les fichiers sont copiés dans le coffre, comme une pièce jointe.
import { open } from "@tauri-apps/plugin-dialog";
import { useState } from "react";
import { api, fileUrl } from "../../api";
import type { FileValue } from "../../api/types";
import { useApp } from "../../stores/app";
import { t } from "../../i18n";
import { Icon } from "../common/Icon";
import { filesOf } from "./logic";

export const isImage = (f: FileValue) => f.mime?.startsWith("image/");

export function FileChips({ raw, empty }: { raw: unknown; empty: string }) {
  const files = filesOf(raw);
  if (!files.length) return <span className="placeholder">{empty}</span>;
  return (
    <span className="chips">
      {files.map((f, i) => (
        <span key={`${f.fileId}-${i}`} className="file-chip" title={f.name}>
          {isImage(f) ? <img src={fileUrl(f.fileId)} alt="" /> : <Icon name="file" size={13} />}
          <span>{f.name}</span>
        </span>
      ))}
    </span>
  );
}

/** Liste des fichiers d'une cellule : ouvrir, retirer, ajouter. */
export function FilePicker({ raw, onChange }: { raw: unknown; onChange: (files: FileValue[] | null) => void }) {
  const fail = useApp((s) => s.fail);
  const [busy, setBusy] = useState(false);
  const files = filesOf(raw);
  const add = async (picked: (string | File)[]) => {
    setBusy(true);
    try {
      const added: FileValue[] = [];
      for (const f of picked) {
        const info = typeof f === "string" ? await api.fileImportPath(f) : await api.fileImportBytes(f);
        const name = (typeof f === "string" ? f.split(/[\\/]/).pop() : f.name) || info.originalName || `${t("fichier")}.${info.ext}`;
        added.push({ fileId: info.id, name, mime: info.mime });
      }
      if (added.length) onChange([...files, ...added.filter((a) => !files.some((f) => f.fileId === a.fileId))]);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };
  const choose = async () => {
    const picked = await open({ title: t("Ajouter des fichiers"), multiple: true });
    if (picked?.length) await add(Array.isArray(picked) ? picked : [picked]);
  };
  return (
    <div
      className="picker file-picker"
      onDragOver={(e) => e.dataTransfer.types.includes("Files") && e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        void add([...e.dataTransfer.files]);
      }}
    >
      {files.map((f, i) => (
        <div key={`${f.fileId}-${i}`} className="picker-line">
          <button className="picker-row" title={t("Ouvrir « {0} »", f.name)} onClick={() => api.fileOpen(f.fileId).catch(fail)}>
            {isImage(f) ? <img className="file-thumb" src={fileUrl(f.fileId)} alt="" /> : <Icon name="file" size={15} />}
            <span className="ellipsis">{f.name}</span>
          </button>
          <button className="icon-btn small" title={t("Retirer")} aria-label={t("Retirer « {0} »", f.name)} onClick={() => onChange(files.length > 1 ? files.filter((_, j) => j !== i) : null)}>
            <Icon name="close" size={13} />
          </button>
        </div>
      ))}
      <button className="picker-row" disabled={busy} onClick={() => void choose()}>
        <Icon name="plus" size={14} /> {busy ? t("Ajout…") : t("Ajouter un fichier, ou le déposer ici")}
      </button>
    </div>
  );
}
