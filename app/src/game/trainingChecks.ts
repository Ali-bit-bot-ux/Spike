import { TeamSim } from './TeamSim';
import { DRILLS, DrillRunner, type DrillDef } from './training';
import { humanBotInput } from './humanBot';

const STEP = 1 / 60;
const IDLE = { left: false, right: false, jump: false, hit: false, block: false };

export interface DrillCheck {
  drill: string;
  bot: 'good' | 'idle';
  hits: number;
  strong: number;
  stars: number;
  seconds: number;
}

/** Plays one drill with the timing bot ("good") or with no input at all ("idle"). */
export const playDrill = (def: DrillDef, bot: 'good' | 'idle'): DrillCheck => {
  const sim = new TeamSim();
  const runner = new DrillRunner(def, sim);
  let t = 0;
  for (; t < 300 && !runner.done; t += STEP) {
    sim.setInput(bot === 'good' ? humanBotInput(sim) : IDLE);
    sim.step(STEP);
    runner.update(STEP);
    sim.state.events.length = 0;
    sim.abilities.events.length = 0;
  }
  return { drill: def.id, bot, hits: runner.hits, strong: runner.strong, stars: runner.stars, seconds: Math.round(t) };
};

export const runTrainingChecks = (): DrillCheck[] =>
  DRILLS.flatMap((def) => [playDrill(def, 'good'), playDrill(def, 'idle')]);
