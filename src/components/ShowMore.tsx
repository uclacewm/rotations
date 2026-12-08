// Shows the first few items of a long list, with a button to show the rest.
import { useState, type ReactNode } from 'react';

export function ShowMore<T>({ items, first = 3, label, render }: {
  items: T[]; first?: number; label: string; render: (item: T) => ReactNode;
}) {
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, first);
  return (
    <>
      {shown.map(render)}
      {items.length > first && (
        <button type="button" className="show-more" aria-expanded={all} onClick={() => setAll(a => !a)}>
          {all ? 'Show fewer' : `Show all ${items.length} ${label}`}
        </button>
      )}
    </>
  );
}
