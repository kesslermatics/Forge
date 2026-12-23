import type { ReactNode, Ref } from 'react';
import SwapLabel from './SwapLabel';

/** A check that is drawn, not just shown. */
export function DrawnCheck({ size = 18 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path className="smart-check" pathLength={1} d="M20 6 9 17l-5-5" />
  </svg>;
}

/**
 * The one button of a sheet (`ember` in the training area). It stays in its place through every step and shows it: pressed, its gold drains
 * and fills up again with each recognised food until it is the button for the next step.
 */
export default function ActionButton({ ref, id, label, icon, progress = 1, working = false, disabled = false, type = 'button', tone, onClick }: {
  ref?: Ref<HTMLButtonElement>;
  /** Changes with the step; the label crossfades then. */
  id: string;
  label: string;
  icon?: ReactNode;
  /** How much of the button is gold, 0 to 1. */
  progress?: number;
  working?: boolean;
  disabled?: boolean;
  type?: 'button' | 'submit';
  tone?: 'ember';
  onClick?: () => void;
}) {
  const face = <SwapLabel id={id} text={label} icon={icon} />;
  return <button ref={ref} type={type} data-tone={tone} onClick={(event) => { if (working) event.preventDefault(); else onClick?.(); }} disabled={disabled} aria-disabled={working || undefined} aria-busy={working || undefined} className="smart-action">
    <span className="smart-action-face">{face}</span>
    <span className="smart-action-face smart-action-gold" aria-hidden="true" style={{ clipPath: `inset(0 ${((1 - progress) * 100).toFixed(1)}% 0 0)` }}>{face}</span>
    {working && <span className="smart-action-sheen" aria-hidden="true" />}
  </button>;
}
