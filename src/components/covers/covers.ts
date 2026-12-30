// Couvertures fournies par Carnet : des dessins SVG écrits ici, sans image à télécharger. Celle qui
// est choisie devient un fichier du coffre, comme une photo : sauvegardes et exports la gardent.
import { t } from "../../i18n";

export interface Cover {
  id: string;
  label: string;
  svg: string;
}

const W = 1600;
const H = 500;

const svg = (defs: string, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice"><defs>${defs}</defs>${body}</svg>`;
const linear = (id: string, stops: string[], x2 = 1, y2 = 1) =>
  `<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}">${stops.map((c, i) => `<stop offset="${(i / (stops.length - 1)).toFixed(2)}" stop-color="${c}"/>`).join("")}</linearGradient>`;
const glow = (id: string, color: string) => `<radialGradient id="${id}"><stop offset="0" stop-color="${color}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>`;
const fill = (id: string) => `<rect width="${W}" height="${H}" fill="url(#${id})"/>`;

/** Dégradé doux, avec deux halos décalés pour éviter l'aplat. */
const mist = (stops: string[], a: string, b: string) =>
  svg(linear("g", stops) + glow("a", a) + glow("b", b), `${fill("g")}<ellipse cx="380" cy="90" rx="620" ry="330" fill="url(#a)" opacity=".7"/><ellipse cx="1270" cy="450" rx="700" ry="340" fill="url(#b)" opacity=".7"/>`);

/** Ligne de crête : une somme de sinus, toujours la même pour une même `phase`. */
function ridge(y: number, height: number, phase: number): string {
  const points: string[] = [];
  for (let x = 0; x <= W; x += 40) {
    const h = Math.sin(x / 190 + phase) * 0.55 + Math.sin(x / 83 + phase * 2.3) * 0.25 + Math.sin(x / 410 + phase * 0.7) * 0.5;
    points.push(`${x} ${(y - h * height).toFixed(1)}`);
  }
  return `M0 ${H}L${points.join("L")}L${W} ${H}Z`;
}
const hills = (sky: string[], sun: string, layers: string[]) =>
  svg(linear("g", sky, 0, 1), `${fill("g")}<circle cx="1180" cy="170" r="62" fill="${sun}"/>${layers.map((c, i) => `<path d="${ridge(290 + i * 62, 62 - i * 9, i * 1.9 + 0.6)}" fill="${c}"/>`).join("")}`);

const waves = (back: string, colors: string[]) =>
  svg(
    "",
    `<rect width="${W}" height="${H}" fill="${back}"/>${colors
      .map((c, i) => {
        const y = 120 + i * 85;
        return `<path d="M0 ${y}C200 ${y - 90} 330 ${y + 80} 560 ${y + 10}S920 ${y - 80} 1130 ${y + 5}S1450 ${y + 75} ${W} ${y - 25}V${H}H0Z" fill="${c}"/>`;
      })
      .join("")}`,
  );

const pattern = (back: string, size: number, body: string) =>
  svg(`<pattern id="p" width="${size}" height="${size}" patternUnits="userSpaceOnUse">${body}</pattern>`, `<rect width="${W}" height="${H}" fill="${back}"/>${fill("p")}`);

export const COVERS: Cover[] = [
  { id: "aube", label: t("Aube"), svg: mist(["#f7c9a9", "#ee9a8c", "#b98bb5"], "#fff0d6", "#8f7fc0") },
  { id: "ocean", label: t("Océan"), svg: mist(["#bfe3e6", "#5fa9c4", "#2f6690"], "#eefaf6", "#1f4e79") },
  { id: "foret", label: t("Forêt"), svg: mist(["#dfe8c9", "#8fb58a", "#3f7560"], "#fbf8dc", "#25564a") },
  { id: "lavande", label: t("Lavande"), svg: mist(["#efe4f5", "#c3b1e1", "#8f86c9"], "#fff5fa", "#6d78bf") },
  { id: "sable", label: t("Sable"), svg: mist(["#f6ecdc", "#e6cfae", "#cfa67f"], "#fffaf0", "#b9835e") },
  { id: "braise", label: t("Braise"), svg: mist(["#f3b07a", "#dc6b45", "#8c3b3f"], "#ffdca3", "#5a2a3c") },
  { id: "nuit", label: t("Nuit"), svg: mist(["#2c3353", "#1d2340", "#12162a"], "#55619a", "#3b3a72") },
  { id: "ardoise", label: t("Ardoise"), svg: mist(["#d7dbe0", "#a3adb8", "#66727f"], "#f7f8f9", "#4c5865") },
  { id: "collines", label: t("Collines"), svg: hills(["#fbe6cf", "#f6cdb0"], "#fff6e6", ["#e2a78a", "#b9797a", "#7d5a72", "#4a4362"]) },
  { id: "montagnes", label: t("Montagnes"), svg: hills(["#dcebf0", "#b9d5df"], "#ffffff", ["#9cbcc8", "#6d98a8", "#467585", "#2a5261"]) },
  { id: "vagues", label: t("Vagues"), svg: waves("#f3ead9", ["#e9d3b2", "#dfae86", "#c97f5f", "#8d5a56"]) },
  { id: "maree", label: t("Marée"), svg: waves("#e4f0ee", ["#bfdedb", "#8cc0c0", "#56979f", "#2f6a78"]) },
  { id: "points", label: t("Points"), svg: pattern("#f4efe6", 40, `<circle cx="20" cy="20" r="3.5" fill="#d9a386"/>`) },
  { id: "quadrillage", label: t("Quadrillage"), svg: pattern("#eef2f4", 40, `<path d="M40 0H0V40" fill="none" stroke="#b9c9d2" stroke-width="1.5"/>`) },
  { id: "tuiles", label: t("Tuiles"), svg: pattern("#33615c", 80, `<path d="M0 40A40 40 0 0 1 80 40M-40 80A40 40 0 0 1 40 80M40 80A40 40 0 0 1 120 80M0 40A20 20 0 0 1 0 40" fill="none" stroke="#8fc0b3" stroke-width="3"/>`) },
];

export const coverFile = (c: Cover) => new File([c.svg], `couverture-${c.id}.svg`, { type: "image/svg+xml" });
export const coverPreview = (c: Cover) => `data:image/svg+xml,${encodeURIComponent(c.svg)}`;
