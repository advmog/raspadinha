// game.js - front-end do jogo 3x3
const gridEl = document.getElementById('grid');
const btnNew = document.getElementById('btn-new');
const btnReveal = document.getElementById('btn-reveal');
const messageEl = document.getElementById('message');
const saldoSpan = document.getElementById('saldo');

let currentTicket = null;
let revealedCount = 0;

async function newTicket(){
  messageEl.textContent = '';
  gridEl.innerHTML = '';
  revealedCount = 0;
  try {
    const res = await fetch('/ticket', { method: 'POST' });
    if (!res.ok) {
      const j = await res.json();
      messageEl.textContent = j.error || 'Erro ao gerar ticket';
      return;
    }
    const j = await res.json();
    currentTicket = { ticketId: j.ticketId, symbols: j.symbols };
    if (saldoSpan) saldoSpan.textContent = Number(j.saldo).toFixed(2);
    renderGrid(j.symbols);
  } catch (e) {
    console.error(e);
    messageEl.textContent = 'Erro ao comunicar com o servidor';
  }
}

function renderGrid(symbols){
  gridEl.innerHTML = '';
  symbols.forEach((sym, idx) => {
    const cell = document.createElement('div');
    cell.className = 'cell';
    const symbolDiv = document.createElement('div');
    symbolDiv.className = 'symbol';
    symbolDiv.textContent = sym;
    // overlay canvas
    const canvas = document.createElement('canvas');
    canvas.width = 300; // will be resized by CSS
    canvas.height = 300;
    const ctx = canvas.getContext('2d');
    // draw overlay image if exists
    const img = new Image();
    img.src = '/imagens/overlay.png';
    img.onload = () => {
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      ctx.globalCompositeOperation = 'destination-out';
    };
    // fallback fill
    img.onerror = () => {
      ctx.fillStyle = '#b0b0b0';
      ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.globalCompositeOperation = 'destination-out';
    };
    let drawing = false;
    canvas.addEventListener('mousedown', ()=> drawing = true);
    canvas.addEventListener('mouseup', ()=> { drawing = false; checkReveal(canvas, idx); });
    canvas.addEventListener('mouseleave', ()=> { drawing = false; });
    canvas.addEventListener('mousemove', (e) => {
      if (!drawing) return;
      const rect = canvas.getBoundingClientRect();
      const x = (e.clientX - rect.left) * (canvas.width / rect.width);
      const y = (e.clientY - rect.top) * (canvas.height / rect.height);
      ctx.beginPath();
      ctx.arc(x,y,18,0,Math.PI*2);
      ctx.fill();
      checkReveal(canvas, idx);
    });
    // touch
    canvas.addEventListener('touchstart', (e) => { e.preventDefault(); drawing = true; scratchTouch(e, canvas);});
    canvas.addEventListener('touchmove', (e) => { e.preventDefault(); if(drawing) scratchTouch(e, canvas);});
    canvas.addEventListener('touchend', (e) => { e.preventDefault(); drawing = false; checkReveal(canvas, idx);});
    function scratchTouch(e, canvasEl){
      const rect = canvasEl.getBoundingClientRect();
      const t = e.touches[0];
      const x = (t.clientX - rect.left) * (canvasEl.width / rect.width);
      const y = (t.clientY - rect.top) * (canvasEl.height / rect.height);
      ctx.beginPath();
      ctx.arc(x,y,22,0,Math.PI*2);
      ctx.fill();
      checkReveal(canvasEl, idx);
    }

    cell.appendChild(symbolDiv);
    cell.appendChild(canvas);
    gridEl.appendChild(cell);
  });
}

function getErasedPercent(canvas){
  const ctx = canvas.getContext('2d');
  const data = ctx.getImageData(0,0,canvas.width,canvas.height).data;
  let erased = 0;
  for (let i = 3; i < data.length; i += 4){
    if (data[i] === 0) erased++;
  }
  return (erased / (canvas.width * canvas.height)) * 100;
}

function checkReveal(canvas, index){
  if (!currentTicket) return;
  if (getErasedPercent(canvas) > 50){
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0,0,canvas.width,canvas.height);
    revealedCount++;
    if (revealedCount >= 9) claimTicket();
  }
}

async function claimTicket(){
  if (!currentTicket) return;
  try {
    const res = await fetch('/claim', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({ ticketId: currentTicket.ticketId })
    });
    const j = await res.json();
    if (j.error) messageEl.textContent = j.error;
    else {
      if (j.won) messageEl.innerHTML = `🎉 Você ganhou R$${j.payout}! (símbolo: ${j.winner})`;
      else messageEl.textContent = '😢 Não foi dessa vez.';
      const saldoSpanLocal = document.getElementById('saldo');
      if (saldoSpanLocal) saldoSpanLocal.textContent = Number(j.saldo).toFixed(2);
    }
  } catch(e){
    messageEl.textContent = 'Erro ao confirmar prêmio.';
  } finally {
    currentTicket = null;
  }
}

btnNew && btnNew.addEventListener('click', newTicket);
btnReveal && btnReveal.addEventListener('click', () => {
  document.querySelectorAll('.grid-3x3 canvas').forEach(c => c.getContext('2d').clearRect(0,0,c.width,c.height));
  claimTicket();
});
