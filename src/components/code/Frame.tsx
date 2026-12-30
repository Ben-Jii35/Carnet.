import { useEffect, useRef, useState, type Ref } from "react";

/** Aperçu isolé. `width` : largeur d'écran simulée, réduite pour tenir dans le panneau ; `null` : celle du panneau. */
export function Frame({ ref, src, title, width }: { ref: Ref<HTMLIFrameElement>; src: string; title: string; width: number | null }) {
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const el = box.current!;
    const ro = new ResizeObserver(() => setRoom({ width: el.clientWidth, height: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const margin = width ? 12 : 0;
  const scale = width && room.width ? Math.min(1, (room.width - 2 * margin) / width) : 1;
  return (
    <div ref={box} className={`code-frame${width ? " device" : ""}`}>
      <iframe
        ref={ref}
        title={title}
        sandbox="allow-scripts allow-forms allow-modals"
        src={src}
        style={width ? { width, height: Math.max(0, room.height - 2 * margin) / scale, top: margin, left: Math.max(margin, (room.width - width * scale) / 2), transform: `scale(${scale})` } : undefined}
      />
    </div>
  );
}
