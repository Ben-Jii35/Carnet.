import katex from "katex";
import type { ReactNode } from "react";
import { t } from "../../../i18n";
import { Icon } from "../../common/Icon";
import { longDate, shortTime, type SlashId } from "./slashItems";

/** Lignes grises : le reste de la page autour du bloc. */
const Lines = ({ widths }: { widths: number[] }) => widths.map((w, i) => <div key={i} className="ghost-line" style={{ width: `${w}%` }} />);

const Formula = ({ latex, block = false }: { latex: string; block?: boolean }) => (
  <span dangerouslySetInnerHTML={{ __html: katex.renderToString(latex, { displayMode: block, throwOnError: false }) }} />
);

const PageLink = ({ label }: { label: string }) => (
  <span className="page-link">
    <button type="button">
      <Icon name="page" size={13} />
      {label}
    </button>
  </span>
);

const Task = ({ done = false, children }: { done?: boolean; children: ReactNode }) => (
  <li data-checked={done}>
    <label>
      <input type="checkbox" checked={done} readOnly />
    </label>
    <div>{children}</div>
  </li>
);

const PREVIEWS: Record<SlashId, () => ReactNode> = {
  text: () => <p>{t("Rendez-vous à la gare, puis marche jusqu'au lac.")}</p>,
  h1: () => <><h1>{t("Week-end au lac")}</h1><Lines widths={[100, 92, 60]} /></>,
  h2: () => <><h2>{t("Week-end au lac")}</h2><Lines widths={[100, 92, 60]} /></>,
  h3: () => <><h3>{t("Week-end au lac")}</h3><Lines widths={[100, 92, 60]} /></>,
  bullets: () => (
    <ul>
      <li>{t("Prendre la tente")}</li>
      <li>{t("Réserver le train")}</li>
      <li>{t("Regarder la météo")}</li>
    </ul>
  ),
  numbers: () => (
    <ol>
      <li>{t("Regarder la météo")}</li>
      <li>{t("Réserver le train")}</li>
      <li>{t("Prendre la tente")}</li>
    </ol>
  ),
  tasks: () => (
    <ul data-type="taskList">
      <Task done>{t("Regarder la météo")}</Task>
      <Task>{t("Réserver le train")}</Task>
      <Task>{t("Prendre la tente")}</Task>
    </ul>
  ),
  toggle: () => (
    <>
      <div data-type="details" className="is-open">
        <button type="button" />
        <div>
          <summary>{t("Matériel")}</summary>
          <div data-type="detailsContent">
            <p>{t("Prendre la tente")}</p>
          </div>
        </div>
      </div>
      <div data-type="details">
        <button type="button" />
        <div>
          <summary>{t("Budget")}</summary>
        </div>
      </div>
    </>
  ),
  callout: () => (
    <div className="callout callout-note">
      <span className="callout-label">{t("Note")}</span>
      <div className="callout-body">{t("Pense à prendre de l'eau.")}</div>
    </div>
  ),
  quote: () => <blockquote>{t("Le voyage compte plus que la destination.")}</blockquote>,
  code: () => (
    <pre>
      <code>
        <span className="hljs-keyword">const</span> km = <span className="hljs-number">12</span>;{"\n"}
        <span className="hljs-keyword">if</span> (km &gt; <span className="hljs-number">10</span>) {"{"}
        {"\n  "}pause(<span className="hljs-string">"lac"</span>);{"\n}"}
      </code>
    </pre>
  ),
  table: () => (
    <table>
      <tbody>
        <tr><th>{t("Étape")}</th><th>{t("Durée")}</th></tr>
        <tr><td>{t("Gare")}</td><td>10 min</td></tr>
        <tr><td>{t("Lac")}</td><td>2 h</td></tr>
      </tbody>
    </table>
  ),
  database: () => (
    <div className="sp-board">
      <div><span className="tag tag-gray">{t("À faire")}</span><p>{t("Matériel")}</p><p>{t("Budget")}</p></div>
      <div><span className="tag tag-green">{t("Terminé")}</span><p>{t("Trajet")}</p></div>
    </div>
  ),
  drawing: () => (
    <svg className="sp-canvas" viewBox="0 0 248 96" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
      <path d="M14 30c18-3 42-2 58 0 2 12 2 26 0 38-18 2-40 2-58 0-2-12-2-26 0-38ZM76 49c18-2 34-2 52 0m-9-7 9 7-9 7M134 49c0-16 12-27 32-27s32 11 32 27-12 27-32 27-32-11-32-27Z" />
    </svg>
  ),
  mindmap: () => (
    <svg className="sp-canvas" viewBox="0 0 248 96" fill="none" stroke="currentColor" strokeWidth="1.6">
      <rect x="86" y="35" width="76" height="26" rx="13" />
      <path d="M162 48c18 0 14-28 34-28M162 48c18 0 14 28 34 28M86 48c-18 0-14-28-34-28M86 48c-18 0-14 28-34 28" />
      <path strokeWidth="5" strokeLinecap="round" opacity=".45" d="M202 20h30M202 76h22M18 20h28M24 76h22M104 48h40" />
    </svg>
  ),
  cols2: () => (
    <div className="sp-columns">
      <div><h3>{t("Trajet")}</h3><Lines widths={[100, 85, 60]} /></div>
      <div><h3>{t("Matériel")}</h3><Lines widths={[90, 100, 45]} /></div>
    </div>
  ),
  cols3: () => (
    <div className="sp-columns">
      <div><h3>{t("Trajet")}</h3><Lines widths={[100, 85, 60]} /></div>
      <div><h3>{t("Budget")}</h3><Lines widths={[80, 100, 70]} /></div>
      <div><h3>{t("Lac")}</h3><Lines widths={[90, 100, 45]} /></div>
    </div>
  ),
  toc: () => (
    <div className="toc">
      <div className="toc-label">{t("Table des matières")}</div>
      <span className="toc-item">{t("Week-end au lac")}</span>
      <span className="toc-item" style={{ paddingLeft: 22 }}>{t("Trajet")}</span>
      <span className="toc-item" style={{ paddingLeft: 22 }}>{t("Matériel")}</span>
    </div>
  ),
  divider: () => <><Lines widths={[100, 70]} /><hr /><Lines widths={[100, 45]} /></>,
  pageLink: () => <p>{t("Voir aussi")} <PageLink label={t("Week-end au lac")} /></p>,
  subpage: () => <><Lines widths={[100, 70]} /><p><PageLink label={t("Matériel")} /></p></>,
  date: () => <p>{t("Écrit le")} <span className="inserted">{longDate(new Date())}</span></p>,
  time: () => <p>{t("Départ à")} <span className="inserted">{shortTime(new Date())}</span></p>,
  image: () => (
    <svg className="sp-image" viewBox="0 0 248 118" preserveAspectRatio="xMidYMid slice">
      <path fill="#cfe3ee" d="M0 0h248v118H0z" />
      <circle cx="190" cy="30" r="12" fill="#f6c667" />
      <path fill="#8fa9a0" d="m0 82 58-48 44 36 38-30 108 52v26H0z" />
      <path fill="#5f8fa8" d="M0 86h248v32H0z" />
      <path stroke="#9cc0d2" strokeWidth="2" strokeLinecap="round" d="M30 97h46M112 104h60M180 95h36" />
    </svg>
  ),
  file: () => (
    <div className="file-block">
      <Icon name="file" size={18} />
      <span className="file-name">{t("billets.pdf")}</span>
      <span className="btn small">{t("Ouvrir")}</span>
    </div>
  ),
  math: () => <div data-type="block-math"><Formula block latex="\int_0^1 x^2\,dx = \frac{1}{3}" /></div>,
  inlineMath: () => <p>{t("L'aire vaut")} <Formula latex="\pi r^2" />.</p>,
  embed: () => <div className="sp-embed"><span className="sp-play" /></div>,
};

/** Aperçu décoratif du bloc choisi dans le menu « / » (ignoré par le clavier et les lecteurs d'écran). */
export function SlashPreview({ id }: { id: SlashId }) {
  return (
    <div className="slash-preview editor" data-preview={id} aria-hidden="true" inert>
      {PREVIEWS[id]()}
    </div>
  );
}
