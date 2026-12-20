/** Ouvre une adresse dans le navigateur du système (ou un nouvel onglet hors de Tauri). */
export async function openExternal(href: string) {
  try {
    const { openUrl } = await import("@tauri-apps/plugin-opener");
    await openUrl(href);
  } catch {
    window.open(href, "_blank", "noopener");
  }
}
