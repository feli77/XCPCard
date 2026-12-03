import { getAscensionConfig } from '../content/modifiers';
import type { Match, Standing, StandingProblem } from './types';

export interface ScrollboardReveal {
  teamId: string;
  teamName: string;
  problemIndex: number;
  label: string;
  result: 'AC' | 'WA';
  oldRank: number;
  newRank: number;
}

export type ScrollboardStep = ScrollboardReveal;

export interface RevealedCellOutcome {
  result: 'AC' | 'WA' | null;
  attempts: number;
  time: number | null;
}

export interface ScrollboardState {
  rows: Standing[];
  currentTeamId: string | null;
  currentProblemIndex: number | null;
  lastReveal: ScrollboardReveal | null;
  done: boolean;
  totalPending: number;
  revealedCount: number;
  matchId: string;
  problemIds: string[];
  problemLabels: string[];
  penaltyPerFail: number;
  teamOrder: Record<string, number>;
  finalProblems: Record<string, RevealedCellOutcome[]>;
}

function nextRand(rng: { randomState: number }): number {
  rng.randomState = (Math.imul(rng.randomState, 1664525) + 1013904223) >>> 0;
  return rng.randomState / 4294967296;
}

function penaltyPerWrongAttempt(match: Match): number {
  const asc = getAscensionConfig(match.ascension ?? 0);
  return asc.basePenalty + ((match.modifiers ?? []).includes('heavy-penalty') ? 10 : 0);
}

function assignFirstBloods(rows: Standing[], matchId: string, problemIds: string[]) {
  for (const row of rows) {
    for (const prob of row.problems) {
      prob.firstBlood = false;
    }
  }
  problemIds.forEach((problemId, index) => {
    const earliest = Math.min(...rows.map(row => row.problems[index]?.time ?? Infinity));
    if (earliest === Infinity) return;
    const tied = rows.filter(row => row.problems[index]?.time === earliest);
    const rng = { randomState: 2166136261 };
    for (const char of `${matchId}:${problemId}`) {
      rng.randomState = Math.imul(rng.randomState ^ char.charCodeAt(0), 16777619) >>> 0;
    }
    const winner = tied.find(row => row.player) ?? tied[Math.floor(nextRand(rng) * tied.length)];
    if (winner) {
      winner.problems[index].firstBlood = true;
    }
  });
}

function recomputeAndSort(
  rows: Standing[],
  matchId: string,
  problemIds: string[],
  penaltyPerFail: number,
  teamOrder: Record<string, number>,
): Standing[] {
  assignFirstBloods(rows, matchId, problemIds);
  const updated = rows.map(row => ({
    ...row,
    solved: row.problems.filter(p => p.result === 'AC').length,
    penalty: row.problems.reduce(
      (sum, p) => sum + (p.time !== null ? Math.floor(p.time) + Math.max(0, p.attempts - 1) * penaltyPerFail : 0),
      0,
    ),
    lastAc: Math.max(0, ...row.problems.flatMap(p => (p.time === null ? [] : [p.time]))),
    rank: 0,
  }));
  updated.sort(
    (a, b) =>
      b.solved - a.solved ||
      a.penalty - b.penalty ||
      a.lastAc - b.lastAc ||
      (teamOrder[a.id] ?? 0) - (teamOrder[b.id] ?? 0),
  );
  return updated.map((row, index) => ({ ...row, rank: index + 1 }));
}

function buildStandingProblem(
  attemptsTimes: number[],
  acTime: number | null,
  freezeTime: number | null,
  respectFreeze: boolean,
): StandingProblem {
  if (!respectFreeze || freezeTime === null) {
    const attempts = acTime !== null ? Math.max(1, attemptsTimes.length) : attemptsTimes.length;
    return {
      result: acTime !== null ? 'AC' : attempts > 0 ? 'WA' : null,
      attempts,
      time: acTime,
      firstBlood: false,
      frozenPending: 0,
    };
  }

  if (acTime !== null && acTime < freezeTime) {
    const attempts = Math.max(1, attemptsTimes.length);
    return {
      result: 'AC',
      attempts,
      time: acTime,
      firstBlood: false,
      frozenPending: 0,
    };
  }

  const preFreezeCount = attemptsTimes.filter(t => t < freezeTime).length;
  let frozenCount = attemptsTimes.filter(t => t >= freezeTime).length;
  if (acTime !== null && acTime >= freezeTime && frozenCount === 0) {
    frozenCount = 1;
  }

  return {
    result: preFreezeCount > 0 ? 'WA' : null,
    attempts: preFreezeCount,
    time: null,
    firstBlood: false,
    frozenPending: frozenCount,
  };
}

export function computeStandings(match: Match, respectFreeze = false): Standing[] {
  const freezeTime = match.freezeTime ?? null;
  const penaltyPerFail = penaltyPerWrongAttempt(match);

  const playerProblems: StandingProblem[] = match.problems.map(problem =>
    buildStandingProblem(
      problem.attempts.map(a => a.time),
      problem.acTime,
      freezeTime,
      respectFreeze,
    ),
  );

  const rawRows: Standing[] = [
    {
      id: 'player',
      name: '我交我自己',
      player: true,
      solved: 0,
      penalty: 0,
      lastAc: 0,
      rank: 0,
      problems: playerProblems,
    },
    ...match.opponents.map(team => ({
      id: team.id,
      name: team.name,
      player: false,
      solved: 0,
      penalty: 0,
      lastAc: 0,
      rank: 0,
      problems: team.results.map(result =>
        buildStandingProblem(
          result.attempts.map(a => a.time),
          result.acTime,
          freezeTime,
          respectFreeze,
        ),
      ),
    })),
  ];

  const teamOrder: Record<string, number> = {};
  rawRows.forEach((row, index) => {
    teamOrder[row.id] = index;
  });

  return recomputeAndSort(
    rawRows,
    match.id,
    match.problems.map(p => p.id),
    penaltyPerFail,
    teamOrder,
  );
}

function findNextTarget(rows: Standing[]): { teamId: string; problemIndex: number } | null {
  for (let i = rows.length - 1; i >= 0; i--) {
    const row = rows[i];
    const problemIndex = row.problems.findIndex(p => p.frozenPending > 0);
    if (problemIndex >= 0) {
      return { teamId: row.id, problemIndex };
    }
  }
  return null;
}

export function createScrollboard(match: Match): ScrollboardState {
  const rows = computeStandings(match, true);
  const finalStandings = computeStandings(match, false);
  const finalProblems: Record<string, RevealedCellOutcome[]> = {};
  for (const row of finalStandings) {
    finalProblems[row.id] = row.problems.map(p => ({
      result: p.result,
      attempts: p.attempts,
      time: p.time,
    }));
  }

  const teamOrder: Record<string, number> = { player: 0 };
  match.opponents.forEach((team, idx) => {
    teamOrder[team.id] = idx + 1;
  });

  const totalPending = rows.reduce(
    (sum, row) => sum + row.problems.filter(p => p.frozenPending > 0).length,
    0,
  );
  const next = findNextTarget(rows);

  return {
    rows,
    currentTeamId: next?.teamId ?? null,
    currentProblemIndex: next?.problemIndex ?? null,
    lastReveal: null,
    done: totalPending === 0,
    totalPending,
    revealedCount: 0,
    matchId: match.id,
    problemIds: match.problems.map(p => p.id),
    problemLabels: match.problems.map(p => p.label),
    penaltyPerFail: penaltyPerWrongAttempt(match),
    teamOrder,
    finalProblems,
  };
}

export function stepScrollboard(state: ScrollboardState): ScrollboardState {
  if (state.done) return state;

  const target = findNextTarget(state.rows);
  if (!target) {
    return {
      ...state,
      currentTeamId: null,
      currentProblemIndex: null,
      done: true,
    };
  }

  const clonedRows: Standing[] = state.rows.map(row => ({
    ...row,
    problems: row.problems.map(p => ({ ...p })),
  }));

  const targetRow = clonedRows.find(row => row.id === target.teamId)!;
  const oldRank = targetRow.rank;
  const outcome = state.finalProblems[target.teamId][target.problemIndex];
  const cell = targetRow.problems[target.problemIndex];

  cell.result = outcome.result;
  cell.attempts = outcome.attempts;
  cell.time = outcome.time;
  cell.frozenPending = 0;

  const sortedRows = recomputeAndSort(
    clonedRows,
    state.matchId,
    state.problemIds,
    state.penaltyPerFail,
    state.teamOrder,
  );

  const updatedRow = sortedRows.find(row => row.id === target.teamId)!;
  const newRank = updatedRow.rank;
  const next = findNextTarget(sortedRows);
  const revealedCount = state.revealedCount + 1;
  const done = next === null;

  return {
    ...state,
    rows: sortedRows,
    currentTeamId: next?.teamId ?? null,
    currentProblemIndex: next?.problemIndex ?? null,
    lastReveal: {
      teamId: target.teamId,
      teamName: updatedRow.name,
      problemIndex: target.problemIndex,
      label: state.problemLabels[target.problemIndex] ?? String.fromCharCode(65 + target.problemIndex),
      result: outcome.result === 'AC' ? 'AC' : 'WA',
      oldRank,
      newRank,
    },
    done,
    revealedCount,
  };
}

export function finishScrollboard(state: ScrollboardState): ScrollboardState {
  let current = state;
  while (!current.done) {
    current = stepScrollboard(current);
  }
  return current;
}
