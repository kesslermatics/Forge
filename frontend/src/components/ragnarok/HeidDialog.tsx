import { createPortal } from 'react-dom';
import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useBackDismiss } from '../navigation';
import type { HeidPose } from './types';
import { NIGHT, asset } from './theme';

export interface HeidPage { pose: HeidPose; text: string; pending?: boolean }

/**
 * Heid speaks: she stands large at the bottom of the screen, her words beside her, one page after the other.
 * A tap on the screen turns the page; after the last one the dialog closes.
 */
export default function HeidDialog({ pages, onClose, closeLabel = 'Weiter' }: { pages: HeidPage[]; onClose: () => void; closeLabel?: string }) {
  const [index, setIndex] = useState(0);
  const reduce = useReducedMotion();
  useBackDismiss(onClose);
  const page = pages[Math.min(index, pages.length - 1)];
  const last = index >= pages.length - 1;
  const next = () => { if (last) onClose(); else setIndex(index + 1); };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return createPortal(<div role="dialog" aria-modal="true" aria-label="Heid spricht" className="fixed inset-0 z-[60] flex items-end" onClick={next}
    style={{ background: 'linear-gradient(180deg, rgba(3,6,14,0.35) 0%, rgba(3,6,14,0.82) 60%, rgba(3,6,14,0.95) 100%)' }}>
    <div className="relative mx-auto flex w-full max-w-2xl items-end gap-1 px-3" style={{ paddingBottom: 'max(env(safe-area-inset-bottom), 18px)' }}>
      <AnimatePresence mode="wait">
        <motion.img key={page.pose} src={asset(`heid-${page.pose}`)} alt="" draggable={false}
          initial={reduce ? false : { opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={reduce ? undefined : { opacity: 0 }}
          transition={{ duration: 0.28 }}
          className="pointer-events-none relative z-[1] h-[min(48dvh,380px)] w-auto max-w-[44vw] shrink-0 object-contain object-bottom -mr-6"
          style={{ filter: 'drop-shadow(0 18px 24px rgba(0,0,0,0.7))' }} />
      </AnimatePresence>
      <div className="relative z-[2] mb-[9dvh] min-w-[58%] flex-1">
        <p className="forge-display mb-1.5 pl-1 text-[15px] uppercase tracking-[0.22em]" style={{ color: NIGHT.gold }}>Heid</p>
        <AnimatePresence mode="wait">
          <motion.div key={index} initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={reduce ? undefined : { opacity: 0, y: -6 }}
            transition={{ duration: 0.22 }}
            className="rounded-[20px] rounded-bl-[6px] px-4 py-3.5 text-[15.5px] leading-relaxed"
            style={{ background: 'rgba(15,24,44,0.94)', border: `1px solid ${NIGHT.lineStrong}`, color: NIGHT.text, boxShadow: '0 20px 50px rgba(0,0,0,0.6)' }}>
            {page.text}
            {page.pending && <span aria-hidden="true" className="rg-quill ml-1 inline-block h-[3px] w-6 align-middle" />}
          </motion.div>
        </AnimatePresence>
        <div className="mt-3 flex items-center justify-between pl-1 text-[12.5px]" style={{ color: NIGHT.dim }}>
          <span aria-hidden="true">{pages.length > 1 ? `${index + 1} / ${pages.length}` : ''}</span>
          <button type="button" onClick={(event) => { event.stopPropagation(); next(); }} className="tap rounded-full px-4 py-2 font-semibold"
            style={{ color: '#1d0f03', background: `linear-gradient(135deg, ${NIGHT.ember}, ${NIGHT.gold})` }}>
            {last ? closeLabel : 'Weiter'}
          </button>
        </div>
      </div>
    </div>
  </div>, document.body);
}
