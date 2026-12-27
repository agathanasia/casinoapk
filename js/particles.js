/* Lightweight canvas particles. The canvas never intercepts touches. */
(function (global) {
  'use strict';

  class ParticleEngine {
    constructor() {
      this.canvas = document.getElementById('fx');
      this.ctx = this.canvas ? this.canvas.getContext('2d') : null;
      this.mode = global.AppState ? global.AppState.get().fx : 'medium';
      this.particles = [];
      this.ambient = [];
      this.width = global.innerWidth || 400;
      this.height = global.innerHeight || 800;
      this.dpr = 1;
      this.lastTime = 0;
      this.resize = this.resize.bind(this);
      this.frame = this.frame.bind(this);
      global.addEventListener('resize', this.resize);
      this.resize();
      this.makeAmbient();
      requestAnimationFrame(this.frame);
    }

    resize() {
      if (!this.canvas || !this.ctx) return;
      this.width = global.innerWidth || 400;
      this.height = global.innerHeight || 800;
      this.dpr = Math.min(2, global.devicePixelRatio || 1);
      this.canvas.width = Math.floor(this.width * this.dpr);
      this.canvas.height = Math.floor(this.height * this.dpr);
      this.canvas.style.width = this.width + 'px';
      this.canvas.style.height = this.height + 'px';
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    }

    setMode(mode) {
      this.mode = ['off', 'medium', 'max'].includes(mode) ? mode : 'medium';
      this.particles = [];
      this.makeAmbient();
    }

    accent() {
      if (this._accent) return this._accent;
      if (!global.getComputedStyle) return '#e8b64c';
      this._accent = global.getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#e8b64c';
      return this._accent;
    }

    makeAmbient() {
      this._accent = null;
      const count = this.mode === 'off' ? 0 : this.mode === 'max' ? 42 : 18;
      this.ambient = Array.from({ length: count }, () => ({
        x: Math.random() * this.width,
        y: Math.random() * this.height,
        vx: (Math.random() - 0.5) * 5,
        vy: -3 - Math.random() * 8,
        r: 0.5 + Math.random() * 1.5,
        alpha: 0.08 + Math.random() * 0.16,
        phase: Math.random() * Math.PI * 2
      }));
    }

    add(particle) {
      const limit = this.mode === 'max' ? 360 : 150;
      if (this.particles.length >= limit) this.particles.shift();
      this.particles.push(particle);
    }

    burst(x, y, options) {
      if (this.mode === 'off') return;
      const opts = options || {};
      const count = opts.count || (this.mode === 'max' ? 42 : 20);
      const colors = opts.colors || [this.accent(), '#fff3c4', '#00e5ff'];
      for (let i = 0; i < count; i += 1) {
        const angle = Math.random() * Math.PI * 2;
        const speed = (opts.speed || 130) * (0.35 + Math.random() * 0.9);
        this.add({
          kind: opts.kind || 'spark', x, y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - (opts.lift || 30),
          gravity: opts.gravity == null ? 180 : opts.gravity,
          life: 0.65 + Math.random() * 0.65,
          maxLife: 1.3,
          size: 2 + Math.random() * 4,
          color: colors[i % colors.length],
          rotation: Math.random() * Math.PI,
          vr: (Math.random() - 0.5) * 8
        });
      }
    }

    coins(x, y, count) {
      if (this.mode === 'off') return;
      const n = count || (this.mode === 'max' ? 24 : 12);
      for (let i = 0; i < n; i += 1) {
        this.add({
          kind: 'coin', x: x + (Math.random() - 0.5) * 50, y: y + (Math.random() - 0.5) * 20,
          vx: (Math.random() - 0.5) * 180, vy: -130 - Math.random() * 170,
          gravity: 300, life: 1 + Math.random() * 0.7, maxLife: 1.7,
          size: 5 + Math.random() * 4, color: '#f5d67b', rotation: 0, vr: 5
        });
      }
    }

    confetti(x, y) {
      if (this.mode === 'off') return;
      const colors = [this.accent(), '#ff2ea6', '#00f5ff', '#7cff9b', '#fff'];
      this.burst(x, y, { count: this.mode === 'max' ? 80 : 42, kind: 'confetti', speed: 240, gravity: 240, colors, lift: 100 });
    }

    coinRain() {
      if (this.mode === 'off') return;
      const n = this.mode === 'max' ? 35 : 16;
      for (let i = 0; i < n; i += 1) {
        this.add({
          kind: 'coin', x: Math.random() * this.width, y: -20 - Math.random() * 100,
          vx: (Math.random() - 0.5) * 50, vy: 40 + Math.random() * 80,
          gravity: 100, life: 2.5 + Math.random(), maxLife: 3.5,
          size: 5 + Math.random() * 4, color: '#f5d67b', rotation: 0, vr: 4
        });
      }
    }

    trail(x, y, color) {
      if (this.mode === 'off') return;
      this.add({
        kind: 'spark', x, y, vx: (Math.random() - 0.5) * 25, vy: (Math.random() - 0.5) * 25,
        gravity: 0, life: 0.35, maxLife: 0.35, size: 1.5 + Math.random() * 2,
        color: color || this.accent(), rotation: 0, vr: 0
      });
    }

    frame(time) {
      const dt = Math.min(0.04, (time - this.lastTime) / 1000 || 0.016);
      this.lastTime = time;
      if (this.ctx) {
        this.ctx.clearRect(0, 0, this.width, this.height);
        if (this.mode !== 'off') {
          this.ambient.forEach(p => {
            p.x += p.vx * dt; p.y += p.vy * dt; p.phase += dt;
            if (p.y < -5) { p.y = this.height + 5; p.x = Math.random() * this.width; }
            if (p.x < -5) p.x = this.width + 5;
            if (p.x > this.width + 5) p.x = -5;
            this.ctx.globalAlpha = p.alpha * (0.7 + Math.sin(p.phase) * 0.3);
            this.ctx.fillStyle = this.accent();
            this.ctx.beginPath(); this.ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); this.ctx.fill();
          });
          this.particles = this.particles.filter(p => p.life > 0);
          this.particles.forEach(p => {
            p.life -= dt;
            p.vy += p.gravity * dt;
            p.x += p.vx * dt; p.y += p.vy * dt;
            p.rotation += p.vr * dt;
            const alpha = Math.max(0, Math.min(1, p.life / Math.min(0.5, p.maxLife)));
            this.ctx.globalAlpha = alpha;
            this.ctx.fillStyle = p.color;
            if (p.kind === 'coin') {
              this.ctx.save(); this.ctx.translate(p.x, p.y); this.ctx.rotate(p.rotation);
              this.ctx.beginPath(); this.ctx.arc(0, 0, p.size, 0, Math.PI * 2); this.ctx.fill();
              this.ctx.strokeStyle = '#fff0b0'; this.ctx.lineWidth = 1; this.ctx.stroke();
              this.ctx.fillStyle = '#9c6d17'; this.ctx.font = `${p.size}px sans-serif`; this.ctx.textAlign = 'center'; this.ctx.textBaseline = 'middle';
              this.ctx.fillText('•', 0, 0); this.ctx.restore();
            } else if (p.kind === 'confetti') {
              this.ctx.save(); this.ctx.translate(p.x, p.y); this.ctx.rotate(p.rotation);
              this.ctx.fillRect(-p.size, -p.size * 0.45, p.size * 2, p.size * 0.9); this.ctx.restore();
            } else {
              this.ctx.beginPath(); this.ctx.arc(p.x, p.y, p.size * alpha, 0, Math.PI * 2); this.ctx.fill();
            }
          });
        }
        this.ctx.globalAlpha = 1;
      }
      requestAnimationFrame(this.frame);
    }
  }

  global.FX = new ParticleEngine();
})(typeof window !== 'undefined' ? window : globalThis);
