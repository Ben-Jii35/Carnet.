import { useEffect, useRef, useState } from "react";
import { liveTabs, onScreen, useApp, type View } from "../../stores/app";
import { useCategories } from "../../stores/categories";
import { moduleDef } from "../../stores/prefs";
import { withShortcut } from "../../stores/shortcutKeys";
import { moveTab, type Tab } from "../../stores/tabs";
import { displayTitle } from "../../stores/tree";
import { t } from "../../i18n";
import { ContextMenu, type MenuItem } from "../common/ContextMenu";
import { Icon, kindIcon, type IconName } from "../common/Icon";
import { PageIcon } from "../common/PageIcon";

const DRAG = "application/x-carnet-tab";

/** Barre d'onglets, dans la bande du haut. Absente tant qu'il n'y en a qu'un. */
export function Tabs() {
  const tabs = useApp((s) => s.tabs);
  const tab = useApp((s) => s.tab);
  const view = useApp((s) => s.view);
  const pages = useApp((s) => s.pages);
  const { selectTab, closeTab, setTabs, openSide } = useApp.getState();
  const categories = useCategories((s) => s.categories);
  const [menu, setMenu] = useState<{ x: number; y: number; tab: Tab } | null>(null);
  const [drop, setDrop] = useState<number | null>(null);
  const strip = useRef<HTMLDivElement>(null);
  // Entre accolades : `scrollIntoView` rend une promesse dans les navigateurs récents, que React prendrait pour un nettoyage.
  useEffect(() => {
    strip.current?.querySelector(".tab.on")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [tab, tabs.length]);

  // Une page jetée emporte son onglet, sauf celui qui est montré : lui revient à la page parente.
  useEffect(() => {
    const dead = tabs.filter((x) => x.id !== tab && x.view.kind === "page" && !pages.some((p) => p.id === (x.view as { id: string }).id && p.trashedAt === null));
    if (dead.length && pages.length) setTabs(tabs.filter((x) => !dead.includes(x)));
  }, [pages, tabs, tab, setTabs]);
  if (tabs.length < 2) return null;

  const describe = (v: View): { label: string; icon: IconName; own?: string | null } => {
    if (v.kind === "page") {
      const p = pages.find((x) => x.id === v.id);
      return { label: displayTitle(p), icon: kindIcon(p?.kind ?? "document"), own: p?.icon };
    }
    if (v.kind === "category") return { label: categories.find((c) => c.id === v.id)?.name ?? t("Catégorie"), icon: "tag" };
    if (v.kind === "settings") return { label: t("Paramètres"), icon: "settings" };
    const m = moduleDef(v.kind);
    return { label: m.label, icon: m.icon };
  };
  const items = (x: Tab): MenuItem[] => {
    const v = x.view;
    return [
      ...(v.kind === "page" && !onScreen(v.id)
        ? [
            {
              icon: "columns" as const,
              label: t("Mettre à côté"),
              onClick: () => {
                closeTab(x.id);
                openSide(v.id);
              },
            },
          ]
        : []),
      { icon: "close", label: t("Fermer l'onglet"), onClick: () => closeTab(x.id) },
      {
        icon: "close",
        label: t("Fermer les autres onglets"),
        onClick: () => {
          selectTab(x.id);
          setTabs(useApp.getState().tabs.filter((o) => o.id === x.id));
        },
      },
    ];
  };

  return (
    <div className="tabs" ref={strip} role="group" aria-label={t("Onglets")} data-tauri-drag-region>
      {liveTabs({ tabs, tab, view }).map((x) => {
        const d = describe(x.view);
        return (
          <div
            key={x.id}
            className={`tab${x.id === tab ? " on" : ""}${drop === x.id ? " drop" : ""}`}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData(DRAG, String(x.id));
              e.dataTransfer.effectAllowed = "move";
            }}
            onDragOver={(e) => {
              if (!e.dataTransfer.types.includes(DRAG)) return;
              e.preventDefault();
              setDrop(x.id);
            }}
            onDragLeave={() => setDrop(null)}
            onDrop={(e) => {
              setDrop(null);
              const id = Number(e.dataTransfer.getData(DRAG));
              if (!id) return;
              // Glissé vers la droite, il passe après l'onglet visé.
              const after = tabs.findIndex((o) => o.id === id) < tabs.findIndex((o) => o.id === x.id);
              setTabs(moveTab(tabs, id, after ? (tabs[tabs.findIndex((o) => o.id === x.id) + 1]?.id ?? null) : x.id));
            }}
            onMouseDown={(e) => e.button === 1 && e.preventDefault()}
            onAuxClick={(e) => e.button === 1 && closeTab(x.id)}
            onContextMenu={(e) => {
              e.preventDefault();
              setMenu({ x: e.clientX, y: e.clientY, tab: x });
            }}
          >
            <button className="tab-name" aria-current={x.id === tab ? "page" : undefined} title={d.label} onClick={() => selectTab(x.id)}>
              {x.view.kind === "page" ? <PageIcon icon={d.own ?? null} fallback={d.icon} size={14} /> : <Icon name={d.icon} size={14} />}
              <span>{d.label}</span>
            </button>
            <button className="tab-close" title={withShortcut(t("Fermer l'onglet"), "closeTab")} aria-label={t("Fermer « {0} »", d.label)} onClick={() => closeTab(x.id)}>
              <Icon name="close" size={12} />
            </button>
          </div>
        );
      })}
      <button className="tab-new" title={withShortcut(t("Nouvel onglet"), "newTab")} aria-label={t("Nouvel onglet")} onClick={() => useApp.getState().openTab({ kind: "home" })}>
        <Icon name="plus" size={14} />
      </button>
      {menu && <ContextMenu x={menu.x} y={menu.y} items={items(menu.tab)} onClose={() => setMenu(null)} />}
    </div>
  );
}
