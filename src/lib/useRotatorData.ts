// Loads rotators, saved schedules and Cherng pre-assignments for planner panels.
import { useCallback, useEffect, useRef, useState } from 'react';
import * as api from './api';
import { isCherngEntry } from './cherngSchedule';
import { withCurrentNames } from './providerNames';
import type { DraftSchedules } from './schedule';
import {
  cherngMapFrom, consolidateRotators, mergeRotators, mergeSchedHistory, recordRotators, type CherngMap, type Rotator, type SchedEntry,
} from './rotators';

// This browser's saved drafts, written by the legacy Draft Schedule panel (same origin).
export const LOCAL_HISTORY_KEY = 'cewm-sched-history';

export function readLocalHistory(): SchedEntry[] {
  try {
    const v = JSON.parse(localStorage.getItem(LOCAL_HISTORY_KEY) || '[]') as unknown;
    return Array.isArray(v) ? withCurrentNames(v as SchedEntry[]) : [];
  } catch { return []; }
}

/** Drops a schedule from this browser's legacy copy, so the shared version shows. */
export function dropLocalHistory(key: string): void {
  try {
    const next = readLocalHistory().filter(h => h.key !== key);
    localStorage.setItem(LOCAL_HISTORY_KEY, JSON.stringify(next));
  } catch { /* private mode */ }
}

export interface RotatorDataState {
  /** null while loading */
  rotators: Rotator[] | null;
  /** Rotators from the master list (rot_docs private/seed), by id; empty once consolidated */
  seedIds: Set<string>;
  /** True once every rotator is a planner record (the seed is no longer read) */
  consolidated: boolean;
  /** Before consolidation: the records the one-time move would save */
  toConsolidate: Rotator[];
  /** Saved MS4 / resident / fellow schedules, newest first. Cherng schedules are left out:
   *  their approved sessions reach other panels through `cherngMap`, so drafts never leak. */
  history: SchedEntry[];
  /** Saved Cherng Scholar schedules (drafts and versions), newest first; Draft Schedule only */
  cherngHistory: SchedEntry[];
  cherngMap: CherngMap;
  /** Pre-built Cherng Scholar tables (HTML kept in rot_docs private/seed); used only before consolidation */
  cherngCardsHtml: string;
  draftSchedules: DraftSchedules;
  error: string;
}

const EMPTY: RotatorDataState = { rotators: null, seedIds: new Set(), consolidated: false, toConsolidate: [], history: [], cherngHistory: [], cherngMap: {}, cherngCardsHtml: '', draftSchedules: {}, error: '' };

export function useRotatorData(): RotatorDataState & { reload: () => Promise<void> } {
  const [s, setS] = useState<RotatorDataState>(EMPTY);
  const live = useRef(true);
  const reload = useCallback(async () => {
    try {
      const d = await api.loadRotatorData();
      if (!live.current) return;
      const rotators = d.consolidated ? recordRotators(d.saved, d.tombstones) : mergeRotators(d.seed, d.saved, d.tombstones);
      const cherngMap = d.consolidated ? cherngMapFrom(rotators) : { ...cherngMapFrom(rotators), ...d.cherngMap };
      void api.syncScholarCalendar(rotators, cherngMap); // keeps the #/cherngscholars calendar current
      setS({
        rotators,
        seedIds: d.consolidated ? new Set() : new Set(d.seed.map(r => String(r.id))),
        consolidated: d.consolidated,
        toConsolidate: d.consolidated ? [] : consolidateRotators(d.seed, d.saved, d.tombstones, d.cherngMap),
        ...splitHistory(mergeSchedHistory(readLocalHistory(), d.approvedSchedules)),
        // Before the move, planner-added scholars' pre-assignments count too; the seed map wins for seed scholars.
        cherngMap,
        cherngCardsHtml: d.cherngCardsHtml,
        draftSchedules: d.draftSchedules,
        error: '',
      });
    } catch (e) {
      if (live.current) setS(p => ({ ...EMPTY, rotators: p.rotators ?? [], error: 'Could not load rotators: ' + (e as Error).message }));
    }
  }, []);
  useEffect(() => {
    live.current = true;
    void reload();
    return () => { live.current = false; };
  }, [reload]);
  return { ...s, reload };
}

function splitHistory(all: SchedEntry[]): { history: SchedEntry[]; cherngHistory: SchedEntry[] } {
  return { history: all.filter(h => !isCherngEntry(h)), cherngHistory: all.filter(isCherngEntry) };
}
