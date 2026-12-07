// Everything the eye sees, painted in code on one canvas: the stands and their
// crowd, the marked pitch, the two goals with nets, the players in readable kits,
// the ball with its shadow and speed trail, and the scoreboard, clock and banners.
// Nothing here loads a file; every colour and dot comes from code.
import { BALL, CANVAS_H, CANVAS_W, PITCH, TEAMS } from './config.js';
import { clamp, makeRng } from './random.js';

const GK_SHIRT = '#ffd23f';
const CROWD_COLORS = ['#f2f2f2', '#ffd23f', '#ff6b6b', '#4ecdc4', '#f7b731', '#a55eea', '#fd9644'];

// The crowd is fixed per game: dots placed once from a seed, then they only jump.
function makeCrowd(seed) {
  const rng = makeRng(seed);
  const dots = [];
  const strips = [
    { x0: 8, y0: 8, x1: CANVAS_W - 8, y1: PITCH.y - 14 },
    { x0: 8, y0: PITCH.y + PITCH.h + 14, x1: CANVAS_W - 8, y1: CANVAS_H - 8 },
    { x0: 8, y0: PITCH.y - 14, x1: PITCH.x - 14, y1: PITCH.y + PITCH.h + 14 },
    { x0: PITCH.x + PITCH.w + 14, y0: PITCH.y - 14, x1: CANVAS_W - 8, y1: PITCH.y + PITCH.h + 14 },
  ];
  for (const s of strips) {
    for (let x = s.x0 + 4; x < s.x1; x += 13) {
      for (let y = s.y0 + 5; y < s.y1; y += 12) {
        dots.push({
          x: x + rng() * 6, y: y + rng() * 5,
          c: CROWD_COLORS[Math.floor(rng() * CROWD_COLORS.length)],
          ph: rng() * Math.PI * 2, sp: 6 + rng() * 5,
        });
      }
    }
  }
  return dots;
}

export class Renderer {
  constructor(seed = 1) {
    this.crowd = makeCrowd(seed);
  }

  render(ctx, world, timeMs) {
    const t = timeMs / 1000;
    ctx.save();
    if (world.shake > 0.3) {
      // A deterministic wobble from the render clock, never Math.random: the
      // same frozen frame must paint the same pixels every time.
      ctx.translate(Math.sin(t * 61.3) * world.shake, Math.cos(t * 53.7) * world.shake);
    }
    this._stands(ctx, world, t);
    this._pitch(ctx);
    this._goals(ctx);
    for (const p of world.players) this._player(ctx, world, p, t);
    this._ball(ctx, world, t);
    ctx.restore();
    this._scoreboard(ctx, world);
    this._hints(ctx, world);
    this._banner(ctx, world, t);
    if (world.state === 'title') this._title(ctx, world);
    if (world.state === 'fulltime') this._fullTime(ctx, world);
    if (world.paused) this._paused(ctx);
  }

  _stands(ctx, world, t) {
    const g = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
    g.addColorStop(0, '#12233d'); g.addColorStop(1, '#0b1526');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    // The crowd: dots that hop when the excitement rises (a goal makes them leap).
    const exc = world.crowd;
    for (const d of this.crowd) {
      const jump = exc > 0.3 ? Math.abs(Math.sin(t * d.sp + d.ph)) * exc * 7 : 0;
      ctx.fillStyle = d.c;
      ctx.globalAlpha = 0.75;
      ctx.beginPath();
      ctx.arc(d.x, d.y - jump, 3.1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // Advertising boards between the crowd and the pitch.
    ctx.fillStyle = '#f4f6f0';
    ctx.fillRect(PITCH.x - 8, PITCH.y - 8, PITCH.w + 16, 4);
    ctx.fillRect(PITCH.x - 8, PITCH.y + PITCH.h + 4, PITCH.w + 16, 4);
  }

  _pitch(ctx) {
    const { x, y, w, h } = PITCH;
    // Mowing stripes.
    const stripes = 10;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? PITCH.stripeA : PITCH.stripeB;
      ctx.fillRect(x + (w / stripes) * i, y, w / stripes + 1, h);
    }
    ctx.strokeStyle = PITCH.line;
    ctx.lineWidth = 3;
    ctx.strokeRect(x, y, w, h);
    // Halfway line and centre circle.
    ctx.beginPath();
    ctx.moveTo(x + w / 2, y); ctx.lineTo(x + w / 2, y + h);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x + w / 2, y + h / 2, 78, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = PITCH.line;
    ctx.beginPath();
    ctx.arc(x + w / 2, y + h / 2, 4, 0, Math.PI * 2);
    ctx.fill();
    // Penalty boxes, six-yard boxes and arcs, both ends.
    for (const side of [0, 1]) {
      const gx = side === 0 ? x : x + w;
      const dir = side === 0 ? 1 : -1;
      ctx.strokeRect(side === 0 ? x : x + w - 150, y + (h - 300) / 2, 150, 300);
      ctx.strokeRect(side === 0 ? x : x + w - 62, y + (h - 170) / 2, 62, 170);
      ctx.beginPath();
      ctx.arc(gx + dir * 104, y + h / 2, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(gx + dir * 104, y + h / 2, 62, side === 0 ? -Math.PI / 3 : Math.PI * 2 / 3, side === 0 ? Math.PI / 3 : Math.PI * 4 / 3);
      ctx.stroke();
      // Corner arcs: quarter-circles inside the pitch, not rings.
      const corners = [
        { cx: gx, cy: y, a0: side === 0 ? 0 : Math.PI / 2, a1: side === 0 ? Math.PI / 2 : Math.PI },
        { cx: gx, cy: y + h, a0: side === 0 ? -Math.PI / 2 : Math.PI, a1: side === 0 ? 0 : Math.PI * 3 / 2 },
      ];
      for (const c of corners) {
        ctx.beginPath();
        ctx.arc(c.cx, c.cy, 12, c.a0, c.a1);
        ctx.stroke();
      }
    }
  }

  _goals(ctx) {
    const cy = PITCH.y + PITCH.h / 2;
    for (const side of [0, 1]) {
      const gx = side === 0 ? PITCH.x : PITCH.x + PITCH.w;
      const dir = side === 0 ? -1 : 1;
      // Net: a pale mesh box behind the line.
      ctx.fillStyle = 'rgba(244,246,240,0.16)';
      ctx.fillRect(gx + (dir < 0 ? -PITCH.goalDepth : 0), cy - PITCH.goalHalf, PITCH.goalDepth, PITCH.goalHalf * 2);
      ctx.strokeStyle = 'rgba(244,246,240,0.5)';
      ctx.lineWidth = 1;
      for (let i = 1; i < 5; i++) {
        ctx.beginPath();
        ctx.moveTo(gx + dir * (PITCH.goalDepth * i / 5), cy - PITCH.goalHalf);
        ctx.lineTo(gx + dir * (PITCH.goalDepth * i / 5), cy + PITCH.goalHalf);
        ctx.stroke();
      }
      for (let i = 1; i < 6; i++) {
        ctx.beginPath();
        ctx.moveTo(gx, cy - PITCH.goalHalf + (PITCH.goalHalf * 2 * i / 6));
        ctx.lineTo(gx + dir * PITCH.goalDepth, cy - PITCH.goalHalf + (PITCH.goalHalf * 2 * i / 6));
        ctx.stroke();
      }
      // Posts and crossbar.
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(gx, cy - PITCH.goalHalf); ctx.lineTo(gx + dir * PITCH.goalDepth, cy - PITCH.goalHalf);
      ctx.lineTo(gx + dir * PITCH.goalDepth, cy + PITCH.goalHalf); ctx.lineTo(gx, cy + PITCH.goalHalf);
      ctx.stroke();
    }
  }

  _player(ctx, world, p, t) {
    const team = TEAMS[p.team];
    const shirt = p.role === 'GK' ? GK_SHIRT : team.shirt;
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(p.x + 2, p.y + 10, 12, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    // Controlled player: a gold ring, an arrow and a name tag.
    if (p.controlled) {
      ctx.strokeStyle = '#ffd23f';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 19, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#ffd23f';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - 32);
      ctx.lineTo(p.x - 6, p.y - 24);
      ctx.lineTo(p.x + 6, p.y - 24);
      ctx.closePath();
      ctx.fill();
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(p.name, p.x, p.y - 38);
      // Stamina bar: gold while fresh, red when gassed.
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(p.x - 20, p.y + 18, 40, 6);
      ctx.fillStyle = p.stamina > 25 ? '#7ee787' : '#ff6b6b';
      ctx.fillRect(p.x - 19, p.y + 19, 38 * clamp(p.stamina / 100, 0, 1), 4);
    }
    // Body: shirt circle, trim ring, shorts arc, number.
    ctx.fillStyle = shirt;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = team.trim;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 13, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = team.shorts;
    ctx.beginPath();
    ctx.arc(p.x, p.y + 7, 6, 0, Math.PI);
    ctx.fill();
    ctx.fillStyle = p.role === 'GK' ? '#222222' : team.number;
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(p.num), p.x, p.y - 1);
    ctx.textBaseline = 'alphabetic';
    // Facing tick.
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + p.faceX * 16, p.y + p.faceY * 16);
    ctx.stroke();
    // Shot-charge arc over the controlled player.
    if (p.controlled && world.charging) {
      ctx.strokeStyle = '#ffd23f';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 24, -Math.PI / 2, -Math.PI / 2 + world.charge * Math.PI * 2);
      ctx.stroke();
    }
  }

  _ball(ctx, world, t) {
    const b = world.ball;
    // Motion trail: a fast ball reads at speed.
    if (b.speedTrail > 0.25 && !b.owner) {
      for (let i = 1; i <= 3; i++) {
        ctx.fillStyle = `rgba(255,255,255,${0.20 - i * 0.05})`;
        ctx.beginPath();
        ctx.arc(b.x - b.vx * 0.012 * i, b.y - b.vy * 0.012 * i, BALL.radius - i, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Ground shadow stays put while the ball rises.
    const shScale = clamp(1 - b.z / 120, 0.45, 1);
    ctx.fillStyle = 'rgba(0,0,0,0.30)';
    ctx.beginPath();
    ctx.ellipse(b.x, b.y + 4, BALL.radius * shScale, (BALL.radius * 0.55) * shScale, 0, 0, Math.PI * 2);
    ctx.fill();
    // The ball itself, lifted by its height.
    const by = b.y - b.z;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(b.x, by, BALL.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#222222';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(b.x, by, BALL.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#222222';
    ctx.beginPath();
    ctx.arc(b.x, by, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(b.x - 5, by - 4, 1.8, 0, Math.PI * 2);
    ctx.arc(b.x + 5, by - 4, 1.8, 0, Math.PI * 2);
    ctx.arc(b.x, by + 6, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }

  _scoreboard(ctx, world) {
    const cx = CANVAS_W / 2;
    ctx.fillStyle = 'rgba(8,18,32,0.88)';
    this._roundRect(ctx, cx - 360, 8, 720, 46, 10);
    ctx.fill();
    // Team names sit either side of the score, the clock at the right end.
    ctx.font = 'bold 18px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillStyle = TEAMS.home.shirt;
    ctx.fillText('GARUDA MERAH', cx - 85, 30);
    ctx.textAlign = 'left';
    ctx.fillStyle = TEAMS.away.shirt;
    ctx.fillText('BIRU SAMUDRA', cx + 85, 30);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText(`${world.score.home}  —  ${world.score.away}`, cx, 33);
    ctx.fillStyle = '#ffd23f';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText(world.displayClock(), cx + 300, 31);
    ctx.fillStyle = '#9fb3c8';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText(`BABAK ${world.half}`, cx + 300, 47);
    ctx.fillStyle = '#9fb3c8';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('GARUDA CUP', 14, 30);
  }

  _hints(ctx, world) {
    if (world.state === 'play' || world.state === 'kickoff') {
      ctx.fillStyle = 'rgba(8,18,32,0.75)';
      this._roundRect(ctx, 14, CANVAS_H - 34, 880, 24, 8);
      ctx.fill();
      ctx.fillStyle = '#dbe7f3';
      ctx.font = '13px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('WASD gerak  •  X oper  •  tahan SPASI lalu lepas: tembak  •  SHIFT lari (stamina)  •  TAB ganti pemain  •  P jeda  •  M suara', 24, CANVAS_H - 17);
      ctx.textAlign = 'center';
    }
  }

  _banner(ctx, world, t) {
    const b = world.banner;
    if (!b || world.state === 'title' || world.state === 'fulltime') return;
    const pop = b.t < 0.25 ? 0.6 + (b.t / 0.25) * 0.4 : 1;
    ctx.save();
    ctx.translate(CANVAS_W / 2, 300);
    ctx.scale(pop, pop);
    ctx.globalAlpha = clamp(1.2 - b.t * 0.25, 0.35, 1);
    ctx.font = 'bold 84px sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 10;
    ctx.strokeStyle = 'rgba(0,0,0,0.65)';
    ctx.strokeText(b.text, 0, 0);
    ctx.fillStyle = b.text === 'GOOOL!' ? '#ffd23f' : '#ffffff';
    ctx.fillText(b.text, 0, 0);
    ctx.font = 'bold 22px sans-serif';
    ctx.lineWidth = 5;
    ctx.strokeText(b.sub, 0, 40);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(b.sub, 0, 40);
    ctx.restore();
  }

  _title(ctx, world) {
    ctx.fillStyle = 'rgba(5,12,24,0.72)';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd23f';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText('LIGA KAMPUNG', CANVAS_W / 2, 150);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 96px sans-serif';
    ctx.fillText('GARUDA CUP', CANVAS_W / 2, 250);
    ctx.font = '20px sans-serif';
    ctx.fillStyle = '#dbe7f3';
    ctx.fillText('Garuda Merah vs Biru Samudra  •  5 lawan 5  •  3 menit, 2 babak', CANVAS_W / 2, 300);
    ctx.fillText('Oper, tekan, tembak — dan dengarkan tribun saat bola melewati garis.', CANVAS_W / 2, 330);
    ctx.font = 'bold 18px sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('WASD / panah — gerak      X — oper      SPASI — tembak      SHIFT — lari', CANVAS_W / 2, 400);
    ctx.fillText('Klik teman satu tim untuk mengoper kepadanya      TAB — ganti pemain', CANVAS_W / 2, 428);
    const blink = Math.sin(Date.now() / 300) > -0.2;
    if (blink) {
      ctx.fillStyle = '#ffd23f';
      ctx.font = 'bold 28px sans-serif';
      ctx.fillText('TEKAN ENTER UNTUK KICK-OFF', CANVAS_W / 2, 510);
    }
  }

  _fullTime(ctx, world) {
    ctx.fillStyle = 'rgba(5,12,24,0.78)';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd23f';
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText('PELUIT PANJANG', CANVAS_W / 2, 150);
    const h = world.score.home, a = world.score.away;
    const result = h > a ? 'GARUDA MERAH MENANG!' : a > h ? 'BIRU SAMUDRA MENANG!' : 'HASIL IMBANG';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 44px sans-serif';
    ctx.fillText(result, CANVAS_W / 2, 210);
    ctx.font = 'bold 64px sans-serif';
    ctx.fillText(`${h} — ${a}`, CANVAS_W / 2, 290);
    ctx.font = '20px sans-serif';
    ctx.fillStyle = '#dbe7f3';
    if (world.scorers.length === 0) {
      ctx.fillText('Tidak ada gol — pertahanan kedua tim terlalu rapat.', CANVAS_W / 2, 350);
    } else {
      world.scorers.forEach((s, i) => {
        ctx.fillText(`${s.minute}  ${s.name} (${TEAMS[s.team].short})`, CANVAS_W / 2, 350 + i * 30);
      });
    }
    ctx.fillStyle = '#ffd23f';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText('TEKAN R UNTUK MAIN LAGI', CANVAS_W / 2, 350 + Math.max(world.scorers.length, 1) * 30 + 40);
  }

  _paused(ctx) {
    ctx.fillStyle = 'rgba(5,12,24,0.6)';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 44px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('JEDA', CANVAS_W / 2, CANVAS_H / 2);
    ctx.font = '20px sans-serif';
    ctx.fillText('Tekan P untuk lanjut', CANVAS_W / 2, CANVAS_H / 2 + 36);
  }

  _roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
}
