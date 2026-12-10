// Program years of Cherng Scholar sessions: the saved copy from Supabase, else the built-in list.
import { useCallback, useEffect, useState } from 'react';
import * as api from './api';
import { COHORTS, type Cohort } from '../data/scholars';
import { normalizeCohorts } from './cherngSessions';

export const BUILT_IN = normalizeCohorts(COHORTS);

export function useCherngCohorts(): { cohorts: Cohort[]; saved: boolean; loaded: boolean; error: string; set: (c: Cohort[]) => void } {
  const [cohorts, setCohorts] = useState<Cohort[]>(BUILT_IN);
  const [saved, setSaved] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    api.loadCherngSessions()
      .then(list => { if (!live) return; if (list) { setCohorts(list); setSaved(true); } setLoaded(true); })
      .catch(e => { if (live) { setError((e as Error).message); setLoaded(true); } });
    return () => { live = false; };
  }, []);
  const set = useCallback((c: Cohort[]) => { setCohorts(c); setSaved(true); }, []);
  return { cohorts, saved, loaded, error, set };
}
