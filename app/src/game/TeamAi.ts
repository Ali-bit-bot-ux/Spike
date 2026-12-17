import { COURT, type InputState, type Side } from './Sim';
import { METER } from './content';
import { HAND_APEX_Y, JUMP_TIME, timeToY } from './Timing';
import type { TeamPlayer, TeamSim } from './TeamSim';

const SIDES: Side[] = ['left', 'right'];
const clamp = (v: number, min: number, max: number): number => Math.max(min, Math.min(max, v));

/** Decision-making for AI-controlled players; physics and rules stay in TeamSim. */
export class TeamAi {
  constructor(private sim: TeamSim) {}

  stepSpecials(dt: number): void {
    const s = this.sim.state;
    for (const side of SIDES) {
      if (side === this.sim.humanSide || !this.sim.abilities.ready(side)) { this.sim.aiSpecialTimer[side] = 0; continue; }
      const def = this.sim.abilities.sides[side].def;
      if (def?.type === 'next_serve' && !(s.phase === 'serve' && s.server === side)) continue;
      // Timed effects are wasted while nobody moves, so the AI saves them for the rally.
      if ((def?.type === 'movement' || def?.type === 'team') && s.phase !== 'rally') continue;
      this.sim.aiSpecialTimer[side] += dt;
      if (this.sim.aiSpecialTimer[side] >= METER.aiActivateDelay) {
        this.sim.aiSpecialTimer[side] = 0;
        this.sim.activateSpecial(side);
      }
    }
  }

  input(player: TeamPlayer, isActive: boolean): InputState {
    const out: InputState = { left: false, right: false, jump: false, hit: false };
    const s = this.sim.state;
    const b = s.ball;

    if (this.sim.timingCore && player.side === this.sim.humanSide) return this.partnerInput(player, out);

    if (!b.active || s.phase !== 'rally') {
      const home = player.homeX;
      out.left = player.x > home + 8;
      out.right = player.x < home - 8;
      return out;
    }

    if (this.sim.aiDelay[player.side] > 0) return out;

    const onMySide = player.side === 'left' ? b.x < COURT.NET_X : b.x > COURT.NET_X;
    const target = this.targetX(player, isActive);
    if (player.x < target - 10) out.right = true;
    else if (player.x > target + 10) out.left = true;

    // Jump only to attack: a first touch (receive) is played from the ground.
    if (isActive && onMySide && s.touches[player.side] > 0 && player.onGround && b.y < player.y - 130 && Math.abs(b.x - player.x) < 120) {
      out.jump = true;
    }

    const activePlayer = s.teams[player.side][s.active[player.side]];
    const activeDistance = Math.hypot(b.x - activePlayer.x, b.y - (activePlayer.y - activePlayer.h * 0.55));
    const secondTouch =
      !isActive &&
      s.touches[player.side] === 1 &&
      s.lastHitter?.side === player.side &&
      s.lastHitter.slot === s.active[player.side] &&
      activeDistance > 120;

    if ((isActive || secondTouch) && !this.sim.aiMiss[player.side] && this.sim.canHit(player)) {
      out.hit = true;
    }
    // Front player goes up to block an attack coming over the net.
    if (this.blockReady(player)) {
      out.block = true;
      out.hit = false;
      const near = Math.abs(b.x - COURT.NET_X) < 120 && b.y < COURT.NET_TOP + 10;
      out.jump = player.onGround && near && Math.abs(player.x - COURT.NET_X) < 90;
    }
    return out;
  }

  /**
   * The human's AI partner (GAME_LOOP pivot): takes balls landing in its zone, and
   * after the human's receive always sets to the human's attack spot.
   */
  private partnerInput(player: TeamPlayer, out: InputState): InputState {
    const sim = this.sim;
    const s = sim.state;
    const b = s.ball;
    const side = player.side;
    const human = s.teams[side][sim.humanSlot];
    let target = player.homeX;
    let hit = false;
    const onMySide = side === 'left' ? b.x < COURT.NET_X : b.x > COURT.NET_X;
    if (sim.partnerAttack && b.active && s.phase === 'rally' && onMySide) {
      // The human passed: run under the set, jump to meet it at the hand, spike.
      const t = timeToY(b.y, b.vy, HAND_APEX_Y);
      const dir = side === 'left' ? 1 : -1;
      const meet = t !== null ? b.x + b.vx * t - dir * 10 : player.x;
      const lim = side === 'left' ? [70, COURT.NET_X - 40] : [COURT.NET_X + 40, COURT.W - 70];
      const goal = clamp(meet, lim[0], lim[1]);
      if (player.x < goal - 6) out.right = true;
      else if (player.x > goal + 6) out.left = true;
      if (player.onGround && t !== null && t <= JUMP_TIME + 0.02 && Math.abs(player.x - goal) < 50) out.jump = true;
      if (!player.onGround && sim.canHit(player) && b.y > player.y - player.h * 1.25) out.hit = true;
      return out;
    }
    if (b.active && s.phase === 'rally' && onMySide && sim.aiDelay[side] <= 0) {
      const landing = clamp(sim.predictLandingX(b), side === 'left' ? 70 : COURT.NET_X + 50, side === 'left' ? COURT.NET_X - 50 : COURT.W - 70);
      const touches = s.touches[side];
      const fresh = touches === 0 && b.lastHitBy !== side;
      const humanPassed = touches >= 1 && s.lastHitter?.side === side && s.lastHitter.slot === sim.humanSlot;
      if (fresh && !sim.partnerPassive && Math.abs(landing - player.x) + 40 < Math.abs(landing - human.x)) {
        target = landing;
        hit = true;
      } else if (humanPassed && touches < sim.maxTouches(side) - 1) {
        target = landing;
        hit = true;
      } else if (fresh) {
        // Cover the deep court while the human takes it.
        target = side === 'left' ? Math.min(player.homeX, landing - 160) : Math.max(player.homeX, landing + 160);
      }
    } else if (b.active && s.phase === 'rally' && !onMySide) {
      target = player.homeX;
    }
    if (player.x < target - 8) out.right = true;
    else if (player.x > target + 8) out.left = true;
    if (hit && sim.canHit(player)) out.hit = true;
    return out;
  }

  private targetX(player: TeamPlayer, isActive: boolean): number {
    const s = this.sim.state;
    const b = s.ball;
    const onMySide = player.side === 'left' ? b.x < COURT.NET_X : b.x > COURT.NET_X;
    const wobble = Math.sin((s.rallyHits + player.slot * 1.7) * 1.9 + (player.side === 'left' ? 0.7 : 2.1)) * 16;

    if (isActive) {
      if (!onMySide) return player.homeX;
      const landing = this.sim.predictLandingX(b);
      const clamped =
        player.side === 'left'
          ? clamp(landing, 80, COURT.NET_X - 50)
          : clamp(landing, COURT.NET_X + 50, COURT.W - 80);
      return clamped + wobble;
    }

    if (this.blockReady(player)) return player.side === 'left' ? COURT.NET_X - 55 : COURT.NET_X + 55;
    if (player.role === 'front') return (player.side === 'left' ? 540 : 740) + wobble;
    return (player.side === 'left' ? 200 : 1080) + wobble;
  }

  private blockReady(player: TeamPlayer): boolean {
    const b = this.sim.state.ball;
    const s = this.sim.state;
    if (player.role !== 'front' || player.slot === s.active[player.side] || !this.sim.aiBlockTry[player.side]) return false;
    if (b.lastHitBy === player.side || s.touches[player.side] > 0) return false;
    return Math.abs(b.x - COURT.NET_X) < 260;
  }
}
