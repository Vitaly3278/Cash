import type { ReactNode } from 'react';
import { Alert, Close } from './Icons';

export function Notice({ children, action, onClose, kind = 'error' }: { children: ReactNode; action?: ReactNode; onClose?: () => void; kind?: 'error' | 'status' }) {
  return <div className={`notice notice-${kind}`} role={kind === 'error' ? 'alert' : 'status'}>
    <span className="notice-symbol">{kind === 'status' ? '↗' : <Alert />}</span><div>{children}</div>
    {action}{onClose && <button type="button" className="icon-button" aria-label="Закрыть сообщение" onClick={onClose}><Close /></button>}
  </div>;
}

export function Skeleton({ lines = 3 }: { lines?: number }) {
  return <div className="skeleton" aria-hidden="true">{Array.from({ length: lines }, (_, n) => <span key={n} style={{ width: `${Math.min(100, 77 + n * 14)}%` }} />)}</div>;
}
