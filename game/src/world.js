// The match itself: the state machine (title, kickoff, play, goal, halftime,
// full time), the clock, the score, the restarts, and the human's player. The
// physics lives in physics.js and the brains in ai.js; this file decides what a
// goal, a throw-in or a half-time means.
import { BALL, FORMATION, MATCH, PITCH, PLAYER, TEAMS } from './config.js';
import { Ball } from './physics.js';
import { updateAI, bestPassTarget } from './ai.js';
import { clamp, makeRng } from './random.js';

const NAMES = {
  home: ['Bambang', 'Agus', 'Slamet', 'Rian', 'Joko'],
  away: ['Dedi', 'Eko', 'Fajar', 'Gilang', 'Hendra'],
};
const NUMBERS = [1, 2, 3, 7, 9];

export class World {
  constructor(seed = 1) {
    this.rng = makeRng(seed);
    this.ball = new Ball();
    this.players = [];
    this.log = [];
    this.sounds = null;
    this.resetMatch();
  }

  resetMatch() {
    this.state = 'title';
    this.stateT = 0;
    this.paused = false;
    this.score = { home: 0, away: 0 };
    this.clock = 0;          // real seconds of play elapsed
    this.half = 1;
    this.scorers = [];
    this.charge = 0;
    this.charging = false;
    this.shake = 0;
    this.crowd = 0.15;
    this.restartFreeze = 0;
    this.banner = null;
    this.players = [];
    for (const team of ['home', 'away']) {
      FORMATION.forEach((spot, i) => {
        this.players.push({
          team, role: spot.role, num: NUMBERS[i], name: NAMES[team][i],
          x: 0, y: 0, vx: 0, vy: 0, faceX: 1, faceY: 0,
          stamina: PLAYER.staminaMax, tackleCd: 0,
          homeX: 0, homeY: 0, controlled: false,
        });
      });
    }
    this.controlled = null;
    this._carrier = null; // who had the ball last frame: control follows a change
    this._placeFormation('home');
  }

  // +1 attacks right, -1 attacks left. Home starts attacking right.
  attackDir(team) {
    const homeRight = this.half === 1;
    if (team === 'home') return homeRight ? 1 : -1;
    return homeRight ? -1 : 1;
  }
  defendDir(team) { return this.attackDir(team); }
  ownGoalX(team) { return this.attackDir(team) > 0 ? PITCH.x : PITCH.x + PITCH.w; }
  oppGoalX(team) { return this.attackDir(team) > 0 ? PITCH.x + PITCH.w : PITCH.x; }

  _placeFormation(kickoffTeam) {
    for (const p of this.players) {
      const spot = FORMATION.find((s) => s.role === p.role);
      const idx = FORMATION.indexOf(spot);
      const frac = FORMATION[idx];
      const dir = this.attackDir(p.team);
      const gx = this.ownGoalX(p.team);
      p.homeX = gx + dir * frac.x * PITCH.w;
      p.homeY = PITCH.y + frac.y * PITCH.h;
      p.x = p.homeX; p.y = p.homeY;
      p.vx = 0; p.vy = 0;
      p.faceX = dir; p.faceY = 0;
      p.stamina = PLAYER.staminaMax;
    }
    const cy = PITCH.y + PITCH.h / 2;
    const cx = PITCH.x + PITCH.w / 2;
    this.ball.reset(cx, cy);
    const kicker = this.players.find((p) => p.team === kickoffTeam && p.role === 'FW');
    kicker.x = cx - this.attackDir(kickoffTeam) * 24;
    kicker.y = cy + 10;
    kicker.faceX = this.attackDir(kickoffTeam);
    this.ball.owner = kicker;
    this.ball.lastTouch = kickoffTeam;
    this._carrier = kicker;
    this._setControlled(this.players.find((p) => p.team === 'home' && p.role === 'FW'));
  }

  _setControlled(p) {
    if (!p || p.role === 'GK') return;
    for (const q of this.players) q.controlled = false;
    p.controlled = true;
    this.controlled = p;
  }

  startMatch() {
    this.resetMatch();
    this.state = 'kickoff';
    this.stateT = 0;
    this._placeFormation('home');
    this.banner = { text: 'GARUDA CUP', sub: 'Garuda Merah vs Biru Samudra — tekan ENTER untuk kick-off', t: 0 };
    this.log.push('kickoff home');
  }

  displayClock() {
    const total = Math.min(Math.floor(this.clock * 30), 90 * 60);
    const m = Math.floor(total / 60), s = total % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  // ---- events the other modules call back into ---------------------------

  onKick(p, power) {
    this.crowd = clamp(this.crowd + 0.08 + power * 0.1, 0, 1);
    if (this.sounds) this.sounds.kick(power);
  }

  onTackle(p) {
    this.crowd = clamp(this.crowd + 0.1, 0, 1);
    this.log.push(`tackle ${p.team} ${p.name}`);
  }

  onGoal(team, scorer) {
    this.score[team] += 1;
    this.scorers.push({ team, name: scorer.name, minute: this.displayClock() });
    this.state = 'goal';
    this.stateT = 0;
    this.shake = 7;
    this.crowd = 1;
    this.banner = { text: 'GOOOL!', sub: `${TEAMS[team].name} — ${scorer.name} ${this.displayClock()}`, t: 0 };
    if (this.sounds) { this.sounds.cheer(); this.sounds.goalHorn(); }
    this.log.push(`goal ${team} ${scorer.name} ${this.score.home}-${this.score.away}`);
  }

  // ---- per-frame update ---------------------------------------------------

  step(dt, input, sounds) {
    this.sounds = sounds;
    this.stateT += dt;
    this.shake = Math.max(0, this.shake - dt * 14);
    this.crowd = Math.max(0.12, this.crowd - dt * 0.12);
    if (this.banner) this.banner.t += dt;

    if (input) {
      if (input.mutePressed && sounds) sounds.toggleMute();
      if (this.state === 'title' && input.startPressed) { this.startMatch(); return; }
      if (this.state === 'fulltime' && input.restartPressed) { this.startMatch(); return; }
      if (input.pausePressed && (this.state === 'play' || this.paused)) this.paused = !this.paused;
    }
    if (this.paused) return;

    switch (this.state) {
      case 'title': break;
      case 'kickoff':
        if (this.stateT >= MATCH.kickoffPause) { this.state = 'play'; this.stateT = 0; }
        break;
      case 'goal':
        if (this.stateT >= MATCH.goalPause) {
          const conceding = this.scorers[this.scorers.length - 1].team === 'home' ? 'away' : 'home';
          this._placeFormation(conceding);
          this.state = 'kickoff'; this.stateT = 0; this.banner = null;
        }
        break;
      case 'halftime':
        if (this.stateT >= MATCH.halftimePause) {
          this.half = 2;
          this._placeFormation('away');
          this.state = 'kickoff'; this.stateT = 0; this.banner = null;
        }
        break;
      case 'restart':
        if (this.stateT >= 0.8) { this.state = 'play'; this.stateT = 0; }
        break;
      case 'play':
        this.clock += dt;
        this._playStep(dt, input);
        if (this.clock >= MATCH.halfSeconds * 2) this._fullTime();
        else if (this.half === 1 && this.clock >= MATCH.halfSeconds) this._halfTime();
        break;
      case 'fulltime': break;
    }
  }

  _halfTime() {
    this.state = 'halftime'; this.stateT = 0;
    this.banner = { text: 'BABAK KEDUA', sub: 'Tim bertukar sisi — Biru Samudra kick-off', t: 0 };
    if (this.sounds) this.sounds.whistle(2);
    this.log.push('halftime');
  }

  _fullTime() {
    this.state = 'fulltime'; this.stateT = 0;
    const h = this.score.home, a = this.score.away;
    const result = h > a ? 'GARUDA MERAH MENANG!' : a > h ? 'BIRU SAMUDRA MENANG!' : 'IMBANG!';
    this.banner = { text: 'PELUIT PANJANG', sub: `${result} ${h} — ${a}`, t: 0 };
    if (this.sounds) this.sounds.whistle(3);
    this.log.push(`fulltime ${h}-${a}`);
  }

  _playStep(dt, input) {
    const ball = this.ball;
    // Control follows the ball when possession changes hands — a pass received,
    // a trap, a kick-off — but never every frame: a player who Tabs away from
    // the carrier stays switched until the ball changes hands.
    if (ball.owner !== this._carrier) {
      this._carrier = ball.owner;
      if (ball.owner && ball.owner.team === 'home' && !ball.owner.controlled) {
        this._setControlled(ball.owner);
      }
    }
    if (input) this._controlStep(dt, input);
    updateAI(this, dt);
    // Separation: players are solid and never stack on one spot.
    this._separate();
    ball.step(dt);
    for (const p of this.players) {
      const caught = ball.tryTrap(p, this.rng);
      if (caught === 'parry') this.log.push(`save ${p.team} ${p.name}`);
    }
    this._checkBounds();
  }

  _controlStep(dt, input) {
    const p = this.controlled;
    if (!p || this.state !== 'play') return;
    const mv = input.moveVector();
    const wantSprint = input.sprint && p.stamina > 1 && (mv.x !== 0 || mv.y !== 0);
    const speed = wantSprint ? PLAYER.sprintSpeed : PLAYER.walkSpeed;
    if (wantSprint) p.stamina = Math.max(0, p.stamina - PLAYER.sprintDrain * dt);
    else p.stamina = Math.min(PLAYER.staminaMax, p.stamina + PLAYER.staminaRegen * dt);
    if (mv.x !== 0 || mv.y !== 0) {
      p.vx += mv.x * PLAYER.accel * dt;
      p.vy += mv.y * PLAYER.accel * dt;
      p.faceX = mv.x; p.faceY = mv.y;
    }
    const sp = Math.hypot(p.vx, p.vy);
    if (sp > speed) { p.vx = (p.vx / sp) * speed; p.vy = (p.vy / sp) * speed; }
    p.x = clamp(p.x + p.vx * dt, PITCH.x - 30, PITCH.x + PITCH.w + 30);
    p.y = clamp(p.y + p.vy * dt, PITCH.y - 30, PITCH.y + PITCH.h + 30);
    p.vx *= Math.pow(0.88, dt * 60);
    p.vy *= Math.pow(0.88, dt * 60);

    const hasBall = this.ball.owner === p;
    if (input.switchPressed) this._switchControl();
    if (hasBall && input.passPressed) this._doPass(null);
    const click = input.click();
    if (hasBall && click) {
      const mate = this.players.find((q) =>
        q.team === 'home' && q !== p && q.role !== 'GK' &&
        Math.hypot(q.x - click.x, q.y - click.y) < 42);
      if (mate) this._doPass(mate);
    }
    if (hasBall && input.shootHeld) {
      this.charging = true;
      this.charge = Math.min(1, this.charge + dt / 0.9);
    } else if (hasBall && this.charging && input.shootReleased) {
      this._doShoot();
    }
    if (!hasBall) { this.charging = false; this.charge = 0; }
    // Tackle without the ball: a press of X near the carrier pokes it loose.
    if (!hasBall && input.passPressed) {
      const carrier = this.ball.owner;
      if (carrier && carrier.team !== 'home' &&
          Math.hypot(carrier.x - p.x, carrier.y - p.y) < PLAYER.tackleRange + 14 &&
          p.tackleCd <= 0) {
        p.tackleCd = PLAYER.tackleCooldown;
        if (this.rng() < PLAYER.tackleWin) {
          const a = Math.atan2(carrier.y - p.y, carrier.x - p.x) + (this.rng() - 0.5);
          this.ball.owner = null;
          this.ball.vx = Math.cos(a) * 280; this.ball.vy = Math.sin(a) * 280;
          this.ball.lastTouch = 'home';
          this.onTackle(p);
        }
      }
    }
    p.tackleCd = Math.max(0, p.tackleCd - dt);
  }

  _switchControl() {
    const cands = this.players.filter((q) => q.team === 'home' && q.role !== 'GK');
    cands.sort((a, b) =>
      Math.hypot(a.x - this.ball.x, a.y - this.ball.y) - Math.hypot(b.x - this.ball.x, b.y - this.ball.y));
    const next = cands.find((q) => q !== this.controlled) || cands[0];
    this._setControlled(next);
  }

  _doPass(mate) {
    const p = this.controlled;
    const target = mate || bestPassTarget(this, p);
    if (!target) return;
    this.ball.passTo(target.x + target.vx * 0.22, target.y + target.vy * 0.22);
    this.ball.lastTouch = 'home';
    this.onKick(p, 0.35);
    this.log.push(`pass ${p.name} -> ${target.name}`);
  }

  _doShoot() {
    const p = this.controlled;
    const power = 0.35 + 0.65 * this.charge;
    const goalX = this.oppGoalX('home');
    const cy = PITCH.y + PITCH.h / 2;
    const mvY = p.faceY;
    const aimY = cy + (mvY < -0.3 ? -40 : mvY > 0.3 ? 40 : (this.rng() - 0.5) * 30);
    // Aim from the ball, not the player: the ball rides a step ahead of its
    // carrier, and from close range that offset is the difference between the
    // corner and the post.
    const angle = Math.atan2(aimY - this.ball.y, goalX - this.ball.x);
    this.ball.kick(angle, power, power * 0.85);
    this.ball.lastTouch = 'home';
    this.crowd = clamp(this.crowd + 0.3, 0, 1);
    this.onKick(p, power);
    this.log.push(`shot ${p.name} power ${power.toFixed(2)}`);
    this.charging = false;
    this.charge = 0;
  }

  _separate() {
    const ps = this.players;
    for (let i = 0; i < ps.length; i++) {
      for (let j = i + 1; j < ps.length; j++) {
        const a = ps[i], b = ps[j];
        const dx = b.x - a.x, dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        const min = PLAYER.radius * 2 - 2;
        if (d > 0.01 && d < min) {
          const push = (min - d) / 2;
          const nx = dx / d, ny = dy / d;
          a.x -= nx * push; a.y -= ny * push;
          b.x += nx * push; b.y += ny * push;
        }
      }
    }
  }

  _checkBounds() {
    const ball = this.ball;
    const cy = PITCH.y + PITCH.h / 2;
    const inMouth = Math.abs(ball.y - cy) < PITCH.goalHalf;
    // A goal: the ball crosses the line inside the mouth, under the bar.
    // Who scored is the team attacking that end this half.
    if (ball.z < 34) {
      if (ball.x < PITCH.x && inMouth) return this._goalFor(this.attackDir('home') < 0 ? 'home' : 'away');
      if (ball.x > PITCH.x + PITCH.w && inMouth) return this._goalFor(this.attackDir('home') > 0 ? 'home' : 'away');
    }
    if (ball.owner) return; // a dribbled ball never leaves the pitch
    if (ball.x < PITCH.x - 4 || ball.x > PITCH.x + PITCH.w + 4) {
      // Past the goal line outside the mouth: goal kick or corner.
      const rightEnd = ball.x > PITCH.x + PITCH.w / 2;
      const defender = this.attackDir('home') > 0
        ? (rightEnd ? 'away' : 'home') : (rightEnd ? 'home' : 'away');
      const attacker = defender === 'home' ? 'away' : 'home';
      if (ball.lastTouch === attacker) this._restartGoalKick(defender);
      else this._restartCorner(attacker, rightEnd);
      return;
    }
    if (ball.y < PITCH.y - 4 || ball.y > PITCH.y + PITCH.h + 4) {
      const team = ball.lastTouch === 'home' ? 'away' : 'home';
      this._restartThrowIn(team);
    }
  }

  _goalFor(scoringTeam) {
    // The scorer is the player who had it, or the nearest of the scoring team.
    const scorer = (this.ball.owner && this.ball.owner.team === scoringTeam)
      ? this.ball.owner
      : this.players
        .filter((p) => p.team === scoringTeam)
        .sort((a, b) => Math.hypot(a.x - this.ball.x, a.y - this.ball.y) - Math.hypot(b.x - this.ball.x, b.y - this.ball.y))[0];
    this.ball.owner = null;
    this.onGoal(scoringTeam, scorer);
  }

  _restartThrowIn(team) {
    const ball = this.ball;
    const y = ball.y < PITCH.y ? PITCH.y + 6 : PITCH.y + PITCH.h - 6;
    const x = clamp(ball.x, PITCH.x + 40, PITCH.x + PITCH.w - 40);
    const taker = this._nearestOutfielder(team, x, y);
    this._placeRestart(taker, x, y, team);
    this.log.push(`throw-in ${team}`);
  }

  _restartCorner(team, attackingRight) {
    const x = attackingRight ? PITCH.x + PITCH.w - 12 : PITCH.x + 12;
    const y = this.ball.y < PITCH.y + PITCH.h / 2 ? PITCH.y + 12 : PITCH.y + PITCH.h - 12;
    const taker = this._nearestOutfielder(team, x, y);
    this._placeRestart(taker, x, y, team);
    this.log.push(`corner ${team}`);
  }

  _restartGoalKick(team) {
    const dir = this.attackDir(team);
    const gx = this.ownGoalX(team);
    const x = gx + dir * PITCH.w * MATCH.goalKickSpot;
    const y = PITCH.y + PITCH.h / 2;
    const taker = this.players.find((p) => p.team === team && p.role === 'GK');
    this._placeRestart(taker, x, y, team);
    this.log.push(`goal-kick ${team}`);
  }

  _nearestOutfielder(team, x, y) {
    return this.players
      .filter((p) => p.team === team && p.role !== 'GK')
      .sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0];
  }

  _placeRestart(taker, x, y, team) {
    taker.x = x; taker.y = y;
    this.ball.reset(x, y);
    this.ball.owner = taker;
    this.ball.lastTouch = team;
    this._carrier = taker;
    if (team === 'home') this._setControlled(taker);
    this.state = 'restart';
    this.stateT = 0;
  }
}
