// Loads the Box folder links for Zoom recordings and saves changes (coordinators only).
import { useCallback, useEffect, useState } from 'react';
import * as api from './api';
import type { BoxFolderKind, BoxFolders } from './recordings';

export function useBoxFolders() {
  const [folders, setFolders] = useState<BoxFolders>({});
  useEffect(() => {
    let live = true;
    api.loadBoxFolders().then(f => { if (live) setFolders(f); }).catch(() => { /* links just stay unset */ });
    return () => { live = false; };
  }, []);
  const save = useCallback(async (kind: BoxFolderKind, url: string) => { setFolders(await api.saveBoxFolder(kind, url)); }, []);
  return { folders, save };
}
