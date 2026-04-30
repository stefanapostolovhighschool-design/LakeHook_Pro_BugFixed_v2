import { Boat } from './player.js';
import { Fish } from './fish.js';

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

const state = {
  MENU: 'menu',
  PLAY: 'play',
  PAUSE: 'pause',
  GAMEOVER: 'gameover',
};

const input = {
  keys: new Set(),
  mouse: { x: 0, y: 0, down: false, inside: false },
  reelHeld: false,
};

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const lerp = (a, b, t) => a + (b - a) * t;

class SoundManager {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.musicTimer = null;
    this.muted = false;
  }

  async init() {
    if (this.ctx) return;
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    this.ctx = new AudioContext();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.55;
    this.master.connect(this.ctx.destination);
    this.startAmbient();
  }

  setMuted(value) {
    this.muted = value;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.55;
  }

  async resume() {
    if (this.ctx?.state === 'suspended') await this.ctx.resume();
  }

  tone(freq, duration = 0.08, type = 'sine', gain = 0.08) {
    if (!this.ctx || this.muted) return;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    env.gain.value = gain;
    osc.connect(env);
    env.connect(this.master);
    const now = this.ctx.currentTime;
    env.gain.setValueAtTime(0.0001, now);
    env.gain.exponentialRampToValueAtTime(gain, now + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  startAmbient() {
    if (!this.ctx || this.musicTimer) return;
    const pattern = [196, 220, 247, 220, 294, 247];
    let i = 0;
    this.musicTimer = setInterval(() => {
      if (this.muted || !this.ctx) return;
      this.tone(pattern[i % pattern.length], 0.22, 'triangle', 0.03);
      i++;
    }, 520);
  }
}

class Game {
  constructor() {
    this.canvas = canvas;
    this.ctx = ctx;
    this.input = input;
    this.sound = new SoundManager();
    this.currentState = state.MENU;
    this.previousState = state.MENU;
    this.time = 0;
    this.lastTs = 0;
    this.worldWidth = 1280;
    this.worldHeight = 720;
    this.dpr = Math.max(1, window.devicePixelRatio || 1);
    this.skyHeight = 150;
    this.lakeBounds = { x: 50, y: 150, w: 1180, h: 520 };
    this.fishes = [];
    this.ripples = [];
    this.bubbles = [];
    this.floatTexts = [];
    this.dayTimer = 180;
    this.score = 0;
    this.level = 1;
    this.bestScore = Number(localStorage.getItem('lake-hook-best') || 0);
    this.message = '';
    this.messageTimer = 0;
    this.shopOpen = false;
    this.controlsOpen = false;
    this.waterPhase = 0;
    this.shopItems = [
      { name: 'Rod Power +', price: 45, desc: 'Faster catches', apply: () => { this.player.rodLevel += 1; this.player.lineStrength += 8; } },
      { name: 'Line Strength +', price: 35, desc: 'More tension room', apply: () => { this.player.lineStrength += 20; } },
      { name: 'Bait Pack', price: 25, desc: 'Cycle fresh bait', apply: () => { this.lure.baitType = (this.lure.baitType + 1) % 3; } },
    ];

    this.player = new Boat(this);
    this.lure = {
      active: false,
      returning: false,
      hookedFish: null,
      x: this.player.x,
      y: this.player.y,
      targetX: this.player.x,
      targetY: this.player.y,
      speed: 0,
      baitType: 0,
      tension: 0,
      splash: 0,
    };

    this.spawnFish();
    this.bindEvents();
    this.resize();
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
    setInterval(() => this.addAmbientRipple(), 1050);
  }

  spawnFish() {
    this.fishes = [];
    const species = ['Carp', 'Trout', 'Bass', 'Pike', 'Catfish'];
    for (let i = 0; i < 14; i++) {
      const x = this.lakeBounds.x + 120 + Math.random() * Math.max(280, this.lakeBounds.w - 240);
      const y = this.lakeBounds.y + 40 + Math.random() * Math.max(140, this.lakeBounds.h - 80);
      this.fishes.push(new Fish(this, x, y, species[i % species.length]));
    }
  }

  bindEvents() {
    window.addEventListener('load', () => this.resize(), { passive: true });
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('focus', () => { if (this.currentState === state.PAUSE) this.currentState = this.previousState; });
    window.addEventListener('blur', () => { if (this.currentState === state.PLAY) this.pauseGame(); });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.currentState === state.PLAY) this.pauseGame();
    });

    window.addEventListener('keydown', (e) => {
      input.keys.add(e.key.toLowerCase());
      if (e.key === 'Escape') {
        if (this.currentState === state.PLAY) this.pauseGame();
        else if (this.currentState === state.PAUSE) this.resumeGame();
      }
      if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        input.reelHeld = true;
        if (this.currentState === state.MENU || this.currentState === state.GAMEOVER) this.startGame();
        else if (this.currentState === state.PLAY) this.handleSpace();
      }
      if (e.key.toLowerCase() === 'm') this.sound.setMuted(!this.sound.muted);
      if (e.key.toLowerCase() === 'e' && this.currentState === state.PLAY) this.shopOpen = !this.shopOpen;
      if (e.key.toLowerCase() === 'h') this.controlsOpen = !this.controlsOpen;
      if (e.key.toLowerCase() === 'r' && this.currentState === state.GAMEOVER) this.startGame();
      if (e.key.toLowerCase() === 'c' && this.currentState === state.PLAY) this.castLure();
    });

    window.addEventListener('keyup', (e) => {
      input.keys.delete(e.key.toLowerCase());
      if (e.key === ' ' || e.code === 'Space') input.reelHeld = false;
    });

    canvas.addEventListener('mousemove', (e) => {
      const p = this.pointerToWorld(e);
      input.mouse.x = p.x;
      input.mouse.y = p.y;
      input.mouse.inside = true;
      this.player.aim.x = p.x;
      this.player.aim.y = p.y;
    });

    canvas.addEventListener('mousedown', (e) => {
      this.sound.init().then(() => this.sound.resume());

      if (e.button !== 0) {
        if (this.currentState === state.PLAY) {
          this.addRipple(this.player.x, this.player.y, 14);
          this.flashMessage('Sonar ping');
        }
        return;
      }

      input.mouse.down = true;
      if (this.currentState === state.MENU) return this.handleMenuClick(e);
      if (this.currentState === state.GAMEOVER) return this.handleGameOverClick(e);
      if (this.currentState === state.PAUSE) return this.handlePauseClick(e);
      if (this.currentState === state.PLAY) {
        if (this.shopOpen && this.handleShopClick(e)) return;
        input.reelHeld = true;
        this.handlePlayClick(e);
      }
    });

    canvas.addEventListener('mouseup', (e) => {
      if (e.button !== 0) return;
      input.mouse.down = false;
      input.reelHeld = false;
    });

    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (this.currentState !== state.PLAY) return;
      this.lure.baitType = (this.lure.baitType + (e.deltaY > 0 ? 1 : 2)) % 3;
      this.flashMessage(['Bread', 'Worm', 'Spinner'][this.lure.baitType] + ' selected');
      this.sound.tone(520 + this.lure.baitType * 120, 0.06, 'square', 0.04);
    }, { passive: false });

    canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (this.currentState === state.PLAY) {
        this.addRipple(this.player.x, this.player.y, 14);
        this.flashMessage('Sonar ping');
      }
    });

    canvas.addEventListener('touchstart', (e) => {
      e.preventDefault();
      const t = e.touches[0];
      const p = this.pointerToWorld(t);
      input.mouse.x = p.x;
      input.mouse.y = p.y;
      input.reelHeld = true;
      this.sound.init().then(() => this.sound.resume());
      if (this.currentState === state.MENU || this.currentState === state.GAMEOVER) this.startGame();
      else if (this.currentState === state.PLAY) this.castLure();
    }, { passive: false });

    canvas.addEventListener('touchmove', (e) => {
      e.preventDefault();
      const t = e.touches[0];
      const p = this.pointerToWorld(t);
      input.mouse.x = p.x;
      input.mouse.y = p.y;
      this.player.aim.x = p.x;
      this.player.aim.y = p.y;
    }, { passive: false });

    canvas.addEventListener('touchend', (e) => {
      e.preventDefault();
      input.reelHeld = false;
    }, { passive: false });
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    this.dpr = Math.max(1, window.devicePixelRatio || 1);
    this.canvas.width = Math.floor(rect.width * this.dpr);
    this.canvas.height = Math.floor(rect.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.worldWidth = rect.width;
    this.worldHeight = rect.height;
    this.skyHeight = Math.max(130, rect.height * 0.21);
    this.lakeBounds = { x: 36, y: this.skyHeight + 12, w: rect.width - 72, h: rect.height - this.skyHeight - 56 };
    if (this.player) {
      this.player.x = clamp(this.player.x, 48, this.worldWidth - 48);
      this.player.y = clamp(this.player.y, this.skyHeight + 18, this.worldHeight - 44);
    }
  }

  pointerToWorld(e) {
    const rect = this.canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) * (this.canvas.width / rect.width) / this.dpr;
    const y = (e.clientY - rect.top) * (this.canvas.height / rect.height) / this.dpr;
    return { x, y };
  }

  startGame() {
    this.currentState = state.PLAY;
    this.previousState = state.PLAY;
    this.score = 0;
    this.level = 1;
    this.dayTimer = 180;
    this.ripples = [];
    this.bubbles = [];
    this.floatTexts = [];
    this.player.reset();
    this.player.stats.catches = 0;
    this.player.stats.coins = 0;
    this.player.stats.biggestFish = 0;
    this.spawnFish();
    this.lure.active = false;
    this.lure.returning = false;
    this.lure.hookedFish = null;
    this.lure.x = this.player.x;
    this.lure.y = this.player.y;
    this.lure.tension = 0;
    this.shopOpen = false;
    this.flashMessage('Morning on the lake. Cast your line!');
    this.sound.init().then(() => this.sound.resume());
    this.sound.tone(392, 0.12, 'triangle', 0.05);
  }

  pauseGame() {
    if (this.currentState !== state.PLAY) return;
    this.previousState = state.PLAY;
    this.currentState = state.PAUSE;
    this.flashMessage('Paused');
  }

  resumeGame() {
    if (this.currentState !== state.PAUSE) return;
    this.currentState = this.previousState || state.PLAY;
    this.flashMessage('Back on the water');
  }

  endGame() {
    this.currentState = state.GAMEOVER;
    localStorage.setItem('lake-hook-best', String(Math.max(this.bestScore, this.score)));
    this.bestScore = Math.max(this.bestScore, this.score);
    this.sound.tone(160, 0.18, 'sawtooth', 0.06);
  }

  flashMessage(text, duration = 1.8) {
    this.message = text;
    this.messageTimer = duration;
  }

  addRipple(x, y, size = 10) {
    this.ripples.push({ x, y, size, life: 1, max: size });
  }

  addBubble(x, y) {
    this.bubbles.push({ x, y, r: 2 + Math.random() * 2, vy: 10 + Math.random() * 26, life: 0.8 + Math.random() * 0.6 });
  }

  addFloatText(text, x, y, color = '#ffffff') {
    this.floatTexts.push({ text, x, y, color, life: 1.2 });
  }

  addAmbientRipple() {
    if (this.currentState !== state.PLAY) return;
    const x = 60 + Math.random() * (this.worldWidth - 120);
    const y = this.skyHeight + 30 + Math.random() * (this.worldHeight - this.skyHeight - 90);
    this.addRipple(x, y, 6 + Math.random() * 8);
    if (Math.random() > 0.55) this.addBubble(x + Math.random() * 20 - 10, y + 20);
  }

  castLure() {
    if (this.lure.active || this.lure.returning) return;
    if (this.player.castCooldown > 0) return;

    const tip = this.player.rodTip();
    const target = {
      x: clamp(input.mouse.x || tip.x, this.lakeBounds.x + 30, this.lakeBounds.x + this.lakeBounds.w - 30),
      y: clamp(input.mouse.y || this.lakeBounds.y + 80, this.lakeBounds.y + 30, this.lakeBounds.y + this.lakeBounds.h - 25),
    };

    this.lure.active = true;
    this.lure.returning = false;
    this.lure.hookedFish = null;
    this.lure.x = tip.x;
    this.lure.y = tip.y;
    this.lure.targetX = target.x;
    this.lure.targetY = target.y;
    this.lure.tension = 0;
    this.lure.speed = 680 * (0.72 + this.player.rodLevel * 0.16);
    this.player.castCooldown = 0.42;
    this.addRipple(target.x, target.y, 16);
    this.addFloatText('Cast!', target.x, target.y - 8, '#c7f0ff');
    this.sound.tone(620, 0.06, 'square', 0.05);
  }

  handleSpace() {
    if (!this.lure.active) this.castLure();
    else if (this.lure.hookedFish) input.reelHeld = true;
    else {
      this.lure.returning = true;
      this.sound.tone(300, 0.05, 'triangle', 0.04);
    }
  }

  hookFish(fish) {
    if (!this.lure.active || this.lure.returning) return false;
    if (this.lure.hookedFish && this.lure.hookedFish !== fish) return false;

    this.lure.hookedFish = fish;
    this.lure.tension = 10;
    this.flashMessage(`${fish.species} hooked! Reel carefully.`);
    this.addFloatText('Hooked!', fish.x, fish.y - 12, '#fde68a');
    this.sound.tone(760, 0.08, 'sawtooth', 0.05);
    return true;
  }

  collectFish(fish) {
    if (fish.collected) return;
    fish.collected = true;

    this.score += fish.value;
    this.player.stats.catches += 1;
    this.player.stats.coins += fish.value;
    this.player.stats.biggestFish = Math.max(this.player.stats.biggestFish, Math.round(fish.radius * 10));
    this.level = 1 + Math.floor(this.player.stats.catches / 3);
    this.spawnOneFishAt(fish.x, fish.y);
    this.fishes = this.fishes.filter(f => f !== fish);
    this.lure.active = false;
    this.lure.returning = false;
    this.lure.hookedFish = null;
    this.lure.tension = 0;
    this.flashMessage(`Caught ${fish.species} +${fish.value}`);
    this.addFloatText(`+${fish.value}`, this.player.x, this.player.y - 40, '#86efac');
    this.sound.tone(920, 0.1, 'triangle', 0.06);
    this.sound.tone(1240, 0.04, 'sine', 0.03);
  }

  spawnOneFishAt(x, y) {
    const species = ['Carp', 'Trout', 'Bass', 'Pike', 'Catfish'];
    const fish = new Fish(
      this,
      clamp(x + (Math.random() * 120 - 60), this.lakeBounds.x + 30, this.lakeBounds.x + this.lakeBounds.w - 30),
      clamp(y + (Math.random() * 80 - 40), this.lakeBounds.y + 30, this.lakeBounds.y + this.lakeBounds.h - 30),
      species[Math.floor(Math.random() * species.length)]
    );
    this.fishes.push(fish);
    if (this.fishes.length > 12) this.fishes.shift();
  }

  breakLine() {
    this.flashMessage('Line snapped! Ease the tension.');
    this.addFloatText('Line broke', this.player.x, this.player.y - 32, '#fca5a5');
    this.lure.active = false;
    this.lure.returning = false;
    this.lure.hookedFish = null;
    this.lure.tension = 0;
    this.player.castCooldown = 1.0;
    this.sound.tone(120, 0.16, 'square', 0.05);
  }

  handleMenuClick(e) {
    const p = this.pointerToWorld(e);
    const buttons = this.menuButtons();
    if (this.buttonHit(buttons.play, p)) return this.startGame();
    if (this.buttonHit(buttons.mute, p)) return this.sound.setMuted(!this.sound.muted);
  }

  handlePauseClick(e) {
    const p = this.pointerToWorld(e);
    const buttons = this.pauseButtons();
    if (this.buttonHit(buttons.resume, p)) return this.resumeGame();
    if (this.buttonHit(buttons.restart, p)) return this.startGame();
    if (this.buttonHit(buttons.mute, p)) return this.sound.setMuted(!this.sound.muted);
  }

  handleGameOverClick(e) {
    const p = this.pointerToWorld(e);
    const buttons = this.gameOverButtons();
    if (this.buttonHit(buttons.restart, p)) return this.startGame();
    if (this.buttonHit(buttons.menu, p)) {
      this.currentState = state.MENU;
      this.flashMessage('');
    }
  }

  handlePlayClick(e) {
    const p = this.pointerToWorld(e);
    if (this.shopOpen && this.handleShopClick(e)) return;
    this.player.aim.x = p.x;
    this.player.aim.y = p.y;
    if (!this.lure.active) this.castLure();
    else if (this.lure.hookedFish) input.reelHeld = true;
    else this.lure.returning = true;
  }

  handleShopClick(e) {
    const p = this.pointerToWorld(e);
    const buttons = this.shopButtons();
    const keys = Object.keys(buttons);
    for (let i = 0; i < keys.length; i++) {
      const btn = buttons[keys[i]];
      if (this.buttonHit(btn, p)) {
        const item = this.shopItems[i];
        if (this.player.stats.coins >= item.price) {
          this.player.stats.coins -= item.price;
          item.apply();
          this.flashMessage(`${item.name} bought`);
          this.addFloatText(item.name, btn.x + 84, btn.y + 12, '#7dd3fc');
          this.sound.tone(500 + i * 100, 0.08, 'triangle', 0.05);
        } else {
          this.flashMessage('Not enough coins');
          this.sound.tone(180, 0.08, 'square', 0.04);
        }
        return true;
      }
    }
    return false;
  }

  buttonHit(btn, point) {
    return point.x >= btn.x && point.x <= btn.x + btn.w && point.y >= btn.y && point.y <= btn.y + btn.h;
  }

  menuButtons() {
    const cx = this.worldWidth * 0.5;
    return {
      play: { x: cx - 130, y: this.worldHeight * 0.56, w: 260, h: 54 },
      mute: { x: cx - 130, y: this.worldHeight * 0.64, w: 260, h: 44 },
    };
  }

  pauseButtons() {
    const cx = this.worldWidth * 0.5;
    return {
      resume: { x: cx - 130, y: this.worldHeight * 0.52, w: 260, h: 54 },
      restart: { x: cx - 130, y: this.worldHeight * 0.60, w: 260, h: 54 },
      mute: { x: cx - 130, y: this.worldHeight * 0.68, w: 260, h: 44 },
    };
  }

  gameOverButtons() {
    const cx = this.worldWidth * 0.5;
    return {
      restart: { x: cx - 130, y: this.worldHeight * 0.58, w: 260, h: 54 },
      menu: { x: cx - 130, y: this.worldHeight * 0.66, w: 260, h: 44 },
    };
  }

  shopButtons() {
    const x = this.worldWidth - 292;
    const y = 178;
    return {
      a: { x, y, w: 244, h: 56 },
      b: { x, y: y + 66, w: 244, h: 56 },
      c: { x, y: y + 132, w: 244, h: 56 },
    };
  }

  update(dt) {
    this.time += dt;
    this.waterPhase += dt * 0.7;
    this.messageTimer = Math.max(0, this.messageTimer - dt);
    if (this.messageTimer <= 0) this.message = '';

    this.floatTexts.forEach(t => {
      t.life -= dt;
      t.y -= 24 * dt;
    });
    this.floatTexts = this.floatTexts.filter(t => t.life > 0);

    this.bubbles.forEach(b => {
      b.life -= dt;
      b.y -= b.vy * dt;
      b.x += Math.sin(this.time * 4 + b.r) * 8 * dt;
    });
    this.bubbles = this.bubbles.filter(b => b.life > 0);

    for (const ripple of this.ripples) ripple.life -= dt * 0.5;
    this.ripples = this.ripples.filter(r => r.life > 0);

    if (this.currentState === state.PLAY) {
      this.dayTimer -= dt;
      if (this.dayTimer <= 0) {
        this.endGame();
        return;
      }

      this.player.update(dt, input);
      this.updateLure(dt);
      for (const fish of this.fishes) fish.update(dt);

      if (this.score >= 100 + this.level * 40) {
        this.level += 1;
        this.player.lineStrength += 2;
        this.flashMessage(`Level ${this.level}`);
        this.addFloatText(`Level ${this.level}`, this.player.x, this.player.y - 20, '#bfdbfe');
        this.sound.tone(860, 0.1, 'triangle', 0.05);
      }
    }
  }

  updateLure(dt) {
    const lure = this.lure;
    if (lure.returning) {
      const tip = this.player.rodTip();
      const dx = tip.x - lure.x;
      const dy = tip.y - lure.y;
      const dist = Math.hypot(dx, dy) || 1;
      lure.x += (dx / dist) * lure.speed * 1.35 * dt;
      lure.y += (dy / dist) * lure.speed * 1.35 * dt;
      lure.splash = Math.max(0, lure.splash - dt * 2);
      if (dist < 20) {
        lure.active = false;
        lure.returning = false;
        lure.hookedFish = null;
        lure.tension = 0;
      }
      return;
    }

    if (!lure.active) return;

    if (!lure.hookedFish) {
      const dx = lure.targetX - lure.x;
      const dy = lure.targetY - lure.y;
      const dist = Math.hypot(dx, dy) || 1;
      const speed = lure.speed * dt;
      if (dist < speed) {
        lure.x = lure.targetX;
        lure.y = lure.targetY;
      } else {
        lure.x += (dx / dist) * speed;
        lure.y += (dy / dist) * speed;
      }

      if (Math.abs(lure.y - lure.targetY) < 2 && lure.y >= this.skyHeight + 18) {
        lure.splash = Math.max(lure.splash, 1);
        if (Math.random() > 0.7) this.addBubble(lure.x, lure.y + 8);
      }
    } else {
      const fish = lure.hookedFish;
      lure.x = lerp(lure.x, fish.x, 0.32);
      lure.y = lerp(lure.y, fish.y, 0.32);
    }
  }

  drawBackground() {
    const w = this.worldWidth;
    const h = this.worldHeight;

    const sky = ctx.createLinearGradient(0, 0, 0, this.skyHeight);
    const t = (Math.sin(this.time * 0.05) + 1) * 0.5;
    sky.addColorStop(0, `rgb(${Math.round(27 + t * 16)}, ${Math.round(68 + t * 16)}, ${Math.round(123 + t * 18)})`);
    sky.addColorStop(1, `rgb(${Math.round(106 + t * 12)}, ${Math.round(176 + t * 10)}, ${Math.round(224 + t * 6)})`);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, this.skyHeight);

    ctx.fillStyle = 'rgba(255, 237, 166, 0.92)';
    ctx.beginPath();
    ctx.arc(w * 0.82, this.skyHeight * 0.32, 34, 0, Math.PI * 2);
    ctx.fill();

    const mountainColor = ['#26445d', '#31546e', '#40657e'];
    mountainColor.forEach((color, i) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(-40, this.skyHeight);
      for (let x = -40; x < w + 60; x += 90) {
        const peakY = this.skyHeight - 28 - i * 18 - ((x / 90) % 2 === 0 ? 16 : 0);
        ctx.lineTo(x + 45, peakY);
        ctx.lineTo(x + 90, this.skyHeight);
      }
      ctx.closePath();
      ctx.fill();
    });

    const water = ctx.createLinearGradient(0, this.skyHeight, 0, h);
    water.addColorStop(0, '#33a2d8');
    water.addColorStop(0.35, '#1877b0');
    water.addColorStop(1, '#09365d');
    ctx.fillStyle = water;
    ctx.fillRect(0, this.skyHeight, w, h - this.skyHeight);

    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    for (let i = 0; i < 28; i++) {
      const y = this.skyHeight + 18 + i * 22;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 26) {
        const yy = y + Math.sin((x * 0.013) + this.time * 1.2 + i * 0.5) * 3;
        if (x === 0) ctx.moveTo(x, yy);
        else ctx.lineTo(x, yy);
      }
      ctx.strokeStyle = `rgba(255,255,255,${0.04 + (i % 4) * 0.01})`;
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    ctx.fillStyle = '#4e3926';
    ctx.fillRect(24, h - 102, 212, 38);
    ctx.fillStyle = '#6e5135';
    ctx.fillRect(40, h - 122, 24, 58);
    ctx.fillRect(192, h - 122, 24, 58);

    ctx.fillStyle = '#2f7a47';
    for (let i = 0; i < 12; i++) {
      const x = 58 + i * 13;
      ctx.beginPath();
      ctx.moveTo(x, h - 102);
      ctx.lineTo(x - 7, h - 145 - (i % 3) * 11);
      ctx.lineTo(x + 6, h - 102);
      ctx.fill();
    }
  }

  drawLure() {
    const lure = this.lure;
    if (!lure.active && !lure.returning) return;
    ctx.save();
    ctx.translate(lure.x, lure.y);
    const bob = Math.sin(this.time * 10) * 2;

    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.moveTo(-5, -10 + bob);
    ctx.lineTo(5, -10 + bob);
    ctx.lineTo(8, 7 + bob);
    ctx.lineTo(-8, 7 + bob);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#fff';
    ctx.fillRect(-5, -2 + bob, 10, 4);

    ctx.fillStyle = '#f6d76b';
    ctx.beginPath();
    ctx.arc(0, 9 + bob, 3.4, 0, Math.PI * 2);
    ctx.fill();

    if (lure.splash > 0) {
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 12 + (1 - lure.splash) * 16, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawRipplesAndBubbles() {
    for (const ripple of this.ripples) {
      ctx.save();
      ctx.strokeStyle = `rgba(255,255,255,${0.35 * ripple.life})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ripple.x, ripple.y, ripple.max + (1 - ripple.life) * 20, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    for (const bubble of this.bubbles) {
      ctx.save();
      ctx.strokeStyle = `rgba(230,245,255,${0.55 * bubble.life})`;
      ctx.beginPath();
      ctx.arc(bubble.x, bubble.y, bubble.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  drawPanel(x, y, w, h, title) {
    ctx.save();
    ctx.fillStyle = 'rgba(4, 12, 22, 0.52)';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(136, 220, 255, 0.35)';
    ctx.strokeRect(x, y, w, h);
    if (title) {
      ctx.fillStyle = '#dff8ff';
      ctx.font = 'bold 16px Arial';
      ctx.fillText(title, x + 14, y + 24);
    }
    ctx.restore();
  }

  drawHUD() {
    this.drawPanel(16, 16, 312, 150, 'Captain HUD');
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px Arial';
    ctx.fillText('Lake Hook', 30, 52);
    ctx.font = '14px Arial';
    ctx.fillText(`Score: ${this.score}`, 30, 78);
    ctx.fillText(`Coins: ${this.player.stats.coins}`, 150, 78);
    ctx.fillText(`Catches: ${this.player.stats.catches}`, 30, 100);
    ctx.fillText(`Level: ${this.level}`, 150, 100);
    ctx.fillText(`Best: ${this.bestScore}`, 30, 122);

    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(30, 132, 270, 12);
    ctx.fillStyle = '#86efac';
    ctx.fillRect(30, 132, 270 * (this.dayTimer / 180), 12);
    ctx.fillStyle = '#dff8ff';
    ctx.font = '12px Arial';
    ctx.fillText(`Day timer: ${Math.ceil(this.dayTimer)}s`, 30, 160);

    this.drawPanel(this.worldWidth - 300, 16, 284, 104, 'Line Control');
    ctx.fillStyle = '#fff';
    ctx.font = '13px Arial';
    ctx.fillText(`Rod level: ${this.player.rodLevel}`, this.worldWidth - 282, 50);
    ctx.fillText(`Line strength: ${this.player.lineStrength}`, this.worldWidth - 172, 50);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(this.worldWidth - 282, 62, 248, 18);
    ctx.fillStyle = this.lure.tension > 70 ? '#fb7185' : '#fbbf24';
    ctx.fillRect(this.worldWidth - 282, 62, 248 * (this.lure.tension / 100), 18);
    ctx.fillStyle = '#dff8ff';
    ctx.fillText(`Bait: ${['Bread', 'Worm', 'Spinner'][this.lure.baitType]}`, this.worldWidth - 282, 100);

    if (this.message) {
      ctx.fillStyle = 'rgba(0,0,0,0.38)';
      ctx.fillRect(this.worldWidth * 0.5 - 180, this.skyHeight + 18, 360, 36);
      ctx.strokeStyle = 'rgba(200,240,255,0.25)';
      ctx.strokeRect(this.worldWidth * 0.5 - 180, this.skyHeight + 18, 360, 36);
      ctx.fillStyle = '#fff';
      ctx.font = '16px Arial';
      ctx.textAlign = 'center';
      ctx.fillText(this.message, this.worldWidth * 0.5, this.skyHeight + 42);
      ctx.textAlign = 'left';
    }

    for (const t of this.floatTexts) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, t.life);
      ctx.fillStyle = t.color;
      ctx.font = 'bold 15px Arial';
      ctx.textAlign = 'center';
      ctx.fillText(t.text, t.x, t.y);
      ctx.restore();
    }

    if (this.shopOpen && this.currentState === state.PLAY) this.drawShop();
    this.drawControlsOverlay();
  }

  drawShop() {
    const buttons = this.shopButtons();
    ctx.save();
    ctx.fillStyle = 'rgba(5, 12, 24, 0.84)';
    ctx.fillRect(this.worldWidth - 310, 146, 272, 262);
    ctx.strokeStyle = 'rgba(108, 206, 255, 0.38)';
    ctx.strokeRect(this.worldWidth - 310, 146, 272, 262);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 20px Arial';
    ctx.fillText('Harbor Shop', this.worldWidth - 286, 174);
    ctx.font = '13px Arial';
    ctx.fillStyle = '#d7ecff';
    ctx.fillText('Spend coins on upgrades', this.worldWidth - 286, 196);

    const items = this.shopItems;
    const rects = [buttons.a, buttons.b, buttons.c];
    rects.forEach((btn, i) => {
      ctx.fillStyle = 'rgba(17, 34, 55, 0.9)';
      ctx.fillRect(btn.x, btn.y, btn.w, btn.h);
      ctx.strokeStyle = '#6ee7ff';
      ctx.strokeRect(btn.x, btn.y, btn.w, btn.h);
      ctx.fillStyle = '#fff';
      ctx.fillText(items[i].name, btn.x + 14, btn.y + 21);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillText(items[i].desc, btn.x + 14, btn.y + 39);
      ctx.fillStyle = '#fde68a';
      ctx.fillText(`${items[i].price} coins`, btn.x + 162, btn.y + 39);
    });
    ctx.fillStyle = '#dbeafe';
    ctx.fillText('Press E to close', this.worldWidth - 286, 394);
    ctx.restore();
  }

  drawControlsOverlay() {
    if (!this.controlsOpen) return;
    const w = Math.min(520, this.worldWidth - 48);
    const h = 250;
    const x = this.worldWidth * 0.5 - w * 0.5;
    const y = this.skyHeight + 40;
    ctx.save();
    ctx.fillStyle = 'rgba(3, 9, 18, 0.88)';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(147, 231, 255, 0.55)';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 22px Arial';
    ctx.fillText('Controls', x + 22, y + 36);
    ctx.font = '15px Arial';
    ctx.fillStyle = '#dff8ff';
    const rows = [
      'WASD / Arrow Keys - move boat',
      'Mouse - aim rod',
      'Click / Space / C - cast lure',
      'Hold Click / Hold Space - hook and reel fish',
      'Release reel - lower tension when line is close to snapping',
      'Mouse Wheel - change bait',
      'E - shop, M - mute, ESC - pause, H - controls'
    ];
    rows.forEach((text, i) => ctx.fillText(text, x + 24, y + 72 + i * 24));
    ctx.restore();
  }

  drawMenu() {
    const buttons = this.menuButtons();
    ctx.save();
    ctx.fillStyle = 'rgba(6, 11, 18, 0.72)';
    ctx.fillRect(0, 0, this.worldWidth, this.worldHeight);

    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.font = 'bold 62px Arial';
    ctx.fillText('Lake Hook', this.worldWidth * 0.5, this.worldHeight * 0.23);
    ctx.font = '22px Arial';
    ctx.fillStyle = '#dff8ff';
    ctx.fillText('Professional FSM fishing demo', this.worldWidth * 0.5, this.worldHeight * 0.29);
    ctx.font = '16px Arial';
    ctx.fillText('Move with WASD or arrows. Aim with mouse. Click or Space to cast.', this.worldWidth * 0.5, this.worldHeight * 0.37);
    ctx.fillText('When BITE appears, hold click or Space to hook and reel. Release if tension gets high.', this.worldWidth * 0.5, this.worldHeight * 0.41);

    this.drawButton(buttons.play, 'Start Fishing');
    this.drawButton(buttons.mute, this.sound.muted ? 'Unmute' : 'Mute');

    ctx.font = '14px Arial';
    ctx.fillStyle = '#e5f5ff';
    ctx.fillText(`Best catch score: ${this.bestScore}`, this.worldWidth * 0.5, this.worldHeight * 0.74);
    ctx.textAlign = 'left';
    ctx.restore();
  }

  drawPause() {
    const buttons = this.pauseButtons();
    ctx.save();
    ctx.fillStyle = 'rgba(6, 11, 18, 0.62)';
    ctx.fillRect(0, 0, this.worldWidth, this.worldHeight);
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.font = 'bold 54px Arial';
    ctx.fillText('Paused', this.worldWidth * 0.5, this.worldHeight * 0.28);
    ctx.font = '18px Arial';
    ctx.fillText('Press ESC or use Resume to continue fishing.', this.worldWidth * 0.5, this.worldHeight * 0.35);

    this.drawButton(buttons.resume, 'Resume');
    this.drawButton(buttons.restart, 'Restart');
    this.drawButton(buttons.mute, this.sound.muted ? 'Unmute' : 'Mute');

    ctx.textAlign = 'left';
    ctx.restore();
  }

  drawGameOver() {
    const buttons = this.gameOverButtons();
    ctx.save();
    ctx.fillStyle = 'rgba(4, 7, 12, 0.78)';
    ctx.fillRect(0, 0, this.worldWidth, this.worldHeight);
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.font = 'bold 56px Arial';
    ctx.fillText('Day Over', this.worldWidth * 0.5, this.worldHeight * 0.28);
    ctx.font = '20px Arial';
    ctx.fillText(`Final score: ${this.score}`, this.worldWidth * 0.5, this.worldHeight * 0.36);
    ctx.fillText(`Best score: ${this.bestScore}`, this.worldWidth * 0.5, this.worldHeight * 0.40);
    ctx.fillText(`Catches: ${this.player.stats.catches}   Biggest fish: ${this.player.stats.biggestFish}`, this.worldWidth * 0.5, this.worldHeight * 0.44);

    this.drawButton(buttons.restart, 'Play Again');
    this.drawButton(buttons.menu, 'Main Menu');

    ctx.textAlign = 'left';
    ctx.restore();
  }

  drawButton(btn, label) {
    ctx.save();
    const grad = ctx.createLinearGradient(btn.x, btn.y, btn.x, btn.y + btn.h);
    grad.addColorStop(0, 'rgba(28, 63, 92, 0.95)');
    grad.addColorStop(1, 'rgba(14, 32, 52, 0.95)');
    ctx.fillStyle = grad;
    ctx.fillRect(btn.x, btn.y, btn.w, btn.h);
    ctx.strokeStyle = '#9ae6ff';
    ctx.lineWidth = 2;
    ctx.strokeRect(btn.x, btn.y, btn.w, btn.h);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 18px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, btn.x + btn.w * 0.5, btn.y + btn.h * 0.5 + 1);
    ctx.restore();
  }

  draw() {
    ctx.clearRect(0, 0, this.worldWidth, this.worldHeight);
    this.drawBackground();
    this.drawRipplesAndBubbles();
    for (const fish of this.fishes) fish.draw(ctx);
    this.drawLure();
    this.player.draw(ctx);
    this.drawHUD();

    if (this.currentState === state.MENU) this.drawMenu();
    if (this.currentState === state.PAUSE) this.drawPause();
    if (this.currentState === state.GAMEOVER) this.drawGameOver();

    if (this.currentState === state.PLAY) {
      ctx.save();
      ctx.fillStyle = 'rgba(255,255,255,0.82)';
      ctx.font = '12px Arial';
      ctx.fillText('Tip: wait for BITE, then hold reel. Release if tension goes red. Press H for controls.', 18, this.worldHeight - 18);
      ctx.restore();
    }
  }

  loop(ts) {
    const now = ts / 1000;
    const dt = Math.min(0.033, now - this.lastTs || 0.016);
    this.lastTs = now;
    this.update(dt);
    this.draw();
    requestAnimationFrame(this.loop);
  }
}

new Game();
