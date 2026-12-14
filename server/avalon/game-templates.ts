export const SNAKE_GAME_HTML = String.raw`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#101820">
  <title>Snake — Avalon</title>
  <style>
    :root{color-scheme:dark;font-family:system-ui,-apple-system,Segoe UI,sans-serif;background:#101820;color:#edf5f3}*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:20px}.game{width:min(100%,540px);padding:clamp(18px,5vw,32px);border:1px solid #2b3b43;border-radius:24px;background:#17232b;box-shadow:0 24px 70px #0006}header{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:18px}h1{margin:0;font-size:clamp(24px,6vw,34px);letter-spacing:-.04em}.score{color:#9ee6bd;font-variant-numeric:tabular-nums;font-weight:700}.board-wrap{position:relative;overflow:hidden;border-radius:14px;background:#0c151b;touch-action:none}canvas{display:block;width:100%;height:auto;image-rendering:pixelated}.overlay{position:absolute;inset:0;display:grid;place-content:center;gap:10px;text-align:center;background:#0c151bcc;padding:20px}.overlay[hidden]{display:none}.overlay strong{font-size:24px}.overlay span,.hint{color:#adc0c6}.controls{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:16px}.hint{font-size:13px;line-height:1.5}button{border:1px solid #426154;border-radius:12px;padding:11px 16px;background:#193a2d;color:#dff8e9;font:600 15px system-ui;cursor:pointer}button:hover{background:#24533e}button:focus-visible{outline:3px solid #9ee6bd;outline-offset:3px}noscript{display:block;margin-top:12px;color:#ffc5ad}.tag{margin:0 0 8px;color:#9ee6bd;text-transform:uppercase;letter-spacing:.14em;font-size:11px;font-weight:700}
  </style>
</head>
<body>
  <main class="game">
    <header><div><p class="tag">Avalon · plays offline</p><h1>Snake</h1></div><div class="score" aria-live="polite">Score: <span id="score">0</span></div></header>
    <div class="board-wrap" id="board-wrap"><canvas id="board" width="480" height="480" aria-label="Snake game board"></canvas><div class="overlay" id="overlay"><strong id="message">Ready?</strong><span id="submessage">Press an arrow key or tap Start</span></div></div>
    <div class="controls"><span class="hint">Move: arrows or WASD · Pause: Space<br>On touchscreens, swipe the board.</span><button id="start" type="button">Start / Restart</button></div>
    <noscript>This game needs JavaScript enabled in your browser.</noscript>
  </main>
  <script>
  (()=>{
    const canvas=document.getElementById('board'),ctx=canvas.getContext('2d'),scoreEl=document.getElementById('score'),overlay=document.getElementById('overlay'),message=document.getElementById('message'),submessage=document.getElementById('submessage'),button=document.getElementById('start'),wrap=document.getElementById('board-wrap');
    const cells=24,size=20;let snake,food,dir,nextDir,score,state='ready',timer=null,touchStart=null;
    function placeFood(){do{food={x:Math.floor(Math.random()*cells),y:Math.floor(Math.random()*cells)}}while(snake.some(p=>p.x===food.x&&p.y===food.y))}
    function reset(){clearInterval(timer);snake=[{x:11,y:12},{x:10,y:12},{x:9,y:12}];dir={x:1,y:0};nextDir={x:1,y:0};score=0;scoreEl.textContent='0';state='ready';placeFood();draw();show('Ready?','Press an arrow key or tap Start')}
    function show(title,text){message.textContent=title;submessage.textContent=text;overlay.hidden=false}
    function start(){if(state==='over')reset();state='running';overlay.hidden=true;clearInterval(timer);timer=setInterval(tick,115)}
    function end(){clearInterval(timer);state='over';show('Game over','Score: '+score+' · Press Start / Restart to play again')}
    function turn(x,y){if(state==='over')return;if(x!==-dir.x||y!==-dir.y)nextDir={x,y};if(state==='ready')start()}
    function tick(){dir=nextDir;const head={x:snake[0].x+dir.x,y:snake[0].y+dir.y};const eating=head.x===food.x&&head.y===food.y;const body=eating?snake:snake.slice(0,-1);if(head.x<0||head.y<0||head.x>=cells||head.y>=cells||body.some(p=>p.x===head.x&&p.y===head.y)){end();return}snake.unshift(head);if(eating){score+=10;scoreEl.textContent=String(score);placeFood()}else snake.pop();draw()}
    function draw(){ctx.fillStyle='#0c151b';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.strokeStyle='#ffffff09';for(let i=1;i<cells;i++){ctx.beginPath();ctx.moveTo(i*size,0);ctx.lineTo(i*size,canvas.height);ctx.moveTo(0,i*size);ctx.lineTo(canvas.width,i*size);ctx.stroke()}ctx.fillStyle='#ff8d78';ctx.beginPath();ctx.arc(food.x*size+size/2,food.y*size+size/2,size*.36,0,Math.PI*2);ctx.fill();snake.forEach((p,i)=>{ctx.fillStyle=i===0?'#b7f2ca':'#66c98e';ctx.beginPath();ctx.roundRect(p.x*size+2,p.y*size+2,size-4,size-4,5);ctx.fill()})}
    document.addEventListener('keydown',e=>{const key=e.key.toLowerCase(),map={arrowup:[0,-1],w:[0,-1],arrowdown:[0,1],s:[0,1],arrowleft:[-1,0],a:[-1,0],arrowright:[1,0],d:[1,0]};if(map[key]){e.preventDefault();turn(...map[key])}else if(e.code==='Space'){e.preventDefault();if(state==='running'){clearInterval(timer);state='paused';show('Paused','Press Space or Start / Restart to continue')}else if(state==='paused')start()}});
    button.addEventListener('click',start);
    wrap.addEventListener('touchstart',e=>{const t=e.changedTouches[0];touchStart={x:t.clientX,y:t.clientY}},{passive:true});
    wrap.addEventListener('touchend',e=>{if(!touchStart)return;const t=e.changedTouches[0],dx=t.clientX-touchStart.x,dy=t.clientY-touchStart.y;touchStart=null;if(Math.max(Math.abs(dx),Math.abs(dy))<18)return;if(Math.abs(dx)>Math.abs(dy))turn(dx>0?1:-1,0);else turn(0,dy>0?1:-1)},{passive:true});
    reset();
  })();
  </script>
</body>
</html>`;
