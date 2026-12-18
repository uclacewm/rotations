// Loads visiting onboarding info (step waiting/not needed marks, Box links, notes) and saves changes.
import { useCallback, useEffect, useState } from 'react';
import * as api from './api';
import { emptyVisitingInfo, type VisitingInfo } from './visiting';

export function useVisitingInfo() {
  const [info, setInfo] = useState<VisitingInfo | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    api.loadVisitingInfo().then(i => { if (live) setInfo(i); })
      .catch(e => { if (live) { setInfo(emptyVisitingInfo()); setError('Could not load onboarding notes: ' + (e as Error).message); } });
    return () => { live = false; };
  }, []);
  /** Saves a change; returns false (with an error shown) if it couldn't be saved. */
  const update = useCallback(async (change: (i: VisitingInfo) => VisitingInfo) => {
    setInfo(i => (i ? change(i) : i));
    try { setInfo(await api.updateVisitingInfo(change)); setError(''); return true; }
    catch (e) { setError('Could not save: ' + (e as Error).message); return false; }
  }, []);
  return { info, error, update };
}
