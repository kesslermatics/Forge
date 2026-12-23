import { useEffect, useState, type ReactNode } from 'react';

const CLOSE_MS = 260;

/** Opens and closes its content by height. Closed content leaves the page once it has gone. */
export default function Collapse({ open, children }: { open: boolean; children: ReactNode }) {
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);
  useEffect(() => {
    if (open || !mounted) return;
    const timer = window.setTimeout(() => setMounted(false), CLOSE_MS);
    return () => window.clearTimeout(timer);
  }, [open, mounted]);
  if (!mounted) return null;
  return <div className="smart-collapse" data-open={open} inert={!open}><div>{children}</div></div>;
}
