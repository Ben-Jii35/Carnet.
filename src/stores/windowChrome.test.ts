import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { detectPlatform } from "./windowChrome";

const caps = JSON.parse(readFileSync(join(__dirname, "../../src-tauri/capabilities/default.json"), "utf8")) as { permissions: string[] };

describe("fenêtre", () => {
  // Sans `allow-destroy`, onCloseRequested bloque la fermeture : la croix ne fait plus rien.
  it("autorise la fermeture et le thème de la barre de titre", () => {
    for (const p of ["core:window:allow-destroy", "core:window:allow-set-theme", "core:window:allow-start-dragging"]) {
      expect(caps.permissions).toContain(p);
    }
  });
  it("reconnaît le système", () => {
    expect(detectPlatform("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)")).toBe("mac");
    expect(detectPlatform("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")).toBe("windows");
    expect(detectPlatform("Mozilla/5.0 (X11; Linux x86_64)")).toBe("linux");
  });
});
