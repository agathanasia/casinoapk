/* Persistent simulation state and cryptographically secure random helpers. */
(function (global) {
  'use strict';

  const KEY = 'neon-casino-sim-v1';
  const START_BALANCE = 10000;
  const DEFAULTS = {
    version: 1,
    balance: START_BALANCE,
    theme: 'obsidian',
    muted: false,
    sfx: 0.8,
    asmr: 0.4,
    asmrMode: 'rain',
    fx: 'medium',
    rtp: 0.97,
    daily: { day: 1, next: 0 },
    clicker: { lastTap: 0, earned: 0 },
    ad: { next: 0 },
    tasks: { progress: {}, claimed: [] }
  };

  const TASK_DEFS = [
    { id: 'spins', title: 'Сделай 5 спинов', hint: 'В любой из игр со спином', target: 5, reward: 300, event: 'spin' },
    { id: 'crash2x', title: 'Поймай ×2 в Краше', hint: 'Заберите выигрыш от ×2.00', target: 1, reward: 500, event: 'crash2x' },
    { id: 'gems', title: 'Открой 10 алмазов', hint: 'В игре «Мины»', target: 10, reward: 400, event: 'gem' },
    { id: 'coin', title: 'Подбрось монету 3 раза', hint: 'В игре «Монета»', target: 3, reward: 200, event: 'coin' }
  ];

  function cloneDefaults() {
    return JSON.parse(JSON.stringify(DEFAULTS));
  }

  function finiteNumber(value, fallback) {
    return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  }

  function load() {
    const base = cloneDefaults();
    try {
      const raw = global.localStorage && global.localStorage.getItem(KEY);
      if (!raw) return base;
      const saved = JSON.parse(raw);
      if (!saved || typeof saved !== 'object') return base;
      const merged = Object.assign(base, saved);
      merged.balance = Math.max(0, finiteNumber(saved.balance, START_BALANCE));
      merged.theme = ['obsidian', 'neon', 'velvet', 'day'].includes(saved.theme) ? saved.theme : base.theme;
      merged.sfx = Math.min(1, Math.max(0, finiteNumber(saved.sfx, base.sfx)));
      merged.asmr = Math.min(1, Math.max(0, finiteNumber(saved.asmr, base.asmr)));
      merged.rtp = Math.min(1, Math.max(0.8, finiteNumber(saved.rtp, base.rtp)));
      merged.fx = ['off', 'medium', 'max'].includes(saved.fx) ? saved.fx : base.fx;
      merged.asmrMode = ['rain', 'pad', 'off'].includes(saved.asmrMode) ? saved.asmrMode : base.asmrMode;
      merged.muted = Boolean(saved.muted);
      merged.daily = Object.assign({ day: 1, next: 0 }, saved.daily || {});
      merged.clicker = Object.assign({ lastTap: 0, earned: 0 }, saved.clicker || {});
      merged.ad = Object.assign({ next: 0 }, saved.ad || {});
      merged.tasks = Object.assign({ progress: {}, claimed: [] }, saved.tasks || {});
      if (!merged.tasks.progress || typeof merged.tasks.progress !== 'object') merged.tasks.progress = {};
      if (!Array.isArray(merged.tasks.claimed)) merged.tasks.claimed = [];
      return merged;
    } catch (error) {
      return base;
    }
  }

  let data = load();

  function emit(name, detail) {
    if (typeof global.dispatchEvent === 'function') {
      global.dispatchEvent(new CustomEvent(name, { detail: detail || {} }));
    }
  }

  function save() {
    try {
      if (global.localStorage) global.localStorage.setItem(KEY, JSON.stringify(data));
    } catch (error) {
      // The simulation still works when storage is unavailable (private mode).
    }
    emit('storechange', { state: data });
  }

  function roundMoney(value) {
    return Math.round((value + Number.EPSILON) * 100) / 100;
  }

  function credit(amount) {
    const value = roundMoney(Number(amount));
    if (!Number.isFinite(value) || value <= 0) return 0;
    data.balance = roundMoney(data.balance + value);
    save();
    emit('balancechange', { amount: value, balance: data.balance });
    return value;
  }

  function debit(amount) {
    const value = roundMoney(Number(amount));
    if (!Number.isFinite(value) || value <= 0 || value > data.balance) return false;
    data.balance = roundMoney(data.balance - value);
    save();
    emit('balancechange', { amount: -value, balance: data.balance });
    return true;
  }

  function set(key, value) {
    data[key] = value;
    save();
  }

  function random() {
    // Rejection sampling below avoids modulo bias; this float is only for visual/animation choices.
    if (global.crypto && typeof global.crypto.getRandomValues === 'function') {
      const buffer = new Uint32Array(1);
      global.crypto.getRandomValues(buffer);
      return (buffer[0] + 0.5) / 4294967296;
    }
    return Math.random();
  }

  function randomInt(max) {
    if (!Number.isInteger(max) || max <= 0) throw new Error('randomInt expects a positive integer');
    if (max > 0x100000000) throw new Error('randomInt range is too large');
    if (global.crypto && typeof global.crypto.getRandomValues === 'function') {
      const buffer = new Uint32Array(1);
      const limit = Math.floor(0x100000000 / max) * max;
      do { global.crypto.getRandomValues(buffer); } while (buffer[0] >= limit);
      return buffer[0] % max;
    }
    return Math.floor(Math.random() * max);
  }

  function shuffle(items) {
    const result = items.slice();
    for (let i = result.length - 1; i > 0; i -= 1) {
      const j = randomInt(i + 1);
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }

  function format(value, digits) {
    const number = Number(value) || 0;
    const maximumFractionDigits = digits == null ? 2 : digits;
    return new Intl.NumberFormat('ru-RU', { maximumFractionDigits }).format(number);
  }

  function compact(value) {
    const number = Number(value) || 0;
    if (Math.abs(number) >= 1000000000) return (number / 1000000000).toFixed(2) + ' млрд';
    if (Math.abs(number) >= 1000000) return (number / 1000000).toFixed(2) + ' млн';
    if (Math.abs(number) >= 10000) return (number / 1000).toFixed(1) + ' тыс';
    return format(number, number < 10 ? 2 : 0);
  }

  function track(event, amount) {
    const def = TASK_DEFS.find(item => item.event === event);
    if (!def) return;
    const increment = amount == null ? 1 : amount;
    data.tasks.progress[def.id] = (data.tasks.progress[def.id] || 0) + increment;
    save();
    emit('taskschange', { task: def });
  }

  function taskList() {
    return TASK_DEFS.map(def => ({
      ...def,
      progress: Math.min(def.target, data.tasks.progress[def.id] || 0),
      claimed: data.tasks.claimed.includes(def.id)
    }));
  }

  function claimTask(id) {
    const def = TASK_DEFS.find(item => item.id === id);
    if (!def || data.tasks.claimed.includes(id)) return false;
    if ((data.tasks.progress[id] || 0) < def.target) return false;
    data.tasks.claimed.push(id);
    save();
    credit(def.reward);
    emit('taskschange', { task: def });
    return true;
  }

  function dailyStatus(now) {
    const time = now || Date.now();
    const remaining = Math.max(0, (data.daily.next || 0) - time);
    return {
      canClaim: remaining <= 0,
      remaining,
      day: data.daily.day || 1,
      reward: 500
    };
  }

  function claimDaily(now) {
    const time = now || Date.now();
    if (!dailyStatus(time).canClaim) return 0;
    const reward = dailyStatus(time).reward;
    data.daily.next = time + 24 * 60 * 60 * 1000;
    data.daily.day = ((data.daily.day || 1) % 7) + 1;
    save();
    credit(reward);
    return reward;
  }

  function resetBalance() {
    const previous = data.balance;
    data.balance = START_BALANCE;
    save();
    emit('balancechange', { amount: START_BALANCE - previous, balance: data.balance });
  }

  function resetAll() {
    try { global.localStorage.removeItem(KEY); } catch (error) { /* no-op */ }
    data = cloneDefaults();
    save();
  }

  global.AppState = {
    KEY, START_BALANCE, TASK_DEFS,
    get: () => data,
    save, credit, debit, set, roundMoney,
    random, randomInt, shuffle, format, compact,
    track, taskList, claimTask, dailyStatus, claimDaily,
    resetBalance, resetAll
  };
})(typeof window !== 'undefined' ? window : globalThis);
