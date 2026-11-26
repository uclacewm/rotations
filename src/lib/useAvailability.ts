// Loads template + overrides + custom providers, keeps unsaved edits, and saves them
// in one batch shortly after the last click. Used by the preceptor page and the planner grid.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as api from './api';
import {
  buildProviderIndex, getSlot, type CustomProvider, type OverrideMap, type PendingMap, type SlotValue,
} from './availability';
import { overrideKey, SCHEDULE, type Day, type Half } from './providers';

export type SaveState = 'idle' | 'saving' | 'saved' | 'error';

export function useAvailability(opts: { saveDelayMs?: number } = {}) {
  const saveDelayMs = opts.saveDelayMs ?? 900;
  const [overrides, setOverrides] = useState<OverrideMap>({});
  const [custom, setCustom] = useState<CustomProvider[]>([]);
  const [pending, setPending] = useState<PendingMap>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const pendingRef = useRef<PendingMap>({});
  const whoRef = useRef<Record<string, string>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const index = useMemo(() => buildProviderIndex(SCHEDULE, custom), [custom]);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, cp] = await Promise.all([api.loadOverrides(), api.loadCustomProviders()]);
      setOverrides(ov); setCustom(cp); setLoadError(null);
    } catch (e) {
      setLoadError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void reload(); }, [reload]);

  const flush = useCallback(async () => {
    const snap = pendingRef.current;
    const keys = Object.keys(snap);
    if (!keys.length) return;
    pendingRef.current = {};
    setSaveState('saving');
    const now = Date.now();
    const rows = keys.map(k => ({ key: k, ...snap[k], updated_by: whoRef.current[k] ?? null, updated_at: now }));
    try {
      await api.saveOverrides(rows);
      setOverrides(o => ({ ...o, ...Object.fromEntries(rows.map(r => [r.key, r])) }));
      setPending(p => { const n = { ...p }; keys.forEach(k => { if (n[k] === snap[k]) delete n[k]; }); return n; });
      setSaveState('saved');
    } catch {
      pendingRef.current = { ...snap, ...pendingRef.current };
      setSaveState('error');
    }
  }, []);

  const slot = useCallback((name: string, loc: string, day: Day, half: Half): SlotValue =>
    getSlot(index, overrides, name, loc, day, half, pending), [index, overrides, pending]);

  /** Record an edit (who = name shown in the change log) and save after a short pause. */
  const setSlot = useCallback((name: string, loc: string, day: Day, half: Half, value: SlotValue, who: string) => {
    const k = overrideKey(name, loc, day, half);
    pendingRef.current = { ...pendingRef.current, [k]: value };
    whoRef.current[k] = who;
    setPending(p => ({ ...p, [k]: value }));
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { void flush(); }, saveDelayMs);
  }, [flush, saveDelayMs]);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  return { index, overrides, pending, loading, loadError, saveState, slot, setSlot, flush, reload };
}
