/* global chrome */
const input = document.getElementById("token");
const msg = document.getElementById("message");
chrome.storage.local.get("token").then(({ token }) => (input.value = token || ""));
document.getElementById("save").addEventListener("click", async () => {
  const token = input.value.trim();
  await chrome.storage.local.set({ token });
  msg.textContent = token ? "Jeton enregistré." : "Jeton effacé.";
});
