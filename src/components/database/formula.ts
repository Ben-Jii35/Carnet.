import { t as tl } from "../../i18n";
/**
 * Petit langage de formules, proche de Notion :
 *   prop("Prix") * prop("Quantité")
 *   if(prop("Fait"), "✓", "à faire")
 *   concat(upper(prop("Nom")), " — ", format(round(prop("Score"), 1)))
 *   dateBetween(prop("Fin"), prop("Début"), "days")
 * Opérateurs : + - * / %  == != < > <= >=  && ||  !  (et parenthèses).
 */

export type FValue = number | string | boolean | null;

type Tok =
  | { t: "num"; v: number }
  | { t: "str"; v: string }
  | { t: "id"; v: string }
  | { t: "op"; v: string }
  | { t: "(" | ")" | "," };

type Ast =
  | { k: "lit"; v: FValue }
  | { k: "call"; name: string; args: Ast[] }
  | { k: "un"; op: string; a: Ast }
  | { k: "bin"; op: string; a: Ast; b: Ast };

export class FormulaError extends Error {}

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) {
      i++;
    } else if (/[0-9.]/.test(c)) {
      const m = src.slice(i).match(/^\d*\.?\d+(e[+-]?\d+)?/i);
      if (!m) throw new FormulaError(tl("Nombre invalide à la position {0}", i + 1));
      out.push({ t: "num", v: Number(m[0]) });
      i += m[0].length;
    } else if (c === '"' || c === "'") {
      let j = i + 1;
      let s = "";
      while (j < src.length && src[j] !== c) {
        if (src[j] === "\\" && j + 1 < src.length) j++;
        s += src[j++];
      }
      if (j >= src.length) throw new FormulaError(tl("Guillemet non fermé"));
      out.push({ t: "str", v: s });
      i = j + 1;
    } else if (/[A-Za-z_À-ÿ]/.test(c)) {
      const m = src.slice(i).match(/^[A-Za-z_À-ÿ][A-Za-z0-9_À-ÿ]*/)!;
      out.push({ t: "id", v: m[0] });
      i += m[0].length;
    } else if (c === "(" || c === ")" || c === ",") {
      out.push({ t: c });
      i++;
    } else {
      const two = src.slice(i, i + 2);
      if (["==", "!=", "<=", ">=", "&&", "||"].includes(two)) {
        out.push({ t: "op", v: two });
        i += 2;
      } else if ("+-*/%<>!".includes(c)) {
        out.push({ t: "op", v: c });
        i++;
      } else throw new FormulaError(tl("Caractère inattendu « {0} »", c));
    }
  }
  return out;
}

const PREC: Record<string, number> = { "||": 1, "&&": 2, "==": 3, "!=": 3, "<": 4, ">": 4, "<=": 4, ">=": 4, "+": 5, "-": 5, "*": 6, "/": 6, "%": 6 };

export function parseFormula(src: string): Ast {
  const toks = tokenize(src);
  let p = 0;
  const peek = () => toks[p];
  const expect = (t: string) => {
    const k = toks[p++];
    if (!k || k.t !== t) throw new FormulaError(tl("« {0} » attendu", t));
  };
  const primary = (): Ast => {
    const k = toks[p++];
    if (!k) throw new FormulaError(tl("Formule incomplète"));
    if (k.t === "num") return { k: "lit", v: k.v };
    if (k.t === "str") return { k: "lit", v: k.v };
    if (k.t === "(") {
      const e = expr(0);
      expect(")");
      return e;
    }
    if (k.t === "op" && (k.v === "-" || k.v === "!")) return { k: "un", op: k.v, a: primary() };
    if (k.t === "id") {
      if (k.v === "true" || k.v === "vrai") return { k: "lit", v: true };
      if (k.v === "false" || k.v === "faux") return { k: "lit", v: false };
      expect("(");
      const args: Ast[] = [];
      if (peek()?.t !== ")") {
        args.push(expr(0));
        while (peek()?.t === ",") {
          p++;
          args.push(expr(0));
        }
      }
      expect(")");
      return { k: "call", name: k.v, args };
    }
    throw new FormulaError(tl("Expression invalide"));
  };
  const expr = (min: number): Ast => {
    let left = primary();
    for (;;) {
      const k = peek();
      if (!k || k.t !== "op" || !(k.v in PREC) || PREC[k.v] < min) break;
      p++;
      const right = expr(PREC[k.v] + 1);
      left = { k: "bin", op: k.v, a: left, b: right };
    }
    return left;
  };
  const ast = expr(0);
  if (p < toks.length) throw new FormulaError(tl("Éléments en trop à la fin de la formule"));
  return ast;
}

const num = (v: FValue) => (typeof v === "number" ? v : typeof v === "boolean" ? Number(v) : v === null || v === "" ? 0 : Number(v));
const str = (v: FValue) => (v === null ? "" : typeof v === "number" ? String(Math.round(v * 1e10) / 1e10) : String(v));
const truthy = (v: FValue) => !(v === null || v === false || v === 0 || v === "");
const toDate = (v: FValue) => (v === null ? NaN : new Date(typeof v === "number" ? v : String(v)).getTime());

const DAY = 86_400_000;
const UNITS: Record<string, number> = { minutes: 60_000, hours: 3_600_000, heures: 3_600_000, days: DAY, jours: DAY, weeks: 7 * DAY, semaines: 7 * DAY };

export function evalFormula(ast: Ast, prop: (name: string) => FValue): FValue {
  const ev = (n: Ast): FValue => {
    switch (n.k) {
      case "lit":
        return n.v;
      case "un": {
        const a = ev(n.a);
        return n.op === "-" ? -num(a) : !truthy(a);
      }
      case "bin": {
        if (n.op === "&&") return truthy(ev(n.a)) && truthy(ev(n.b));
        if (n.op === "||") return truthy(ev(n.a)) || truthy(ev(n.b));
        const a = ev(n.a);
        const b = ev(n.b);
        switch (n.op) {
          case "+":
            return typeof a === "string" || typeof b === "string" ? str(a) + str(b) : num(a) + num(b);
          case "-": return num(a) - num(b);
          case "*": return num(a) * num(b);
          case "/": return num(b) === 0 ? null : num(a) / num(b);
          case "%": return num(b) === 0 ? null : num(a) % num(b);
          case "==": return a === b || (a !== null && b !== null && str(a) === str(b));
          case "!=": return !(a === b || (a !== null && b !== null && str(a) === str(b)));
          case "<": return typeof a === "string" && typeof b === "string" ? a < b : num(a) < num(b);
          case ">": return typeof a === "string" && typeof b === "string" ? a > b : num(a) > num(b);
          case "<=": return typeof a === "string" && typeof b === "string" ? a <= b : num(a) <= num(b);
          case ">=": return typeof a === "string" && typeof b === "string" ? a >= b : num(a) >= num(b);
        }
        throw new FormulaError(tl("Opérateur inconnu {0}", n.op));
      }
      case "call": {
        const name = n.name.toLowerCase();
        if (name === "if" || name === "si") {
          if (n.args.length < 2) throw new FormulaError("if(condition, alors, sinon)");
          return truthy(ev(n.args[0])) ? ev(n.args[1]) : n.args[2] ? ev(n.args[2]) : null;
        }
        const args = n.args.map(ev);
        switch (name) {
          case "prop": return prop(str(args[0]));
          case "concat": return args.map(str).join("");
          case "length": return str(args[0]).length;
          case "upper": return str(args[0]).toUpperCase();
          case "lower": return str(args[0]).toLowerCase();
          case "contains": return str(args[0]).toLowerCase().includes(str(args[1]).toLowerCase());
          case "replace": return str(args[0]).split(str(args[1])).join(str(args[2]));
          case "format": return str(args[0]);
          case "tonumber": return Number(str(args[0]).replace(",", "."));
          case "empty": return args[0] === null || args[0] === "";
          case "not": return !truthy(args[0]);
          case "round": {
            const f = 10 ** num(args[1] ?? 0);
            return Math.round(num(args[0]) * f) / f;
          }
          case "floor": return Math.floor(num(args[0]));
          case "ceil": return Math.ceil(num(args[0]));
          case "abs": return Math.abs(num(args[0]));
          case "sqrt": return Math.sqrt(num(args[0]));
          case "pow": return num(args[0]) ** num(args[1]);
          case "min": return Math.min(...args.map(num));
          case "max": return Math.max(...args.map(num));
          case "now": return new Date().toISOString();
          case "today": return new Date().toISOString().slice(0, 10);
          case "datebetween": {
            const d = toDate(args[0]) - toDate(args[1]);
            if (Number.isNaN(d)) return null;
            return Math.floor(d / (UNITS[str(args[2] ?? "days")] ?? DAY));
          }
          case "dateadd": {
            const t = toDate(args[0]);
            if (Number.isNaN(t)) return null;
            return new Date(t + num(args[1]) * (UNITS[str(args[2] ?? "days")] ?? DAY)).toISOString().slice(0, 10);
          }
          case "year": {
            const t = toDate(args[0]);
            return Number.isNaN(t) ? null : new Date(t).getFullYear();
          }
          case "month": {
            const t = toDate(args[0]);
            return Number.isNaN(t) ? null : new Date(t).getMonth() + 1;
          }
        }
        throw new FormulaError(tl("Fonction inconnue : {0}", n.name));
      }
    }
  };
  return ev(ast);
}

const cache = new Map<string, Ast | FormulaError>();

/** Évalue une formule ; renvoie `{ error }` si elle est invalide. */
export function runFormula(expression: string, prop: (name: string) => FValue): { value: FValue } | { error: string } {
  if (!expression.trim()) return { value: null };
  let ast = cache.get(expression);
  if (!ast) {
    try {
      ast = parseFormula(expression);
    } catch (e) {
      ast = e instanceof FormulaError ? e : new FormulaError(String(e));
    }
    cache.set(expression, ast);
  }
  if (ast instanceof FormulaError) return { error: ast.message };
  try {
    return { value: evalFormula(ast, prop) };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}
