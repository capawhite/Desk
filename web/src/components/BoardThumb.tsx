import { useEffect, useMemo, useRef, useState } from "react";
import { boardThumbUrl, peekBoardThumb, promoteBoardThumb, type ThumbArrow } from "../lib/boardThumb";

type Props = {
  fen: string;
  orientation: "white" | "black";
  arrows?: ThumbArrow[];
  size?: number;
};

/** Picture of the live board. Captured once, then reused. */
export function BoardThumb({ fen, orientation, arrows = [], size = 148 }: Props) {
  const arrowKey = useMemo(() => arrows.map((arrow) => arrow.join(">")).join(";"), [arrows]);
  const imgRef = useRef<HTMLImageElement>(null);
  const [src, setSrc] = useState<string | null>(() => peekBoardThumb(fen, orientation, arrows, size));

  useEffect(() => {
    const cached = peekBoardThumb(fen, orientation, arrows, size);
    if (cached) {
      setSrc(cached);
      return;
    }
    let live = true;
    boardThumbUrl(fen, orientation, arrows, size).then((url) => {
      if (live && url) setSrc(url);
    });
    return () => {
      live = false;
    };
    // arrowKey tracks the arrow squares and colors without redrawing on a new array.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fen, orientation, arrowKey, size]);

  useEffect(() => {
    const node = imgRef.current;
    if (!node || src) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          promoteBoardThumb(fen, orientation, arrows, size);
        }
      },
      { rootMargin: "240px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fen, orientation, arrowKey, size, src]);

  return (
    <img
      ref={imgRef}
      className="board-thumb"
      src={src ?? undefined}
      width={size}
      height={size}
      alt=""
      draggable={false}
    />
  );
}
