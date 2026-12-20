/** Affiche une image en grand par-dessus l'application. Clic ou Échap pour fermer. */
export function openLightbox(src: string, alt = "") {
  if (typeof document === "undefined" || document.querySelector(".lightbox")) return;
  const wrap = document.createElement("div");
  wrap.className = "lightbox";
  wrap.setAttribute("role", "dialog");
  wrap.setAttribute("aria-label", alt || "Image");
  const img = document.createElement("img");
  img.src = src;
  img.alt = alt;
  wrap.appendChild(img);
  const close = () => {
    wrap.remove();
    window.removeEventListener("keydown", onKey, true);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  };
  wrap.addEventListener("click", close);
  window.addEventListener("keydown", onKey, true);
  document.body.appendChild(wrap);
}
