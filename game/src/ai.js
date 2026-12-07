// The brains of the nine players the human does not control: teammates who spread
// out and make runs, opponents who press the ball, and keepers who guard the line.
// Every decision here is a small readable rule, never a black box.
import { BALL, PITCH, PLAYER } from './config.js';
import { angleTo, clamp, dist2 } from './random.js';

function steer(p, tx, ty, speed, dt) {
  const d = Math.hypot(tx - p.x, ty - p.y);
  if (d < 4) { p.vx *= 0.8; p.vy *= 0.8; return; }
  const ax = ((tx - p.x) / d) * PLAYER.accel;
  const ay = ((ty - p.y) / d) * PLAYER.accel;
  p.vx += ax * dt; p.vy += ay * dt;
  const sp = Math.hypot(p.vx, p.vy);
  const cap = Math.min(speed, sp);
  if (sp > cap && sp > 0.01) { p.vx = (p.vx / sp) * cap; p.vy = (p.vy / sp) * cap; }
  p.faceX = p.vx / (sp || 1); p.faceY = p.vy / (sp || 1);
}

function movePlayer(p, dt) {
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  p.x = clamp(p.x, PITCH.x - 30, PITCH.x + PITCH.w + 30);
  p.y = clamp(p.y, PITCH.y - 30, PITCH.y + PITCH.h + 30);
  p.vx *= Math.pow(0.88, dt * 60);
  p.vy *= Math.pow(0.88, dt * 60);
}

// Where a player stands when their team has the ball: formation spot shifted
// toward the attack, stretched wide so a pass always has somewhere to go.
function attackSpot(p, world) {
  const dir = world.attackDir(p.team);
  const spread = p.role === 'DF' ? 0.5 : p.role === 'MF' ? 0.75 : 1;
  const tx = p.homeX + dir * 130 * spread;
  const ty = clamp(p.homeY + (world.ball.y - (PITCH.y + PITCH.h / 2)) * 0.25, PITCH.y + 30, PITCH.y + PITCH.h - 30);
  return { x: tx, y: ty };
}

// Where a player stands when defending: between the ball and their own goal.
function defendSpot(p, world) {
  const goalX = world.ownGoalX(p.team);
  const t = 0.35;
  const tx = p.homeX * (1 - t) + (goalX + (world.ball.x - goalX) * 0.45) * t;
  const ty = clamp(p.homeY * 0.6 + world.ball.y * 0.4, PITCH.y + 30, PITCH.y + PITCH.h - 30);
  return { x: tx, y: ty };
}

function goalkeeperSpot(p, world) {
  const goalX = world.ownGoalX(p.team);
  const cy = PITCH.y + PITCH.h / 2;
  // Stand a step off the line, tracking the ball's height on the pitch.
  const ty = clamp(cy + (world.ball.y - cy) * 0.32, cy - PITCH.goalHalf + 8, cy + PITCH.goalHalf - 8);
  return { x: goalX + (p.team === 'home' ? 14 : -14) * world.defendDir(p.team), y: ty };
}

export function updateAI(world, dt) {
  const ball = world.ball;
  for (const p of world.players) {
    if (p.controlled) continue;
    p.tackleCd = Math.max(0, p.tackleCd - dt);

    if (p.role === 'GK') {
      const spot = goalkeeperSpot(p, world);
      // A shot flying at the goal: dive for where it will cross the line.
      if (!ball.owner && ball.lastTouch !== p.team && Math.abs(ball.vx) > 240) {
        const goalX = world.ownGoalX(p.team);
        const t = (goalX - ball.x) / (ball.vx || 1);
        if (t > 0 && t < 0.9) {
          const iy = ball.y + ball.vy * t;
          if (Math.abs(iy - (PITCH.y + PITCH.h / 2)) < PITCH.goalHalf + 30) {
            // A dive is a guess, not a certainty: the keeper reads the line
            // with an error, and dives a touch slower than a sprint.
            const guess = iy + (world.rng() - 0.5) * 70;
            steer(p, goalX, guess, PLAYER.sprintSpeed * 0.85, dt);
            movePlayer(p, dt);
            continue;
          }
        }
      }
      steer(p, spot.x, spot.y, PLAYER.walkSpeed * 0.9, dt);
      movePlayer(p, dt);
      continue;
    }

    const hasBall = ball.owner && ball.owner.team === p.team;
    const carrier = ball.owner;
    if (hasBall) {
      if (carrier === p) {
        aiWithBall(world, p, dt);
      } else {
        const spot = attackSpot(p, world);
        steer(p, spot.x, spot.y, PLAYER.walkSpeed, dt);
      }
    } else if (!ball.owner) {
      // Loose ball: the nearest two of each side chase it, the rest hold shape.
      const near = nearestChasers(world, p.team, 2).includes(p);
      if (near) steer(p, ball.x, ball.y, PLAYER.sprintSpeed * 0.92, dt);
      else {
        const spot = defendSpot(p, world);
        steer(p, spot.x, spot.y, PLAYER.walkSpeed, dt);
      }
    } else {
      // Opponents have it: the nearest two press, the rest fall back.
      const pressers = nearestChasers(world, p.team, 2);
      if (pressers.includes(p)) {
        steer(p, carrier.x, carrier.y, PLAYER.sprintSpeed * 0.95, dt);
        tryTackle(world, p, carrier, dt);
      } else {
        const spot = defendSpot(p, world);
        steer(p, spot.x, spot.y, PLAYER.walkSpeed * 1.05, dt);
      }
    }
    movePlayer(p, dt);
  }
}

function nearestChasers(world, team, n) {
  return world.players
    .filter((p) => p.team === team && p.role !== 'GK')
    .sort((a, b) => dist2(a.x, a.y, world.ball.x, world.ball.y) - dist2(b.x, b.y, world.ball.x, world.ball.y))
    .slice(0, n);
}

// The away AI's decisions with the ball: dribble upfield, pass when pressed,
// shoot when the goal is close enough to threaten. A keeper who catches the
// ball never dribbles: they distribute at once, up the pitch.
function aiWithBall(world, p, dt) {
  const ball = world.ball;
  if (p.role === 'GK') {
    const mate = bestPassTarget(world, p);
    if (mate) {
      ball.passTo(mate.x + mate.vx * 0.25, mate.y + mate.vy * 0.25);
    } else {
      // Nobody open: clear it long toward the far end.
      ball.kick(angleTo(p.x, p.y, world.oppGoalX(p.team), PITCH.y + PITCH.h / 2), 0.45, 0.25);
    }
    ball.lastTouch = p.team;
    world.onKick(p, 0.4);
    return;
  }
  const goalX = world.oppGoalX(p.team);
  const cy = PITCH.y + PITCH.h / 2;
  const dGoal = Math.hypot(goalX - p.x, cy - p.y);
  const presser = world.players
    .filter((q) => q.team !== p.team && q.role !== 'GK')
    .reduce((best, q) => {
      const d = dist2(q.x, q.y, p.x, p.y);
      return d < best.d ? { q, d } : best;
    }, { q: null, d: Infinity });

  if (dGoal < 270 && Math.abs(p.y - cy) < 200 && ball.z === 0) {
    // In range: shoot at the far corner, power by distance. Aim from the ball,
    // which rides a step ahead of the carrier, not from the carrier.
    const aimY = cy + (p.y > cy ? -38 : 38);
    ball.kick(angleTo(ball.x, ball.y, goalX, aimY), clamp(0.55 + (300 - dGoal) / 500, 0.4, 1), 0.45);
    ball.lastTouch = p.team;
    world.onKick(p, 0.8);
    return;
  }
  if (presser.d < 42 * 42 && world.rng() < 0.5) {
    // Pressed: pass to the most open teammate upfield.
    const mate = bestPassTarget(world, p);
    if (mate) {
      ball.passTo(mate.x + mate.vx * 0.25, mate.y + mate.vy * 0.25);
      ball.lastTouch = p.team;
      world.onKick(p, 0.4);
      return;
    }
  }
  // Otherwise dribble toward goal, veering away from the nearest presser.
  let tx = goalX, ty = cy + (p.y - cy) * 0.4;
  if (presser.q) {
    const away = angleTo(presser.q.x, presser.q.y, p.x, p.y);
    tx = p.x + Math.cos(away) * 60 + (goalX - p.x) * 0.3;
    ty = p.y + Math.sin(away) * 60;
  }
  steer(p, tx, ty, PLAYER.walkSpeed * 1.05, dt);
}

// Best pass target: open, upfield, and roughly in the direction the carrier faces.
export function bestPassTarget(world, from) {
  const dir = world.attackDir(from.team);
  let best = null, bestScore = -Infinity;
  for (const m of world.players) {
    if (m.team !== from.team || m === from || m.role === 'GK') continue;
    const dx = m.x - from.x, dy = m.y - from.y;
    const d = Math.hypot(dx, dy);
    if (d < 30 || d > 460) continue;
    const forward = (dx * dir) / d;
    const nearestFoe = Math.min(...world.players
      .filter((q) => q.team !== from.team)
      .map((q) => Math.hypot(q.x - m.x, q.y - m.y)));
    const score = forward * 2 + Math.min(nearestFoe, 120) / 60 - d / 400;
    if (score > bestScore) { bestScore = score; best = m; }
  }
  return best;
}

function tryTackle(world, p, carrier, dt) {
  if (p.tackleCd > 0) return;
  const d = Math.hypot(p.x - carrier.x, p.y - carrier.y);
  if (d > PLAYER.tackleRange) return;
  p.tackleCd = PLAYER.tackleCooldown;
  if (world.rng() < PLAYER.tackleWin) {
    // Poke it loose: the ball spills away from the tackler.
    const a = angleTo(p.x, p.y, carrier.x, carrier.y) + (world.rng() - 0.5) * 1.2;
    world.ball.owner = null;
    world.ball.vx = Math.cos(a) * 260;
    world.ball.vy = Math.sin(a) * 260;
    world.ball.lastTouch = p.team;
    world.onTackle(p);
  } else {
    // Missed: the tackler stumbles a step and the carrier keeps it.
    p.vx *= 0.2; p.vy *= 0.2;
  }
}
