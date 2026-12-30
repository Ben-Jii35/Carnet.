import { t } from "../../i18n";
import { Icon } from "../common/Icon";
import { Modal } from "../common/Modal";
import { coverFile, coverPreview, COVERS } from "./covers";

/** Choix d'une couverture : celles de Carnet, ou une image de l'ordinateur (`null`). */
export function CoverPicker({ onPick, onClose }: { onPick: (file: File | null) => void; onClose: () => void }) {
  return (
    <Modal title={t("Couverture")} className="covers" onClose={onClose}>
      <div className="cover-grid">
        {COVERS.map((c) => (
          <button key={c.id} className="cover-choice" onClick={() => onPick(coverFile(c))}>
            <img src={coverPreview(c)} alt="" />
            {c.label}
          </button>
        ))}
      </div>
      <div className="row end">
        <button className="btn ghost" onClick={onClose}>
          {t("Annuler")}
        </button>
        <button className="btn" onClick={() => onPick(null)}>
          <Icon name="image" size={14} /> {t("Choisir une image…")}
        </button>
      </div>
    </Modal>
  );
}
