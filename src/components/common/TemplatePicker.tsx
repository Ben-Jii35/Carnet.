import { PageIcon } from "./PageIcon";
import { useEffect, useState } from "react";
import { create } from "zustand";
import { api } from "../../api";
import type { PageMeta } from "../../api/types";
import { useApp } from "../../stores/app";
import { createFromTemplate, createTemplate, pageTemplates } from "../../stores/templates";
import { displayTitle } from "../../stores/tree";
import { flush } from "../editor/autosave";
import { previewLines } from "../home/format";
import { Icon, kindIcon } from "./Icon";
import { Modal } from "./Modal";
import { t as tl } from "../../i18n";

interface Picker {
  open: boolean;
  parentId: string | null;
  /** Modèles de fiche de la base `parentId`, et quoi faire de celui qui est choisi. */
  onRow?: (template: PageMeta) => void;
}
const usePicker = create<Picker>(() => ({ open: false, parentId: null }));

/** `parentId` : le dossier qui recevra la page. */
export const openTemplatePicker = (parentId: string | null = null) => usePicker.setState({ open: true, parentId, onRow: undefined });
export const openRowTemplates = (databaseId: string, onRow: (template: PageMeta) => void) => usePicker.setState({ open: true, parentId: databaseId, onRow });
const close = () => usePicker.setState({ open: false });

/** Choix d'un modèle parmi ceux de l'utilisateur (Carnet n'en fournit aucun). */
export function TemplatePickerHost() {
  const { open, onRow, parentId } = usePicker();
  const pages = useApp((s) => s.pages);
  if (!open) return null;
  const templates = onRow ? pages.filter((p) => p.isTemplate && p.trashedAt === null && p.parentId === parentId) : pageTemplates(pages);
  const add = () => {
    close();
    void createTemplate();
  };
  return (
    <Modal title={onRow ? tl("Nouvelle fiche depuis un modèle") : tl("Nouvelle page depuis un modèle")} onClose={close}>
      {templates.length === 0 ? (
        <div className="tpl-empty">
          <div className="tpl-art" aria-hidden="true">
            <i />
            <i />
            <i>
              <Icon name="template" size={26} />
            </i>
          </div>
          <h3>{tl("Aucun modèle pour l'instant")}</h3>
          <p>{tl("Prépare une page une fois, réutilise-la autant que tu veux.")}</p>
          {!onRow && (
            <button className="btn primary" onClick={add}>
              <Icon name="plus" size={15} /> {tl("Créer un modèle")}
            </button>
          )}
          <p className="small">{onRow ? tl("Clic droit sur une fiche → « Garder comme modèle de fiche ».") : tl("Ou depuis une page existante : menu de la page → « Utiliser comme modèle ».")}</p>
        </div>
      ) : (
        <>
          <div className="tpl-grid">
            {templates.map((t) => (
              <TemplateCard key={t.id} page={t} />
            ))}
            {!onRow && (
              <button className="tpl-new" onClick={add}>
                <Icon name="plus" size={20} />
                {tl("Nouveau modèle")}
              </button>
            )}
          </div>
          <p className="muted small tpl-vars">
            {tl("Dans tes modèles,")} <code>{"{{date}}"}</code>, <code>{"{{jour}}"}</code>, <code>{"{{heure}}"}</code> {tl("et")} <code>{"{{semaine}}"}</code> {tl("sont remplacés à la création.")}
          </p>
        </>
      )}
    </Modal>
  );
}

function TemplateCard({ page }: { page: PageMeta }) {
  const [lines, setLines] = useState<ReturnType<typeof previewLines>>([]);
  const isDoc = page.kind === "document";
  useEffect(() => {
    if (!isDoc) return;
    let alive = true;
    // Le modèle est peut-être ouvert derrière : ses dernières frappes d'abord.
    flush(page.id)
      .then(() => api.pageGetContent(page.id))
      .then((c) => alive && setLines(previewLines(c.data, Infinity).slice(0, 5)))
      .catch(() => alive && setLines([]));
    return () => {
      alive = false;
    };
  }, [page.id, page.updatedAt, isDoc]);
  const title = displayTitle(page);
  const remove = async () => {
    const { upsertPage, toast, fail } = useApp.getState();
    try {
      upsertPage(await api.pageSetTemplate(page.id, false));
      toast(tl("Page retirée des modèles"));
    } catch (e) {
      fail(e);
    }
  };
  return (
    <div className="tpl-card">
      <button
        className="tpl-use"
        onClick={() => {
          close();
          const { onRow, parentId } = usePicker.getState();
          if (onRow) onRow(page);
          else void createFromTemplate(page, parentId);
        }}
      >
        <span className="tpl-sheet" aria-hidden="true">
          {isDoc && lines.length > 0 ? (
            <span className="tpl-paper">
              {lines.map((l, i) => (
                <span key={i} className={`tpl-line ${l.kind}`}>
                  {l.kind === "todo" ? "☐ " : l.kind === "done" ? "☑ " : ""}
                  {l.text}
                </span>
              ))}
            </span>
          ) : (
            <span className="tpl-paper kind">
              <Icon name={kindIcon(page.kind)} size={26} />
            </span>
          )}
        </span>
        <span className="tpl-name">
          <span className="tpl-icon" aria-hidden="true"><PageIcon icon={page.icon} fallback={kindIcon(page.kind)} size={16} /></span>
          <span>{title}</span>
        </span>
      </button>
      <div className="tpl-tools">
        <button
          className="icon-btn small"
          title={tl("Modifier le modèle")}
          aria-label={tl("Modifier le modèle")}
          onClick={() => {
            close();
            useApp.getState().openPage(page.id);
          }}
        >
          <Icon name="pen" size={13} />
        </button>
        <button className="icon-btn small" title={tl("Retirer des modèles")} aria-label={tl("Retirer des modèles")} onClick={() => void remove()}>
          <Icon name="close" size={13} />
        </button>
      </div>
    </div>
  );
}
