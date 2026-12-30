// Partagé par le popup et le menu contextuel : extraire la page et l'envoyer à Carnet.
/* global chrome */
const CARNET = "http://127.0.0.1:47321";

/** Exécuté dans la page : article simplifié (Readability) ou sélection, en HTML. */
function extractInPage(selectionOnly) {
  const meta = (n) => document.querySelector(`meta[property="${n}"], meta[name="${n}"]`)?.getAttribute("content") ?? null;
  if (selectionOnly) {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) return null;
    const box = document.createElement("div");
    for (let i = 0; i < sel.rangeCount; i++) box.appendChild(sel.getRangeAt(i).cloneContents());
    return { url: location.href, title: document.title, html: box.innerHTML, siteName: meta("og:site_name"), selection: true };
  }
  // Readability modifie le document : on travaille sur une copie.
  const copy = document.cloneNode(true);
  // eslint-disable-next-line no-undef
  const art = new Readability(copy, { keepClasses: false }).parse();
  if (!art || !art.content) return { url: location.href, title: document.title, html: document.body.innerHTML, siteName: meta("og:site_name"), selection: false };
  return { url: location.href, title: art.title || document.title, html: art.content, byline: art.byline, siteName: art.siteName || meta("og:site_name"), selection: false };
}

async function token() {
  const { token } = await chrome.storage.local.get("token");
  return token || "";
}

/**
 * L'accès à Carnet peut manquer : Firefox laisse le retirer, et d'anciennes versions ne le donnent pas à l'installation.
 * `ask` : le demander, seulement pendant un clic.
 */
// Sans le port : Firefox ne le comprend pas dans une autorisation.
const ACCESS = { origins: ["http://127.0.0.1/*"] };
const allowed = () => chrome.permissions.contains(ACCESS).catch(() => true);
const ask = () => chrome.permissions.request(ACCESS).catch(() => false);

async function ping() {
  try {
    const r = await fetch(`${CARNET}/ping`, { cache: "no-store" });
    return r.ok;
  } catch {
    return false;
  }
}

/** Extrait l'onglet `tabId` (sélection ou article) et l'envoie à Carnet. */
async function clipTab(tabId, selectionOnly) {
  const t = await token();
  if (!t) throw new Error("Colle d'abord le jeton de Carnet dans les options de l'extension.");
  await chrome.scripting.executeScript({ target: { tabId }, files: ["vendor/Readability.js"] });
  const [{ result }] = await chrome.scripting.executeScript({ target: { tabId }, func: extractInPage, args: [selectionOnly] });
  if (!result || !result.html || !result.html.trim()) throw new Error(selectionOnly ? "Sélectionne d'abord du texte dans la page." : "Rien à enregistrer sur cette page.");
  let r;
  try {
    r = await fetch(`${CARNET}/clip`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${t}` }, body: JSON.stringify(result) });
  } catch {
    throw new Error("Carnet ne répond pas : ouvre l'application et active « Recevoir les pages de l'extension » (Paramètres → Web clipper).");
  }
  if (r.status === 401) throw new Error("Jeton refusé : copie à nouveau le jeton depuis Carnet (Paramètres → Web clipper).");
  if (!r.ok) throw new Error(`Carnet a refusé la page (${r.status}).`);
  return result;
}

if (typeof globalThis !== "undefined") Object.assign(globalThis, { carnetClip: { allowed, ask, clipTab, ping, token } });
