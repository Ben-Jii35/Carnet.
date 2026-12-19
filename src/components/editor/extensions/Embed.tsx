import { mergeAttributes, Node } from "@tiptap/core";

/** Convertit une URL de partage en URL intégrable (YouTube, Vimeo, Google Maps…). */
export function toEmbedUrl(raw: string): string | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const host = u.hostname.replace(/^www\./, "");
  if (host === "youtu.be") return `https://www.youtube-nocookie.com/embed/${u.pathname.slice(1)}`;
  if (host.endsWith("youtube.com")) {
    const id = u.searchParams.get("v") ?? u.pathname.match(/\/(?:embed|shorts)\/([^/]+)/)?.[1];
    if (id) return `https://www.youtube-nocookie.com/embed/${id}`;
  }
  if (host === "vimeo.com") {
    const id = u.pathname.match(/^\/(\d+)/)?.[1];
    if (id) return `https://player.vimeo.com/video/${id}`;
  }
  return u.toString();
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    embed: { setEmbed: (url: string) => ReturnType };
  }
}

/** Intégration d'une page web dans un cadre isolé (sandbox). */
export const Embed = Node.create({
  name: "embed",
  group: "block",
  atom: true,
  draggable: true,
  addAttributes() {
    return { src: { default: null }, url: { default: null } };
  },
  parseHTML: () => [{ tag: 'div[data-type="embed"]', getAttrs: (el) => ({ src: (el as HTMLElement).dataset.src, url: (el as HTMLElement).dataset.url }) }],
  renderHTML: ({ node }) => [
    "div",
    mergeAttributes({ "data-type": "embed", "data-src": node.attrs.src, "data-url": node.attrs.url, class: "embed" }),
    [
      "iframe",
      {
        src: node.attrs.src,
        sandbox: "allow-scripts allow-same-origin allow-popups allow-presentation",
        allow: "fullscreen; picture-in-picture",
        referrerpolicy: "no-referrer",
        loading: "lazy",
      },
    ],
  ],
  renderMarkdown: (node) => `[${node.attrs?.url ?? ""}](${node.attrs?.url ?? ""})`,
  addCommands() {
    return {
      setEmbed:
        (url) =>
        ({ commands }) => {
          const src = toEmbedUrl(url);
          return src ? commands.insertContent({ type: this.name, attrs: { src, url } }) : false;
        },
    };
  },
});
