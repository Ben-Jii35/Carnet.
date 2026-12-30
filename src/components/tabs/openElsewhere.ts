import { onScreen, useApp } from "../../stores/app";
import { t } from "../../i18n";
import type { MenuItem } from "../common/ContextMenu";

/** Entrées de menu d'une page : l'ouvrir sans quitter celle qui est affichée. */
export function openElsewhere(pageId: string): MenuItem[] {
  const { openTab, openSide, narrow, focusMode } = useApp.getState();
  return [
    { icon: "plus", label: t("Ouvrir dans un nouvel onglet"), onClick: () => openTab({ kind: "page", id: pageId }) },
    ...(narrow || focusMode || onScreen(pageId) ? [] : [{ icon: "columns" as const, label: t("Ouvrir à côté"), onClick: () => openSide(pageId) }]),
  ];
}
