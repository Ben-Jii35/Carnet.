/** Thème et couleur de Carnet, transmis à la petite fenêtre dans son adresse puis à chaque ouverture. */
export const lookQuery = (): string => {
  const { theme, accent } = document.documentElement.dataset;
  return new URLSearchParams({ theme: theme === "dark" ? "dark" : "light", accent: accent ?? "orange" }).toString();
};

export function applyLook(query: string) {
  const q = new URLSearchParams(query);
  document.documentElement.dataset.theme = q.get("theme") === "dark" ? "dark" : "light";
  document.documentElement.dataset.accent = q.get("accent") ?? "orange";
}
