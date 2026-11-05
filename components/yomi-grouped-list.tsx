import type { ReactNode } from "react";
import { groupByYomi } from "@/lib/yomi-groups";

export function YomiGroupedList<T extends { id: number; yomi: string | null }>({
  items,
  renderItem
}: {
  items: T[];
  renderItem: (item: T) => ReactNode;
}) {
  if (items.length < 20) {
    return <div className="grid-list">{items.map(renderItem)}</div>;
  }

  return (
    <div className="stack">
      {groupByYomi(items).map((group) => (
        <section key={group.label} className="stack" aria-label={group.label}>
          <h2>{group.label}</h2>
          <div className="grid-list">{group.items.map(renderItem)}</div>
        </section>
      ))}
    </div>
  );
}
