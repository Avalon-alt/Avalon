import { useEffect, useRef } from "react";
import { Streamdown } from "streamdown";

/** Loaded on demand: the markdown renderer and its highlighters are large. */
export default function Markdown({ content }: { content: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    ref.current?.querySelectorAll<HTMLAnchorElement>('a[href^="http"]').forEach(link => {
      link.target = "_blank";
      link.rel = "noreferrer";
    });
  }, [content]);

  return (
    <div ref={ref}>
      <Streamdown>{content}</Streamdown>
    </div>
  );
}
