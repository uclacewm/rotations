// Opening one planner panel from another (e.g. Rotators → "Edit sessions in Schedule").
// PlannerShell listens for the event and switches panels; the target panel takes the
// intent once it has loaded.

export interface PanelIntent { panel: string; tab?: 'ms4' | 'res' | 'cherng'; rotId?: string }

const EVENT = 'planner:open';
let pending: PanelIntent | null = null;

export function openPanel(intent: PanelIntent): void {
  pending = intent;
  window.dispatchEvent(new CustomEvent(EVENT, { detail: intent.panel }));
}

/** The intent waiting for this panel, once (later calls return null). */
export function takeIntent(panel: string): PanelIntent | null {
  if (pending?.panel !== panel) return null;
  const p = pending;
  pending = null;
  return p;
}

export function onOpenPanel(fn: (panel: string) => void): () => void {
  const h = (e: Event) => fn(String((e as CustomEvent).detail));
  window.addEventListener(EVENT, h);
  return () => window.removeEventListener(EVENT, h);
}
