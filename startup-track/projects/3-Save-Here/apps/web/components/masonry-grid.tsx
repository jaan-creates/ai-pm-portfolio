"use client";
import { Children, useEffect, useRef, type ReactNode } from "react";

export function MasonryGrid({ children }: { children: ReactNode }) {
  const grid = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = grid.current;
    if (!element) return;
    let frame = 0;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        for (const cell of element.children) {
          const content = cell.firstElementChild;
          if (content instanceof HTMLElement) (cell as HTMLElement).style.gridRowEnd = `span ${Math.ceil(content.getBoundingClientRect().height + 18)}`;
        }
        element.dataset.measured = "true";
      });
    };
    const observer = new ResizeObserver(measure);
    for (const cell of element.children) if (cell.firstElementChild) observer.observe(cell.firstElementChild);
    measure();
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, [children]);
  return <div className="personal-grid masonry-grid" ref={grid}>{Children.map(children, (child) => <div className="masonry-cell">{child}</div>)}</div>;
}
