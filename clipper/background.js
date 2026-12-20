/* global chrome, importScripts */
// Menu contextuel : « Enregistrer dans Carnet » (page, sélection ou lien).
if (typeof importScripts === "function") importScripts("clip.js");

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({ id: "carnet-page", title: "Enregistrer la page dans Carnet", contexts: ["page"] });
  chrome.contextMenus.create({ id: "carnet-selection", title: "Enregistrer la sélection dans Carnet", contexts: ["selection"] });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (!tab || tab.id === undefined) return;
  const badge = (text, color) => {
    chrome.action.setBadgeBackgroundColor({ color, tabId: tab.id });
    chrome.action.setBadgeText({ text, tabId: tab.id });
    setTimeout(() => chrome.action.setBadgeText({ text: "", tabId: tab.id }), 3000);
  };
  try {
    await globalThis.carnetClip.clipTab(tab.id, info.menuItemId === "carnet-selection");
    badge("✓", "#3f8f5f");
  } catch (e) {
    badge("!", "#c94335");
    console.warn(e);
  }
});
