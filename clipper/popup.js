/* global chrome */
const $ = (id) => document.getElementById(id);
const say = (text, tone = "") => {
  $("message").textContent = text;
  $("message").className = tone;
};

/** Accès à Carnet, lu à l'ouverture : la demande doit partir dès le clic, sans rien attendre avant. */
let granted = true;

async function run(selectionOnly) {
  if (!granted && !(granted = await globalThis.carnetClip.ask())) return say("Sans cet accès, l'extension ne peut pas parler à Carnet.", "error");
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return;
  $("page").disabled = $("selection").disabled = true;
  say("Envoi…", "muted");
  try {
    const r = await globalThis.carnetClip.clipTab(tab.id, selectionOnly);
    say(r.selection ? "Sélection enregistrée dans Carnet." : "Page enregistrée dans Carnet.", "ok");
    setTimeout(() => window.close(), 1200);
  } catch (e) {
    say(e.message || String(e), "error");
  } finally {
    $("page").disabled = $("selection").disabled = false;
  }
}

$("page").addEventListener("click", () => run(false));
$("selection").addEventListener("click", () => run(true));
$("options").addEventListener("click", (e) => {
  e.preventDefault();
  chrome.runtime.openOptionsPage();
});

(async () => {
  granted = await globalThis.carnetClip.allowed();
  const ok = await globalThis.carnetClip.ping();
  $("status").textContent = ok ? "connecté" : "hors ligne";
  if (!ok && !granted) say("Clique sur « Enregistrer » pour autoriser l'accès à Carnet sur cet ordinateur.", "muted");
  else if (!ok) say("Ouvre Carnet et active la réception (Paramètres → Web clipper).", "muted");
  else if (!(await globalThis.carnetClip.token())) say("Colle le jeton de Carnet dans les options.", "muted");
})();
