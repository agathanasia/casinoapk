/* Pure game math. All random outcomes come from AppState's crypto-backed RNG. */
(function (global) {
  'use strict';

  const RED_NUMBERS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
  const WHEEL_ORDER = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];

  const SLOT_SYMBOLS = [
    { id: 'seven', emoji: '7️⃣', name: 'Семёрка', base: { 3: 10, 4: 40, 5: 200 } },
    { id: 'bell', emoji: '🔔', name: 'Колокольчик', base: { 3: 5, 4: 20, 5: 100 } },
    { id: 'star', emoji: '⭐', name: 'Звезда', base: { 3: 3, 4: 12, 5: 60 } },
    { id: 'grapes', emoji: '🍇', name: 'Виноград', base: { 3: 2, 4: 8, 5: 40 } },
    { id: 'lemon', emoji: '🍋', name: 'Лимон', base: { 3: 1, 4: 4, 5: 20 } },
    { id: 'cherry', emoji: '🍒', name: 'Вишня', base: { 3: 1, 4: 3, 5: 16 } }
  ];

  // Seven valid paths over a 5 × 3 reel grid. Rows are 0 (top), 1, 2 (bottom).
  const PAYLINES = [
    [1, 1, 1, 1, 1],
    [0, 0, 0, 0, 0],
    [2, 2, 2, 2, 2],
    [0, 1, 2, 1, 0],
    [2, 1, 0, 1, 2],
    [0, 0, 1, 0, 0],
    [2, 2, 1, 2, 2]
  ];

  function rouletteResult() {
    const number = global.AppState.randomInt(37);
    return { number, color: number === 0 ? 'green' : RED_NUMBERS.has(number) ? 'red' : 'black' };
  }

  function rouletteMultiplier(type, value, rtp) {
    const number = Number(value);
    let base = 0;
    if (type === 'red') base = RED_NUMBERS.has(number) ? 2 : 0;
    else if (type === 'black') base = number !== 0 && !RED_NUMBERS.has(number) ? 2 : 0;
    else if (type === 'even') base = number !== 0 && number % 2 === 0 ? 2 : 0;
    else if (type === 'odd') base = number % 2 === 1 ? 2 : 0;
    else if (type === 'low') base = number >= 1 && number <= 18 ? 2 : 0;
    else if (type === 'high') base = number >= 19 && number <= 36 ? 2 : 0;
    else if (type === 'd1') base = number >= 1 && number <= 12 ? 3 : 0;
    else if (type === 'd2') base = number >= 13 && number <= 24 ? 3 : 0;
    else if (type === 'd3') base = number >= 25 && number <= 36 ? 3 : 0;
    else if (type === 'number') base = Number.isInteger(number) && number >= 0 && number <= 36 ? 36 : 0;
    // A 37-pocket European wheel has a 36/37 return at the base payouts.
    // Scaling makes the test RTP setting explicit and exact before rounding.
    return base * (rtp / (36 / 37));
  }

  function rouletteWins(type, selectedValue, result) {
    if (type === 'number') return Number(selectedValue) === result.number ? 36 : 0;
    return rouletteMultiplier(type, result.number, 36 / 37);
  }

  function makeSlotReels() {
    return Array.from({ length: 5 }, () => Array.from({ length: 3 }, () => global.AppState.randomInt(SLOT_SYMBOLS.length)));
  }

  function lineResult(sequence, pays) {
    let count = 1;
    while (count < sequence.length && sequence[count] === sequence[0]) count += 1;
    return count >= 3 ? { count, payout: pays[count] || 0 } : { count, payout: 0 };
  }

  function expectedLine(paysBySymbol) {
    const n = SLOT_SYMBOLS.length;
    const combinations = Math.pow(n, 5);
    let total = 0;
    for (let code = 0; code < combinations; code += 1) {
      let value = code;
      const sequence = [];
      for (let reel = 0; reel < 5; reel += 1) {
        sequence.push(value % n);
        value = Math.floor(value / n);
      }
      total += lineResult(sequence, paysBySymbol[sequence[0]]).payout;
    }
    return total / combinations;
  }

  let baseSlotExpected = null;
  const slotCache = new Map();

  function slotTable(rtp) {
    const rate = Math.min(1, Math.max(0.8, Number(rtp) || 0.97));
    const key = rate.toFixed(4);
    if (slotCache.has(key)) return slotCache.get(key);
    if (baseSlotExpected == null) {
      baseSlotExpected = PAYLINES.length * expectedLine(SLOT_SYMBOLS.map(symbol => symbol.base));
    }
    const scale = rate / baseSlotExpected;
    const pays = SLOT_SYMBOLS.map(symbol => ({
      3: symbol.base[3] * scale,
      4: symbol.base[4] * scale,
      5: symbol.base[5] * scale
    }));
    const table = { pays, scale, expectedReturn: PAYLINES.length * expectedLine(pays) };
    slotCache.set(key, table);
    return table;
  }

  function evaluateSlots(reels, table) {
    let multiplier = 0;
    const wins = [];
    const winningCells = new Set();
    PAYLINES.forEach((line, lineIndex) => {
      const sequence = line.map((row, reel) => reels[reel][row]);
      const result = lineResult(sequence, table.pays[sequence[0]]);
      if (result.count >= 3 && result.payout > 0) {
        multiplier += result.payout;
        const cells = line.slice(0, result.count).map((row, reel) => `${reel}-${row}`);
        cells.forEach(cell => winningCells.add(cell));
        wins.push({ line: lineIndex, symbol: sequence[0], count: result.count, payout: result.payout, cells });
      }
    });
    return { multiplier, wins, cells: Array.from(winningCells) };
  }

  function crashPoint(rtp) {
    const rate = Math.min(1, Math.max(0.8, Number(rtp) || 0.97));
    const u = global.AppState.random();
    // Pareto survival P(M ≥ x) = RTP / x for x > 1. Values below 1 become an instant crash.
    const raw = rate / (1 - u);
    return Math.max(1, Math.floor(raw * 100) / 100);
  }

  function upgradeChance(target, rtp) {
    const rate = Math.min(1, Math.max(0.8, Number(rtp) || 0.97));
    return Math.max(0.001, Math.min(0.98, rate / Number(target)));
  }

  function minesProbability(opened, mineCount) {
    const k = Number(opened);
    const n = Number(mineCount);
    if (k <= 0) return 1;
    if (k > 25 - n) return 0;
    let probability = 1;
    for (let i = 0; i < k; i += 1) probability *= (25 - n - i) / (25 - i);
    return probability;
  }

  function minesMultiplier(opened, mineCount, rtp) {
    if (Number(opened) <= 0) return 1;
    const probability = minesProbability(opened, mineCount);
    if (probability <= 0) return 0;
    return (Number(rtp) || 0.97) / probability;
  }

  function makeMines(mineCount) {
    const count = Math.max(1, Math.min(24, Math.floor(Number(mineCount) || 3)));
    return new Set(global.AppState.shuffle(Array.from({ length: 25 }, (_, i) => i)).slice(0, count));
  }

  function coinResult() {
    return global.AppState.randomInt(2) === 0 ? 'heads' : 'tails';
  }

  function coinMultiplier(rtp) {
    return 2 * (Number(rtp) || 0.97);
  }

  function diceMultiplier(chancePercent, rtp) {
    const chance = Math.max(0.01, Math.min(0.99, Number(chancePercent) / 100));
    return (Number(rtp) || 0.97) / chance;
  }

  global.Games = {
    RED_NUMBERS, WHEEL_ORDER, SLOT_SYMBOLS, PAYLINES,
    rouletteResult, rouletteMultiplier, rouletteWins,
    makeSlotReels, slotTable, evaluateSlots, expectedLine,
    crashPoint, upgradeChance,
    minesProbability, minesMultiplier, makeMines,
    coinResult, coinMultiplier, diceMultiplier
  };
})(typeof window !== 'undefined' ? window : globalThis);
