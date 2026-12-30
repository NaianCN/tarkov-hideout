import { useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';

const narrow = window.matchMedia('(max-width: 860px)');
function subscribe(onChange: () => void) {
  narrow.addEventListener('change', onChange);
  return () => narrow.removeEventListener('change', onChange);
}

export function ResponsivePanel({
  label,
  always,
  children,
  onClose,
}: {
  label: string;
  always?: boolean;
  onClose?: () => void;
  children: (close: () => void) => ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const mobile = useSyncExternalStore(subscribe, () => narrow.matches);
  const close = () => dialog.current?.close();
  if (!mobile && !always) return <>{children(close)}</>;
  return (
    <>
      <button
        type="button"
        className="panel-trigger"
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
      >
        {label}
      </button>
      <dialog
        onClose={onClose}
        className="side-panel"
        ref={dialog}
        aria-label={label}
        onClick={(event) => {
          if (event.target === event.currentTarget) close();
        }}
      >
        <div className="panel-body">
          <div className="panel-title">
            <strong>{label}</strong>
            <button type="button" onClick={close}>
              完成
            </button>
          </div>
          {children(close)}
        </div>
      </dialog>
    </>
  );
}

export function useStickyHeight(variable: string, enabled = true) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || !enabled) return;
    const measure = () => document.documentElement.style.setProperty(variable, node.offsetHeight + 'px');
    const observer = new ResizeObserver(measure);
    measure();
    observer.observe(node);
    return () => {
      observer.disconnect();
      document.documentElement.style.removeProperty(variable);
    };
  }, [variable, enabled]);
  return ref;
}
