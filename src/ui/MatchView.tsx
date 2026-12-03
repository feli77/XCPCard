import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { contestModifiers } from '../content/modifiers';
import { uiText } from '../content/text';
import type { CardDefinition, CardTag, Category } from '../content/types';
import { canQueueSubmit, cardById, fatigueLevel, standings } from '../game/engine';
import { evaluateTable } from '../game/scoring';
import type { Action, Match, Problem, Standing, TableCard } from '../game/types';
import { sound } from './audio';
import { Card } from './Card';
import { CardPile } from './CardPile';
import { ContestCountdown } from './ContestCountdown';
import { DeckDialog } from './DeckDialog';
import { JudgingOverlay } from './JudgingOverlay';
import { PixelArt } from './PixelArt';
import { TableSynergyLinks } from './TableSynergyLinks';
import { useCardDrag } from './useCardDrag';
import { useCardLayout } from './useCardLayout';
import { useCardTransfers } from './useCardTransfers';
import { useMatchHotkeys } from './useMatchHotkeys';

export type MatchSpeed = 0.5 | 1 | 2 | 4;

interface MatchViewProps {
  match: Match;
  onDialogChange: (open: boolean) => void;
  speed: MatchSpeed;
  viewProblem: number;
  selected: string[];
  onCommand: (action: Action) => void;
  onChooseProblem: (index: number) => void;
  onToggleSelected: (uid: string) => void;
  onTogglePause: () => void;
  onChangeSpeed: (speed: MatchSpeed) => void;
}

const timeText = (value: number) =>
  `${Math.floor(value / 60).toString().padStart(2, '0')}:${Math.floor(value % 60).toString().padStart(2, '0')}`;
const verdicts = ['AC', 'WA'] as const;
const judgingVerdict = (judging: Problem['judging']) =>
  judging ? verdicts[Math.floor(Math.round(judging.duration - judging.remaining) / 250) % verdicts.length] : undefined;
const speeds: readonly MatchSpeed[] = [0.5, 1, 2, 4];

function matchesTagOrCategory(
  card: CardDefinition,
  by: 'tag' | 'category',
  target: CardTag | Category | undefined,
): boolean {
  if (!target || card.type !== 'algorithm') return false;
  return by === 'tag'
    ? Boolean(card.tags?.includes(target as CardTag))
    : card.categories.includes(target as Category);
}

/** Checks whether playing a hand card can trigger a synergy with the current table state. */
function hasHandSynergy(card: CardDefinition, problem: Problem): boolean {
  const tableCards = problem.table
    .map(inst => ({ inst, def: cardById[inst.cardId] }))
    .filter((entry): entry is { inst: Problem['table'][number]; def: CardDefinition } => Boolean(entry.def));

  if (card.ability?.kind === 'requires-left') {
    const ability = card.ability;
    const matched = tableCards.some(({ def }) => {
      if (def.type !== 'algorithm') return false;
      return (
        (ability.tag && def.tags?.includes(ability.tag)) ||
        (ability.category && def.categories.includes(ability.category)) ||
        (!ability.tag && !ability.category)
      );
    });
    if (matched) return true;
  }

  if (card.type === 'algorithm') {
    for (let i = 0; i < tableCards.length; i++) {
      const { def } = tableCards[i];
      if (def.ability?.kind !== 'boost-right') continue;
      if (def.ability.scope === 'next') {
        const consumed = tableCards.slice(i + 1).some(later => later.def.type === 'algorithm');
        if (consumed) continue;
      }
      if (!def.ability.category || card.categories.includes(def.ability.category)) {
        return true;
      }
    }
  }

  if (card.ability?.kind === 'synergy') {
    const ability = card.ability;
    const target = ability.target ?? (ability.by === 'tag' ? card.tags?.[0] : card.categories[0]);
    if (tableCards.some(({ def }) => matchesTagOrCategory(def, ability.by, target))) {
      return true;
    }
  }

  if (card.type === 'algorithm') {
    const matchedTableSynergy = tableCards.some(({ def }) => {
      if (def.ability?.kind !== 'synergy') return false;
      const ability = def.ability;
      const target = ability.target ?? (ability.by === 'tag' ? def.tags?.[0] : def.categories[0]);
      return matchesTagOrCategory(card, ability.by, target);
    });
    if (matchedTableSynergy) return true;
  }

  if (card.effect?.kind === 'blueprint') {
    if (tableCards.some(({ inst, def }) => inst.active && def.type === 'algorithm')) {
      return true;
    }
  }

  if (card.effect?.kind === 'precise-debug') {
    if (problem.attempts.some(attempt => attempt.result !== 'AC')) {
      return true;
    }
  }

  return false;
}

interface ScorePreview {
  totalScore: number;
  delta: number;
  riskHints: { label: string; delta: number }[];
}

/** Projects score and risk deltas for pending hand selection or table card reorder. */
function computeScorePreview(
  match: Match,
  problem: Problem,
  viewProblem: number,
  evalResult: ReturnType<typeof evaluateTable>,
  selected: string[],
  remainingSlots: number,
  dragged: { from: 'hand' | 'table'; uid: string; uids: string[] } | null,
  hoverReorderIndex: number | null,
  read: boolean,
): ScorePreview | null {
  if (!read || problem.acTime !== null || viewProblem !== match.currentProblem) return null;

  let previewTable: TableCard[] | null = null;
  if (dragged?.from === 'table' && hoverReorderIndex !== null) {
    const fromIndex = problem.table.findIndex(card => card.uid === dragged.uid);
    if (fromIndex === -1) return null;
    const nextTable = problem.table.slice();
    const [moved] = nextTable.splice(fromIndex, 1);
    const toIndex = Math.max(0, Math.min(nextTable.length, hoverReorderIndex));
    if (toIndex === fromIndex) return null;
    nextTable.splice(toIndex, 0, moved);
    previewTable = nextTable;
  } else if (selected.length > 0 && selected.length <= remainingSlots) {
    const added: TableCard[] = [...new Set(selected)]
      .map(uid => match.hand.find(card => card.uid === uid))
      .filter((card): card is NonNullable<typeof card> => Boolean(card))
      .map(card => {
        const def = cardById[card.cardId];
        return {
          uid: card.uid,
          cardId: card.cardId,
          progress: def?.time ?? 1,
          duration: def?.time ?? 1,
          active: true,
        };
      });
    if (added.length) previewTable = [...problem.table, ...added];
  }

  if (!previewTable) return null;

  const previewProblem: Problem = { ...problem, table: previewTable };
  const previewMatch: Match = {
    ...match,
    problems: match.problems.map((p, idx) => (idx === viewProblem ? previewProblem : p)),
  };
  const previewEval = evaluateTable(previewMatch, viewProblem);
  const delta = previewEval.totalScore - evalResult.totalScore;
  const riskHints = (
    [
      ['TLE', Math.round((previewEval.risks.tle - evalResult.risks.tle) * 100)],
      ['MLE', Math.round((previewEval.risks.mle - evalResult.risks.mle) * 100)],
      ['RE', Math.round((previewEval.risks.re - evalResult.risks.re) * 100)],
    ] as const
  )
    .filter(([, change]) => Math.abs(change) >= 3)
    .map(([label, change]) => ({ label, delta: change }));

  return { totalScore: previewEval.totalScore, delta, riskHints };
}

export function MatchView({
  match,
  speed,
  viewProblem,
  selected,
  onDialogChange,
  onCommand,
  onChooseProblem,
  onToggleSelected,
  onTogglePause,
  onChangeSpeed,
}: MatchViewProps) {
  const root = useRef<HTMLElement>(null);
  const tableDeskRef = useRef<HTMLDivElement>(null);
  const [deckOpen, setDeckOpen] = useState(false);
  const [comboPopTick, setComboPopTick] = useState(0);
  const [hoverReorderIndex, setHoverReorderIndex] = useState<number | null>(null);
  useEffect(() => {
    onDialogChange(deckOpen);
    return () => onDialogChange(false);
  }, [deckOpen, onDialogChange]);

  const captureCards = useCardTransfers(match, root);
  useCardLayout(root);

  const leaderboard = standings(match, { respectFreeze: true });
  const player = leaderboard.find(team => team.player)!;
  const problem = match.problems[viewProblem];
  const judging = problem.judging;
  const verdict = judgingVerdict(judging) ?? problem.lastVerdict ?? problem.attempts.at(-1)?.result;
  const read = problem.readProgress >= problem.readTime;
  const evalResult = evaluateTable(match, viewProblem);
  const waitingForCards = problem.table.some(card => !card.active);
  const isCodingHere = match.codingProblems.includes(viewProblem);
  const submitQueued = problem.submitQueued;
  const remainingSlots = Math.max(0, match.tableLimit - problem.table.length);
  const submitDisabled =
    match.paused || !canQueueSubmit(match, viewProblem) || submitQueued || viewProblem !== match.currentProblem;

  const fatigue = fatigueLevel(match);
  const isFrozen = match.freezeTime !== null && match.time >= match.freezeTime;
  const activeCoffee = match.globalEffects.coffee && match.globalEffects.coffee.expiresAt > match.time
    ? match.globalEffects.coffee : null;
  const activeDraw = match.globalEffects.draw && match.globalEffects.draw.expiresAt > match.time
    ? match.globalEffects.draw : null;
  const activeFastIo = match.globalEffects.fastIo && match.globalEffects.fastIo.expiresAt > match.time
    ? match.globalEffects.fastIo : null;
  const activeDualCoding = match.globalEffects.dualCoding && match.globalEffects.dualCoding.expiresAt > match.time
    ? match.globalEffects.dualCoding : null;
  const fastReadsRemaining = match.globalEffects.fastReadsRemaining ?? 0;

  const prevSynergy = useRef({ matchId: match.id, viewProblem, count: evalResult.synergyNotes.length });
  useEffect(() => {
    const prev = prevSynergy.current;
    const count = evalResult.synergyNotes.length;
    if (prev.matchId === match.id && prev.viewProblem === viewProblem && !match.paused && count > prev.count) {
      sound('synergy');
    }
    prevSynergy.current = { matchId: match.id, viewProblem, count };
  }, [match.id, match.paused, viewProblem, evalResult.synergyNotes.length]);

  const prevCombo = useRef({ matchId: match.id, viewProblem, comboMult: evalResult.comboMult });
  useEffect(() => {
    const prev = prevCombo.current;
    if (
      prev.matchId === match.id &&
      prev.viewProblem === viewProblem &&
      !match.paused &&
      evalResult.comboMult > prev.comboMult + 1e-6
    ) {
      sound('combo-up');
      setComboPopTick(tick => tick + 1);
    }
    prevCombo.current = { matchId: match.id, viewProblem, comboMult: evalResult.comboMult };
  }, [match.id, match.paused, viewProblem, evalResult.comboMult]);

  const { dragged, startDrag, onClickCapture, onPointerDownCapture } = useCardDrag<{
    from: 'hand' | 'table';
    uid: string;
    uids: string[];
  }>((transfer, target, point) => {
    if (match.paused) return false;
    const uids = transfer.uids;
    if (!uids.length) return false;
    captureCards({ skipPlay: true });
    if (
      target === 'table' &&
      transfer.from === 'hand' &&
      !judging &&
      read &&
      problem.acTime === null &&
      viewProblem === match.currentProblem &&
      uids.length <= remainingSlots
    ) {
      onCommand({ type: 'play', uids, problem: viewProblem });
    } else if (target === 'table' && transfer.from === 'table' && !judging) {
      const slots = Array.from(root.current!.querySelectorAll<HTMLElement>('.table-card-slot')).filter(
        slot => slot.dataset.cardSlot !== transfer.uid,
      );
      const toIndex = slots.filter(slot => {
        const bounds = slot.getBoundingClientRect();
        return point.x > bounds.left + bounds.width / 2;
      }).length;
      onCommand({ type: 'reorder-table', uid: transfer.uid, toIndex, problem: viewProblem });
    } else if (target === 'discard' && (transfer.from === 'hand' || !judging)) {
      onCommand(
        transfer.from === 'hand'
          ? { type: 'discard-hand', uids }
          : { type: 'discard-table', uids, problem: viewProblem },
      );
    } else {
      return false;
    }
    return true;
  });

  const drawInterval = activeDraw ? activeDraw.interval : 4;
  const tlePercent = Math.round(evalResult.risks.tle * 100);
  const mlePercent = Math.round(evalResult.risks.mle * 100);
  const rePercent = Math.round(evalResult.risks.re * 100);

  useEffect(() => {
    if (dragged?.from !== 'table') {
      setHoverReorderIndex(null);
      return;
    }
    const onMove = (event: globalThis.PointerEvent) => {
      const desk = tableDeskRef.current;
      if (!desk) {
        setHoverReorderIndex(null);
        return;
      }
      const rect = desk.getBoundingClientRect();
      const inside =
        event.clientX >= rect.left &&
        event.clientX <= rect.right &&
        event.clientY >= rect.top &&
        event.clientY <= rect.bottom;
      if (!inside) {
        setHoverReorderIndex(null);
        return;
      }
      const slots = Array.from(desk.querySelectorAll<HTMLElement>('.table-card-slot')).filter(
        slot => slot.dataset.cardSlot !== dragged.uid,
      );
      const toIndex = slots.filter(slot => {
        const bounds = slot.getBoundingClientRect();
        return event.clientX > bounds.left + bounds.width / 2;
      }).length;
      setHoverReorderIndex(toIndex);
    };
    window.addEventListener('pointermove', onMove);
    return () => window.removeEventListener('pointermove', onMove);
  }, [dragged]);

  const scorePreview = computeScorePreview(
    match,
    problem,
    viewProblem,
    evalResult,
    selected,
    remainingSlots,
    dragged,
    hoverReorderIndex,
    read,
  );

  useMatchHotkeys({
    enabled: !deckOpen,
    paused: match.paused,
    status: match.status,
    problemCount: match.problems.length,
    viewProblem,
    hasSelection: selected.length > 0,
    canSubmit: !submitDisabled,
    onTogglePause,
    onChangeSpeed,
    onSubmit: () => onCommand({ type: 'submit', problem: viewProblem }),
    onChooseProblem,
    onClearSelection: () => selected.forEach(uid => onToggleSelected(uid)),
  });

  return (
    <main
      className="match-page"
      ref={root}
      onClickCapture={event => {
        captureCards();
        onClickCapture(event);
      }}
      onPointerDownCapture={() => {
        captureCards();
        onPointerDownCapture();
      }}
    >
      <ContestCountdown time={match.time} />
      <div className="match-toolbar">
        <div className="clock-block">
          <span className="tiny-label">CONTEST TIME</span>
          <strong>
            {timeText(match.time)}
            <small> / 05:00</small>
          </strong>
          <span className="clock-minutes">{Math.floor(match.time)} / 300 比赛分钟</span>
        </div>
        <div className="contest-progress">
          <span style={{ width: `${match.time / 3}%` }} />
        </div>
        <div className="global-effects">
          <span
            className={`status-chip coding-chip ${match.codingProblems.length > 0 ? 'is-busy' : ''}`}
            title={`当前并行编码槽位 ${match.codingProblems.length}/${match.codingSlots}`}
          >
            <PixelArt kind="keyboard" className="ui-icon" /> {match.codingProblems.length}/{match.codingSlots} 机时
          </span>
          {fatigue > 0 && (
            <span
              className="status-chip fatigue-chip"
              title={`已超出免费洗牌次数 ${fatigue} 层，新卡生效耗时 +${Math.min(120, fatigue * 12)}%`}
            >
              疲劳 Lv.{fatigue}
            </span>
          )}
          {isFrozen && (
            <span className="status-chip freeze-chip" title={uiText.match.freezeNotice}>
              <PixelArt kind="snowflake" className="ui-icon" /> 已封榜
            </span>
          )}
          {activeCoffee && (
            <span className="status-chip buff-chip" title="咖啡：卡牌耗时 −25%">
              <PixelArt kind="coffee" className="ui-icon" /> 咖啡 {Math.ceil(activeCoffee.expiresAt - match.time)}′
            </span>
          )}
          {activeDraw && (
            <span className="status-chip buff-chip" title="舞萌曲谱：抽牌间隔缩短">
              <PixelArt kind="music" className="ui-icon" /> 曲谱 {Math.ceil(activeDraw.expiresAt - match.time)}′
            </span>
          )}
          {activeFastIo && (
            <span className="status-chip buff-chip" title="快读快写：读题 −1′，首卡耗时 −20%">
              <PixelArt kind="bolt" className="ui-icon" /> 快读 {Math.ceil(activeFastIo.expiresAt - match.time)}′
            </span>
          )}
          {activeDualCoding && (
            <span className="status-chip buff-chip" title="双线程上机：同时编码 2 题">
              <PixelArt kind="cpu" className="ui-icon" /> 双线程 {Math.ceil(activeDualCoding.expiresAt - match.time)}′
            </span>
          )}
          {fastReadsRemaining > 0 && (
            <span className="status-chip buff-chip" title="读题笔记：接下来未读题仅需 1 分钟">
              <PixelArt kind="book" className="ui-icon" /> 速读 ×{fastReadsRemaining}
            </span>
          )}
          {match.modifiers?.map(id => {
            const mod = contestModifiers[id];
            if (!mod) return null;
            return (
              <span key={id} className="status-chip modifier-chip" title={mod.description}>
                {mod.name}
                {id === 'theme-focus' && match.themeCategory ? `·${match.themeCategory}` : ''}
              </span>
            );
          })}
        </div>
        <div className="player-record">
          <b>
            {player.solved}
            <span> AC</span>
          </b>
          <small>
            #{player.rank} / {leaderboard.length}
          </small>
        </div>
        <div className="toolbar-key-group">
          <div className="speed-control">
            <span className="speed-thumb" style={{ transform: `translateX(${speeds.indexOf(speed) * 100}%)` }} />
            {speeds.map(value => (
              <span key={value} className={speed === value ? 'selected' : ''}>
                {value}x
              </span>
            ))}
            <input
              type="range"
              min={0}
              max={3}
              step={1}
              value={speeds.indexOf(speed)}
              aria-label="比赛速度"
              aria-valuetext={`${speed}x`}
              disabled={match.status === 'finished'}
              onChange={event => onChangeSpeed(speeds[Number(event.currentTarget.value)])}
            />
          </div>
          <kbd className="hotkey-cap" aria-hidden="true" title="快捷键 1–4 调速">
            1-4
          </kbd>
        </div>
        <div className="toolbar-key-group">
          <button
            className={match.paused ? 'primary pause-button' : 'secondary pause-button'}
            disabled={match.status === 'finished'}
            onClick={onTogglePause}
          >
            {match.paused ? '▶ 继续比赛' : 'Ⅱ 暂停'}
          </button>
          <kbd className="hotkey-cap" aria-hidden="true" title="空格键暂停/继续">
            Space
          </kbd>
        </div>
      </div>

      <div className="arena">
        <ProblemMenu match={match} leaderboard={leaderboard} viewProblem={viewProblem} onChoose={onChooseProblem} />
        <section
          className={`table-panel ${verdict ? `verdict-${verdict}` : ''} ${judging ? 'judging' : match.feedback?.problem === viewProblem ? `feedback-${match.feedback.result}` : ''}`}
          data-card-drop="table"
          aria-busy={!!judging}
        >
          <div className="problem-heading">
            <span className="problem-letter">{problem.label}</span>
            <div>
              <h2>{problem.name}</h2>
              <p>
                {read ? (
                  <>
                    {problem.categories.map(category => (
                      <span className="category-tag" key={category}>
                        {category}
                      </span>
                    ))}
                    <span className="difficulty">
                      难度 <b>{problem.difficulty}</b>
                    </span>
                  </>
                ) : (
                  '读完题面，才能知道评测机在想什么。'
                )}
              </p>
            </div>
            <div className="problem-heading-right">
              {read && problem.acTime === null && waitingForCards && isCodingHere && (
                <span
                  className="coding-inline-pill"
                  title={`机时生效中 (${problem.table.filter(c => c.active).length} / ${problem.table.length})`}
                >
                  <PixelArt kind="keyboard" className="ui-icon" /> 正在敲代码
                </span>
              )}
              <span className="table-caption">
                PROBLEM DESK · {problem.table.length} / {match.tableLimit}
              </span>
            </div>
          </div>

          {match.paused && (
            <div className="pause-banner" role="status">
              已暂停：可自由翻看各题题面与榜单，切 0.5x 可慢放操作
            </div>
          )}

          {problem.acTime !== null ? (
            <div className="solved-desk">
              <div className="ac-stamp">ACCEPTED</div>
              <div className="balloons">
                <i />
                <i />
                <i />
              </div>
              <h3>过了，别碰它。</h3>
              <p>
                {Math.floor(problem.acTime)} 分钟 · {problem.attempts.filter(attempt => attempt.result === 'WA').length}{' '}
                次未通过
              </p>
              <span>看看下一道题？</span>
            </div>
          ) : !read ? (
            <div className="reading-desk">
              <PixelArt kind="template" />
              <span className="eyebrow">READING PROBLEM {problem.label}</span>
              <h3>{problem.readProgress === 0 ? '先读题，再谈人生。' : '正在努力理解小明……'}</h3>
              <div className="reading-progress">
                <span style={{ width: `${(problem.readProgress / problem.readTime) * 100}%` }} />
              </div>
              <p>
                {Math.floor(problem.readProgress)} / {problem.readTime} 比赛分钟
                {match.paused ? ' · 已暂停' : viewProblem !== match.currentProblem ? ' · 等待切入' : ''}
              </p>
            </div>
          ) : (
            <>
              <div className="score-strip">
                <div className="score-main">
                  <div className="score-headline">
                    <div className="score-value">
                      <span className="score-label">场面总分</span>
                      <strong className={evalResult.totalScore >= problem.difficulty ? 'score-ready' : ''}>
                        {evalResult.totalScore.toLocaleString()}
                      </strong>
                    </div>
                    {scorePreview && (
                      <div className={`score-preview ${scorePreview.delta >= 0 ? 'up' : 'down'}`} aria-live="polite">
                        <span>
                          → {scorePreview.totalScore.toLocaleString()} (
                          {scorePreview.delta >= 0
                            ? `+${scorePreview.delta.toLocaleString()}`
                            : `−${Math.abs(scorePreview.delta).toLocaleString()}`}
                          )
                        </span>
                        {scorePreview.riskHints.map(hint => (
                          <small key={hint.label} className={hint.delta > 0 ? 'risk-up' : 'risk-down'}>
                            {hint.label} {hint.delta > 0 ? `+${hint.delta}` : `−${Math.abs(hint.delta)}`}%
                          </small>
                        ))}
                      </div>
                    )}
                    <div className="score-target">
                      <span>难度</span>
                      <b>{problem.difficulty.toLocaleString()}</b>
                    </div>
                  </div>
                  <div className="score-formula">
                    <span className="formula-pill pill-base">基础分 {evalResult.baseScore}</span>
                    <span className="formula-op">×</span>
                    <span
                      key={comboPopTick}
                      className={`formula-pill pill-combo ${comboPopTick > 0 ? 'is-pop' : ''}`}
                    >
                      连击 {evalResult.comboMult.toFixed(2)}
                    </span>
                    <span className="formula-op">×</span>
                    <span className="formula-pill pill-tech">技巧 {evalResult.techMult.toFixed(2)}</span>
                    <span className="formula-eq">= {evalResult.totalScore}</span>
                  </div>
                </div>

                <div className="score-meta-col">
                  <div className="score-chips">
                    {evalResult.revealedChance && (
                      <span
                        className="risk-chip risk-pass"
                        title={`WA ${Math.round(evalResult.risks.wa * 100)}% · TLE ${tlePercent}% · MLE ${mlePercent}% · RE ${rePercent}%`}
                      >
                        预计通过率 {(evalResult.risks.acceptChance * 100).toFixed(1)}%
                      </span>
                    )}
                    {evalResult.risks.tle > 0.05 && (
                      <span
                        className="risk-chip risk-tle"
                        title={`TLE 风险 ${tlePercent}%：总耗时 ${evalResult.effectiveTime.toFixed(1)}′ 超预算或高常数卡`}
                      >
                        TLE {tlePercent}%
                      </span>
                    )}
                    {evalResult.risks.mle > 0.05 && (
                      <span
                        className="risk-chip risk-mle"
                        title={`MLE 风险 ${mlePercent}%：牌桌过长或高空间占用卡`}
                      >
                        MLE {mlePercent}%
                      </span>
                    )}
                    {evalResult.risks.re > 0.05 && (
                      <span
                        className="risk-chip risk-re"
                        title={`RE 风险 ${rePercent}%：存在跨题型强套或越界风险`}
                      >
                        RE {rePercent}%
                      </span>
                    )}
                    {problem.debugStacks > 0 && (
                      <span
                        className="risk-chip risk-debug"
                        title={`Debug ×${problem.debugStacks}：WA 风险 −${Math.min(18, problem.debugStacks * 6)}%`}
                      >
                        Debug ×{problem.debugStacks}
                      </span>
                    )}
                    {evalResult.synergyNotes.map((note, idx) => (
                      <span className="synergy-chip" key={`${note}-${idx}`}>
                        {note}
                      </span>
                    ))}
                  </div>
                  <div className="score-note">
                    {problem.waRevision === problem.revision
                      ? '改变牌桌构成或顺序后可再次提交'
                      : problem.table.length
                        ? `${problem.table.filter(card => card.active).length} / ${problem.table.length} 张已生效`
                        : '选择手牌，加入这道题的思路'}
                  </div>
                </div>
              </div>

              {waitingForCards && !isCodingHere && (
                <div className="coding-banner queued">
                  <span>
                    {problem.codingQueuedAt != null ? (
                      <>
                        <PixelArt kind="clock" className="ui-icon" /> 排队等待机时中
                      </>
                    ) : (
                      '当前未占用机时'
                    )}
                  </span>
                  <button
                    type="button"
                    className="focus-coding-btn"
                    disabled={match.paused || !!judging}
                    onClick={() => {
                      sound('focus');
                      onCommand({ type: 'focus-coding', problem: viewProblem });
                    }}
                  >
                    <PixelArt kind="keyboard" className="ui-icon" /> 抢占机时上机
                  </button>
                </div>
              )}

              <div ref={tableDeskRef} className={`table-cards ${!problem.table.length ? 'empty' : ''}`}>
                {problem.table.length ? (
                  <>
                    <TableSynergyLinks
                      links={evalResult.synergyLinks}
                      containerRef={tableDeskRef}
                      layoutKey={`${viewProblem}:${evalResult.signature}:${problem.table.map(c => c.uid).join(',')}`}
                    />
                    <div
                      className="table-card-row"
                      style={{ '--table-count': problem.table.length } as CSSProperties}
                    >
                    {problem.table.map(instance => {
                      const card = cardById[instance.cardId];
                      const cardEval = evalResult.cardOutputs[instance.uid];
                      return (
                        <div className="table-card-slot" data-card-slot={instance.uid} key={instance.uid}>
                          <Card
                            uid={instance.uid}
                            card={card}
                            active={instance.active}
                            progress={instance.duration ? instance.progress / instance.duration : 0}
                            dice={instance.dice}
                            scoreGain={cardEval?.score}
                            triggered={cardEval?.triggered}
                            draggable={!match.paused && !judging}
                            dragging={dragged?.from === 'table' && dragged.uid === instance.uid}
                            onPointerDown={
                              match.paused || judging
                                ? undefined
                                : event => startDrag(event, { from: 'table', uid: instance.uid, uids: [instance.uid] })
                            }
                            onDiscard={
                              match.paused || judging
                                ? undefined
                                : () => onCommand({ type: 'discard-table', uids: [instance.uid], problem: viewProblem })
                            }
                          />
                        </div>
                      );
                    })}
                    </div>
                  </>
                ) : (
                  <div className="empty-table">
                    <span>＋</span>
                    <p>把思路放上来</p>
                    <small>点击手牌多选后出牌，或拖到这里</small>
                  </div>
                )}
              </div>

              <div className="table-bottom">
                <span>
                  {submitQueued ? (
                    <>
                      <PixelArt kind="clock" className="ui-icon" /> 已设为自动提交
                    </>
                  ) : problem.attempts.length ? (
                    `提交记录 ${problem.attempts.map(attempt => `${attempt.verdict ?? attempt.result} ${Math.floor(attempt.time)}′`).join(' · ')}`
                  ) : (
                    '拖拽调整顺序，从左到右依次生效，全部就绪后可提交。'
                  )}
                </span>
                <button
                  className="primary submit-button"
                  disabled={submitDisabled}
                  onClick={() => onCommand({ type: 'submit', problem: viewProblem })}
                >
                  {judging ? '判题中' : waitingForCards ? '自动提交' : '提交'} <span>↵</span>
                </button>
              </div>
            </>
          )}

          <JudgingOverlay judging={judging} feedback={match.feedback} viewProblem={viewProblem} paused={match.paused} />
        </section>
        <LiveRanking match={match} rows={leaderboard} isFrozen={isFrozen} onChoose={onChooseProblem} />
      </div>

      <section className="hand-panel">
        <div className="hand-heading">
          <h3>
            共享手牌 <span>{match.hand.length} / 8</span>
          </h3>
          <div>
            <span>
              下张{' '}
              {match.hand.length === 8
                ? '满手暂停'
                : `${Math.max(0, drawInterval - match.drawProgress).toFixed(0)}′`}
            </span>
          </div>
          <span className="hand-selection">
            {match.paused
              ? '比赛暂停中 · 不可出牌或弃牌'
              : selected.length
                ? (
                  <>
                    已选 {selected.length} 张{' '}
                    <kbd className="hotkey-cap" aria-hidden="true" title="按 Esc 取消选择">
                      Esc
                    </kbd>
                  </>
                )
                : remainingSlots
                  ? '点击多选 · 拖放出牌'
                  : `牌桌已满（最多 ${match.tableLimit} 张）`}
          </span>
          <div className="hand-actions">
            <button
              className="secondary"
              disabled={match.paused || !selected.length}
              onClick={() => onCommand({ type: 'discard-hand', uids: selected })}
            >
              弃牌
            </button>
            <button
              className="primary"
              disabled={
                match.paused ||
                !!judging ||
                !selected.length ||
                selected.length > remainingSlots ||
                !read ||
                problem.acTime !== null ||
                viewProblem !== match.currentProblem
              }
              onClick={() => onCommand({ type: 'play', uids: selected, problem: viewProblem })}
            >
              出牌 →
            </button>
          </div>
        </div>
        <div className="hand-cards">
          <CardPile cards={match.discard} kind="discard" />
          <div className="hand-fan" style={{ '--hand-count': Math.max(1, match.hand.length) } as CSSProperties}>
            {match.hand.map((instance, index) => {
              const card = cardById[instance.cardId];
              const canHighlight = read && problem.acTime === null;
              const matchHighlight =
                canHighlight && card.type === 'algorithm' && card.categories.some(c => problem.categories.includes(c));
              const synergyReady = canHighlight && hasHandSynergy(card, problem);
              const movingTogether =
                dragged?.from === 'hand' && dragged.uid !== instance.uid && dragged.uids.includes(instance.uid);
              const offset = index - (match.hand.length - 1) / 2;
              return (
                <div
                  key={instance.uid}
                  data-card-slot={instance.uid}
                  className={`hand-card-slot ${movingTogether ? 'drag-companion' : ''}`}
                  style={{ '--fan-angle': `${offset * 2.5}deg`, '--fan-drop': `${offset * offset * 1.8}px` } as CSSProperties}
                >
                  <Card
                    uid={instance.uid}
                    card={card}
                    selected={selected.includes(instance.uid)}
                    matchHighlight={matchHighlight}
                    synergyReady={synergyReady}
                    onClick={
                      !selected.includes(instance.uid) && selected.length >= remainingSlots
                        ? undefined
                        : () => onToggleSelected(instance.uid)
                    }
                    draggable={!match.paused}
                    dragging={dragged?.from === 'hand' && dragged.uid === instance.uid}
                    onPointerDown={
                      match.paused
                        ? undefined
                        : event =>
                            startDrag(event, {
                              from: 'hand',
                              uid: instance.uid,
                              uids: selected.includes(instance.uid) ? selected : [instance.uid],
                            })
                    }
                  />
                </div>
              );
            })}
            {!match.hand.length && <div className="empty-hand">思路暂时用完了，下一张正在路上。</div>}
          </div>
          <CardPile cards={match.deck} kind="deck" onClick={() => setDeckOpen(true)} />
        </div>
      </section>
      {deckOpen && match.status === 'playing' && <DeckDialog cards={match.deck} onClose={() => setDeckOpen(false)} />}
    </main>
  );
}

function ProblemMenu({
  match,
  leaderboard,
  viewProblem,
  onChoose,
}: {
  match: Match;
  leaderboard: Standing[];
  viewProblem: number;
  onChoose: (index: number) => void;
}) {
  const freezeTime = match.freezeTime;

  return (
    <aside className="problems-panel">
      <div className="section-heading">
        <h3>题目</h3>
        <span className="section-heading-meta">
          <kbd className="hotkey-cap" aria-hidden="true" title="W / S 或 ↑ / ↓ 切题">
            W/S
          </kbd>
          <span>{match.problems.length}</span>
        </span>
      </div>
      <div className="problem-list">
        {match.problems.map((problem, index) => {
          const known = problem.readProgress >= problem.readTime;
          const ac = problem.acTime !== null;
          const verdict = judgingVerdict(problem.judging) ?? problem.lastVerdict ?? problem.attempts.at(-1)?.result;
          const isCoding = match.codingProblems.includes(index);
          const isQueued = !isCoding && problem.codingQueuedAt != null;

          let acCount = 0;
          let attemptCount = 0;
          let frozenCount = 0;
          for (const opp of match.opponents) {
            const res = opp.results[index];
            if (!res) continue;
            if (res.acTime !== null && (freezeTime === null || res.acTime < freezeTime)) {
              acCount++;
            }
            for (const att of res.attempts) {
              if (freezeTime !== null && att.time >= freezeTime) frozenCount++;
              else attemptCount++;
            }
          }
          const hasFb = leaderboard.some(row => row.problems[index]?.firstBlood);

          return (
            <button
              key={problem.id}
              className={`problem-button ${viewProblem === index ? 'current' : ''} ${ac ? 'solved' : ''} ${problem.judging ? 'judging' : ''} ${verdict ? `verdict-${verdict}` : ''}`}
              aria-busy={!!problem.judging}
              onClick={() => onChoose(index)}
            >
              <b>{problem.label}</b>
              <span>
                <strong>{problem.name}</strong>
                <small>
                  {ac
                    ? `AC · ${Math.floor(problem.acTime!)}′`
                    : known
                      ? `${problem.difficulty} · ${problem.categories.join(' / ')}`
                      : problem.readProgress > 0
                        ? `阅读中 ${Math.floor(problem.readProgress)}/${problem.readTime}′`
                        : '题面未读'}
                </small>
                <span className="prob-opp-stats">
                  {hasFb && <em className="fb-tag">FB</em>}
                  <span>
                    {acCount}/{attemptCount}
                    {frozenCount > 0 ? `+${frozenCount}?` : ''}
                  </span>
                </span>
              </span>
              <span className="prob-right-icons">
                {isCoding ? (
                  <em className="prob-coding-icon active" title="正在敲代码">
                    <PixelArt kind="keyboard" className="ui-icon" />
                  </em>
                ) : isQueued ? (
                  <em className="prob-coding-icon queued" title="排队等待机时">
                    <PixelArt kind="clock" className="ui-icon" />
                  </em>
                ) : null}
                <i>{ac ? '✓' : known ? '·' : '?'}</i>
              </span>
            </button>
          );
        })}
      </div>
    </aside>
  );
}

function LiveRanking({
  match,
  rows,
  isFrozen,
  onChoose,
}: {
  match: Match;
  rows: Standing[];
  isFrozen: boolean;
  onChoose: (index: number) => void;
}) {
  return (
    <aside className="leaderboard-panel">
      <div className="section-heading">
        <h3>实时榜</h3>
        {isFrozen ? (
          <span className="frozen-badge">
            FROZEN <PixelArt kind="snowflake" className="ui-icon" />
          </span>
        ) : (
          <span>
            LIVE <i className="live-dot" />
          </span>
        )}
      </div>
      <div className="rank-scroll">
        <table className="rank-table">
          <thead>
            <tr>
              <th># / 队伍</th>
              <th>AC</th>
              <th>罚时</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(team => (
              <tr key={team.id} className={team.player ? 'you' : ''}>
                <td>
                  <div className="team-title">
                    <b>{team.rank.toString().padStart(2, '0')}</b>
                    <span>
                      {team.name}
                      {team.player && <i>YOU</i>}
                    </span>
                  </div>
                  <div className="team-problems">
                    {team.problems.map((problem, index) => {
                      const frozenCell = problem.frozenPending > 0;
                      const titleStatus = frozenCell
                        ? `封榜待揭晓 (${problem.frozenPending} 次提交)`
                        : (team.player ? match.problems[index].attempts.at(-1)?.verdict : null) ??
                          problem.result ??
                          '未提交';
                      return (
                        <button
                          key={index}
                          title={`${match.problems[index].label} · ${titleStatus}${problem.firstBlood ? ' · 一血' : ''}${problem.attempts ? ` · ${problem.attempts} 次公开提交` : ''}`}
                          className={`${problem.result || ''}${problem.firstBlood ? ' first-blood' : ''}${frozenCell ? ' frozen-pending' : ''}`}
                          onClick={() => onChoose(index)}
                        >
                          {frozenCell ? '?' : match.problems[index].label}
                        </button>
                      );
                    })}
                  </div>
                </td>
                <td>
                  <b>{team.solved}</b>
                </td>
                <td>{Math.floor(team.penalty)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </aside>
  );
}
