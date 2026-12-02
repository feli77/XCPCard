import type { Match, Verdict } from './types';

export interface TableEvaluation {
  baseScore: number;
  comboMult: number;
  techMult: number;
  totalScore: number;
  cardOutputs: Record<string, { score: number; triggered: string[] }>;
  synergyNotes: string[];
  effectiveTime: number;
  risks: {
    wa: number;
    tle: number;
    mle: number;
    re: number;
    acceptChance: number;
  };
  revealedChance: boolean;
  signature: string;
}

export interface SubmissionResolution {
  verdict: Verdict;
  accepted: boolean;
  text: string;
  evaluation: TableEvaluation;
}

export function evaluateTable(match: Match, problemIndex = match.currentProblem): TableEvaluation {
  const problem = match.problems[problemIndex];
  const cardOutputs: Record<string, { score: number; triggered: string[] }> = {};
  if (!problem) {
    return {
      baseScore: 0,
      comboMult: 1,
      techMult: 1,
      totalScore: 0,
      cardOutputs,
      synergyNotes: [],
      effectiveTime: 0,
      risks: { wa: 0, tle: 0, mle: 0, re: 0, acceptChance: 0 },
      revealedChance: false,
      signature: 'empty',
    };
  }
  for (const card of problem.table) {
    cardOutputs[card.uid] = { score: 0, triggered: card.triggered ? [...card.triggered] : [] };
  }
  return {
    baseScore: 0,
    comboMult: 1,
    techMult: 1,
    totalScore: 0,
    cardOutputs,
    synergyNotes: [],
    effectiveTime: problem.table.reduce((sum, card) => sum + (card.duration ?? 0), 0),
    risks: { wa: 0, tle: 0, mle: 0, re: 0, acceptChance: 0 },
    revealedChance: false,
    signature: `${problem.id}:${problem.revision}:${problem.tableOrderVersion}`,
  };
}

export function resolveSubmission(
  match: Match,
  problemIndex: number,
  rng: { randomState: number },
): SubmissionResolution {
  const evaluation = evaluateTable(match, problemIndex);
  rng.randomState = (Math.imul(rng.randomState, 1664525) + 1013904223) >>> 0;
  const accepted = evaluation.risks.acceptChance > 0 && rng.randomState / 4294967296 < evaluation.risks.acceptChance;
  const verdict: Verdict = accepted ? 'AC' : 'WA';
  return {
    verdict,
    accepted,
    text: accepted ? '过了，别碰它。' : '样例：我尽力了。',
    evaluation,
  };
}
