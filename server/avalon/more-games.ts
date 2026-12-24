/** Small original canvas games Ava can attach as a single HTML file. */

const page = (title: string, help: string, script: string) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-content:center;justify-items:center;gap:10px;background:#10141c;color:#e8ecf4;font:16px system-ui,sans-serif}canvas{width:min(94vw,480px);height:auto;background:#1a2130;border-radius:12px;touch-action:none}p{margin:0 12px;text-align:center}</style></head>
<body><h1>${title}</h1><canvas id="c" width="480" height="360"></canvas><p>${help}</p>
<script>
const canvas = document.getElementById("c");
const ctx = canvas.getContext("2d");
const at = e => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) * canvas.width / r.width, y: (e.clientY - r.top) * canvas.height / r.height }; };
const label = (text, x, y, size = 20) => { ctx.fillStyle = "#e8ecf4"; ctx.font = size + "px system-ui"; ctx.textAlign = "center"; ctx.fillText(text, x, y); };
${script}
</script></body></html>`;

const PONG = page("Pong", "Move your mouse or finger to control the left paddle. First to 5 wins.", `
let you = 0, cpu = 0, paddle = 150, enemy = 150, ball;
const serve = dir => { ball = { x: 240, y: 180, vx: 4 * dir, vy: (Math.random() * 4 - 2) || 1 }; };
serve(1);
canvas.addEventListener("pointermove", e => { paddle = Math.max(0, Math.min(300, at(e).y - 30)); });
canvas.addEventListener("pointerdown", () => { if (you === 5 || cpu === 5) { you = 0; cpu = 0; serve(1); } });
function step() {
  if (you < 5 && cpu < 5) {
    ball.x += ball.vx; ball.y += ball.vy;
    if (ball.y < 6 || ball.y > 354) ball.vy *= -1;
    enemy += Math.max(-3, Math.min(3, ball.y - 30 - enemy));
    if (ball.vx < 0 && ball.x < 26 && ball.x > 14 && ball.y > paddle && ball.y < paddle + 60) { ball.vx = -ball.vx * 1.05; ball.vy = (ball.y - paddle - 30) / 7; }
    if (ball.vx > 0 && ball.x > 454 && ball.x < 466 && ball.y > enemy && ball.y < enemy + 60) { ball.vx = -ball.vx; ball.vy = (ball.y - enemy - 30) / 7; }
    if (ball.x < 0) { cpu++; serve(1); }
    if (ball.x > 480) { you++; serve(-1); }
  }
  ctx.clearRect(0, 0, 480, 360);
  ctx.fillStyle = "#6ee7b7"; ctx.fillRect(12, paddle, 10, 60);
  ctx.fillStyle = "#f9a8d4"; ctx.fillRect(458, enemy, 10, 60);
  ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(ball.x, ball.y, 6, 0, 7); ctx.fill();
  label(you + "  :  " + cpu, 240, 32, 26);
  if (you === 5 || cpu === 5) label(you === 5 ? "You win! Tap to play again" : "Computer wins. Tap to play again", 240, 180);
  requestAnimationFrame(step);
}
step();`);

const BREAKOUT = page("Breakout", "Move to steer the paddle and clear every brick. You have 3 lives.", `
let bricks, ball, paddle = 200, lives, score;
const reset = () => { ball = { x: 240, y: 300, vx: 3, vy: -3 }; };
const start = () => { bricks = []; for (let row = 0; row < 5; row++) for (let col = 0; col < 8; col++) bricks.push({ x: 8 + col * 58, y: 40 + row * 20, row }); lives = 3; score = 0; reset(); };
start();
canvas.addEventListener("pointermove", e => { paddle = Math.max(0, Math.min(400, at(e).x - 40)); });
canvas.addEventListener("pointerdown", () => { if (!lives || !bricks.length) start(); });
function step() {
  if (lives && bricks.length) {
    ball.x += ball.vx; ball.y += ball.vy;
    if (ball.x < 6 || ball.x > 474) ball.vx *= -1;
    if (ball.y < 6) ball.vy *= -1;
    if (ball.vy > 0 && ball.y > 328 && ball.y < 340 && ball.x > paddle && ball.x < paddle + 80) { ball.vy = -ball.vy; ball.vx = (ball.x - paddle - 40) / 10; }
    const hit = bricks.findIndex(b => ball.x > b.x && ball.x < b.x + 54 && ball.y > b.y && ball.y < b.y + 16);
    if (hit >= 0) { bricks.splice(hit, 1); ball.vy *= -1; score += 10; }
    if (ball.y > 366) { lives--; reset(); }
  }
  ctx.clearRect(0, 0, 480, 360);
  for (const b of bricks) { ctx.fillStyle = "hsl(" + b.row * 55 + " 80% 65%)"; ctx.fillRect(b.x, b.y, 54, 16); }
  ctx.fillStyle = "#e8ecf4"; ctx.fillRect(paddle, 334, 80, 10);
  ctx.beginPath(); ctx.arc(ball.x, ball.y, 6, 0, 7); ctx.fill();
  label("Score " + score + "   Lives " + lives, 240, 24, 18);
  if (!lives || !bricks.length) label(lives ? "You cleared it! Tap to replay" : "Game over. Tap to replay", 240, 220);
  requestAnimationFrame(step);
}
step();`);

const TIC_TAC_TOE = page("Tic-tac-toe", "You are X. Tap a square. Tap again after a game to restart.", `
const lines = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
let cells = Array(9).fill(""), over = "";
const winner = () => { for (const [a, b, c] of lines) if (cells[a] && cells[a] === cells[b] && cells[a] === cells[c]) return cells[a]; return cells.every(Boolean) ? "draw" : ""; };
const finishing = mark => { for (const line of lines) { const own = line.filter(i => cells[i] === mark), free = line.filter(i => !cells[i]); if (own.length === 2 && free.length === 1) return free[0]; } };
function draw() {
  ctx.clearRect(0, 0, 480, 360);
  for (let i = 0; i < 9; i++) { const x = 60 + (i % 3) * 120, y = Math.floor(i / 3) * 110 + 5; ctx.fillStyle = "#263047"; ctx.fillRect(x + 4, y + 4, 112, 102); label(cells[i], x + 60, y + 72, 56); }
  if (over) label(over === "draw" ? "Draw" : over + " wins", 240, 354, 22);
}
canvas.addEventListener("pointerdown", e => {
  if (over) { cells.fill(""); over = ""; return draw(); }
  const p = at(e), col = Math.floor((p.x - 60) / 120), row = Math.floor((p.y - 5) / 110);
  if (col < 0 || col > 2 || row < 0 || row > 2 || cells[row * 3 + col]) return;
  cells[row * 3 + col] = "X";
  over = winner();
  if (!over) {
    const free = cells.map((v, i) => v ? -1 : i).filter(i => i >= 0);
    const move = finishing("O") ?? finishing("X") ?? (!cells[4] ? 4 : free[Math.floor(Math.random() * free.length)]);
    cells[move] = "O";
    over = winner();
  }
  draw();
});
draw();`);

const MEMORY = page("Memory Match", "Flip two cards and find all 8 pairs.", `
const faces = ["\\u2605", "\\u2665", "\\u25B2", "\\u25CF", "\\u25A0", "\\u25C6", "\\u263C", "\\u266B"];
let cards, open, moves, busy;
function start() { cards = [...faces, ...faces].map(face => ({ face, up: false, done: false, key: Math.random() })).sort((a, b) => a.key - b.key); open = []; moves = 0; busy = false; draw(); }
function draw() {
  ctx.clearRect(0, 0, 480, 360);
  cards.forEach((card, i) => { const x = 62 + (i % 4) * 90, y = 8 + Math.floor(i / 4) * 82; ctx.fillStyle = card.done ? "#14532d" : card.up ? "#334155" : "#6366f1"; ctx.fillRect(x, y, 80, 74); if (card.up || card.done) label(card.face, x + 40, y + 50, 40); });
  label(cards.every(c => c.done) ? "Done in " + moves + " moves! Tap to replay" : "Moves " + moves, 240, 352, 18);
}
canvas.addEventListener("pointerdown", e => {
  if (cards.every(c => c.done)) return start();
  const p = at(e), col = Math.floor((p.x - 62) / 90), row = Math.floor((p.y - 8) / 82);
  const card = col >= 0 && col < 4 && row >= 0 && row < 4 ? cards[row * 4 + col] : null;
  if (busy || !card || card.up || card.done) return;
  card.up = true; open.push(card);
  if (open.length === 2) {
    moves++;
    const [a, b] = open; open = [];
    if (a.face === b.face) a.done = b.done = true;
    else { busy = true; setTimeout(() => { a.up = b.up = false; busy = false; draw(); }, 700); }
  }
  draw();
});
start();`);

export const GAMES = [
  { name: "pong", match: /\bpong\b|\bpaddle game\b/i, filename: "pong.html", html: PONG },
  { name: "breakout", match: /\bbreakout\b|\bbrick[- ]?break(?:er|ing)\b/i, filename: "breakout.html", html: BREAKOUT },
  { name: "tic-tac-toe", match: /\btic[- ]?tac[- ]?toe\b|\bnoughts and crosses\b/i, filename: "tic-tac-toe.html", html: TIC_TAC_TOE },
  { name: "memory match", match: /\bmemory (?:match(?:ing)?|card)?\s*game\b|\bmatching game\b/i, filename: "memory-match.html", html: MEMORY },
];

export const GAME_LIST = `I can make these as playable HTML files: snake, ${GAMES.map(game => game.name).join(", ")}. Try "make a pong game".`;
