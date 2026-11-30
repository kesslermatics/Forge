import { Hammer, Loader2 } from 'lucide-react';
import { SparkBurst } from '../forgeSession/ForgeFx';

/**
 * Submit button with a hammer: it lifts on hover, strikes with sparks every time the form is sent
 * (`strikes` counts them), keeps hammering while the request runs, strikes hard once it worked (`won`),
 * and the button shakes after an error (`shakes` counts them).
 */
export default function HammerButton({ label, busyLabel, busy, strikes, won, shakes }: {
  label: string;
  busyLabel: string;
  busy: boolean;
  strikes: number;
  won: boolean;
  shakes: number;
}) {
  const motionClass = won ? 'auth-hammer-strike' : busy ? 'auth-hammer-tap' : strikes ? 'auth-hammer-strike' : '';
  // New keys restart the CSS animations without any effect.
  return <button type="submit" disabled={busy || won} key={`shake-${shakes}`}
    className={`auth-button tap relative mt-2 flex h-[52px] w-full items-center justify-center gap-2.5 rounded-2xl text-[15px] font-semibold ${shakes ? 'auth-shake' : ''} ${busy ? 'auth-busy' : ''}`}
    style={{ color: '#1d0f03', background: 'linear-gradient(135deg, #ff7a1a, #ffb347 55%, #ffd38f)', boxShadow: won ? '0 0 34px rgba(255,170,60,0.8)' : '0 10px 28px -10px rgba(255,122,26,0.7)', transition: 'box-shadow 0.3s' }}>
    <span className="relative flex h-6 w-6 items-center justify-center">
      <Hammer key={`hammer-${strikes}-${won}`} size={21} strokeWidth={2.3} className={`auth-hammer ${motionClass}`} />
      {/* Sparks fly where the head lands: a few on every strike, a shower when it worked. */}
      <span aria-hidden="true" className="pointer-events-none absolute -left-0.5 top-[60%] h-0 w-0">
        {strikes > 0 && !won && <SparkBurst key={`spark-${strikes}`} level={2} />}
        {won && <SparkBurst key="won" level={5} />}
      </span>
    </span>
    {busy || won ? busyLabel : label}
    {busy && <Loader2 size={15} className="animate-spin opacity-60" aria-hidden="true" />}
  </button>;
}
