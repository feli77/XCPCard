import { useEffect, useRef, useState } from 'react';
import type { ScrollboardState } from '../game/scrollboard';
import { sound } from './audio';

interface ScrollboardModalProps {
  state: ScrollboardState;
  onStep: () => void;
  onFinish: () => void;
  onComplete: () => void;
}

export function ScrollboardModal({ state, onStep, onFinish, onComplete }: ScrollboardModalProps) {
  const [autoPlay, setAutoPlay] = useState(false);
  const lastRevealedCount = useRef(state.revealedCount);
  const resolvingRowRef = useRef<HTMLTableRowElement | null>(null);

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
    if (state.revealedCount <= lastRevealedCount.current) return;
    lastRevealedCount.current = state.revealedCount;
    if (!state.lastReveal) return;
    if (state.lastReveal.result === 'AC') {
      sound(state.lastReveal.newRank < state.lastReveal.oldRank ? 'AC' : 'synergy');
    } else {
      sound('WA');
    }
  }, [state.revealedCount, state.lastReveal]);

  useEffect(() => {
    resolvingRowRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [state.currentTeamId, state.revealedCount]);

  const { lastReveal } = state;
  const playerRow = state.rows.find(row => row.player);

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

        <div className={`scrollboard-ticker ${lastReveal ? `reveal-${lastReveal.result}` : ''} ${state.done ? 'is-done' : ''}`}>
          {lastReveal ? (
            <>
              <span className={`reveal-badge ${lastReveal.result}`}>{lastReveal.result}</span>
              <strong>{lastReveal.teamName}</strong>
              <span className="reveal-problem">题 {lastReveal.label}</span>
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

        <div className="scrollboard-table-wrap">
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
              {state.rows.map(row => {
                const isResolving = !state.done && row.id === state.currentTeamId;
                const jumped = lastReveal?.teamId === row.id && lastReveal.newRank < lastReveal.oldRank;
                return (
                  <tr
                    key={row.id}
                    ref={isResolving ? resolvingRowRef : undefined}
                    className={`${row.player ? 'is-player' : ''} ${isResolving ? 'is-resolving' : ''} ${jumped ? 'just-jumped' : ''}`}
                  >
                    <td className="sb-rank">{row.rank.toString().padStart(2, '0')}</td>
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
