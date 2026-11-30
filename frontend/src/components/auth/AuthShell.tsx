import { useState } from 'react';
import type { ReactNode } from 'react';
import { Globe } from 'lucide-react';
import { MotionConfig, motion, useReducedMotion } from 'motion/react';
import type { Lang } from '../../i18n';
import { LanguageContext } from '../../i18n';
import { scatter } from '../recap/scatter';

const STRIKE = 0.55;

const SPARKS = Array.from({ length: 26 }, (_, index) => {
  const angle = (-170 + scatter(index, 71) * 160) * (Math.PI / 180);
  const reach = 60 + scatter(index, 72) * 150;
  return { x: Math.cos(angle) * reach, y: Math.sin(angle) * reach, fall: 50 + scatter(index, 73) * 100, size: 2 + scatter(index, 74) * 3, duration: 0.6 + scatter(index, 75) * 0.7 };
});
const EMBERS = Array.from({ length: 12 }, (_, index) => ({
  left: 6 + scatter(index, 76) * 88, rise: 320 + scatter(index, 77) * 380, drift: (scatter(index, 78) - 0.5) * 70,
  size: 1.8 + scatter(index, 79) * 2.4, duration: 4.5 + scatter(index, 80) * 3.5, delay: 0.8 + scatter(index, 81) * 3,
}));

/**
 * Login and registration in the forge: "FORGE" is struck in like the session intro (it drops, the page
 * jolts, sparks fly, the letters glow from iron to gold), embers rise from a glow at the bottom.
 */
export default function AuthShell({ subtitle, children }: { subtitle: (lang: Lang) => string; children: ReactNode }) {
  const reduce = useReducedMotion();
  const [lang, setLang] = useState<Lang>(() => (localStorage.getItem('lang') as Lang) || 'de');
  const toggle = () => { const next = lang === 'de' ? 'en' : 'de'; setLang(next); localStorage.setItem('lang', next); };

  return <LanguageContext.Provider value={lang}>
    <MotionConfig reducedMotion="user">
      <div className="auth-page relative flex min-h-dvh items-center justify-center overflow-hidden px-5 py-10" style={{ background: '#100d0a' }}>
        <motion.div aria-hidden="true" className="pointer-events-none absolute inset-x-[-40%] bottom-[-45%] h-[80%] rounded-full"
          style={{ background: 'radial-gradient(closest-side, rgba(255,120,30,0.4), rgba(255,80,10,0.12) 55%, transparent)' }}
          initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: STRIKE, duration: 2.2, ease: 'easeOut' }} />
        {!reduce && EMBERS.map((ember, index) => <motion.span key={index} aria-hidden="true" className="pointer-events-none absolute bottom-[4%] rounded-full"
          style={{ left: `${ember.left}%`, width: ember.size, height: ember.size, background: '#ffb35c', boxShadow: '0 0 6px 1px rgba(255,140,40,0.8)' }}
          initial={{ opacity: 0, y: 0, x: 0 }} animate={{ opacity: [0, 0.9, 0], y: -ember.rise, x: ember.drift }}
          transition={{ delay: ember.delay, duration: ember.duration, repeat: Infinity, ease: 'easeOut' }} />)}

        <button type="button" onClick={toggle} className="tap absolute right-4 top-4 z-10 flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[11px]"
          style={{ background: 'rgba(255,247,235,0.05)', border: '1px solid rgba(255,154,60,0.2)', color: 'rgba(242,236,226,0.55)' }}>
          <Globe size={13} />{lang === 'de' ? 'EN' : 'DE'}
        </button>

        <motion.div className="relative w-full max-w-sm" animate={reduce ? undefined : { x: [0, -7, 6, -3, 0], y: [0, 4, -2, 1, 0] }} transition={{ delay: STRIKE, duration: 0.38 }}>
          <div className="mb-9 text-center">
            <div className="relative inline-block">
              <motion.h1 className="forge-display text-[84px] tracking-[0.04em]"
                initial={{ y: -120, scale: 1.2, opacity: 0, color: '#3b342d' }}
                animate={{ y: 0, scale: 1, opacity: 1, color: ['#3b342d', '#8f2a0e', '#ff7a1a', '#ffd38f'] }}
                transition={{
                  y: { delay: 0.2, duration: STRIKE - 0.2, ease: [0.55, 0, 1, 0.45] },
                  scale: { delay: 0.2, duration: STRIKE - 0.2, ease: [0.55, 0, 1, 0.45] },
                  opacity: { delay: 0.2, duration: 0.1 },
                  color: { delay: STRIKE + 0.1, duration: 2, times: [0, 0.3, 0.65, 1], ease: 'easeIn' },
                }}
                style={{ textShadow: '0 0 30px rgba(255,140,40,0.25)' }}>FORGE</motion.h1>
              {!reduce && <span aria-hidden="true" className="pointer-events-none absolute bottom-2 left-1/2">
                {SPARKS.map((spark, index) => <motion.span key={index} className="absolute rounded-full"
                  style={{ width: spark.size, height: spark.size, background: '#ffe2a8', boxShadow: '0 0 8px 2px rgba(255,150,40,0.9)' }}
                  initial={{ opacity: 0, x: 0, y: 0 }} animate={{ opacity: [0, 1, 1, 0], x: spark.x, y: [0, spark.y, spark.y + spark.fall] }}
                  transition={{ delay: STRIKE, duration: spark.duration, ease: 'easeOut', times: [0, 0.1, 0.6, 1] }} />)}
              </span>}
            </div>
            <motion.p className="mt-1 text-[14px]" style={{ color: 'rgba(242,236,226,0.55)' }}
              initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.1, duration: 0.4 }}>{subtitle(lang)}</motion.p>
          </div>
          <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.9, duration: 0.45 }}>{children}</motion.div>
        </motion.div>
      </div>
    </MotionConfig>
  </LanguageContext.Provider>;
}
