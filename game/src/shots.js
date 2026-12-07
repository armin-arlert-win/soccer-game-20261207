// Deterministic states for the screenshots (?shot=…&seed=1): each builds a World,
// arranges it into one frozen moment, and steps it a fixed number of times, so
// the same query always renders the same frame. The live game never uses these.
import { PITCH } from './config.js';
import { World } from './world.js';

function base(seed) {
  const world = new World(seed);
  world.resetMatch();
  world.state = 'play';
  return world;
}

function settle(world, steps = 24) {
  for (let i = 0; i < steps; i++) world.step(1 / 60, null, null);
}

// The cover: mid-play, the home striker carrying the ball toward the right goal
// with a defender pressing and the keeper set — pitch, goals, teams, ball,
// scoreboard and clock all in one frame. Positions are composed after a short
// settle, so the frame is exactly this one every time.
function cover(world) {
  settle(world, 12);
  world.clock = 46.47; // 23:14 on the match clock
  world.crowd = 0.4;
  const at = (name, x, y) => {
    const p = world.players.find((q) => q.name === name);
    p.x = x; p.y = y; p.vx = 0; p.vy = 0;
    return p;
  };
  at('Bambang', PITCH.x + 14, PITCH.y + PITCH.h / 2);
  at('Agus', 520, 470);
  at('Slamet', 430, 210);
  at('Rian', 640, 300);
  const joko = at('Joko', 760, 372);
  joko.faceX = 1; joko.faceY = 0;
  at('Dedi', PITCH.x + PITCH.w - 14, PITCH.y + PITCH.h / 2 - 12);
  at('Eko', 815, 415);
  at('Fajar', 700, 470);
  at('Gilang', 690, 250);
  at('Hendra', 880, 300);
  world.ball.owner = joko;
  world.ball.lastTouch = 'home';
  world.ball.step(0); // snap the ball to the carrier's feet (no frame steps in shot mode)
  world._setControlled(joko);
  return world;
}

// A pass travelling: the ball is mid-flight from midfield to the striker.
function pass(world) {
  settle(world, 12);
  world.clock = 82.23; // 41:07
  world.crowd = 0.45;
  const at = (name, x, y) => {
    const p = world.players.find((q) => q.name === name);
    p.x = x; p.y = y; p.vx = 0; p.vy = 0;
    return p;
  };
  at('Rian', 620, 330);
  const joko = at('Joko', 900, 300);
  joko.faceX = -1;
  world.ball.owner = null;
  world.ball.x = 730; world.ball.y = 318;
  world.ball.vx = 520; world.ball.vy = -30;
  world.ball.lastTouch = 'home';
  world._setControlled(joko);
  return world;
}

// A goal: the ball is in the net, the banner is up and the crowd is leaping.
function goal(world) {
  world.clock = 135.07; // 67:32, second half
  world.half = 2;
  world.score = { home: 2, away: 1 };
  world.scorers = [
    { team: 'home', name: 'Joko', minute: '23:14' },
    { team: 'away', name: 'Hendra', minute: '51:40' },
    { team: 'home', name: 'Rian', minute: '67:32' },
  ];
  const byName = (name) => world.players.find((p) => p.name === name);
  const joko = byName('Joko'), rian = byName('Rian');
  joko.x = 1060; joko.y = 330; rian.x = 1010; rian.y = 400;
  world.ball.owner = null;
  world.ball.x = PITCH.x + PITCH.w + 8;
  world.ball.y = PITCH.y + PITCH.h / 2 - 20;
  world.ball.vx = 0; world.ball.vy = 0;
  world.ball.lastTouch = 'home';
  world.state = 'goal';
  world.stateT = 0.6;
  world.shake = 5;
  world.crowd = 1;
  world.banner = { text: 'GOOOL!', sub: 'GARUDA MERAH — Rian 67:32', t: 0.6 };
  world.log.push('goal home Rian 2-1');
  return world;
}

// Full time: the result panel over the pitch, 3–2 to the home side.
function ending(world) {
  world.clock = 180; // 90:00, second half
  world.half = 2;
  world.score = { home: 3, away: 2 };
  world.scorers = [
    { team: 'home', name: 'Joko', minute: '23:14' },
    { team: 'away', name: 'Hendra', minute: '51:40' },
    { team: 'home', name: 'Rian', minute: '67:32' },
    { team: 'away', name: 'Gilang', minute: '74:05' },
    { team: 'home', name: 'Joko', minute: '88:12' },
  ];
  world.state = 'fulltime';
  world.stateT = 0;
  world.banner = { text: 'PELUIT PANJANG', sub: 'GARUDA MERAH MENANG! 3 — 2', t: 0 };
  world.crowd = 0.5;
  return world;
}

export function buildShot(name, seed = 1) {
  const world = base(seed);
  if (name === 'play' || name === 'start') return cover(world);
  if (name === 'pass') return pass(world);
  if (name === 'goal') return goal(world);
  if (name === 'ending') return ending(world);
  return cover(world);
}
