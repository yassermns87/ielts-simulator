import { useEffect, useRef, useState } from 'react';

/**
 * Countdown that survives re-renders and pauses. The caller saves `remaining`
 * so an attempt can resume with the time it had left.
 */
export function useCountdown(initialSec: number, running: boolean, onExpire: () => void): number {
  const [remaining, setRemaining] = useState(initialSec);
  const endRef = useRef<number | null>(null);
  const expireRef = useRef(onExpire);
  expireRef.current = onExpire;
  const remainingRef = useRef(initialSec);
  remainingRef.current = remaining;

  useEffect(() => {
    if (!running) {
      endRef.current = null;
      return;
    }
    endRef.current = Date.now() + remainingRef.current * 1000;
    let fired = false;
    const tick = () => {
      const left = Math.max(0, Math.ceil((endRef.current! - Date.now()) / 1000));
      setRemaining(left);
      if (left === 0 && !fired) {
        fired = true;
        expireRef.current();
      }
    };
    const id = window.setInterval(tick, 250);
    tick();
    return () => window.clearInterval(id);
  }, [running]);

  return remaining;
}

export function formatClock(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
