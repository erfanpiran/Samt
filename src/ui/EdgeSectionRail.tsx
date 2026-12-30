import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from 'react';
import { isReducedMotionActive } from '../shared/appearance';
import { useLabStore } from '../state/labStore';

export interface EdgeRailSection {
  readonly id: string;
  readonly label: string;
  readonly icon: ReactNode;
}

/**
 * Minimalist monochrome edge section-scrubber rail for scrollable side panels (Stage P28 §2).
 * Docks along the inline-end edge (right in LTR, left in RTL), tracks the visible section via
 * IntersectionObserver + scroll fallback, expands smoothly on hover, and supports click or vertical scrubbing.
 */
export function EdgeSectionRail({
  containerRef,
  sections,
  ariaLabel,
  testId = 'edge-section-rail',
}: {
  containerRef: RefObject<HTMLElement | null>;
  sections: readonly EdgeRailSection[];
  ariaLabel: string;
  testId?: string;
}) {
  const reduceMotion = useLabStore((s) => s.reduceMotion);
  const [activeId, setActiveId] = useState<string>(sections[0]?.id ?? '');
  const [hovered, setHovered] = useState(false);
  const [scrubbing, setScrubbing] = useState(false);
  const trackRef = useRef<HTMLDivElement>(null);
  const manualLockUntilRef = useRef(0);
  const pulseTimerRef = useRef<number | null>(null);
  const pulsedElRef = useRef<HTMLElement | null>(null);

  useEffect(() => () => {
    if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
    pulsedElRef.current?.classList.remove('is-rail-pulse');
  }, []);

  useEffect(() => {
    const root = containerRef.current;
    if (!root || sections.length === 0) return;

    const findTargets = (): HTMLElement[] =>
      sections
        .map((s) => root.querySelector<HTMLElement>(`[data-rail-section="${s.id}"]`))
        .filter((el): el is HTMLElement => el !== null);

    const updateFromScroll = (): void => {
      if (performance.now() < manualLockUntilRef.current) return;
      const targets = findTargets();
      if (targets.length === 0) return;
      const atBottom = root.scrollHeight > root.clientHeight + 4 && root.scrollTop + root.clientHeight >= root.scrollHeight - 4;
      if (atBottom) {
        const lastId = targets[targets.length - 1]!.dataset['railSection'];
        if (lastId) setActiveId(lastId);
        return;
      }
      const rootRect = root.getBoundingClientRect();
      const pivotY = rootRect.top + Math.min(140, rootRect.height * 0.28);
      let bestId = targets[0]!.dataset['railSection'] ?? '';
      let bestScore = Infinity;
      for (const el of targets) {
        const rect = el.getBoundingClientRect();
        const dist = rect.top <= pivotY ? (pivotY - rect.top) : (rect.top - pivotY) * 1.25;
        if (dist < bestScore) {
          bestScore = dist;
          bestId = el.dataset['railSection'] ?? bestId;
        }
      }
      if (bestId) setActiveId(bestId);
    };

    const observer = new IntersectionObserver(
      () => updateFromScroll(),
      { root, rootMargin: '-12% 0px -55% 0px', threshold: [0, 0.15, 0.5] },
    );

    const observeAll = (): void => {
      observer.disconnect();
      for (const el of findTargets()) observer.observe(el);
    };
    observeAll();
    updateFromScroll();

    root.addEventListener('scroll', updateFromScroll, { passive: true });
    const mut = new MutationObserver(() => observeAll());
    mut.observe(root, { childList: true, subtree: true });

    return () => {
      observer.disconnect();
      mut.disconnect();
      root.removeEventListener('scroll', updateFromScroll);
    };
  }, [containerRef, sections]);

  const jumpTo = useCallback(
    (id: string) => {
      const root = containerRef.current;
      if (!root) return;
      const isMobile = typeof window !== 'undefined' && window.innerWidth <= 768;
      if (isMobile) {
        const sheet = root.classList.contains('panel--inspector') ? 'inspector' : 'tools';
        window.dispatchEvent(new CustomEvent('sal:open-mobile-sheet', { detail: { sheet } }));
      }
      const scrollNow = () => {
        const target = root.querySelector<HTMLElement>(`[data-rail-section="${id}"]`);
        if (!target) return;
        // Auto-expand collapsed disclosure targets (e.g. Reference, Program, Formulas, Satellites).
        if (target instanceof HTMLDetailsElement && !target.open) target.open = true;
        else {
          const innerDetails = target.querySelector<HTMLDetailsElement>(':scope > details');
          if (innerDetails && !innerDetails.open) innerDetails.open = true;
        }
        const rootRect = root.getBoundingClientRect();
        const targetRect = target.getBoundingClientRect();
        const nextTop = Math.max(0, root.scrollTop + (targetRect.top - rootRect.top) - (isMobile ? 48 : 12));
        setActiveId(id);
        manualLockUntilRef.current = performance.now() + 750;
        const reduced = isReducedMotionActive(reduceMotion);
        root.scrollTo({ top: nextTop, behavior: reduced ? 'auto' : 'smooth' });

        // Highlight pulse (~650ms) gives crisp feedback even when the target is already in view.
        if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
        if (pulsedElRef.current && pulsedElRef.current !== target) {
          pulsedElRef.current.classList.remove('is-rail-pulse');
        }
        target.classList.remove('is-rail-pulse');
        void target.offsetWidth;
        target.classList.add('is-rail-pulse');
        pulsedElRef.current = target;
        pulseTimerRef.current = window.setTimeout(() => {
          target.classList.remove('is-rail-pulse');
          if (pulsedElRef.current === target) pulsedElRef.current = null;
          pulseTimerRef.current = null;
        }, 650);
      };
      if (isMobile) {
        window.requestAnimationFrame(scrollNow);
      } else {
        scrollNow();
      }
    },
    [containerRef, reduceMotion],
  );

  const scrubAt = useCallback(
    (clientY: number) => {
      const track = trackRef.current;
      if (!track || sections.length === 0) return;
      const rect = track.getBoundingClientRect();
      if (rect.height <= 0) return;
      const ratio = Math.max(0, Math.min(0.9999, (clientY - rect.top) / rect.height));
      const idx = Math.min(sections.length - 1, Math.floor(ratio * sections.length));
      const target = sections[idx];
      if (target && target.id !== activeId) jumpTo(target.id);
    },
    [sections, activeId, jumpTo],
  );

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if (typeof window !== 'undefined' && window.innerWidth <= 768) return;
    setScrubbing(true);
    e.currentTarget.setPointerCapture(e.pointerId);
    scrubAt(e.clientY);
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!scrubbing) return;
    scrubAt(e.clientY);
  };

  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!scrubbing) return;
    setScrubbing(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  if (sections.length < 2) return null;

  return (
    <div className="edge-rail-anchor" aria-hidden={false}>
      <nav
        ref={trackRef}
        className={`edge-rail${hovered || scrubbing ? ' is-expanded' : ''}`}
        aria-label={ariaLabel}
        data-testid={testId}
        onPointerEnter={() => setHovered(true)}
        onPointerLeave={() => {
          setHovered(false);
          setScrubbing(false);
        }}
        onFocus={() => setHovered(true)}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setHovered(false);
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        {sections.map((section) => {
          const active = section.id === activeId;
          return (
            <button
              key={section.id}
              type="button"
              className={`edge-rail__item${active ? ' is-active' : ''}`}
              aria-current={active ? 'location' : undefined}
              aria-label={section.label}
              title={section.label}
              data-testid={`${testId}-item-${section.id}`}
              onClick={(e) => {
                e.stopPropagation();
                jumpTo(section.id);
              }}
            >
              <span className="edge-rail__label">{section.label}</span>
              <span className="edge-rail__icon" aria-hidden="true">
                {section.icon}
              </span>
              <span className="edge-rail__dot" aria-hidden="true" />
            </button>
          );
        })}
      </nav>
    </div>
  );
}
