import type { ReactNode } from 'react';

export function Icon({ children, size = 22 }: { children: ReactNode; size?: number }) {
  return <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>;
}
export const Arrow = () => <Icon><path d="M6 18 18 6M6 6h12v12" /></Icon>;
export const Right = () => <Icon size={18}><path d="m9 6 6 6-6 6" /></Icon>;
export const Plus = () => <Icon size={17}><path d="M12 5v14M5 12h14" /></Icon>;
export const Close = () => <Icon size={18}><path d="m6 6 12 12m0-12L6 18" /></Icon>;
export const Check = () => <Icon size={15}><path d="m5 12 5 5L20 7" /></Icon>;
export const Refresh = () => <Icon size={17}><path d="M20 8a8 8 0 1 0 0 7.5M20 3v5h-5" /></Icon>;
export const Settings = () => <Icon size={17}><path d="M4 7h16M4 17h16" /><circle cx="9" cy="7" r="2.5" fill="currentColor" stroke="none" /><circle cx="15" cy="17" r="2.5" fill="currentColor" stroke="none" /></Icon>;
export const Alert = () => <Icon size={17}><circle cx="12" cy="12" r="9" /><path d="M12 7v6m0 3v.1" /></Icon>;
export const Link = () => <Icon size={14}><path d="m9 15 6-6M9 6l2-2a4 4 0 0 1 6 6l-2 2M4 12l2-2a4 4 0 0 1 6 0m-1 4-2 2a4 4 0 0 1-6-6l2-2" /></Icon>;
