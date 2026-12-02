// Loads rotators, saved schedules and Cherng pre-assignments for planner panels.
import { useEffect, useState } from 'react';
import * as api from './api';
import { mergeRotators, mergeSchedHistory, type CherngMap, type Rotator, type SchedEntry } from './rotators';

// This browser's saved drafts, written by the legacy Draft Schedule panel (same origin).
const LOCAL_HISTORY_KEY = 'cewm-sched-history';

function readLocalHistory(): SchedEntry[] {
  try {
    const v = JSON.parse(localStorage.getItem(LOCAL_HISTORY_KEY) || '[]') as unknown;
    return Array.isArray(v) ? (v as SchedEntry[]) : [];
  } catch { return []; }
}

export interface RotatorDataState {
  /** null while loading */
  rotators: Rotator[] | null;
  /** Saved schedules, newest first */
  history: SchedEntry[];
  cherngMap: CherngMap;
  error: string;
}

export function useRotatorData(): RotatorDataState {
  const [s, setS] = useState<RotatorDataState>({ rotators: null, history: [], cherngMap: {}, error: '' });
  useEffect(() => {
    let live = true;
    api.loadRotatorData().then(d => {
      if (!live) return;
      setS({
        rotators: mergeRotators(d.seed, d.saved, d.tombstones),
        history: mergeSchedHistory(readLocalHistory(), d.approvedSchedules),
        cherngMap: d.cherngMap,
        error: '',
      });
    }).catch(e => { if (live) setS({ rotators: [], history: [], cherngMap: {}, error: 'Could not load rotators: ' + (e as Error).message }); });
    return () => { live = false; };
  }, []);
  return s;
}
