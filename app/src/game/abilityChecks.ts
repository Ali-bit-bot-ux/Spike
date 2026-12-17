import { COURT } from './Sim';
import { TeamSim } from './TeamSim';
import { runTeamSelfTest } from './simSelfTest';
import { HEROES, METER, validateContent } from './content';

export interface AbilityCheck {
  hero: string;
  ability: string;
  ok: boolean;
  detail: string;
}

const STEP = 1 / 60;
const IDLE = { left: false, right: false, jump: false, hit: false, block: false };

/** Puts the left team mid-rally with the ball where a given action is possible. */
const stage = (sim: TeamSim, kind: 'receive' | 'attack' | 'block'): void => {
  const s = sim.state;
  s.phase = 'rally';
  s.active.left = 1;
  const p = s.teams.left[1];
  const b = s.ball;
  b.active = true;
  p.vx = 0;
  if (kind === 'receive') {
    p.x = 300; p.y = COURT.FLOOR; p.onGround = true;
    b.x = 300; b.y = COURT.FLOOR - 60; b.vx = 0; b.vy = 100;
    s.touches.left = 0; b.lastHitBy = 'right';
  } else if (kind === 'attack') {
    p.x = COURT.NET_X - 90; p.y = COURT.FLOOR - 220; p.onGround = false; p.vy = 0;
    b.x = COURT.NET_X - 90; b.y = COURT.NET_TOP - 90; b.vx = 0; b.vy = 0;
    s.touches.left = 1; b.lastHitBy = 'left';
  } else {
    p.x = COURT.NET_X - 60; p.y = COURT.FLOOR; p.onGround = true;
    b.x = COURT.NET_X - 30; b.y = COURT.FLOOR - 70; b.vx = -200; b.vy = 0;
    s.touches.left = 0; b.lastHitBy = 'right';
  }
};

const landingX = (sim: TeamSim): number => {
  const b = sim.state.ball;
  const y1 = COURT.FLOOR - b.r;
  const t = (-b.vy + Math.sqrt(Math.max(0, b.vy * b.vy + 2 * 1800 * (y1 - b.y)))) / 1800;
  return b.x + b.vx * t;
};

/** Runs one action with and without the armed ability and returns ball state after it. */
const runAction = (hero: string, kind: 'receive' | 'attack' | 'block', armed: boolean) => {
  const sim = new TeamSim();
  sim.setHeroes(hero, 'ren');
  sim.setHumanSide('left');
  if (armed) {
    sim.abilities.refill('left');
    sim.activateSpecial('left');
  }
  stage(sim, kind);
  sim.setInput({ ...IDLE, hit: kind !== 'block', block: kind === 'block' });
  sim.step(STEP);
  return { sim, speed: Math.abs(sim.state.ball.vx), landing: landingX(sim), armedAfter: sim.abilities.sides.left.armed };
};

const checkHero = (heroId: string): AbilityCheck => {
  const hero = HEROES.find((h) => h.id === heroId)!;
  const def = new TeamSim();
  def.setHeroes(heroId, 'ren');
  const ability = def.abilities.sides.left.def!;
  const p = ability.params;
  const base = { hero: heroId, ability: ability.id };
  switch (ability.type) {
    case 'next_hit': {
      const plain = runAction(heroId, 'attack', false);
      const boosted = runAction(heroId, 'attack', true);
      if (p.short) {
        const ok = !boosted.armedAfter && Math.abs(boosted.landing - COURT.NET_X) < 260 && Math.abs(plain.landing - COURT.NET_X) > 260;
        return { ...base, ok, detail: `landing ${plain.landing.toFixed(0)} -> ${boosted.landing.toFixed(0)}` };
      }
      const ok = !boosted.armedAfter && boosted.speed > plain.speed * 1.2;
      return { ...base, ok, detail: `spike vx ${plain.speed.toFixed(0)} -> ${boosted.speed.toFixed(0)}` };
    }
    case 'next_receive': {
      const boosted = runAction(heroId, 'receive', true);
      const spot = COURT.NET_X - 130;
      const ok = !boosted.armedAfter && Math.abs(boosted.landing - spot) < 40;
      return { ...base, ok, detail: `pass lands ${boosted.landing.toFixed(0)} (spot ${spot})` };
    }
    case 'next_block': {
      const sim = new TeamSim();
      sim.setHeroes(heroId, 'ren');
      sim.abilities.refill('left');
      sim.activateSpecial('left');
      const width = sim.abilities.pendingBlockWidth('left');
      const boosted = runAction(heroId, 'block', true);
      const ok = width >= 1.5 && !boosted.armedAfter && boosted.sim.state.ball.lastHitBy === 'left';
      return { ...base, ok, detail: `block width x${width.toFixed(2)}, blocked=${boosted.sim.state.ball.lastHitBy === 'left'}` };
    }
    case 'next_serve': {
      const serve = (armed: boolean) => {
        const sim = new TeamSim();
        sim.setHeroes(heroId, 'ren');
        if (armed) { sim.abilities.refill('left'); sim.activateSpecial('left'); }
        sim.state.timer = STEP / 2;
        sim.step(STEP);
        // Integrate the free flight (same gravity, topspin and drag as the sim) to the floor.
        const b = { ...sim.state.ball };
        const g = 1800 * (1 + (armed ? p.curve ?? 0 : 0));
        let clearsNet = true;
        for (let i = 0; i < 600 && b.y + b.r < COURT.FLOOR; i += 1) {
          const prevX = b.x;
          b.vy += g * STEP; b.vx *= 1 - 0.08 * STEP; b.x += b.vx * STEP; b.y += b.vy * STEP;
          if (prevX < COURT.NET_X && b.x >= COURT.NET_X && b.y + b.r > COURT.NET_TOP) clearsNet = false;
        }
        return { vx: Math.abs(sim.state.ball.vx), landed: b.x, clearsNet };
      };
      const plain = serve(false);
      const boosted = serve(true);
      const inCourt = boosted.clearsNet && boosted.landed > COURT.NET_X && boosted.landed < COURT.W;
      const ok = boosted.vx > plain.vx * 1.2 && inCourt;
      return { ...base, ok, detail: `serve vx ${plain.vx.toFixed(0)} -> ${boosted.vx.toFixed(0)}, lands x=${boosted.landed.toFixed(0)}` };
    }
    case 'next_action': {
      const plain = runAction(heroId, 'attack', false);
      const boosted = runAction(heroId, 'attack', true);
      const ok = !boosted.armedAfter && boosted.speed > plain.speed * 1.1;
      return { ...base, ok, detail: `attack vx ${plain.speed.toFixed(0)} -> ${boosted.speed.toFixed(0)}` };
    }
    case 'movement':
    case 'team': {
      const sim = new TeamSim();
      sim.setHeroes(heroId, 'ren');
      const before = sim.abilities.speed('left', true);
      sim.abilities.refill('left');
      sim.activateSpecial('left');
      const during = sim.abilities.speed('left', true);
      const partner = sim.abilities.speed('left', false);
      for (let i = 0; i < Math.ceil((ability.duration + 0.1) / STEP); i += 1) sim.abilities.step(STEP);
      const after = sim.abilities.speed('left', true);
      const teamOk = ability.type !== 'team' || partner > before;
      const ok = during > before * 1.05 && teamOk && Math.abs(after - before) < 1e-9 && sim.abilities.sides.left.cooldown > 0;
      return { ...base, ok, detail: `speed x${(during / before).toFixed(2)} for ${ability.duration}s${ability.type === 'team' ? ', partner too' : ''}` };
    }
    default:
      return { ...base, ok: false, detail: `no check for ${hero.abilityId}` };
  }
};

/** Meter rules: charges, cap, activation empties it, cooldown blocks re-use, rewarded refill once. */
const checkMeter = (): AbilityCheck => {
  const sim = new TeamSim();
  const e = sim.abilities;
  e.charge('left', 'point');
  const afterPoint = e.sides.left.meter;
  for (let i = 0; i < 20; i += 1) e.charge('left', 'block');
  const capped = e.sides.left.meter === METER.max;
  const activated = sim.activateSpecial('left');
  const emptied = e.sides.left.meter === 0;
  const secondRefill = e.refill('left') && !e.refill('left');
  const blockedByArmed = !sim.activateSpecial('left');
  const ok = afterPoint === METER.charge.point && capped && activated && emptied && secondRefill && blockedByArmed;
  return { hero: '-', ability: 'meter', ok, detail: `point +${afterPoint}, cap ${capped}, refill once ${secondRefill}` };
};

/** Regressions from the 2.1 review: AI blocks, pierce vs block+hit, power spike kept for a spike. */
const checkRegressions = (): AbilityCheck[] => {
  const ai = new TeamSim();
  ai.setHeroes('aoi', 'mika');
  ai.setHumanSide(null);
  let blocks = 0;
  let rightSpecials = 0;
  for (let i = 0; i < 60 * 400 && ai.state.phase !== 'match'; i += 1) {
    ai.step(STEP);
    blocks += ai.state.events.filter((e) => e.type === 'block').length;
    rightSpecials += ai.abilities.events.filter((e) => e.side === 'right' && e.type === 'consumed').length;
    ai.state.events.length = 0;
    ai.abilities.events.length = 0;
  }

  const pierce = new TeamSim();
  pierce.setHumanSide('left');
  stage(pierce, 'block');
  // Test-only: force the pierce roll that a power spike would have made.
  (pierce as unknown as { pierceThrough: boolean }).pierceThrough = true;
  pierce.setInput({ ...IDLE, hit: true, block: true });
  pierce.step(STEP);
  const pierced = pierce.state.ball.lastHitBy !== 'left';

  const kept = new TeamSim();
  kept.setHeroes('kira', 'ren');
  kept.setHumanSide('left');
  kept.abilities.refill('left');
  kept.activateSpecial('left');
  stage(kept, 'attack');
  kept.state.teams.left[1].y = COURT.FLOOR; // on the ground: a plain shot, not a spike
  kept.state.teams.left[1].onGround = true;
  kept.state.ball.y = COURT.FLOOR - 120;
  kept.setInput({ ...IDLE, hit: true });
  kept.step(STEP);
  const stillArmed = kept.abilities.sides.left.armed && kept.state.ball.lastHitBy === 'left';

  return [
    { hero: 'mika', ability: 'ai-block', ok: blocks > 0, detail: `${blocks} AI blocks, ${rightSpecials} AI specials used` },
    { hero: '-', ability: 'pierce-vs-block+hit', ok: pierced, detail: `pierced=${pierced}` },
    { hero: 'kira', ability: 'spike-kept-on-shot', ok: stillArmed, detail: `armed after ground shot=${stillArmed}` },
  ];
};

export const runAbilityChecks = (): { content: string[]; checks: AbilityCheck[]; selfTest: ReturnType<typeof runTeamSelfTest> } => ({
  content: validateContent(),
  checks: [checkMeter(), ...HEROES.map((hero) => checkHero(hero.id)), ...checkRegressions()],
  selfTest: runTeamSelfTest(240),
});
