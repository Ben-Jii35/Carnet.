import { describe, expect, it } from "vitest";
import { cellValue, columnType, detectDelimiter, parseCsv } from "./csv";

describe("CSV", () => {
  it("devine le séparateur", () => {
    expect(detectDelimiter("Nom;Prix\nA;1")).toBe(";");
    expect(detectDelimiter('"a;b",c,d\n')).toBe(",");
    expect(detectDelimiter("a\tb")).toBe("\t");
  });
  it("lit guillemets, guillemets doublés et retours à la ligne", () => {
    expect(parseCsv('Nom;Note\r\n"Été ""chaud""; sec";"ligne 1\nligne 2"\r\n\r\nB;2\r\n')).toEqual([
      ["Nom", "Note"],
      ['Été "chaud"; sec', "ligne 1\nligne 2"],
      ["B", "2"],
    ]);
  });
  it("devine le type des colonnes", () => {
    expect(columnType(["1 234,5", "-2", ""])).toBe("number");
    expect(columnType(["2026-12-20", "05/01/2027"])).toBe("date");
    expect(columnType(["oui", "non", ""])).toBe("checkbox");
    expect(columnType(["https://a.fr", "http://b.org/x"])).toBe("url");
    expect(columnType(["Dune", "3"])).toBe("text");
    expect(columnType(["1979", "2021"])).toBe("text");
    expect(columnType(["", " "])).toBe("text");
  });
  it("convertit les valeurs", () => {
    expect(cellValue("number", "1 234,5")).toBe(1234.5);
    expect(cellValue("date", "5/1/2027")).toBe("2027-01-05");
    expect(cellValue("checkbox", "Oui")).toBe(true);
    expect(cellValue("text", "  ")).toBeNull();
  });
});
