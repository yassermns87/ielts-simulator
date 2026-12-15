// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { formatClock, useCountdown } from '../src/exam/useCountdown';

beforeEach(() => vi.useFakeTimers());
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('useCountdown', () => {
  it('counts down in real time', () => {
    const { result } = renderHook(() => useCountdown(60, true, () => {}));
    expect(result.current).toBe(60);
    act(() => { vi.advanceTimersByTime(10_000); });
    expect(result.current).toBe(50);
  });

  it('stops while paused and resumes from the same time', () => {
    const { result, rerender } = renderHook(({ running }) => useCountdown(60, running, () => {}), { initialProps: { running: true } });
    act(() => { vi.advanceTimersByTime(5_000); });
    rerender({ running: false });
    act(() => { vi.advanceTimersByTime(30_000); });
    expect(result.current).toBe(55);
    rerender({ running: true });
    act(() => { vi.advanceTimersByTime(5_000); });
    expect(result.current).toBe(50);
  });

  it('calls the expiry handler once at zero (automatic submission)', () => {
    const onExpire = vi.fn();
    const { result } = renderHook(() => useCountdown(3, true, onExpire));
    act(() => { vi.advanceTimersByTime(10_000); });
    expect(result.current).toBe(0);
    expect(onExpire).toHaveBeenCalledTimes(1);
  });

  it('resumes a saved attempt with the time it had left', () => {
    const { result } = renderHook(() => useCountdown(603, true, () => {}));
    act(() => { vi.advanceTimersByTime(4_000); });
    expect(result.current).toBe(599); // crossed the 10-minute alert threshold
  });
});

describe('formatClock', () => {
  it('formats minutes and seconds', () => {
    expect(formatClock(3600)).toBe('60:00');
    expect(formatClock(599)).toBe('09:59');
    expect(formatClock(-4)).toBe('00:00');
  });
});
