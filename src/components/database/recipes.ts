// Exemples de formules proposés dans l'éditeur, écrits avec les propriétés de la base.
import type { Database, Property } from "../../api/types";
import { lang, t } from "../../i18n";
import { refTo } from "./formula";

export interface Recipe {
  label: string;
  expression: string;
}

/** Fonctions proposées sous l'éditeur : nom inséré (selon la langue) et explication au survol. */
export function formulaFunctions(): { name: string; hint: string }[] {
  const fr = lang() === "fr";
  return [
    { name: fr ? "si" : "if", hint: t("si(condition, valeur si vrai, valeur si faux)") },
    { name: fr ? "arrondi" : "round", hint: t("arrondi(nombre, décimales)") },
    { name: fr ? "somme" : "sum", hint: t("somme(a, b, c…) : additionne des propriétés de la ligne") },
    { name: fr ? "moyenne" : "average", hint: t("moyenne(a, b, c…) : moyenne de propriétés de la ligne") },
    { name: "min", hint: t("min(a, b…) : la plus petite valeur") },
    { name: "max", hint: t("max(a, b…) : la plus grande valeur") },
    { name: fr ? "aujourdhui" : "today", hint: t("aujourdhui() : la date du jour") },
    { name: fr ? "joursEntre" : "daysBetween", hint: t("joursEntre(fin, début) : nombre de jours") },
    { name: fr ? "ajouterJours" : "addDays", hint: t("ajouterJours(date, nombre)") },
    { name: "concat", hint: t("concat(a, b…) : colle des textes") },
    { name: fr ? "contient" : "contains", hint: t("contient(texte, mot) : vrai ou faux") },
    { name: fr ? "vide" : "empty", hint: t("vide(valeur) : vrai si rien n'est rempli") },
  ];
}

export function recipes(db: Database, self: Property): Recipe[] {
  const of = (type: Property["type"]) => db.properties.filter((p) => p.type === type && p.id !== self.id);
  const [a, b] = of("number");
  const [d1, d2] = of("date");
  const select = of("select").find((p) => p.options.choices?.length);
  const check = of("checkbox")[0];
  const fn = lang() === "fr" ? { si: "si", round: "arrondi", today: "aujourdhui", days: "joursEntre" } : { si: "if", round: "round", today: "today", days: "daysBetween" };
  // Dernier choix de la première sélection : « Terminé » dans une base neuve.
  const done = select && `"${select.options.choices!.at(-1)!.name.replace(/(["\\])/g, "\\$1")}"`;
  const out: Recipe[] = [];
  if (a && b) {
    out.push({ label: `${a.name} × ${b.name}`, expression: `${refTo(a.name)} * ${refTo(b.name)}` });
    out.push({ label: `${a.name} − ${b.name}`, expression: `${refTo(a.name)} - ${refTo(b.name)}` });
  }
  if (a) out.push({ label: t("{0} + 20 %", a.name), expression: `${fn.round}(${refTo(a.name)} * 1.2, 2)` });
  if (d1 && d2) out.push({ label: t("Jours entre {0} et {1}", d1.name, d2.name), expression: `${fn.days}(${refTo(d2.name)}, ${refTo(d1.name)})` });
  if (d1) {
    out.push({ label: t("Jours restants"), expression: `${fn.days}(${refTo(d1.name)}, ${fn.today}())` });
    out.push({ label: t("En retard ?"), expression: `${fn.si}(${refTo(d1.name)} < ${fn.today}()${select ? ` && ${refTo(select.name)} != ${done}` : ""}, "${t("En retard")}", "")` });
  }
  if (select) {
    out.push({ label: `✓ ${t("si")} ${select.name} = ${select.options.choices!.at(-1)!.name}`, expression: `${fn.si}(${refTo(select.name)} == ${done}, "✓", "")` });
  }
  if (check) out.push({ label: `✓ ${t("si")} ${check.name}`, expression: `${fn.si}(${refTo(check.name)}, "✓", "")` });
  return out;
}
