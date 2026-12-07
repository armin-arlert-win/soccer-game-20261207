# Garuda Cup — Liga Kampung (Make the best soccer game)

[![Competition](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600)
[![Rank](https://make.fun/badge/best-soccer-game-20261207-1600/armin-arlert-win/soccer-game-20261207/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600)
[![Reward](https://make.fun/badge/best-soccer-game-20261207-1600/armin-arlert-win/soccer-game-20261207/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600)

A 5-a-side soccer game from a neighbourhood league in Indonesia. Garuda Merah
take on Biru Samudra over two 45-minute halves (three real minutes), on a fully
marked pitch with two goals, a live scoreboard and a clock — and a crowd in the
stands that leaps up when the ball crosses the line.

## How to play

- **Move** — WASD or the arrow keys. The gold ring marks your player.
- **Pass** — X, or click a teammate to pass straight to them. Passes lead the
  receiver's run; teammates spread out and make runs of their own.
- **Shoot** — hold SPACE to charge, release to shoot. A harder shot rises
  higher off the grass and flies faster; aim up or down for the far corner.
- **Sprint** — SHIFT, which drains stamina (the bar above your player). A
  gassed player cannot sprint until they recover.
- **Tackle** — X without the ball, close to the carrier, pokes it loose.
- **Switch player** — TAB picks the teammate nearest the ball.
- **P** pauses, **M** mutes, **R** starts a new match after full time.

## The match

Kick-off, throw-ins, corners and goal kicks all restart play. The away side
presses the ball, its keeper tracks the line and dives at shots, and its
forwards shoot when they get in range. A goal freezes the game on a GOOOL!
banner while the crowd roars, then play restarts from the centre. At 45:00 the
teams swap ends; at 90:00 the long whistle blows and the full-time panel shows
the scorers.

## Tech

- `game/` is plain static files — `index.html` plus one ES module per job
  (`config`, `random`, `input`, `audio`, `physics`, `ai`, `world`, `render`,
  `shots`, `main`). No library, no build step, no network request.
- All art is painted in code on a 2D canvas; all sound is synthesized with
  WebAudio (kick thump, whistle, crowd bed, goal horn). No image or audio
  files ship in the game.
- `main.ts` (Node 22) copies `game/` and `screenshots/` to `/output` and
  writes `dossier.json` with the kit's `vendor/makefun-game.ts`.
- Serve it locally with `node serve.ts`, then open http://localhost:8080.
