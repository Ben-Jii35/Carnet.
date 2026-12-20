import { create } from "zustand";
import { useApp } from "../../stores/app";
import { BUILTIN_TEMPLATES, createFromTemplate } from "../../stores/templates";
import { displayTitle } from "../../stores/tree";
import { Icon, kindIcon } from "./Icon";
import { Modal } from "./Modal";
import { t as tl } from "../../i18n";

const usePicker = create<{ open: boolean }>(() => ({ open: false }));

export const openTemplatePicker = () => usePicker.setState({ open: true });

/** Choix d'un modèle : ceux fournis, puis les tiens. */
export function TemplatePickerHost() {
  const open = usePicker((s) => s.open);
  const pages = useApp((s) => s.pages);
  if (!open) return null;
  const close = () => usePicker.setState({ open: false });
  const mine = pages.filter((p) => p.isTemplate && p.trashedAt === null);
  return (
    <Modal title={tl("Nouvelle page depuis un modèle")} onClose={close}>
      <div className="tpl-grid">
        {BUILTIN_TEMPLATES.map((t) => (
          <button
            key={t.key}
            className="tpl-card"
            onClick={() => {
              close();
              void createFromTemplate(t);
            }}
          >
            <span className="tpl-icon">{t.icon}</span>
            {t.title}
          </button>
        ))}
      </div>
      <h4 className="tpl-head">{tl("Mes modèles")}</h4>
      {mine.length === 0 ? (
        <p className="muted small">{tl("Menu d'une page → « Utiliser comme modèle » pour en ajouter ici.")}</p>
      ) : (
        <div className="tpl-grid">
          {mine.map((t) => (
            <button
              key={t.id}
              className="tpl-card"
              onClick={() => {
                close();
                void createFromTemplate(t);
              }}
            >
              <span className="tpl-icon">{t.icon ?? <Icon name={kindIcon(t.kind)} size={18} />}</span>
              {displayTitle(t)}
            </button>
          ))}
        </div>
      )}
      <p className="muted small tpl-vars">
        {tl("Dans tes modèles,")} <code>{tl("{{date}}")}</code>, <code>{tl("{{jour}}")}</code>, <code>{tl("{{heure}}")}</code> et <code>{tl("{{semaine}}")}</code> {tl("sont remplacés à la création.")}
      </p>
    </Modal>
  );
}
