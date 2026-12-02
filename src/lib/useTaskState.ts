// Loads planning/onboarding checkmarks and saves changes (optimistic, rolled back on error).
import { useCallback, useEffect, useState } from 'react';
import * as api from './api';
import type { TaskState } from './tasks';

export function useTaskState() {
  const [state, setState] = useState<TaskState | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    api.loadTaskState().then(s => { if (live) setState(s); })
      .catch(e => { if (live) { setState({}); setError('Could not load checkmarks: ' + (e as Error).message); } });
    return () => { live = false; };
  }, []);
  const toggle = useCallback(async (id: string, done: boolean) => {
    setState(s => ({ ...s, [id]: done }));
    try { await api.setTaskDone(id, done); setError(''); }
    catch (e) {
      setState(s => ({ ...s, [id]: !done }));
      setError('Could not save the checkmark: ' + (e as Error).message);
    }
  }, []);
  return { state, error, toggle };
}
