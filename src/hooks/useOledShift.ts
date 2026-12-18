import { useEffect, useState } from 'react';
import { getOledShiftOffset, type OledOffset } from '../core/display/oledShift';
import type { ThemeMode } from '../core/types';

const SHIFT_INTERVAL_MS = 60_000;

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Periodically shifts the dashboard root container within [-4px, +4px]
 * to mitigate OLED burn-in. Automatically paused in daylight-light mode
 * or when prefers-reduced-motion: reduce is active.
 */
export function useOledShift(enabled: boolean, theme: ThemeMode): OledOffset {
  const [step, setStep] = useState(0);
  const [reducedMotion, setReducedMotion] = useState<boolean>(prefersReducedMotion);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    setReducedMotion(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const isActive = enabled && theme === 'oled-dark' && !reducedMotion;

  useEffect(() => {
    if (!isActive) {
      setStep(0);
      return;
    }
    const timer = window.setInterval(() => {
      setStep((prev) => (prev + 1) % 16);
    }, SHIFT_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [isActive]);

  return getOledShiftOffset(step, isActive);
}
