import { useEffect, useRef, useState, type ReactNode } from "react";
import { sideShown, useApp } from "../../stores/app";
import type { Pane } from "../../stores/tabs";
import { t } from "../../i18n";
import { Divider } from "../code/Divider";
import { ErrorBoundary } from "../common/ErrorBoundary";
import { PageView } from "../editor/PageView";
import { Tabs } from "./Tabs";

const WIDTH = "carnet.sideWidth";
const MIN = 320;
/** Largeur laissée à la page de gauche. */
const MIN_MAIN = 380;

/** L'écran habituel et, si on l'a demandée, une seconde page à droite. */
export function Panes({ children, onPointerDown }: { children: ReactNode; onPointerDown: () => void }) {
  const open = useApp(sideShown);
  const side = useApp((s) => s.side);
  const pane = useApp((s) => s.pane);
  const tabbed = useApp((s) => s.tabs.length > 1 && !s.focusMode);
  const { focusPane, closeSide } = useApp.getState();
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(0);
  const [wanted, setWanted] = useState(() => Number(localStorage.getItem(WIDTH)) || 0);
  useEffect(() => {
    const el = box.current!;
    const ro = new ResizeObserver(() => setRoom(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const max = Math.max(MIN, room - MIN_MAIN);
  const width = open ? Math.min(max, Math.max(MIN, wanted || room / 2)) : 0;
  /** Trop étroit pour un sommaire à côté du texte. */
  const tight = (w: number) => (open && w < 900 ? " tight" : "");
  // Le volet où l'on clique ou tape reçoit les raccourcis et les pages qu'on ouvre.
  const listen = (p: Pane) => ({ onPointerDownCapture: () => focusPane(p), onFocusCapture: () => focusPane(p) });

  return (
    <div ref={box} className={`panes${open ? " split" : ""}${tabbed ? " tabbed" : ""}`} style={{ ["--side" as string]: `${width}px` }}>
      <div className={`pane${open && pane === "main" ? " active" : ""}${tight(room - width)}`} data-pane="main" {...(open && listen("main"))}>
        {tabbed && <Tabs />}
        <main className="main" onPointerDown={onPointerDown}>
          {children}
        </main>
      </div>
      {open && side && (
        <>
          <Divider
            label={t("Largeur de la page de droite")}
            value={width}
            min={MIN}
            max={max}
            reverse
            unit={(e, s) => s.value - (e.clientX - s.x)}
            onDrag={(w) => {
              setWanted(w);
              localStorage.setItem(WIDTH, String(w));
            }}
            onReset={() => {
              setWanted(0);
              localStorage.removeItem(WIDTH);
            }}
          />
          <section className={`pane side${pane === "side" ? " active" : ""}${tight(width)}`} data-pane="side" aria-label={t("Page de droite")} {...listen("side")}>
            <div className="main">
              <ErrorBoundary key={side.id} onHome={closeSide}>
                <PageView id={side.id} pane="side" />
              </ErrorBoundary>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
