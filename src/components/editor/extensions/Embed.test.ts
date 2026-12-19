import { describe, expect, it } from "vitest";
import { toEmbedUrl } from "./Embed";

describe("toEmbedUrl", () => {
  it("convertit YouTube et Vimeo", () => {
    expect(toEmbedUrl("https://www.youtube.com/watch?v=abc123")).toBe("https://www.youtube-nocookie.com/embed/abc123");
    expect(toEmbedUrl("https://youtu.be/abc123")).toBe("https://www.youtube-nocookie.com/embed/abc123");
    expect(toEmbedUrl("https://vimeo.com/42")).toBe("https://player.vimeo.com/video/42");
  });
  it("refuse ce qui n'est pas http(s)", () => {
    expect(toEmbedUrl("javascript:alert(1)")).toBeNull();
    expect(toEmbedUrl("pas une url")).toBeNull();
  });
});
