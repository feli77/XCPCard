import { useEffect, useRef } from 'react';
import type { Match, Problem } from '../game/types';
import { sound } from './audio';
import './match-modules.css';

interface JudgingOverlayProps {
  judging?: Problem['judging'];
  feedback?: Match['feedback'];
  viewProblem: number;
  paused: boolean;
}

const CASE_COUNT = 8;

/**
 * Renders the live 8-testcase judging progress bar or the post-judging verdict stamp toast.
 */
export function JudgingOverlay({ judging, feedback, viewProblem, paused }: JudgingOverlayProps) {
  const progress = judging
    ? judging.duration > 0
      ? Math.max(0, Math.min(1, (judging.duration - judging.remaining) / judging.duration))
      : 1
    : 0;
  const litCount = judging ? Math.min(CASE_COUNT, Math.max(0, Math.floor(progress * CASE_COUNT))) : 0;

  const prevRef = useRef<{
    viewProblem: number;
    attempt: NonNullable<Problem['judging']>['attempt'] | null;
    litCount: number;
  }>({
    viewProblem,
    attempt: null,
    litCount: 0,
  });

  useEffect(() => {
    if (!judging) {
      prevRef.current = { viewProblem, attempt: null, litCount: 0 };
      return;
    }
    const prev = prevRef.current;
    const sameJudge = prev.viewProblem === viewProblem && prev.attempt === judging.attempt;
    const prevLit = sameJudge ? prev.litCount : 0;
    if (!paused && litCount > prevLit) {
      sound('tick');
    }
    prevRef.current = { viewProblem, attempt: judging.attempt, litCount };
  }, [judging, litCount, paused, viewProblem]);

  if (judging) {
    return (
      <div className="judge-toast judging-toast" role="status">
        <b>JUDGING</b>
        <div className="judging-cases" aria-label={`测试点进度 ${litCount}/${CASE_COUNT}`}>
          {Array.from({ length: CASE_COUNT }, (_, index) => {
            const passed = index < litCount;
            const running = !paused && index === litCount && litCount < CASE_COUNT;
            return (
              <span
                key={index}
                className={`judging-case ${passed ? 'is-passed' : ''} ${running ? 'is-running' : ''}`}
                title={`#${index + 1}`}
              />
            );
          })}
        </div>
        <span>{paused ? '判题已暂停' : '评测机正在运行……'}</span>
      </div>
    );
  }

  if (feedback && feedback.problem === viewProblem) {
    const verdict = feedback.verdict ?? feedback.result;
    return (
      <div key={feedback.id} className={`judge-toast ${feedback.result} verdict-badge-${verdict}`}>
        <b>{verdict}</b>
        <span>{feedback.text}</span>
      </div>
    );
  }

  return null;
}
