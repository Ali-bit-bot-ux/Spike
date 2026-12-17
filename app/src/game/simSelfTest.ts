import type { Phase, Side } from './Sim';
import { TeamSim } from './TeamSim';

export interface TeamSelfTestResult {
  ok: boolean;
  seconds: number;
  score: { left: number; right: number };
  points: number;
  rallies: number;
  serves: number;
  maxTouches: number;
  maxBallSpeed: number;
  finite: boolean;
  matchWinner: Side | null;
}

export function runTeamSelfTest(seconds = 240): TeamSelfTestResult {
  const sim = new TeamSim();
  sim.setHumanSide(null);
  const steps = Math.round(seconds * 60);
  let points = 0;
  let rallies = 0;
  let serves = 0;
  let maxTouches = 0;
  let maxBallSpeed = 0;
  let finite = true;
  let lastPhase: Phase = sim.state.phase;

  for (let i = 0; i < steps; i += 1) {
    sim.step(1 / 60);
    const s = sim.state;
    const b = s.ball;

    if (!Number.isFinite(b.x) || !Number.isFinite(b.y) || !Number.isFinite(b.vx) || !Number.isFinite(b.vy)) {
      finite = false;
      break;
    }

    maxTouches = Math.max(maxTouches, s.touches.left, s.touches.right);
    maxBallSpeed = Math.max(maxBallSpeed, Math.hypot(b.vx, b.vy));
    if (s.phase === 'point' && lastPhase !== 'point') points += 1;
    if (s.phase === 'rally' && lastPhase !== 'rally') rallies += 1;
    for (const event of s.events) {
      if (event.type === 'serve') serves += 1;
    }
    s.events.length = 0;
    lastPhase = s.phase;

    if (s.phase === 'match') break;
  }

  const score = { ...sim.state.score };
  return {
    ok: finite && score.left + score.right > 0 && maxTouches <= 2,
    seconds,
    score,
    points,
    rallies,
    serves,
    maxTouches,
    maxBallSpeed: Math.round(maxBallSpeed),
    finite,
    matchWinner: sim.state.matchWinner,
  };
}
