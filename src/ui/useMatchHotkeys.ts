import { useEffect, useRef } from 'react';
import type { Match } from '../game/types';

export interface MatchHotkeysOptions {
  enabled: boolean;
  paused: boolean;
  status: Match['status'];
  problemCount: number;
  viewProblem: number;
  hasSelection: boolean;
  canSubmit: boolean;
  onTogglePause: () => void;
  onChangeSpeed: (speed: 0.5 | 1 | 2 | 4) => void;
  onSubmit: () => void;
  onChooseProblem: (index: number) => void;
  onClearSelection: () => void;
}

const SPEED_KEYS: Record<string, 0.5 | 1 | 2 | 4> = {
  '1': 0.5,
  '2': 1,
  '3': 2,
  '4': 4,
};

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return target instanceof HTMLElement && target.isContentEditable;
}

function isButtonTarget(target: EventTarget | null): boolean {
  return target instanceof Element && !!target.closest('button, [role="button"]');
}

/**
 * Registers keyboard shortcuts for match control (pause, speed, submit, problem switching, selection clear).
 */
export function useMatchHotkeys(options: MatchHotkeysOptions) {
  const optionsRef = useRef(options);
  optionsRef.current = options;

  useEffect(() => {
    if (!options.enabled || options.status !== 'playing') return;

    const handleKeyDown = (event: KeyboardEvent) => {
      const current = optionsRef.current;
      if (!current.enabled || current.status !== 'playing') return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (isEditableTarget(event.target)) return;

      if (event.key === ' ') {
        if (event.repeat || isButtonTarget(event.target)) return;
        event.preventDefault();
        current.onTogglePause();
        return;
      }

      if (event.key in SPEED_KEYS) {
        event.preventDefault();
        current.onChangeSpeed(SPEED_KEYS[event.key]);
        return;
      }

      if (event.key === 'Enter') {
        if (event.repeat || isButtonTarget(event.target)) return;
        if (!current.paused && current.canSubmit) {
          event.preventDefault();
          current.onSubmit();
        }
        return;
      }

      if (event.key === 'w' || event.key === 'W' || event.key === 'ArrowUp') {
        if (current.problemCount <= 0) return;
        event.preventDefault();
        current.onChooseProblem((current.viewProblem - 1 + current.problemCount) % current.problemCount);
        return;
      }

      if (event.key === 's' || event.key === 'S' || event.key === 'ArrowDown') {
        if (current.problemCount <= 0) return;
        event.preventDefault();
        current.onChooseProblem((current.viewProblem + 1) % current.problemCount);
        return;
      }

      if (event.key === 'Escape' && current.hasSelection) {
        event.preventDefault();
        current.onClearSelection();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [options.enabled, options.status]);
}
