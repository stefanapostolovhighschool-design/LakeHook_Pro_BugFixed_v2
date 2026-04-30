export class Boat {
  constructor(game) {
    this.game = game;
    this.x = game.worldWidth * 0.5;
    this.y = game.worldHeight * 0.84;
    this.w = 96;
    this.h = 34;
    this.angle = -Math.PI / 2;
    this.speed = 220;
    this.maxSpeed = 330;
    this.turnSpeed = 5.2;
    this.energy = 100;
    this.reelHeld = false;
    this.castCooldown = 0;
    this.lineStrength = 100;
    this.rodLevel = 1;
    this.aim = { x: this.x, y: this.y - 120 };
    this.wakePhase = 0;
    this.stats = {
      catches: 0,
      coins: 0,
      biggestFish: 0,
    };
  }

  reset() {
    this.x = this.game.worldWidth * 0.5;
    this.y = this.game.worldHeight * 0.84;
    this.energy = 100;
    this.castCooldown = 0;
    this.reelHeld = false;
    this.aim = { x: this.x, y: this.y - 120 };
    this.wakePhase = 0;
  }

  update(dt, input) {
    const moveX = (input.keys.has('d') || input.keys.has('arrowright') ? 1 : 0) - (input.keys.has('a') || input.keys.has('arrowleft') ? 1 : 0);
    const moveY = (input.keys.has('s') || input.keys.has('arrowdown') ? 1 : 0) - (input.keys.has('w') || input.keys.has('arrowup') ? 1 : 0);

    const moving = moveX !== 0 || moveY !== 0;
    const mag = Math.hypot(moveX, moveY) || 1;
    const boost = input.keys.has('shift') ? 80 : 0;
    const speed = this.speed + boost;

    this.x += (moveX / mag) * speed * dt;
    this.y += (moveY / mag) * speed * dt;

    const marginX = 54;
    const marginTop = this.game.skyHeight + 22;
    const marginBottom = this.game.worldHeight - 48;

    this.x = Math.max(marginX, Math.min(this.game.worldWidth - marginX, this.x));
    this.y = Math.max(marginTop, Math.min(marginBottom, this.y));

    const targetAngle = Math.atan2(this.aim.y - this.y, this.aim.x - this.x) + Math.PI / 2;
    const diff = ((targetAngle - this.angle + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    this.angle += diff * Math.min(1, this.turnSpeed * dt);

    this.castCooldown = Math.max(0, this.castCooldown - dt);
    this.energy = Math.min(100, this.energy + dt * 5);
    this.wakePhase += dt * (moving ? 7 : 2.2);
  }

  rodTip() {
    const fx = Math.sin(this.angle) * -this.h * 1.25;
    const fy = Math.cos(this.angle) * -this.h * 1.25;
    return { x: this.x + fx, y: this.y + fy };
  }

  drawWake(ctx) {
    const sternX = this.x - Math.sin(this.angle) * 26;
    const sternY = this.y - Math.cos(this.angle) * 26;

    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const spread = 10 + i * 8 + Math.sin(this.wakePhase + i) * 2;
      ctx.beginPath();
      ctx.ellipse(sternX, sternY + i * 2, 16 + i * 10, spread, this.angle, 0.2, Math.PI - 0.2);
      ctx.stroke();
    }
    ctx.restore();
  }

  draw(ctx) {
    const tip = this.rodTip();
    this.drawWake(ctx);

    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.angle);

    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath();
    ctx.ellipse(0, 16, 30, 10, 0, 0, Math.PI * 2);
    ctx.fill();

    const hullGrad = ctx.createLinearGradient(-40, 0, 40, 0);
    hullGrad.addColorStop(0, '#5f381d');
    hullGrad.addColorStop(0.45, '#85502c');
    hullGrad.addColorStop(1, '#432514');
    ctx.fillStyle = hullGrad;
    ctx.beginPath();
    ctx.moveTo(-42, 14);
    ctx.lineTo(38, 14);
    ctx.quadraticCurveTo(48, 6, 36, -10);
    ctx.lineTo(-34, -10);
    ctx.quadraticCurveTo(-52, 0, -42, 14);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#0f2136';
    ctx.beginPath();
    ctx.ellipse(2, 0, 30, 12, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#d8eef7';
    ctx.beginPath();
    ctx.moveTo(-12, -4);
    ctx.lineTo(30, -12);
    ctx.lineTo(18, -19);
    ctx.lineTo(-17, -11);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#1d6fa5';
    ctx.fillRect(-10, -13, 10, 10);
    ctx.fillRect(4, -15, 10, 12);

    ctx.strokeStyle = '#2f2117';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(4, -6);
    ctx.lineTo(34, -34);
    ctx.stroke();

    ctx.fillStyle = '#f4b183';
    ctx.beginPath();
    ctx.arc(0, -10, 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    const lure = this.game.lure;
    if (lure.active || lure.returning || lure.hookedFish) {
      ctx.save();
      ctx.strokeStyle = 'rgba(245, 245, 245, 0.88)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(tip.x, tip.y);
      ctx.lineTo(lure.x, lure.y);
      ctx.stroke();
      ctx.restore();
    }
  }
}
