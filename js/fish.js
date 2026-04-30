import { FSM } from './fsm.js';

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const rand = (a, b) => a + Math.random() * (b - a);

const SPECIES = {
  Carp: { speed: [28, 52], radius: [15, 23], value: 1.0, sight: 150, preferredBait: 0, body: '#c9a46b', accent: '#6e4d2e' },
  Trout: { speed: [40, 72], radius: [13, 20], value: 1.15, sight: 170, preferredBait: 1, body: '#90d6cf', accent: '#2f5d73' },
  Bass: { speed: [36, 64], radius: [14, 21], value: 1.2, sight: 165, preferredBait: 2, body: '#8bcf65', accent: '#2f4a2f' },
  Pike: { speed: [52, 84], radius: [16, 24], value: 1.4, sight: 185, preferredBait: 2, body: '#d9d57b', accent: '#535e25' },
  Catfish: { speed: [24, 46], radius: [18, 26], value: 1.5, sight: 145, preferredBait: 1, body: '#7e92a8', accent: '#223548' },
};

export class Fish {
  constructor(game, x, y, species = 'Carp') {
    this.game = game;
    this.x = x;
    this.y = y;
    this.spawnX = x;
    this.spawnY = y;
    this.species = species;
    this.profile = SPECIES[species] || SPECIES.Carp;
    this.vx = rand(-30, 30);
    this.vy = rand(-20, 20);
    this.angle = 0;
    this.radius = rand(...this.profile.radius);
    this.speed = rand(...this.profile.speed);
    this.sight = this.profile.sight + rand(-12, 14);
    this.biteRadius = 24;
    this.stamina = 55 + this.radius * 2.1 + Math.random() * 32;
    this.maxStamina = this.stamina;
    this.value = Math.round((8 + this.radius * 2 + Math.random() * 10) * this.profile.value);
    this.color = { body: this.profile.body, stripe: this.profile.accent };
    this.target = { x, y };
    this.escapeTimer = 0;
    this.biteTimer = 0;
    this.catchTimer = 0;
    this.noticeBoost = 1;
    this.collected = false;

    this.fsm = new FSM(this);
    this.fsm.addState('WANDER', {
      enter: (fish) => fish.pickWanderTarget(),
      update: (fish, fsm, dt) => fish.updateWander(fsm, dt),
    }).addState('NOTICE_BAIT', {
      update: (fish, fsm, dt) => fish.updateNoticeBait(fsm, dt),
    }).addState('APPROACH_BAIT', {
      update: (fish, fsm, dt) => fish.updateApproach(fsm, dt),
    }).addState('BITE', {
      enter: (fish) => {
        fish.biteTimer = 1.15 + Math.random() * 0.75;
        fish.game.flashMessage('Bite! Hold click or Space to hook it.', 1.1);
        fish.game.addRipple(fish.x, fish.y, 18);
        fish.game.addFloatText('BITE!', fish.x, fish.y - 18, '#fde68a');
      },
      update: (fish, fsm, dt) => fish.updateBite(fsm, dt),
    }).addState('HOOKED', {
      update: (fish, fsm, dt) => fish.updateHooked(fsm, dt),
    }).addState('ESCAPE', {
      enter: (fish) => {
        fish.escapeTimer = 1.15 + Math.random() * 0.95;
      },
      update: (fish, fsm, dt) => fish.updateEscape(fsm, dt),
    }).addState('CAUGHT', {
      enter: (fish) => {
        fish.catchTimer = 1.0;
      },
      update: (fish, fsm, dt) => fish.updateCaught(fsm, dt),
    });

    this.fsm.changeState('WANDER');
  }

  pickWanderTarget() {
    const lake = this.game.lakeBounds;
    this.target.x = rand(lake.x + 20, lake.x + lake.w - 20);
    this.target.y = rand(lake.y + 20, lake.y + lake.h - 20);
    this.speed = rand(...this.profile.speed);
  }

  distanceTo(point) {
    return Math.hypot(point.x - this.x, point.y - this.y);
  }

  update(dt) {
    this.fsm.update(dt);
  }

  baitInterest() {
    const bait = this.game.lure.baitType;
    return bait === this.profile.preferredBait ? 1.4 : 0.92;
  }

  updateWander(fsm, dt) {
    const lure = this.game.lure;
    const d = lure.active ? this.distanceTo(lure) : Infinity;
    const detectRange = this.sight * this.baitInterest();

    if (lure.active && d < detectRange && !lure.returning) {
      this.noticeBoost = this.baitInterest();
      fsm.changeState('NOTICE_BAIT');
      return;
    }

    this.moveTowards(this.target, this.speed, dt);

    if (this.distanceTo(this.target) < 18) {
      this.pickWanderTarget();
    }

    this.wobble(dt);
  }

  updateNoticeBait(fsm, dt) {
    const lure = this.game.lure;
    if (!lure.active || lure.returning) {
      fsm.changeState('WANDER');
      return;
    }

    if (lure.hookedFish && lure.hookedFish !== this) {
      fsm.changeState('ESCAPE');
      return;
    }

    const d = this.distanceTo(lure);
    this.moveTowards(lure, this.speed * 0.55 * this.noticeBoost, dt);

    if (d < 92) {
      fsm.changeState('APPROACH_BAIT');
      return;
    }

    if (d > this.sight * 1.55) {
      fsm.changeState('WANDER');
    }
  }

  updateApproach(fsm, dt) {
    const lure = this.game.lure;
    if (!lure.active || lure.returning) {
      fsm.changeState('WANDER');
      return;
    }

    if (lure.hookedFish && lure.hookedFish !== this) {
      fsm.changeState('ESCAPE');
      return;
    }

    const d = this.distanceTo(lure);
    this.moveTowards(lure, this.speed * 1.2 * this.noticeBoost, dt);

    if (d < this.biteRadius + 8) {
      fsm.changeState('BITE');
      return;
    }

    if (d > this.sight * 2.1) {
      fsm.changeState('ESCAPE');
    }
  }

  updateBite(fsm, dt) {
    const lure = this.game.lure;
    if (!lure.active || lure.returning) {
      fsm.changeState('WANDER');
      return;
    }

    if (lure.hookedFish && lure.hookedFish !== this) {
      fsm.changeState('ESCAPE');
      return;
    }

    const d = this.distanceTo(lure);
    this.circleAround(lure, dt);

    this.biteTimer -= dt;
    if (this.game.input.reelHeld && d < 40) {
      if (this.game.hookFish(this)) {
        fsm.changeState('HOOKED');
      } else {
        fsm.changeState('ESCAPE');
      }
      return;
    }

    if (this.biteTimer <= 0) {
      fsm.changeState('ESCAPE');
    }
  }

  updateHooked(fsm, dt) {
    const lure = this.game.lure;
    if (!lure.active || !lure.hookedFish || lure.hookedFish !== this) {
      fsm.changeState('WANDER');
      return;
    }

    const pull = this.game.input.reelHeld ? 1 : 0;
    const fightPower = 0.72 + (this.radius / 34);
    this.stamina -= dt * (pull ? 26 : 4) * this.game.player.rodLevel;

    const tensionChange = pull
      ? (fightPower * 12 + 18)
      : -(22 - fightPower * 4);
    this.game.lure.tension = clamp(this.game.lure.tension + dt * tensionChange, 0, 100);

    if (this.game.lure.tension >= 100) {
      this.game.breakLine();
      fsm.changeState('ESCAPE');
      return;
    }

    this.moveTowards(lure, this.speed * 0.5, dt);
    this.x += Math.sin(this.game.time * 10 + this.radius) * 10 * dt;
    this.y += Math.cos(this.game.time * 9 + this.radius) * 6 * dt;

    if (this.stamina <= 0 || this.distanceTo(this.game.player.rodTip()) < 34) {
      fsm.changeState('CAUGHT');
    }
  }

  updateEscape(fsm, dt) {
    const lure = this.game.lure;
    if (lure.active && !lure.returning) {
      const away = {
        x: this.x + (this.x - lure.x) * 2,
        y: this.y + (this.y - lure.y) * 2,
      };
      this.moveTowards(away, this.speed * 1.85, dt);
    } else {
      this.moveTowards(this.target, this.speed * 1.35, dt);
    }

    this.escapeTimer -= dt;
    this.wobble(dt);

    if (this.escapeTimer <= 0) {
      fsm.changeState('WANDER');
    }
  }

  updateCaught(fsm, dt) {
    this.catchTimer -= dt;
    this.y -= 10 * dt;
    this.angle += dt * 4;
    if (this.catchTimer <= 0) {
      this.game.collectFish(this);
      this.stamina = this.maxStamina;
      fsm.changeState('WANDER');
    }
  }

  moveTowards(point, speed, dt) {
    const dx = point.x - this.x;
    const dy = point.y - this.y;
    const dist = Math.hypot(dx, dy) || 1;
    const nx = dx / dist;
    const ny = dy / dist;

    this.vx += nx * speed * dt * 3;
    this.vy += ny * speed * dt * 3;

    const maxV = this.fsm.is('HOOKED') ? 145 : 125;
    this.vx = clamp(this.vx * 0.98, -maxV, maxV);
    this.vy = clamp(this.vy * 0.98, -maxV, maxV);

    this.x += this.vx * dt;
    this.y += this.vy * dt;

    const b = this.game.lakeBounds;
    if (this.x < b.x + 14 || this.x > b.x + b.w - 14) this.vx *= -0.9;
    if (this.y < b.y + 14 || this.y > b.y + b.h - 14) this.vy *= -0.9;

    this.x = clamp(this.x, b.x + 14, b.x + b.w - 14);
    this.y = clamp(this.y, b.y + 14, b.y + b.h - 14);
    this.angle = Math.atan2(this.vy, this.vx);
  }

  circleAround(point, dt) {
    const dx = this.x - point.x;
    const dy = this.y - point.y;
    const angle = Math.atan2(dy, dx) + 1.5 * dt;
    const radius = Math.max(14, Math.hypot(dx, dy));
    this.x = point.x + Math.cos(angle) * radius;
    this.y = point.y + Math.sin(angle) * radius;
    this.vx *= 0.96;
    this.vy *= 0.96;
    this.angle = angle + Math.PI / 2;
  }

  wobble(dt) {
    this.x += Math.sin(this.game.time * 2 + this.radius) * 8 * dt;
    this.y += Math.cos(this.game.time * 1.6 + this.radius) * 5 * dt;
  }

  draw(ctx) {
    const scale = this.fsm.is('CAUGHT') ? 1.06 : 1;
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.angle);

    const bodyW = this.radius * 2 * scale;
    const bodyH = this.radius * 1.08 * scale;

    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.beginPath();
    ctx.ellipse(3, 4, bodyW * 0.5, bodyH * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = this.color.stripe;
    ctx.beginPath();
    ctx.moveTo(-bodyW * 0.56, 0);
    ctx.lineTo(-bodyW * 0.88, -bodyH * 0.44);
    ctx.lineTo(-bodyW * 0.82, bodyH * 0.44);
    ctx.closePath();
    ctx.fill();

    const grad = ctx.createLinearGradient(-bodyW * 0.5, 0, bodyW * 0.5, 0);
    grad.addColorStop(0, this.color.stripe);
    grad.addColorStop(0.35, this.color.body);
    grad.addColorStop(1, '#eef9ff');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(0, 0, bodyW * 0.52, bodyH * 0.52, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = this.color.stripe;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-bodyW * 0.1, -bodyH * 0.32);
    ctx.lineTo(bodyW * 0.02, bodyH * 0.28);
    ctx.stroke();

    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.beginPath();
    ctx.ellipse(bodyW * 0.08, -bodyH * 0.14, bodyW * 0.18, bodyH * 0.12, 0.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(bodyW * 0.34, -bodyH * 0.12, 2.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#111';
    ctx.beginPath();
    ctx.arc(bodyW * 0.37, -bodyH * 0.11, 1.3, 0, Math.PI * 2);
    ctx.fill();

    if (this.species === 'Catfish') {
      ctx.strokeStyle = this.color.stripe;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(bodyW * 0.24, bodyH * 0.02);
      ctx.lineTo(bodyW * 0.42, bodyH * 0.12);
      ctx.moveTo(bodyW * 0.24, -bodyH * 0.02);
      ctx.lineTo(bodyW * 0.42, -bodyH * 0.12);
      ctx.stroke();
    }

    ctx.restore();
  }
}
