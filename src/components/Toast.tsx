import { useCallback, useRef, useState } from 'react';

type Kind = '' | 'success' | 'error';
export function useToast() {
  const [state, setState] = useState<{ message: string; kind: Kind; visible: boolean }>({ message: '', kind: '', visible: false });
  const t = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = useCallback((message: string, kind: Kind = '') => {
    setState({ message, kind, visible: true });
    if (t.current) clearTimeout(t.current);
    t.current = setTimeout(() => setState(s => ({ ...s, visible: false })), 3000);
  }, []);
  return { state, show };
}

export function Toast({ message, kind, visible }: { message: string; kind: Kind; visible: boolean }) {
  return (
    <div role="status" aria-live="polite" className={'app-toast' + (visible ? ' show' : '') + (kind ? ' ' + kind : '')}>
      {message}
    </div>
  );
}
