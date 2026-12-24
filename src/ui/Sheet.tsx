import { useEffect, useRef, type ReactNode } from 'react';

/** نافذة سفلية على الهاتف. داخل التضمين تظهر في سياق الصفحة، لأن الإطار أطول من الشاشة. */
export function Sheet({ title, onClose, children, inline }: { title: string; onClose(): void; children: ReactNode; inline?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    if (inline) { d.show(); d.scrollIntoView({ block: 'start' }); } else d.showModal();
    return () => d.close();
  }, [inline]);
  return (
    <dialog ref={ref} className={inline ? 'sheet is-inline' : 'sheet'} aria-label={title}
      onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === ref.current && !inline) onClose(); }}>
      <div className="sheet-body">
        <header className="sheet-head"><h2>{title}</h2><button type="button" className="icon-btn" onClick={onClose} aria-label="إغلاق">
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg></button></header>
        {children}
      </div>
    </dialog>
  );
}
