import { jobKey, isShown, useAi } from "../../stores/ai";
import { useApp } from "../../stores/app";
import { displayTitle } from "../../stores/tree";
import { Icon } from "../common/Icon";
import { t } from "../../i18n";

/** Demandes à l'IA qui ne sont pas à l'écran : en cours (avec « Arrêter ») ou terminées et pas encore vues. */
export function AiActivity() {
  const jobs = useAi((s) => s.jobs);
  const open = useAi((s) => s.open);
  const view = useApp((s) => s.view);
  const pages = useApp((s) => s.pages);
  const { show, stop, dismiss } = useAi.getState();
  const hidden = Object.values(jobs).filter((j) => !isShown(j, open, view));

  return (
    <div className="ai-activity" role="status">
      {hidden.map((j) => {
        const key = jobKey(j.pageId, j.tab);
        const running = j.status === "running";
        const title = displayTitle(pages.find((p) => p.id === j.pageId) ?? { title: "" });
        return (
          <div key={key} className={`ai-job ${j.status}`}>
            <button className="ai-job-open" title={t("Ouvrir la page et la réponse")} onClick={() => show(key)}>
              {running ? <span className="ai-spinner" aria-hidden="true" /> : <Icon name={j.status === "done" ? "check" : "info"} size={15} />}
              <span className="ai-job-text">
                {running ? t("L'IA travaille sur « {0} »", title) : j.status === "done" ? t("Réponse prête : « {0} »", title) : t("L'IA n'a pas pu répondre : « {0} »", title)}
              </span>
            </button>
            {running ? (
              <button className="btn small" onClick={() => stop(key)}>
                {t("Arrêter")}
              </button>
            ) : (
              <button className="icon-btn" title={t("Masquer")} aria-label={t("Masquer")} onClick={() => dismiss(key)}>
                <Icon name="close" size={14} />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
