/* global chrome */
const $ = (id) => document.getElementById(id);
const say = (text, tone = "") => {
  $("message").textContent = text;
  $("message").className = tone;
};

async function run(selectionOnly) {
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
  const ok = await globalThis.carnetClip.ping();
  $("status").textContent = ok ? "connecté" : "hors ligne";
  if (!ok) say("Ouvre Carnet et active la réception (Paramètres → Web clipper).", "muted");
  else if (!(await globalThis.carnetClip.token())) say("Colle le jeton de Carnet dans les options.", "muted");
})();
