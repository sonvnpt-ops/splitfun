import { useEffect, useRef, useState } from 'react';

interface SwipeVisualState {
  active: boolean;
  progress: number;
  ready: boolean;
  y: number;
}

const EDGE_ZONE_PX = 28;
const COMMIT_DISTANCE_PX = 64;
const MAX_VISUAL_DISTANCE_PX = 96;

export function useEdgeSwipeBack(enabled: boolean, onBack: () => void): SwipeVisualState {
  const [visual, setVisual] = useState<SwipeVisualState>({
    active: false,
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
    let startX = 0;
    let startY = 0;
    let lastDx = 0;

    const reset = () => {
      tracking = false;
      lockedHorizontal = false;
      lastDx = 0;
      setVisual({ active: false, progress: 0, ready: false, y: 0 });
    };

    const handleTouchStart = (e: TouchEvent) => {
      if (!enabledRef.current || e.touches.length !== 1) return;
      const touch = e.touches[0];
      if (touch.clientX > EDGE_ZONE_PX) return;

      // Do not intercept while a modal dialog is open or on explicitly excluded elements
      if (document.querySelector('[role="dialog"]')) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-no-swipe]')) return;

      tracking = true;
      lockedHorizontal = false;
      startX = touch.clientX;
      startY = touch.clientY;
      lastDx = 0;
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (!tracking || e.touches.length !== 1) {
        if (tracking) reset();
        return;
      }
      const touch = e.touches[0];
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;

      if (!lockedHorizontal) {
        if (Math.abs(dy) > 16 && Math.abs(dy) > Math.abs(dx)) {
          reset();
          return;
        }
        if (dx > 12 && dx > Math.abs(dy) * 1.4) {
          lockedHorizontal = true;
        } else {
          return;
        }
      }

      if (dx <= 0) {
        lastDx = 0;
        setVisual({ active: false, progress: 0, ready: false, y: startY });
        return;
      }

      lastDx = dx;
      const progress = Math.min(1, dx / MAX_VISUAL_DISTANCE_PX);
      const ready = dx >= COMMIT_DISTANCE_PX;
      setVisual({ active: true, progress, ready, y: startY });
    };

    const handleTouchEnd = () => {
      if (!tracking) return;
      const shouldGoBack = lockedHorizontal && lastDx >= COMMIT_DISTANCE_PX;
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
