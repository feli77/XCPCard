import './scrollboard.css';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ScrollboardState } from '../game/scrollboard';
import { sound } from './audio';

type MedalZone = 'gold' | 'silver' | 'bronze' | null;
type ActiveMedalZone = Exclude<MedalZone, null>;

const MEDAL_TIER: Record<ActiveMedalZone, number> = {
  bronze: 1,
  silver: 2,
  gold: 3,
};

const MEDAL_TAG: Record<ActiveMedalZone, string> = {
  gold: '金',
  silver: '银',
  bronze: '铜',
};

const MEDAL_BANNER: Record<ActiveMedalZone, string> = {
  gold: '晋升金牌区！',
  silver: '晋升银牌区！',
  bronze: '晋升铜牌区！',
};

function getMedalZone(rank: number, total: number): MedalZone {
  if (total <= 0) return null;
  const percentile = rank / total;
  if (percentile <= 0.1) return 'gold';
  if (percentile <= 0.3) return 'silver';
  if (percentile <= 0.6) return 'bronze';
  return null;
}

function medalTier(zone: MedalZone): number {
  return zone ? MEDAL_TIER[zone] : 0;
}

interface ScrollboardModalProps {
  state: ScrollboardState;
  onStep: () => void;
  onFinish: () => void;
  onComplete: () => void;
}

export function ScrollboardModal({ state, onStep, onFinish, onComplete }: ScrollboardModalProps) {
  const [autoPlay, setAutoPlay] = useState(false);
  const [finishMedalUpgrade, setFinishMedalUpgrade] = useState<ActiveMedalZone | null>(null);
  const lastRevealedCount = useRef(state.revealedCount);
  const resolvingRowRef = useRef<HTMLTableRowElement | null>(null);
  const tableWrapRef = useRef<HTMLDivElement | null>(null);
  const rowElsRef = useRef<Record<string, HTMLTableRowElement | null>>({});
  const prevTopsRef = useRef<Record<string, number>>({});
  const prevOrderRef = useRef<string[]>([]);
  const prevScrollTopRef = useRef(0);

  const { lastReveal } = state;
  const playerRow = state.rows.find(row => row.player);
  const playerZone = playerRow ? getMedalZone(playerRow.rank, state.rows.length) : null;

  const directMedalUpgrade: ActiveMedalZone | null =
    lastReveal &&
    playerRow &&
    playerZone &&
    lastReveal.teamId === playerRow.id &&
    medalTier(getMedalZone(lastReveal.newRank, state.rows.length)) >
      medalTier(getMedalZone(lastReveal.oldRank, state.rows.length))
      ? playerZone
      : null;

  const prevPlayerTierRef = useRef(medalTier(playerZone));
  const activeMedalUpgrade = directMedalUpgrade ?? finishMedalUpgrade;

  useEffect(() => {
    if (state.done && autoPlay) setAutoPlay(false);
  }, [state.done, autoPlay]);

  useEffect(() => {
    if (!autoPlay || state.done) return;
    const timer = window.setTimeout(() => {
      onStep();
    }, 440);
    return () => clearTimeout(timer);
  }, [autoPlay, state.done, state.revealedCount, onStep]);

  useEffect(() => {
    const nextTier = medalTier(playerZone);
    const prevTier = prevPlayerTierRef.current;
    prevPlayerTierRef.current = nextTier;

    if (state.revealedCount <= lastRevealedCount.current) return;
    lastRevealedCount.current = state.revealedCount;

    const upgraded = nextTier > prevTier && playerZone !== null;
    setFinishMedalUpgrade(upgraded && !directMedalUpgrade ? playerZone : null);

    if (upgraded) {
      sound('medal');
      return;
    }
    if (!state.lastReveal) return;
    if (state.lastReveal.result === 'AC') {
      sound(state.lastReveal.newRank < state.lastReveal.oldRank ? 'AC' : 'synergy');
    } else {
      sound('WA');
    }
  }, [state.revealedCount, state.lastReveal, playerZone, directMedalUpgrade]);

  useLayoutEffect(() => {
    const wrap = tableWrapRef.current;
    const scrollTop = wrap ? wrap.scrollTop : 0;
    const scrollDelta = scrollTop - prevScrollTopRef.current;

    const nextTops: Record<string, number> = {};
    const nextOrder = state.rows.map(r => r.id);
    const orderChanged =
      prevOrderRef.current.length === nextOrder.length &&
      nextOrder.some((id, idx) => prevOrderRef.current[idx] !== id);

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    for (const row of state.rows) {
      const el = rowElsRef.current[row.id];
      if (!el) continue;
      el.style.transition = '';
      el.style.transform = '';
      nextTops[row.id] = el.getBoundingClientRect().top;
    }

    const cleanups: (() => void)[] = [];
    if (orderChanged && !reducedMotion) {
      const moved: HTMLTableRowElement[] = [];
      for (const row of state.rows) {
        const el = rowElsRef.current[row.id];
        const prevTop = prevTopsRef.current[row.id];
        const nextTop = nextTops[row.id];
        if (!el || prevTop === undefined || nextTop === undefined) continue;
        const dy = prevTop - scrollDelta - nextTop;
        if (Math.abs(dy) >= 1) {
          el.style.transition = 'none';
          el.style.transform = `translateY(${dy}px)`;
          moved.push(el);
        }
      }

      if (moved.length > 0) {
        void moved[0].getBoundingClientRect();
        for (const el of moved) {
          el.style.transition = 'transform 360ms cubic-bezier(0.22, 1, 0.36, 1)';
          el.style.transform = 'translateY(0)';
          const onEnd = (e: TransitionEvent) => {
            if (e.target !== el || e.propertyName !== 'transform') return;
            el.style.transition = '';
            el.style.transform = '';
            el.removeEventListener('transitionend', onEnd);
          };
          el.addEventListener('transitionend', onEnd);
          cleanups.push(() => el.removeEventListener('transitionend', onEnd));
        }
      }
    }

    prevTopsRef.current = nextTops;
    prevOrderRef.current = nextOrder;
    prevScrollTopRef.current = scrollTop;

    return () => {
      for (const fn of cleanups) fn();
    };
  }, [state.rows]);

  useEffect(() => {
    if (state.done || !state.currentTeamId) return;
    resolvingRowRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [state.currentTeamId, state.revealedCount, state.done]);

  return (
    <div className="modal-backdrop scrollboard-backdrop">
      <section className="scrollboard-modal" aria-label="ICPC 赛后滚榜">
        <div className="scrollboard-header">
          <div>
            <span className="eyebrow">FROZEN STANDINGS REVEAL · 赛后滚榜</span>
            <h2>
              终榜揭晓
              <small>
                {state.revealedCount} / {state.totalPending} 已揭晓
              </small>
            </h2>
          </div>
          {playerRow && (
            <div className="scrollboard-player-pill">
              <span>当前排名</span>
              <b>#{playerRow.rank}</b>
              <small>{playerRow.solved} AC · {Math.floor(playerRow.penalty)}</small>
            </div>
          )}
        </div>

        <div
          className={`scrollboard-ticker ${lastReveal ? `reveal-${lastReveal.result}` : ''} ${state.done ? 'is-done' : ''} ${
            activeMedalUpgrade ? `is-medal-upgrade medal-zone-${activeMedalUpgrade}` : ''
          }`}
        >
          {lastReveal ? (
            <>
              <span className={`reveal-badge ${lastReveal.result}`}>{lastReveal.result}</span>
              <strong>{lastReveal.teamName}</strong>
              <span className="reveal-problem">题 {lastReveal.label}</span>
              {activeMedalUpgrade && (
                <span className={`ticker-medal-banner zone-${activeMedalUpgrade}`}>
                  {MEDAL_BANNER[activeMedalUpgrade]}
                </span>
              )}
              {lastReveal.newRank < lastReveal.oldRank ? (
                <span className="rank-jump">
                  #{lastReveal.oldRank} → #{lastReveal.newRank} ↑
                </span>
              ) : (
                <span className="rank-hold">排名 #{lastReveal.newRank}</span>
              )}
            </>
          ) : state.done ? (
            <span>封榜期间无待揭晓提交，终榜已定格。</span>
          ) : (
            <span>封榜时刻的悬念从榜尾开始逐格揭晓。</span>
          )}
        </div>

        <div ref={tableWrapRef} className="scrollboard-table-wrap">
          <table className="scrollboard-table">
            <thead>
              <tr>
                <th>#</th>
                <th>队伍</th>
                <th>AC</th>
                <th>罚时</th>
                {state.problemLabels.map(label => (
                  <th key={label} className="sb-prob-col">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {state.rows.map((row, rowIdx) => {
                const isResolving = !state.done && row.id === state.currentTeamId;
                const jumped = lastReveal?.teamId === row.id && lastReveal.newRank < lastReveal.oldRank;
                const medalZone = getMedalZone(row.rank, state.rows.length);
                const prevRowZone =
                  rowIdx > 0 ? getMedalZone(state.rows[rowIdx - 1].rank, state.rows.length) : medalZone;
                const isZoneDivider = rowIdx > 0 && prevRowZone !== medalZone;

                return (
                  <tr
                    key={row.id}
                    data-team-id={row.id}
                    ref={el => {
                      if (el) {
                        rowElsRef.current[row.id] = el;
                      } else {
                        delete rowElsRef.current[row.id];
                      }
                      if (isResolving) {
                        resolvingRowRef.current = el;
                      }
                    }}
                    className={`${row.player ? 'is-player' : ''} ${isResolving ? 'is-resolving' : ''} ${jumped ? 'just-jumped' : ''} ${
                      medalZone ? `sb-zone-${medalZone}` : ''
                    } ${isZoneDivider ? 'sb-zone-divider' : ''}`}
                  >
                    <td className="sb-rank">
                      <span className="sb-rank-inner">
                        <span>{row.rank.toString().padStart(2, '0')}</span>
                        {medalZone && (
                          <span className={`sb-medal-tag zone-${medalZone}`}>{MEDAL_TAG[medalZone]}</span>
                        )}
                      </span>
                    </td>
                    <td className="sb-team">
                      <span>{row.name}</span>
                      {row.player && <i className="sb-you">YOU</i>}
                    </td>
                    <td className="sb-solved">{row.solved}</td>
                    <td className="sb-penalty">{Math.floor(row.penalty)}</td>
                    {row.problems.map((cell, idx) => {
                      const isTarget = isResolving && idx === state.currentProblemIndex;
                      const isJustRevealed = lastReveal?.teamId === row.id && lastReveal.problemIndex === idx;
                      const cellClass =
                        cell.frozenPending > 0
                          ? 'cell-frozen'
                          : cell.result === 'AC'
                            ? cell.firstBlood
                              ? 'cell-fb'
                              : 'cell-ac'
                            : cell.result === 'WA'
                              ? 'cell-wa'
                              : 'cell-empty';
                      return (
                        <td
                          key={idx}
                          className={`sb-cell ${cellClass} ${isTarget ? 'cell-target' : ''} ${isJustRevealed ? 'cell-just-revealed' : ''}`}
                        >
                          {cell.frozenPending > 0 ? (
                            <span>{cell.attempts > 0 ? `${cell.attempts}+` : ''}{cell.frozenPending}?</span>
                          ) : cell.result === 'AC' ? (
                            <span>
                              {Math.floor(cell.time!)}′
                              {cell.attempts > 1 ? <small>+{cell.attempts - 1}</small> : null}
                            </span>
                          ) : cell.result === 'WA' ? (
                            <span>-{cell.attempts}</span>
                          ) : (
                            <span>·</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="scrollboard-actions">
          <button
            type="button"
            className={`secondary ${autoPlay ? 'is-active' : ''}`}
            disabled={state.done}
            onClick={() => setAutoPlay(prev => !prev)}
          >
            {autoPlay ? '⏸ 暂停自动' : '▶ 自动滚榜'}
          </button>
          <div className="scrollboard-actions-right">
            {!state.done ? (
              <>
                <button type="button" className="secondary" onClick={onFinish}>
                  跳过直达终榜
                </button>
                <button type="button" className="primary" onClick={onStep}>
                  揭晓下一题 →
                </button>
              </>
            ) : (
              <button type="button" className="primary" onClick={onComplete}>
                查看结算 →
              </button>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
