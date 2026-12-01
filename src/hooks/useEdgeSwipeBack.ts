import { useEffect, useRef, useState } from 'react';

export interface SwipeVisualState {
  active: boolean;
  side: 'left' | 'right';
  progress: number;
  ready: boolean;
  y: number;
}

const EDGE_ZONE_PX = 52;
const COMMIT_DISTANCE_PX = 60;
const MAX_VISUAL_DISTANCE_PX = 96;

export function useEdgeSwipeBack(enabled: boolean, onBack: () => void): SwipeVisualState {
  const [visual, setVisual] = useState<SwipeVisualState>({
    active: false,
    side: 'left',
    progress: 0,
    ready: false,
    y: 0,
  });

  const enabledRef = useRef(enabled);
  const onBackRef = useRef(onBack);
  enabledRef.current = enabled;
  onBackRef.current = onBack;

  useEffect(() => {
    let tracking = false;
    let lockedHorizontal = false;
    let side: 'left' | 'right' = 'left';
    let startX = 0;
    let startY = 0;
    let lastInwardDx = 0;

    const reset = () => {
      tracking = false;
      lockedHorizontal = false;
      lastInwardDx = 0;
      setVisual((prev) =>
        prev.active
          ? { active: false, side: prev.side, progress: 0, ready: false, y: 0 }
          : prev
      );
    };

    const handleTouchStart = (e: TouchEvent) => {
      if (!enabledRef.current || e.touches.length !== 1) return;
      const touch = e.touches[0];
      const vw = window.innerWidth || document.documentElement.clientWidth || 0;

      const nearLeft = touch.clientX <= EDGE_ZONE_PX;
      const nearRight = vw > 0 && touch.clientX >= vw - EDGE_ZONE_PX;
      if (!nearLeft && !nearRight) return;

      if (document.querySelector('[role="dialog"]')) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-no-swipe]')) return;
      const scrollParent = target?.closest('.overflow-x-auto') as HTMLElement | null;
      if (scrollParent && scrollParent.scrollWidth > scrollParent.clientWidth + 4) {
        return;
      }

      tracking = true;
      lockedHorizontal = false;
      side = nearLeft ? 'left' : 'right';
      startX = touch.clientX;
      startY = touch.clientY;
      lastInwardDx = 0;
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (!tracking || e.touches.length !== 1) {
        if (tracking) reset();
        return;
      }
      const touch = e.touches[0];
      const rawDx = touch.clientX - startX;
      const inwardDx = side === 'left' ? rawDx : -rawDx;
      const dy = touch.clientY - startY;

      if (!lockedHorizontal) {
        if (Math.abs(dy) > 16 && Math.abs(dy) > Math.abs(rawDx)) {
          reset();
          return;
        }
        if (inwardDx > 12 && inwardDx > Math.abs(dy) * 1.35) {
          lockedHorizontal = true;
        } else {
          return;
        }
      }

      if (inwardDx <= 0) {
        lastInwardDx = 0;
        setVisual({ active: false, side, progress: 0, ready: false, y: startY });
        return;
      }

      lastInwardDx = inwardDx;
      const progress = Math.min(1, inwardDx / MAX_VISUAL_DISTANCE_PX);
      const ready = inwardDx >= COMMIT_DISTANCE_PX;
      setVisual({ active: true, side, progress, ready, y: startY });
    };

    const handleTouchEnd = () => {
      if (!tracking) return;
      const shouldGoBack = lockedHorizontal && lastInwardDx >= COMMIT_DISTANCE_PX;
      reset();
      if (shouldGoBack) {
        try {
          navigator.vibrate?.(8);
        } catch {
          // ignore
        }
        onBackRef.current();
      }
    };

    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchmove', handleTouchMove, { passive: true });
    window.addEventListener('touchend', handleTouchEnd, { passive: true });
    window.addEventListener('touchcancel', reset, { passive: true });

    return () => {
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleTouchEnd);
      window.removeEventListener('touchcancel', reset);
    };
  }, []);

  return visual;
}
