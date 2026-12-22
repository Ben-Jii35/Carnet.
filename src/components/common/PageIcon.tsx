import { Icon, type IconName } from "./Icon";
import { parsePageIcon } from "./iconValue";

/** Icône d'une page : emoji ou icône au trait colorée ; `fallback` si elle n'en a pas. */
export function PageIcon({ icon, fallback, size = 16 }: { icon: string | null | undefined; fallback?: IconName; size?: number }) {
  const p = parsePageIcon(icon);
  if (!p) return fallback ? <Icon name={fallback} size={size} /> : null;
  if ("emoji" in p) return <>{p.emoji}</>;
  return (
    <span className="page-line-icon" style={p.color ? { ["--cat" as string]: p.color } : undefined}>
      <Icon name={p.name} size={size} />
    </span>
  );
}

/** La même, placée devant un titre dans une ligne de texte. */
export function InlinePageIcon({ icon }: { icon: string | null | undefined }) {
  const p = parsePageIcon(icon);
  if (!p) return null;
  if ("emoji" in p) return <>{`${p.emoji} `}</>;
  return (
    <span className="page-line-icon inline" style={p.color ? { ["--cat" as string]: p.color } : undefined}>
      <Icon name={p.name} />
    </span>
  );
}
