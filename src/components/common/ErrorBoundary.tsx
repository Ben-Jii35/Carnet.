import { Component, type ReactNode } from "react";
import { t } from "../../i18n";

interface Props {
  children: ReactNode;
  onHome: () => void;
}
interface State {
  error: Error | null;
}

/**
 * Filet de sécurité : une erreur dans une vue (page, calendrier…) n'efface plus toute
 * l'application. La barre latérale reste utilisable et on peut réessayer.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error(t("Carnet : erreur d'affichage"), error);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="crash">
        <h2>{t("Cette vue n'a pas pu s'afficher")}</h2>
        <p className="muted">{t("Tes notes ne sont pas touchées : tout est déjà enregistré dans le coffre.")}</p>
        <pre className="crash-detail">{error.message}</pre>
        <div className="row">
          <button className="btn primary" onClick={() => this.setState({ error: null })}>
            {t("Réessayer")}
          </button>
          <button
            className="btn"
            onClick={() => {
              this.setState({ error: null });
              this.props.onHome();
            }}
          >
            {t("Retour à l'accueil")}
          </button>
        </div>
      </div>
    );
  }
}
