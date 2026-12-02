// Modal dialog on the native <dialog> element (focus trapping, Esc to close, top layer).
import { useEffect, useRef, type ReactNode } from 'react';

export function Dialog({ open, title, onClose, children, actions, wide }: {
  open: boolean; title: string; onClose: () => void; children: ReactNode; actions: ReactNode; wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} className={'dlg' + (wide ? ' wide' : '')} aria-label={title}
      onCancel={e => { e.preventDefault(); onClose(); }}
      onClick={e => { if (e.target === ref.current) onClose(); }}>
      {open && (
        <div className="dlg-inner">
          <h2 className="dlg-title">{title}</h2>
          <div className="dlg-body">{children}</div>
          <div className="dlg-actions">{actions}</div>
        </div>
      )}
    </dialog>
  );
}
