/* UI controllers for the single-page simulation. */
(function () {
  'use strict';

  const S = window.AppState;
  const G = window.Games;
  const A = window.AudioEngine;
  const F = window.FX;
  const $ = id => id.charAt(0) === '#' ? document.querySelector(id) : document.getElementById(id);
  const $$ = (selector, root) => Array.from((root || document).querySelectorAll(selector));
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const reducedMotion = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let currentTab = 'roulette';
  let toastTimer = null;
  let winTimer = null;

  function toast(message) {
    const element = $('toast');
    element.textContent = message;
    element.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => element.classList.remove('show'), 2600);
  }

  function money(value) { return S.format(value, 2); }
  function multiplier(value) {
    const number = Number(value) || 0;
    if (!Number.isFinite(number)) return '∞';
    if (number >= 1000000) return number.toExponential(2).replace('e+', 'e');
    if (number >= 100) return number.toFixed(0);
    if (number >= 10) return number.toFixed(1);
    return number.toFixed(2);
  }
  function alphaColor(color, alpha) {
    const match = /^#([0-9a-f]{6})$/i.exec(color || '');
    if (!match) return color || '#e8b64c';
    const value = parseInt(match[1], 16);
    return `rgba(${value >> 16},${(value >> 8) & 255},${value & 255},${alpha})`;
  }
  function readBet(id) {
    const value = Number($(id).value);
    if (!Number.isFinite(value) || value <= 0) {
      toast('Введите ставку больше нуля');
      return null;
    }
    const normalized = S.roundMoney(value);
    if (normalized <= 0) {
      toast('Минимальная ставка — 0,01 монеты');
      return null;
    }
    return normalized;
  }
  function canAfford(bet) {
    if (bet > S.get().balance) {
      toast('Недостаточно виртуальных монет. Откройте «Заработать».');
      switchTab('earn');
      return false;
    }
    return true;
  }
  function setTabControls(tab, disabled) {
    $$('button, input', $(tab)).forEach(control => { control.disabled = disabled; });
  }
  function centerOf(element) {
    const rect = element.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  }
  function showWin(amount, big) {
    $('winAmt').textContent = '+' + money(amount);
    $('winOverlay').classList.remove('hidden');
    clearTimeout(winTimer);
    winTimer = setTimeout(() => $('winOverlay').classList.add('hidden'), 950);
    F.coins(window.innerWidth / 2, window.innerHeight * 0.42, big ? 28 : 14);
    if (big) F.confetti(window.innerWidth / 2, window.innerHeight * 0.35);
  }
  function creditWin(amount, big) {
    S.credit(amount);
    showWin(amount, big);
  }
  function updateBalance() {
    $('balanceVal').textContent = money(S.get().balance);
    $('balancePill').title = `Виртуальный баланс: ${money(S.get().balance)} монет`;
  }

  function switchTab(name) {
    if (!$('tab-' + name)) return;
    currentTab = name;
    $$('.tab').forEach(tab => tab.classList.toggle('active', tab.id === 'tab-' + name));
    $$('.nav-btn').forEach(button => button.classList.toggle('active', button.dataset.tab === name));
    const activeButton = document.querySelector(`.nav-btn[data-tab="${name}"]`);
    if (activeButton) activeButton.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    if (name === 'earn') renderEarn();
    if (name === 'crash') drawCrash(0, 1, 1);
    window.scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' });
  }

  /* ---------- Roulette ---------- */
  let rouletteBusy = false;
  let rouletteSelection = { type: 'red' };
  let rouletteRotation = 0;

  function polar(cx, cy, radius, angle) {
    const radians = (angle - 90) * Math.PI / 180;
    return { x: cx + radius * Math.cos(radians), y: cy + radius * Math.sin(radians) };
  }
  function sectorPath(index) {
    const step = 360 / 37;
    const start = index * step;
    const end = (index + 1) * step;
    const outerStart = polar(150, 150, 140, start);
    const outerEnd = polar(150, 150, 140, end);
    const innerEnd = polar(150, 150, 74, end);
    const innerStart = polar(150, 150, 74, start);
    return `M ${outerStart.x} ${outerStart.y} A 140 140 0 0 1 ${outerEnd.x} ${outerEnd.y} L ${innerEnd.x} ${innerEnd.y} A 74 74 0 0 0 ${innerStart.x} ${innerStart.y} Z`;
  }
  function buildRoulette() {
    const parts = [];
    G.WHEEL_ORDER.forEach((number, index) => {
      const color = number === 0 ? 'var(--green)' : G.RED_NUMBERS.has(number) ? 'var(--red)' : '#25252d';
      const point = polar(150, 150, 108, (index + 0.5) * (360 / 37));
      parts.push(`<path d="${sectorPath(index)}" fill="${color}" stroke="var(--accent)" stroke-width="1"/>`);
      parts.push(`<text x="${point.x}" y="${point.y}" fill="#fff" font-size="10" font-weight="700" text-anchor="middle" dominant-baseline="middle">${number}</text>`);
    });
    parts.push('<circle cx="150" cy="150" r="143" fill="none" stroke="var(--accent)" stroke-width="4"/>');
    parts.push('<circle cx="150" cy="150" r="72" fill="var(--surface2)" stroke="var(--accent)" stroke-width="2"/>');
    $('wheelSvg').innerHTML = parts.join('');
    const numbers = $('rouletteNums');
    numbers.innerHTML = '';
    for (let number = 0; number <= 36; number += 1) {
      const button = document.createElement('button');
      button.dataset.number = number;
      button.textContent = number;
      button.className = number === 0 ? 'h-green' : G.RED_NUMBERS.has(number) ? 'h-red' : 'h-black';
      button.setAttribute('aria-label', `Ставка на число ${number}`);
      numbers.appendChild(button);
    }
    updateRouletteSelection();
  }
  function updateRouletteSelection() {
    $$('#rouletteBets .bet-opt').forEach(button => button.classList.toggle('sel', button.dataset.type === rouletteSelection.type));
    $$('#rouletteNums button').forEach(button => button.classList.toggle('sel', rouletteSelection.type === 'number' && Number(button.dataset.number) === rouletteSelection.value));
    const scale = S.get().rtp / (36 / 37);
    $$('#rouletteBets .bet-opt').forEach(button => {
      const base = ['d1', 'd2', 'd3'].includes(button.dataset.type) ? 3 : 2;
      const small = button.querySelector('small');
      if (small) small.textContent = '×' + multiplier(base * scale);
    });
  }
  function setBall(angle, radius) {
    const point = polar(0, 0, radius, angle);
    $('ball').style.transform = `translate(${point.x}px, ${point.y}px)`;
  }
  async function spinRoulette() {
    if (rouletteBusy) return;
    const bet = readBet('rouletteBet');
    if (!bet || !canAfford(bet) || !S.debit(bet)) return;
    rouletteBusy = true;
    setTabControls('tab-roulette', true);
    S.track('spin');
    const rate = S.get().rtp;
    const result = G.rouletteResult();
    let winMultiplier = 0;
    if (rouletteSelection.type === 'number') {
      if (Number(rouletteSelection.value) === result.number) winMultiplier = 36 * (rate / (36 / 37));
    } else {
      winMultiplier = G.rouletteMultiplier(rouletteSelection.type, result.number, rate);
    }
    const index = G.WHEEL_ORDER.indexOf(result.number);
    const step = 360 / 37;
    const startRotation = rouletteRotation;
    const desiredRotation = -(index + 0.5) * step;
    const delta = ((desiredRotation - startRotation) % 360 + 360) % 360;
    rouletteRotation = startRotation + 1800 + delta;
    const duration = reducedMotion() ? 180 : 5000;
    const wheel = $('wheelSvg');
    wheel.style.transition = `transform ${duration}ms cubic-bezier(.12,.8,.08,1)`;
    wheel.style.transform = `rotate(${rouletteRotation}deg)`;
    const frames = [];
    const turns = reducedMotion() ? 1 : 4;
    for (let i = 0; i <= 40; i += 1) {
      const t = i / 40;
      const angle = turns * 360 * t;
      const radius = 136 - 26 * t;
      const point = polar(0, 0, radius, angle);
      frames.push({ transform: `translate(${point.x}px, ${point.y}px)` });
    }
    const tickTimer = setInterval(() => A.tick(), duration > 1000 ? 170 : 45);
    let animation = null;
    if ($('ball').animate) {
      animation = $('ball').animate(frames, { duration, easing: 'cubic-bezier(.1,.75,.15,1)', fill: 'forwards' });
      await animation.finished.catch(() => {});
      animation.cancel();
    } else {
      await sleep(duration);
    }
    clearInterval(tickTimer);
    setBall(0, 110);
    const colorName = result.color === 'red' ? 'красное' : result.color === 'black' ? 'чёрное' : 'зелёное';
    if (winMultiplier > 0) {
      const payout = S.roundMoney(bet * winMultiplier);
      creditWin(payout, winMultiplier >= 10);
      A.win();
      $('rouletteResult').textContent = `Выпало ${result.number} (${colorName}) · выигрыш +${money(payout)}`;
    } else {
      A.lose();
      $('rouletteResult').textContent = `Выпало ${result.number} (${colorName}) · ставка проиграна`;
    }
    const item = document.createElement('span');
    item.className = 'h-item h-' + result.color;
    item.textContent = result.number;
    $('rouletteHistory').prepend(item);
    while ($('rouletteHistory').children.length > 12) $('rouletteHistory').lastChild.remove();
    rouletteBusy = false;
    setTabControls('tab-roulette', false);
  }
  /* ---------- Slots ---------- */
  let slotsBusy = false;
  let slotsRevealed = 0;
  function renderSlots(reels) {
    reels.forEach((rows, reel) => rows.forEach((symbol, row) => {
      const cell = $(`#slotsGrid [data-reel="${reel}"][data-row="${row}"]`);
      if (cell) cell.textContent = G.SLOT_SYMBOLS[symbol].emoji;
    }));
  }
  function buildSlots() {
    const grid = $('slotsGrid');
    grid.innerHTML = '';
    for (let row = 0; row < 3; row += 1) {
      for (let reel = 0; reel < 5; reel += 1) {
        const cell = document.createElement('div');
        cell.className = 'slot-cell';
        cell.dataset.reel = reel;
        cell.dataset.row = row;
        grid.appendChild(cell);
      }
    }
    renderSlots(G.makeSlotReels());
    renderSlotPaytable();
  }
  function renderSlotPaytable() {
    const table = G.slotTable(S.get().rtp);
    const rows = G.SLOT_SYMBOLS.map((symbol, index) => `<tr><td>${symbol.emoji} ${symbol.name}</td><td>×${multiplier(table.pays[index][3])}</td><td>×${multiplier(table.pays[index][4])}</td><td>×${multiplier(table.pays[index][5])}</td></tr>`).join('');
    $('slotsPaytable').innerHTML = `<thead><tr><th>Символ</th><th>3</th><th>4</th><th>5</th></tr></thead><tbody>${rows}</tbody>`;
  }
  function drawSlotLines(wins) {
    const lines = wins.map((win, index) => {
      const points = G.PAYLINES[win.line].slice(0, win.count).map((row, reel) => `${reel * 100 + 50},${row * 100 + 50}`).join(' ');
      return `<polyline points="${points}" fill="none" stroke="var(--accent2)" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" opacity="${0.55 + index * 0.06}"/>`;
    }).join('');
    $('slotsLines').innerHTML = `<svg viewBox="0 0 500 300" preserveAspectRatio="none">${lines}</svg>`;
  }
  async function spinSlots() {
    if (slotsBusy) return;
    const bet = readBet('slotsBet');
    if (!bet || !canAfford(bet) || !S.debit(bet)) return;
    slotsBusy = true;
    setTabControls('tab-slots', true);
    S.track('spin');
    const rate = S.get().rtp;
    const table = G.slotTable(rate);
    const finalReels = G.makeSlotReels();
    const turbo = $('slotsTurbo').checked;
    const duration = reducedMotion() ? 180 : turbo ? 700 : 1900;
    $$('.slot-cell').forEach(cell => { cell.classList.remove('win'); cell.classList.add('spinning'); });
    $('slotsLines').innerHTML = '';
    $('slotsResult').textContent = turbo ? 'Быстрый спин…' : 'Барабаны вращаются…';
    slotsRevealed = 0;
    const visualTimer = setInterval(() => {
      const visual = G.makeSlotReels();
      for (let reel = slotsRevealed; reel < 5; reel += 1) {
        visual[reel].forEach((symbol, row) => {
          const cell = $(`#slotsGrid [data-reel="${reel}"][data-row="${row}"]`);
          if (cell) cell.textContent = G.SLOT_SYMBOLS[symbol].emoji;
        });
      }
      if (Math.random() < 0.35) A.slot();
    }, 85);
    const started = performance.now();
    for (let reel = 0; reel < 5; reel += 1) {
      const stopAt = duration * (0.42 + reel * 0.125);
      await sleep(Math.max(0, stopAt - (performance.now() - started)));
      slotsRevealed = reel + 1;
      finalReels[reel].forEach((symbol, row) => {
        const cell = $(`#slotsGrid [data-reel="${reel}"][data-row="${row}"]`);
        if (cell) { cell.textContent = G.SLOT_SYMBOLS[symbol].emoji; cell.classList.remove('spinning'); }
      });
      A.slot();
    }
    clearInterval(visualTimer);
    await sleep(Math.max(0, duration * 0.08 - (performance.now() - started - duration * 0.92)));
    renderSlots(finalReels);
    $$('.slot-cell').forEach(cell => cell.classList.remove('spinning'));
    const evaluation = G.evaluateSlots(finalReels, table);
    evaluation.cells.forEach(key => {
      const [reel, row] = key.split('-');
      const cell = $(`#slotsGrid [data-reel="${reel}"][data-row="${row}"]`);
      if (cell) cell.classList.add('win');
    });
    drawSlotLines(evaluation.wins);
    if (evaluation.multiplier > 0) {
      const payout = S.roundMoney(bet * evaluation.multiplier);
      creditWin(payout, evaluation.multiplier >= 5);
      A.win();
      $('slotsResult').textContent = `Выигрыш +${money(payout)} · ${evaluation.wins.length} ${evaluation.wins.length === 1 ? 'линия' : 'линий'}`;
    } else {
      A.lose();
      $('slotsResult').textContent = 'Совпадений нет · попробуйте ещё раз';
    }
    slotsBusy = false;
    setTabControls('tab-slots', false);
  }

  /* ---------- Crash ---------- */
  const crash = { active: false, bet: 0, point: 1, current: 1, started: 0, duration: 0, raf: 0, auto: 2, bots: [], user: null };
  function drawCrash(progress, current, point) {
    const canvas = $('crashCanvas');
    const ctx = canvas.getContext('2d');
    const w = canvas.width; const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#0a0a0f'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,.055)'; ctx.lineWidth = 1;
    for (let x = 40; x < w; x += 64) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    for (let y = 40; y < h; y += 54) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    const x0 = 35; const x1 = w - 35; const y0 = h - 35; const y1 = 48;
    const p = Math.max(0, Math.min(1, progress || 0));
    const safePoint = Math.max(1.001, point || 1);
    const norm = Math.max(0, Math.min(1, ((current || 1) - 1) / (safePoint - 1)));
    const endX = x0 + (x1 - x0) * p;
    const endY = y0 - (y0 - y1) * Math.pow(norm, 0.55);
    const accent = F.accent();
    const gradient = ctx.createLinearGradient(x0, y0, x1, y1);
    gradient.addColorStop(0, alphaColor(accent, 0.08)); gradient.addColorStop(1, alphaColor(accent, 0.35));
    ctx.beginPath(); ctx.moveTo(x0, y0);
    for (let i = 0; i <= 80; i += 1) {
      const t = p * i / 80;
      const m = Math.pow(safePoint, t);
      const n = Math.max(0, Math.min(1, (m - 1) / (safePoint - 1)));
      ctx.lineTo(x0 + (x1 - x0) * t, y0 - (y0 - y1) * Math.pow(n, 0.55));
    }
    ctx.lineTo(endX, y0); ctx.closePath(); ctx.fillStyle = gradient; ctx.fill();
    ctx.beginPath();
    for (let i = 0; i <= 80; i += 1) {
      const t = p * i / 80;
      const m = Math.pow(safePoint, t);
      const n = Math.max(0, Math.min(1, (m - 1) / (safePoint - 1)));
      const x = x0 + (x1 - x0) * t; const y = y0 - (y0 - y1) * Math.pow(n, 0.55);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = accent; ctx.lineWidth = 5; ctx.shadowColor = accent; ctx.shadowBlur = 16; ctx.stroke(); ctx.shadowBlur = 0;
    ctx.save(); ctx.translate(endX, endY); ctx.rotate(-0.35);
    ctx.fillStyle = accent; ctx.beginPath(); ctx.moveTo(22, 0); ctx.lineTo(-14, -11); ctx.lineTo(-7, 0); ctx.lineTo(-14, 11); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  function renderCrashHistory() {
    const history = $('crashHistory');
    if (!history.children.length) { history.innerHTML = '<span class="muted">Пока нет завершённых раундов</span>'; return; }
    // History items are created by finishCrash; this function only keeps the empty state tidy.
  }
  function renderCrashPlayers() {
    const rows = [];
    if (crash.user) rows.push(`<div class="player-row"><span>Вы</span><span>${money(crash.user.bet)} · <b class="${crash.user.cashed ? 'cashed' : ''}">${crash.user.cashed ? '×' + multiplier(crash.user.mult) + ' ✓' : crash.user.done ? 'крэш' : 'играет'}</b></span></div>`);
    crash.bots.forEach(bot => rows.push(`<div class="player-row"><span>${bot.name}</span><span>${money(bot.bet)} · <b class="${bot.cashed ? 'cashed' : ''}">${bot.done ? (bot.cashed ? '×' + multiplier(bot.mult) + ' ✓' : 'крэш') : 'играет'}</b></span></div>`));
    $('crashPlayers').innerHTML = rows.join('') || '<span class="muted">Поставьте ставку, чтобы начать раунд</span>';
  }
  function startCrashBots() {
    const names = ['Алекс', 'Mira', 'Кот', 'Nord', 'Лена', 'Pixel'];
    crash.bots = names.map((name, index) => ({ name, bet: [50, 100, 200, 75, 150, 25][index], mult: 1, done: false, cashed: false }));
    crash.user = { bet: crash.bet, mult: 1, done: false, cashed: false };
    renderCrashPlayers();
  }
  function updateCrashBots() {
    if (currentTab !== 'crash' || !crash.bots.length) return;
    crash.bots.forEach(bot => {
      if (!bot.done && S.random() < 0.18) {
        bot.done = true;
        bot.cashed = S.random() < 0.72;
        bot.mult = bot.cashed ? 1.2 + S.random() * 5 : 1;
      }
    });
    renderCrashPlayers();
  }
  function crashFrame() {
    if (!crash.active) return;
    const elapsed = performance.now() - crash.started;
    const progress = Math.min(1, elapsed / crash.duration);
    const current = Math.pow(crash.point, progress);
    crash.current = current;
    if (crash.auto > 1 && crash.auto <= crash.point && current >= crash.auto) {
      cashoutCrash(true, crash.auto);
      return;
    }
    if (progress >= 1 || current >= crash.point) {
      finishCrash();
      return;
    }
    $('crashMult').textContent = current.toFixed(2) + 'x';
    $('crashStatus').textContent = `Раунд идёт · авто-вывод ×${multiplier(crash.auto)}`;
    drawCrash(progress, current, crash.point);
    A.updateCrashHum(current);
    if (Math.random() < 0.22) {
      const rect = $('crashCanvas').getBoundingClientRect();
      const p = progress;
      F.trail(rect.left + 35 + (rect.width - 70) * p, rect.top + rect.height - 35 - (rect.height - 83) * 0.45 * p, F.accent());
    }
    crash.raf = requestAnimationFrame(crashFrame);
  }
  function startCrash() {
    if (crash.active) return;
    const bet = readBet('crashBet');
    if (!bet || !canAfford(bet) || !S.debit(bet)) return;
    crash.active = true; crash.bet = bet; crash.current = 1;
    crash.point = G.crashPoint(S.get().rtp);
    crash.auto = Math.max(1.1, Number($('crashAuto').value) || 2);
    crash.started = performance.now();
    crash.duration = Math.max(650, Math.min(14000, 1000 + Math.log(crash.point) * 1700));
    $('crashBetBtn').disabled = true; $('crashBetBtn').textContent = 'Играем…';
    $('crashCashBtn').disabled = false;
    $('crashBet').disabled = true; $('crashAuto').disabled = true;
    $('crashMult').textContent = '1.00x';
    $('crashStatus').textContent = 'Раунд начался';
    startCrashBots();
    A.crashStart();
    crash.raf = requestAnimationFrame(crashFrame);
  }
  function cashoutCrash(auto, forcedMultiplier) {
    if (!crash.active) return;
    const value = forcedMultiplier || Math.max(1, crash.current);
    crash.active = false;
    cancelAnimationFrame(crash.raf);
    A.stopCrashHum();
    const payout = S.roundMoney(crash.bet * value);
    crash.user.mult = value; crash.user.cashed = true; crash.user.done = true;
    creditWin(payout, value >= 2);
    A.cash();
    if (value >= 2) S.track('crash2x');
    $('crashMult').textContent = value.toFixed(2) + 'x';
    $('crashStatus').textContent = `${auto ? 'Авто-вывод' : 'Вы забрали'} +${money(payout)} при ×${multiplier(value)}`;
    $('crashCashBtn').disabled = true;
    $('crashBetBtn').disabled = false; $('crashBetBtn').textContent = 'Ставка';
    $('crashBet').disabled = false; $('crashAuto').disabled = false;
    renderCrashPlayers();
    drawCrash(Math.min(1, Math.log(value) / Math.log(Math.max(1.001, crash.point))), value, crash.point);
  }
  function finishCrash() {
    if (!crash.active) return;
    crash.active = false;
    cancelAnimationFrame(crash.raf);
    crash.current = crash.point;
    A.crashStop();
    if (crash.user) { crash.user.done = true; crash.user.cashed = false; }
    const placeholder = $('crashHistory').querySelector('.muted');
    if (placeholder) placeholder.remove();
    const item = document.createElement('span');
    item.className = 'h-item h-neutral'; item.textContent = crash.point.toFixed(2) + 'x';
    $('crashHistory').prepend(item);
    while ($('crashHistory').children.length > 14) $('crashHistory').lastChild.remove();
    $('crashMult').textContent = crash.point.toFixed(2) + 'x';
    $('crashStatus').textContent = `Крэш! Раунд закончился на ×${multiplier(crash.point)}`;
    $('crashCashBtn').disabled = true;
    $('crashBetBtn').disabled = false; $('crashBetBtn').textContent = 'Ставка';
    $('crashBet').disabled = false; $('crashAuto').disabled = false;
    renderCrashPlayers();
    drawCrash(1, crash.point, crash.point);
  }

  /* ---------- Upgrader ---------- */
  let upgBusy = false;
  let upgTarget = 2;
  function updateUpgrader() {
    const chance = G.upgradeChance(upgTarget, S.get().rtp);
    $('upgChance').textContent = Math.round(chance * 100) + '%';
    $('upgArc').style.strokeDashoffset = String(528 * (1 - chance));
    $('upgNeedle').style.transform = `rotate(${chance * 360}deg)`;
    $$('#upgTargets .bet-opt').forEach(button => button.classList.toggle('sel', Number(button.dataset.m) === upgTarget));
  }
  async function upgrade() {
    if (upgBusy) return;
    const bet = readBet('upgBet');
    if (!bet || !canAfford(bet) || !S.debit(bet)) return;
    upgBusy = true;
    setTabControls('tab-upgrader', true);
    const rate = S.get().rtp;
    const chance = G.upgradeChance(upgTarget, rate);
    const win = S.random() < chance;
    const target = upgTarget;
    const duration = reducedMotion() ? 180 : $('upgTurbo').checked ? 450 : 1200;
    $('upgResult').textContent = 'Анимация апгрейда…';
    const needle = $('upgNeedle');
    if (needle.animate) {
      const animation = needle.animate([
        { transform: 'rotate(0deg)' },
        { transform: `rotate(${1080 + chance * 360}deg)` }
      ], { duration, easing: 'cubic-bezier(.2,.9,.3,1)', fill: 'forwards' });
      await animation.finished.catch(() => {});
      animation.cancel();
    } else await sleep(duration);
    needle.style.transform = `rotate(${chance * 360}deg)`;
    if (win) {
      const payout = S.roundMoney(bet * target);
      creditWin(payout, target >= 5);
      A.win();
      $('upgResult').textContent = `Успех! +${money(payout)} · множитель ×${target}`;
    } else {
      A.lose();
      $('upgResult').textContent = `Не удалось · потеряно ${money(bet)} монет`;
    }
    const item = document.createElement('span');
    item.className = 'h-item ' + (win ? 'h-green' : 'h-red'); item.textContent = '×' + target + (win ? ' ✓' : ' ✕');
    $('upgHistory').prepend(item);
    while ($('upgHistory').children.length > 12) $('upgHistory').lastChild.remove();
    upgBusy = false;
    setTabControls('tab-upgrader', false);
  }

  /* ---------- Mines ---------- */
  const mines = { active: false, busy: false, mineSet: new Set(), opened: new Set(), gems: 0, bet: 0, n: 3, rtp: 0.97, mult: 1 };
  function buildMines() {
    const grid = $('minesGrid'); grid.innerHTML = '';
    for (let index = 0; index < 25; index += 1) {
      const button = document.createElement('button');
      button.className = 'mine-cell'; button.dataset.index = index; button.textContent = '·';
      button.setAttribute('aria-label', `Клетка ${index + 1}`);
      grid.appendChild(button);
    }
  }
  function revealMines() {
    $$('#minesGrid .mine-cell').forEach(cell => {
      const index = Number(cell.dataset.index);
      if (mines.mineSet.has(index) && !cell.classList.contains('boom')) {
        cell.classList.add('mine-reveal'); cell.textContent = '💣';
      }
    });
  }
  function finishMines(message, won) {
    mines.active = false; mines.busy = false;
    revealMines();
    $$('#minesGrid .mine-cell').forEach(cell => { cell.disabled = true; });
    $('minesStart').disabled = false; $('minesStart').textContent = 'Новый раунд';
    $('minesCash').disabled = true;
    $('minesCount').disabled = false; $('minesBet').disabled = false;
    $('minesResult').textContent = message;
    if (won) A.cash(); else A.mine();
  }
  function startMines() {
    if (mines.active || mines.busy) return;
    const n = Math.floor(Number($('minesCount').value));
    const bet = readBet('minesBet');
    if (!Number.isInteger(n) || n < 1 || n > 24) { toast('Число мин — от 1 до 24'); return; }
    if (!bet || !canAfford(bet) || !S.debit(bet)) return;
    mines.active = true; mines.busy = false; mines.mineSet = G.makeMines(n); mines.opened = new Set();
    mines.gems = 0; mines.bet = bet; mines.n = n; mines.rtp = S.get().rtp; mines.mult = 1;
    $$('#minesGrid .mine-cell').forEach(cell => { cell.disabled = false; cell.className = 'mine-cell'; cell.textContent = '·'; });
    $('minesMult').textContent = '×1.00';
    $('minesResult').textContent = `Откройте первую клетку · мин ${n}`;
    $('minesStart').disabled = true; $('minesStart').textContent = 'Игра идёт…';
    $('minesCash').disabled = true;
    $('minesCount').disabled = true; $('minesBet').disabled = true;
    A.click();
  }
  function openMineCell(index) {
    if (!mines.active || mines.busy) return;
    const cell = $(`#minesGrid [data-index="${index}"]`);
    if (!cell || mines.opened.has(index)) return;
    mines.busy = true;
    mines.opened.add(index);
    if (mines.mineSet.has(index)) {
      cell.classList.add('boom'); cell.textContent = '💣';
      F.burst(centerOf(cell).x, centerOf(cell).y, { colors: ['#e74c3c', '#ff9d5c'], count: 28 });
      finishMines('Мина! Ставка проиграна. Попробуйте другой раунд.', false);
      return;
    }
    mines.gems += 1;
    mines.mult = G.minesMultiplier(mines.gems, mines.n, mines.rtp);
    cell.classList.add('gem'); cell.textContent = '💎';
    $('minesMult').textContent = '×' + multiplier(mines.mult);
    $('minesResult').textContent = `Алмаз ${mines.gems} · текущий икс ×${multiplier(mines.mult)}`;
    A.gem();
    const point = centerOf(cell); F.burst(point.x, point.y, { colors: ['#00f5ff', '#fff', '#e8b64c'], count: 18 });
    S.track('gem');
    if (mines.gems === 25 - mines.n) {
      const payout = S.roundMoney(mines.bet * mines.mult);
      mines.active = false;
      creditWin(payout, true);
      finishMines(`Все безопасные клетки открыты! Выигрыш +${money(payout)}`, true);
      return;
    }
    mines.busy = false;
    $('minesCash').disabled = false;
  }
  function cashMines() {
    if (!mines.active || mines.gems <= 0 || mines.busy) return;
    const payout = S.roundMoney(mines.bet * mines.mult);
    mines.active = false;
    creditWin(payout, mines.mult >= 5);
    finishMines(`Вы забрали +${money(payout)} при ×${multiplier(mines.mult)}`, true);
  }

  /* ---------- Coin flip ---------- */
  let coinBusy = false;
  let coinPick = 'heads';
  let coinRotation = 0;
  function updateCoinPick(updateResult) {
    $$('#coinPick .seg-btn').forEach(button => button.classList.toggle('active', button.dataset.pick === coinPick));
    if (updateResult !== false) $('coinResult').textContent = `Выплата ×${multiplier(G.coinMultiplier(S.get().rtp))} · виртуальные монеты`;
  }
  async function flipCoin() {
    if (coinBusy) return;
    const bet = readBet('coinBet');
    if (!bet || !canAfford(bet) || !S.debit(bet)) return;
    coinBusy = true;
    setTabControls('tab-coin', true);
    S.track('coin');
    const rate = S.get().rtp;
    const result = G.coinResult();
    const win = result === coinPick;
    const payMultiplier = G.coinMultiplier(rate);
    const desired = result === 'tails' ? 180 : 0;
    const currentMod = ((coinRotation % 360) + 360) % 360;
    const delta = ((desired - currentMod) + 360) % 360;
    coinRotation += 360 * 5 + delta;
    const duration = reducedMotion() ? 180 : 1600;
    $('coin3d').style.transitionDuration = duration + 'ms';
    $('coin3d').style.transform = `rotateY(${coinRotation}deg)`;
    A.coin();
    await sleep(duration);
    if (win) {
      const payout = S.roundMoney(bet * payMultiplier);
      creditWin(payout, false); A.win();
      $('coinResult').textContent = `${result === 'heads' ? 'Орёл' : 'Решка'} · выигрыш +${money(payout)}`;
    } else {
      A.lose();
      $('coinResult').textContent = `${result === 'heads' ? 'Орёл' : 'Решка'} · ставка проиграна`;
    }
    coinBusy = false;
    setTabControls('tab-coin', false);
    updateCoinPick(false);
  }

  /* ---------- Dice ---------- */
  let diceBusy = false;
  function updateDice() {
    const chance = Number($('diceChance').value);
    $('diceChanceLbl').textContent = chance + '%';
    $('diceMarker').style.left = chance + '%';
    $('dicePay').textContent = '×' + multiplier(G.diceMultiplier(chance, S.get().rtp));
  }
  async function rollDice() {
    if (diceBusy) return;
    const bet = readBet('diceBet');
    if (!bet || !canAfford(bet) || !S.debit(bet)) return;
    diceBusy = true;
    setTabControls('tab-dice', true);
    const chance = Number($('diceChance').value);
    const rate = S.get().rtp;
    const roll = S.randomInt(100);
    const win = roll < chance;
    const payMultiplier = G.diceMultiplier(chance, rate);
    A.dice();
    const duration = reducedMotion() ? 180 : 750;
    const interval = setInterval(() => { $('diceVal').textContent = S.randomInt(100); }, 70);
    await sleep(duration);
    clearInterval(interval);
    $('diceVal').textContent = roll;
    if (win) {
      const payout = S.roundMoney(bet * payMultiplier);
      creditWin(payout, payMultiplier >= 5); A.win();
      $('diceResult').textContent = `Ролл ${roll} · победа! +${money(payout)}`;
    } else {
      A.lose();
      $('diceResult').textContent = `Ролл ${roll} · нужно меньше ${chance}`;
    }
    diceBusy = false;
    setTabControls('tab-dice', false);
    updateDice();
  }

  /* ---------- Earn, tasks and demo ads ---------- */
  let adRunning = false;
  let adStarted = 0;
  const AD_DURATION = 15000;
  const AD_COOLDOWN = 5 * 60 * 1000;
  function formatDuration(ms) {
    const total = Math.max(0, Math.ceil(ms / 1000));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const seconds = total % 60;
    return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}` : `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  function renderTasks() {
    $('tasksList').innerHTML = S.taskList().map(task => {
      const complete = task.progress >= task.target;
      const buttonText = task.claimed ? '✓ Получено' : complete ? 'Забрать' : `${task.progress}/${task.target}`;
      return `<div class="task-row"><div class="t-info">${task.title}<small>${task.hint} · награда ${task.reward}</small><div class="progress"><div style="width:${Math.min(100, task.progress / task.target * 100)}%"></div></div></div><button class="btn btn-gold btn-sm t-claim" data-task="${task.id}" ${task.claimed || !complete ? 'disabled' : ''}>${buttonText}</button></div>`;
    }).join('');
  }
  function renderEarn() {
    const daily = S.dailyStatus();
    $('dailyDay').textContent = daily.day;
    $('dailyReward').textContent = daily.reward;
    $('dailyClaim').disabled = !daily.canClaim;
    $('dailyTimer').textContent = daily.canClaim ? 'Бонус доступен сейчас' : `Следующий бонус через ${formatDuration(daily.remaining)}`;
    renderTasks();
    const clicker = S.get().clicker;
    $('clickerEarned').textContent = money(clicker.earned);
    const adRemaining = Math.max(0, (S.get().ad.next || 0) - Date.now());
    $('adBtn').disabled = adRunning || adRemaining > 0;
    $('adBtn').textContent = adRunning ? 'Демо идёт…' : adRemaining > 0 ? `Доступно через ${formatDuration(adRemaining)}` : 'Смотреть рекламу';
    $('adTimer').textContent = adRemaining > 0 && !adRunning ? `Следующая демо-реклама через ${formatDuration(adRemaining)}` : '';
  }
  function claimDaily() {
    const reward = S.claimDaily();
    if (!reward) { toast('Ежедневный бонус ещё не доступен'); return; }
    A.cash(); F.coinRain(); showWin(reward, false);
    toast(`Ежедневный бонус: +${money(reward)} монет`);
    renderEarn();
  }
  function tapClicker() {
    const now = Date.now();
    const clicker = S.get().clicker;
    const remaining = 1000 - (now - (clicker.lastTap || 0));
    if (remaining > 0) { A.click(); return; }
    clicker.lastTap = now; clicker.earned = S.roundMoney(clicker.earned + 10);
    S.save(); S.credit(10); A.tap();
    const point = centerOf($('clickerCoin')); F.coins(point.x, point.y, 5);
    renderEarn();
  }
  function startAd() {
    if (adRunning || Date.now() < (S.get().ad.next || 0)) return;
    adRunning = true; adStarted = Date.now();
    $('adModal').classList.remove('hidden'); $('adProgress').classList.remove('hidden');
    $('adBtn').disabled = true; $('adBtn').textContent = 'Демо идёт…';
    A.click();
  }
  function finishAd() {
    if (!adRunning) return;
    adRunning = false;
    $('adModal').classList.add('hidden'); $('adProgress').classList.add('hidden');
    S.get().ad.next = Date.now() + AD_COOLDOWN;
    S.save(); S.credit(500);
    A.win(); F.coinRain(); showWin(500, false);
    toast('Демо-реклама просмотрена: +500 монет');
    renderEarn();
  }
  function tickTimers() {
    const daily = S.dailyStatus();
    if ($('tab-earn').classList.contains('active')) {
      $('dailyClaim').disabled = !daily.canClaim;
      $('dailyTimer').textContent = daily.canClaim ? 'Бонус доступен сейчас' : `Следующий бонус через ${formatDuration(daily.remaining)}`;
      const clicker = S.get().clicker;
      const clickRemaining = Math.max(0, 1000 - (Date.now() - (clicker.lastTap || 0)));
      $('clickerCd').textContent = Math.ceil(clickRemaining / 1000);
      $('clickerBar').style.width = `${100 - clickRemaining / 10}%`;
      const adRemaining = Math.max(0, (S.get().ad.next || 0) - Date.now());
      $('adBtn').disabled = adRunning || adRemaining > 0;
      $('adBtn').textContent = adRunning ? 'Демо идёт…' : adRemaining > 0 ? `Доступно через ${formatDuration(adRemaining)}` : 'Смотреть рекламу';
      $('adTimer').textContent = adRemaining > 0 && !adRunning ? `Следующая демо-реклама через ${formatDuration(adRemaining)}` : '';
    }
    if (adRunning) {
      const elapsed = Date.now() - adStarted;
      const left = Math.max(0, AD_DURATION - elapsed);
      $('adCount').textContent = Math.ceil(left / 1000);
      $('adModalBar').style.width = `${Math.min(100, elapsed / AD_DURATION * 100)}%`;
      $('adBar').style.width = `${Math.min(100, elapsed / AD_DURATION * 100)}%`;
      if (elapsed >= AD_DURATION) finishAd();
    }
  }

  /* ---------- Themes and settings ---------- */
  const THEMES = ['obsidian', 'neon', 'velvet', 'day'];
  const THEME_COLORS = { obsidian: '#0f0f12', neon: '#0d0221', velvet: '#2b0a12', day: '#f2f2f5' };
  function applyTheme(theme) {
    if (!THEMES.includes(theme)) theme = 'obsidian';
    S.set('theme', theme);
    document.documentElement.dataset.theme = theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = THEME_COLORS[theme];
    $$('.theme-card').forEach(card => card.classList.toggle('sel', card.dataset.theme === theme));
    F.makeAmbient();
  }
  function updateSoundUI() {
    const state = S.get();
    $('soundBtn').textContent = state.muted ? '🔇' : '🔊';
    $('muteChk').checked = state.muted;
    $('sfxVol').value = Math.round(state.sfx * 100); $('sfxLbl').textContent = Math.round(state.sfx * 100) + '%';
    $('asmrVol').value = Math.round(state.asmr * 100); $('asmrLbl').textContent = Math.round(state.asmr * 100) + '%';
    $$('#asmrMode .seg-btn').forEach(button => button.classList.toggle('active', button.dataset.mode === state.asmrMode));
  }
  function updateFxUI() {
    $$('#fxMode .seg-btn').forEach(button => button.classList.toggle('active', button.dataset.fx === S.get().fx));
  }
  function updateRtpUI() {
    $('rtpSlider').value = Math.round(S.get().rtp * 100);
    $('rtpLbl').textContent = Math.round(S.get().rtp * 100) + '%';
    updateRouletteSelection(); renderSlotPaytable(); updateUpgrader(); updateDice(); updateCoinPick();
  }
  function toggleSound() {
    const muted = !S.get().muted;
    S.set('muted', muted); A.setMuted(muted); updateSoundUI();
    if (!muted) A.click();
  }

  /* ---------- Bindings ---------- */
  function bind() {
    $$('.nav-btn').forEach(button => button.addEventListener('click', () => { A.click(); switchTab(button.dataset.tab); }));
    $('earnBtn').addEventListener('click', () => switchTab('earn'));
    $('balancePill').addEventListener('click', () => {
      if (S.get().balance <= 0) { switchTab('earn'); toast('Баланс нулевой — ежедневный бонус и задания ждут вас'); }
      else toast(`Виртуальный баланс: ${money(S.get().balance)} монет. Реальных денег нет.`);
    });
    $('themeBtn').addEventListener('click', () => {
      const next = THEMES[(THEMES.indexOf(S.get().theme) + 1) % THEMES.length];
      applyTheme(next); A.click(); toast('Тема: ' + next);
    });
    $('soundBtn').addEventListener('click', toggleSound);
    $('muteChk').addEventListener('change', event => { S.set('muted', event.target.checked); A.setMuted(event.target.checked); updateSoundUI(); });

    $('rouletteBets').addEventListener('click', event => {
      const button = event.target.closest('.bet-opt'); if (!button || rouletteBusy) return;
      rouletteSelection = { type: button.dataset.type }; updateRouletteSelection(); A.click();
    });
    $('rouletteNums').addEventListener('click', event => {
      const button = event.target.closest('button'); if (!button || rouletteBusy) return;
      rouletteSelection = { type: 'number', value: Number(button.dataset.number) }; updateRouletteSelection(); A.click();
    });
    $('rouletteSpin').addEventListener('click', spinRoulette);

    $('slotsSpin').addEventListener('click', spinSlots);
    $('crashBetBtn').addEventListener('click', startCrash);
    $('crashCashBtn').addEventListener('click', () => cashoutCrash(false));
    $('upgTargets').addEventListener('click', event => {
      const button = event.target.closest('.bet-opt'); if (!button || upgBusy) return;
      upgTarget = Number(button.dataset.m); updateUpgrader(); A.click();
    });
    $('upgGo').addEventListener('click', upgrade);
    $('minesStart').addEventListener('click', startMines);
    $('minesCash').addEventListener('click', cashMines);
    $('minesGrid').addEventListener('click', event => {
      const cell = event.target.closest('.mine-cell'); if (cell) openMineCell(Number(cell.dataset.index));
    });
    $('coinPick').addEventListener('click', event => {
      const button = event.target.closest('.seg-btn'); if (!button || coinBusy) return;
      coinPick = button.dataset.pick; updateCoinPick(); A.click();
    });
    $('coinFlip').addEventListener('click', flipCoin);
    $('diceChance').addEventListener('input', updateDice);
    $('diceRollBtn').addEventListener('click', rollDice);

    $('dailyClaim').addEventListener('click', claimDaily);
    $('clickerCoin').addEventListener('click', tapClicker);
    $('tasksList').addEventListener('click', event => {
      const button = event.target.closest('[data-task]'); if (!button) return;
      if (S.claimTask(button.dataset.task)) {
        const task = S.TASK_DEFS.find(item => item.id === button.dataset.task);
        A.win(); F.coins(window.innerWidth / 2, window.innerHeight / 2, 18); showWin(task.reward, false);
        toast(`Задание выполнено: +${task.reward} монет`); renderTasks();
      }
    });
    $('adBtn').addEventListener('click', startAd);

    $('themeGrid').addEventListener('click', event => {
      const card = event.target.closest('.theme-card'); if (!card) return;
      applyTheme(card.dataset.theme); A.click();
    });
    $('sfxVol').addEventListener('input', event => {
      const value = Number(event.target.value) / 100; S.set('sfx', value); A.setSfx(value);
      $('sfxLbl').textContent = event.target.value + '%';
    });
    $('asmrVol').addEventListener('input', event => {
      const value = Number(event.target.value) / 100; S.set('asmr', value); A.setAsmr(value);
      $('asmrLbl').textContent = event.target.value + '%';
    });
    $('asmrMode').addEventListener('click', event => {
      const button = event.target.closest('.seg-btn'); if (!button) return;
      S.set('asmrMode', button.dataset.mode); A.setMode(button.dataset.mode); updateSoundUI(); A.click();
    });
    $('fxMode').addEventListener('click', event => {
      const button = event.target.closest('.seg-btn'); if (!button) return;
      S.set('fx', button.dataset.fx); F.setMode(button.dataset.fx); updateFxUI(); A.click();
    });
    $('rtpSlider').addEventListener('input', event => {
      S.set('rtp', Number(event.target.value) / 100); updateRtpUI();
    });
    $('resetBalance').addEventListener('click', () => {
      if (!window.confirm('Вернуть виртуальный баланс к 10 000 монет?')) return;
      S.resetBalance(); updateBalance(); toast('Баланс сброшен к 10 000');
    });
    $('resetAll').addEventListener('click', () => {
      if (!window.confirm('Сбросить баланс, задания, бонусы и настройки?')) return;
      S.resetAll(); window.location.reload();
    });

    window.addEventListener('balancechange', updateBalance);
    window.addEventListener('taskschange', renderTasks);
    document.addEventListener('pointerdown', () => A.ensure(), { once: true });
  }

  function init() {
    const state = S.get();
    document.documentElement.dataset.theme = state.theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = THEME_COLORS[state.theme] || THEME_COLORS.obsidian;
    A.setMuted(state.muted, false); A.setSfx(state.sfx); A.setAsmr(state.asmr); A.setMode(state.asmrMode);
    F.setMode(state.fx);
    updateBalance(); updateSoundUI(); updateFxUI();
    $$('.theme-card').forEach(card => card.classList.toggle('sel', card.dataset.theme === state.theme));
    buildRoulette(); buildSlots(); buildMines(); updateRtpUI(); setBall(0, 136);
    $('crashHistory').innerHTML = '<span class="muted">Пока нет завершённых раундов</span>';
    renderCrashPlayers(); renderEarn(); drawCrash(0, 1, 1);
    bind();
    switchTab('roulette');
    setInterval(tickTimers, 250);
    setInterval(updateCrashBots, 1400);
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
    }
  }

  init();
})();
