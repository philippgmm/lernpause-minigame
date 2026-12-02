/**
 * "Karti rennt" – ein kleines Jump'n'Run auf einem <canvas>.
 *
 * Steuerung: Leertaste / Pfeil hoch / W / Klick / Tippen = springen.
 * Gedrückt halten = höher springen, in der Luft nochmal = Doppelsprung.
 *
 * Kein Game Over: Wer gegen eine rote "Vergessen"-Karte läuft oder in ein Loch fällt,
 * verliert nur den Combo-Multiplikator und eine Rettungsplattform taucht auf.
 * Die Runde endet, wenn die Zeit abgelaufen ist.
 */

export interface RunnerResult {
  score: number;
  stars: number;
  distance: number;
  bestCombo: number;
}

export interface RunnerOptions {
  seconds: number;
  onEnd: (result: RunnerResult) => void;
}

type Rect = { x: number; y: number; w: number; h: number };
type Ground = { x: number; w: number };
type Platform = { x: number; y: number; w: number };
type Obstacle = { x: number; w: number; h: number; wobble: number };
type Star = { x: number; y: number; taken: boolean; phase: number };
type Particle = { x: number; y: number; vx: number; vy: number; life: number; color: string };
type Popup = { x: number; y: number; text: string; life: number };

const W = 720;
const H = 400;
const GROUND_Y = 330;
const PLAYER_SCREEN_X = 150;
const PW = 30;
const PH = 38;

const GRAVITY = 2300;
const JUMP_V = 760;
const DOUBLE_JUMP_V = 650;
const HOLD_TIME = 0.2; // so lange wirkt "gedrückt halten" verstärkend
const HOLD_GRAVITY_FACTOR = 0.45;

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const overlap = (a: Rect, b: Rect) =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

export class Runner {
  private ctx: CanvasRenderingContext2D;
  private raf = 0;
  private last = 0;
  private running = false;
  private finished = false;
  private started = false;

  // Welt
  private camX = 0;
  private genX = 0;
  private speed = 270;
  private elapsed = 0;
  private grounds: Ground[] = [];
  private platforms: Platform[] = [];
  private obstacles: Obstacle[] = [];
  private stars: Star[] = [];
  private particles: Particle[] = [];
  private popups: Popup[] = [];
  private clouds: { x: number; y: number; s: number }[] = [];

  // Spieler
  private py = GROUND_Y - PH;
  private vy = 0;
  private onGround = true;
  private jumpsLeft = 2;
  private holding = false;
  private holdT = 0;
  private invincible = 0;
  private runAnim = 0;
  private squash = 0;
  private flash = 0;
  private shake = 0;

  // Punkte
  private starCount = 0;
  private score = 0;
  private combo = 1;
  private bestCombo = 1;
  private comboTimer = 0;

  constructor(private canvas: HTMLCanvasElement, private opts: RunnerOptions) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas nicht verfügbar');
    this.ctx = ctx;
    const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    for (let i = 0; i < 6; i++) this.clouds.push({ x: rand(0, W), y: rand(20, 150), s: rand(0.6, 1.3) });
    this.grounds.push({ x: -200, w: 1100 }); // sicherer Start
    this.genX = 900;
    this.generate();
  }

  // ---------- Steuerung ----------
  press() {
    if (this.finished) return;
    if (!this.started) this.started = true;
    this.holding = true;
    if (this.jumpsLeft > 0) {
      const first = this.onGround;
      this.vy = -(first ? JUMP_V : DOUBLE_JUMP_V);
      this.onGround = false;
      this.jumpsLeft--;
      this.holdT = 0;
      this.squash = -0.25;
      this.burst(this.camX + PLAYER_SCREEN_X + PW / 2, this.py + PH, first ? '#ffffff' : '#ffd166', first ? 6 : 10);
    }
  }
  release() {
    this.holding = false;
  }

  start() {
    this.running = true;
    this.last = performance.now();
    const loop = (t: number) => {
      if (!this.running) return;
      const dt = Math.min(0.033, (t - this.last) / 1000);
      this.last = t;
      this.update(dt);
      this.draw();
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  get timeLeft() {
    return Math.max(0, this.opts.seconds - this.elapsed);
  }

  // ---------- Level-Generator ----------
  private generate() {
    while (this.genX < this.camX + W + 600) {
      const difficulty = Math.min(1, this.elapsed / 45);
      const r = Math.random();
      if (r < 0.38) this.genGroundWithObstacles(difficulty);
      else if (r < 0.68) this.genGap(difficulty);
      else this.genPlatforms(difficulty);
    }
  }

  private genGroundWithObstacles(d: number) {
    const w = rand(380, 620);
    const x = this.genX;
    this.grounds.push({ x, w });
    const n = Math.random() < 0.35 + d * 0.4 ? 2 : 1;
    const spacing = w / (n + 1);
    for (let i = 1; i <= n; i++) {
      const ox = x + spacing * i + rand(-30, 30);
      const h = Math.random() < 0.3 + d * 0.3 ? 50 : 36;
      this.obstacles.push({ x: ox, w: 30, h, wobble: rand(0, 6) });
      // Sternenbogen über dem Hindernis
      for (let k = -2; k <= 2; k++) {
        this.stars.push({ x: ox + 15 + k * 30, y: GROUND_Y - h - 50 - (2 - Math.abs(k)) * 18, taken: false, phase: rand(0, 6) });
      }
    }
    this.genX += w;
  }

  private genGap(d: number) {
    const gapMax = Math.min(210, 110 + this.speed * 0.15 + d * 30);
    const gap = rand(80, gapMax);
    // Sterne mitten über dem Loch
    for (let k = 0; k < 3; k++) {
      this.stars.push({ x: this.genX + gap / 2 + (k - 1) * 28, y: GROUND_Y - 110 - (k === 1 ? 16 : 0), taken: false, phase: rand(0, 6) });
    }
    this.genX += gap;
    const w = rand(260, 420);
    this.grounds.push({ x: this.genX, w });
    this.genX += w;
  }

  private genPlatforms(d: number) {
    // Boden mit Loch darunter, schwebende Plattformen darüber
    const groundW = rand(140, 220);
    this.grounds.push({ x: this.genX, w: groundW });
    let x = this.genX + groundW + 30;
    const count = 2 + Math.floor(Math.random() * 2);
    let y = GROUND_Y - rand(80, 110);
    for (let i = 0; i < count; i++) {
      const w = rand(110, 170);
      this.platforms.push({ x, y, w });
      for (let k = 0; k < 3; k++) this.stars.push({ x: x + w / 2 + (k - 1) * 28, y: y - 34, taken: false, phase: rand(0, 6) });
      if (Math.random() < d * 0.5 && w > 140) this.obstacles.push({ x: x + w - 40, w: 28, h: 32, wobble: rand(0, 6) });
      x += w + rand(60, 100 + d * 30);
      y = Math.max(GROUND_Y - 190, Math.min(GROUND_Y - 70, y + rand(-60, 50)));
    }
    this.genX = x;
    const w = rand(260, 400);
    this.grounds.push({ x: this.genX, w });
    this.genX += w;
  }

  // ---------- Update ----------
  private update(dt: number) {
    for (const c of this.clouds) {
      c.x -= this.speed * 0.08 * c.s * dt;
      if (c.x < -120) {
        c.x = W + rand(20, 200);
        c.y = rand(20, 150);
      }
    }
    this.updateParticles(dt);
    if (!this.started || this.finished) return;

    this.elapsed += dt;
    if (this.elapsed >= this.opts.seconds) {
      this.finished = true;
      this.score = this.computeScore();
      this.opts.onEnd({
        score: this.score,
        stars: this.starCount,
        distance: Math.floor(this.camX / 10),
        bestCombo: this.bestCombo,
      });
      return;
    }

    this.speed = Math.min(520, 270 + this.elapsed * 4.5);
    this.camX += this.speed * dt;
    this.runAnim += dt * this.speed * 0.04;
    this.invincible = Math.max(0, this.invincible - dt);
    this.flash = Math.max(0, this.flash - dt);
    this.shake = Math.max(0, this.shake - dt);
    this.squash *= Math.pow(0.001, dt);
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = Math.max(1, this.combo - 1);
    }

    // Physik
    const prevBottom = this.py + PH;
    let g = GRAVITY;
    if (this.holding && this.vy < 0 && this.holdT < HOLD_TIME) {
      g *= HOLD_GRAVITY_FACTOR;
      this.holdT += dt;
    }
    this.vy += g * dt;
    this.py += this.vy * dt;

    const px = this.camX + PLAYER_SCREEN_X;
    const wasOnGround = this.onGround;
    this.onGround = false;
    if (this.vy >= 0) {
      const bottom = this.py + PH;
      // Boden
      if (prevBottom <= GROUND_Y + 1 && bottom >= GROUND_Y) {
        if (this.grounds.some((gr) => px + PW - 6 > gr.x && px + 6 < gr.x + gr.w)) this.land(GROUND_Y);
      }
      // Plattformen (von oben begehbar)
      for (const p of this.platforms) {
        if (prevBottom <= p.y + 1 && bottom >= p.y && px + PW - 6 > p.x && px + 6 < p.x + p.w) this.land(p.y);
      }
    }
    if (this.onGround && !wasOnGround) {
      this.squash = 0.3;
      this.burst(px + PW / 2, this.py + PH, '#e9edc9', 4);
    }

    // In ein Loch gefallen?
    if (this.py > H + 40) this.hit(true);

    // Hindernisse
    const pr: Rect = { x: px + 5, y: this.py + 4, w: PW - 10, h: PH - 6 };
    if (this.invincible <= 0) {
      for (const o of this.obstacles) {
        const base = this.groundYAt(o.x) ?? GROUND_Y;
        if (overlap(pr, { x: o.x + 3, y: base - o.h + 3, w: o.w - 6, h: o.h - 3 })) {
          this.hit(false);
          break;
        }
      }
    }

    // Sterne
    for (const s of this.stars) {
      if (s.taken) continue;
      if (overlap(pr, { x: s.x - 11, y: s.y - 11, w: 22, h: 22 })) {
        s.taken = true;
        this.starCount++;
        this.comboTimer = 2.2;
        if (this.starCount % 5 === 0) {
          this.combo = Math.min(5, this.combo + 1);
          this.bestCombo = Math.max(this.bestCombo, this.combo);
        }
        const pts = 10 * this.combo;
        this.score += pts;
        this.popups.push({ x: s.x, y: s.y - 10, text: `+${pts}`, life: 0.7 });
        this.burst(s.x, s.y, '#ffd166', 8);
      }
    }

    // Aufräumen + nachgenerieren
    const cut = this.camX - 300;
    this.grounds = this.grounds.filter((g) => g.x + g.w > cut);
    this.platforms = this.platforms.filter((p) => p.x + p.w > cut);
    this.obstacles = this.obstacles.filter((o) => o.x + o.w > cut);
    this.stars = this.stars.filter((s) => s.x > cut);
    this.popups = this.popups.filter((p) => (p.life -= dt) > 0);
    this.generate();
  }

  private land(y: number) {
    this.py = y - PH;
    this.vy = 0;
    this.onGround = true;
    this.jumpsLeft = 2;
  }

  private groundYAt(x: number): number | null {
    for (const p of this.platforms) if (x >= p.x - 2 && x <= p.x + p.w + 2) return p.y;
    for (const g of this.grounds) if (x >= g.x && x <= g.x + g.w) return GROUND_Y;
    return null;
  }

  private hit(fell: boolean) {
    this.combo = 1;
    this.comboTimer = 0;
    this.flash = 0.25;
    this.shake = 0.3;
    this.invincible = 1.4;
    const px = this.camX + PLAYER_SCREEN_X;
    this.popups.push({ x: px + PW / 2, y: (fell ? GROUND_Y : this.py) - 20, text: fell ? 'Huch!' : 'Autsch!', life: 0.9 });
    if (fell) {
      // Rettungsplattform unter den Spieler legen
      this.grounds.push({ x: px - 120, w: 420 });
      this.obstacles = this.obstacles.filter((o) => o.x < px - 140 || o.x > px + 320);
      this.py = GROUND_Y - PH - 140;
      this.vy = 0;
      this.jumpsLeft = 1;
    } else {
      this.vy = -420;
      this.onGround = false;
      this.jumpsLeft = 1;
      this.burst(px + PW / 2, this.py + PH / 2, '#ef476f', 12);
    }
  }

  private computeScore() {
    return this.score + Math.floor(this.camX / 25);
  }

  private burst(x: number, y: number, color: string, n: number) {
    for (let i = 0; i < n; i++) {
      this.particles.push({ x, y, vx: rand(-160, 160), vy: rand(-260, -40), life: rand(0.3, 0.7), color });
    }
  }

  private updateParticles(dt: number) {
    for (const p of this.particles) {
      p.vy += 900 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
  }

  // ---------- Zeichnen ----------
  private draw() {
    const c = this.ctx;
    c.save();
    if (this.shake > 0) c.translate(rand(-4, 4) * this.shake * 3, rand(-4, 4) * this.shake * 3);

    // Himmel
    const sky = c.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#8ecae6');
    sky.addColorStop(1, '#e0f4ff');
    c.fillStyle = sky;
    c.fillRect(-10, -10, W + 20, H + 20);

    // Sonne
    c.fillStyle = '#ffe8a3';
    c.beginPath();
    c.arc(620, 70, 34, 0, Math.PI * 2);
    c.fill();

    for (const cl of this.clouds) this.cloud(cl.x, cl.y, cl.s);

    // Parallax-Hügel
    this.hills(0.15, 250, 50, '#a7d7a0', 0.008);
    this.hills(0.35, 280, 35, '#7fc47a', 0.013);

    // Boden
    for (const g of this.grounds) {
      const x = g.x - this.camX;
      if (x > W || x + g.w < 0) continue;
      c.fillStyle = '#8d6748';
      c.fillRect(x, GROUND_Y, g.w, H - GROUND_Y + 20);
      c.fillStyle = '#7a573c';
      for (let i = 12; i < g.w - 8; i += 34) c.fillRect(x + i, GROUND_Y + 26 + ((i / 34) % 2) * 18, 10, 6);
      c.fillStyle = '#5fb35a';
      this.roundRect(x - 2, GROUND_Y - 6, g.w + 4, 16, 6);
      c.fill();
    }

    // Plattformen
    for (const p of this.platforms) {
      const x = p.x - this.camX;
      if (x > W || x + p.w < 0) continue;
      c.fillStyle = '#9c6b45';
      this.roundRect(x, p.y, p.w, 18, 7);
      c.fill();
      c.fillStyle = '#5fb35a';
      this.roundRect(x - 2, p.y - 4, p.w + 4, 10, 5);
      c.fill();
    }

    // Sterne
    const t = performance.now() / 1000;
    for (const s of this.stars) {
      if (s.taken) continue;
      const x = s.x - this.camX;
      if (x < -20 || x > W + 20) continue;
      this.star(x, s.y + Math.sin(t * 3 + s.phase) * 3, 11, t + s.phase);
    }

    // Hindernisse: rote "Vergessen"-Karten
    for (const o of this.obstacles) {
      const x = o.x - this.camX;
      if (x < -40 || x > W + 40) continue;
      const base = this.groundYAt(o.x) ?? GROUND_Y;
      this.forgotCard(x, base - o.h, o.w, o.h, Math.sin(t * 4 + o.wobble) * 0.06);
    }

    // Spieler
    if (!(this.invincible > 0 && Math.floor(this.invincible * 12) % 2 === 0)) this.player();

    // Partikel & Punkte-Popups
    for (const p of this.particles) {
      c.globalAlpha = Math.max(0, p.life * 1.6);
      c.fillStyle = p.color;
      c.fillRect(p.x - this.camX - 2, p.y - 2, 4, 4);
    }
    c.globalAlpha = 1;
    c.font = 'bold 16px system-ui, sans-serif';
    c.textAlign = 'center';
    for (const p of this.popups) {
      c.globalAlpha = Math.min(1, p.life * 2);
      c.fillStyle = p.text.startsWith('+') ? '#b5838d' : '#ef476f';
      c.fillText(p.text, p.x - this.camX, p.y - (0.9 - p.life) * 40);
    }
    c.globalAlpha = 1;

    if (this.flash > 0) {
      c.fillStyle = `rgba(239,71,111,${this.flash})`;
      c.fillRect(-10, -10, W + 20, H + 20);
    }
    c.restore();

    this.hud();
    if (!this.started) this.intro();
  }

  private hud() {
    const c = this.ctx;
    // Zeitbalken
    const frac = this.timeLeft / this.opts.seconds;
    c.fillStyle = 'rgba(255,255,255,0.7)';
    this.roundRect(16, 14, 220, 14, 7);
    c.fill();
    c.fillStyle = frac > 0.25 ? '#06d6a0' : '#ef476f';
    this.roundRect(16, 14, Math.max(14, 220 * frac), 14, 7);
    c.fill();
    c.fillStyle = '#073b4c';
    c.font = 'bold 13px system-ui, sans-serif';
    c.textAlign = 'left';
    c.fillText(`${Math.ceil(this.timeLeft)} s`, 244, 26);

    c.textAlign = 'right';
    c.font = 'bold 20px system-ui, sans-serif';
    c.fillText(`${this.finished ? this.score : this.computeScore()}`, W - 18, 30);
    c.font = '13px system-ui, sans-serif';
    c.fillText(`⭐ ${this.starCount}${this.combo > 1 ? `   Combo ×${this.combo}` : ''}`, W - 18, 50);
  }

  private intro() {
    const c = this.ctx;
    c.fillStyle = 'rgba(7,59,76,0.55)';
    c.fillRect(0, 0, W, H);
    c.fillStyle = '#fff';
    c.textAlign = 'center';
    c.font = 'bold 28px system-ui, sans-serif';
    c.fillText('Karti rennt!', W / 2, 140);
    c.font = '16px system-ui, sans-serif';
    c.fillText('Leertaste / Klick = springen · halten = höher · in der Luft nochmal = Doppelsprung', W / 2, 180);
    c.fillText('Sammle Sterne, weich den roten „Vergessen“-Karten aus.', W / 2, 206);
    c.font = 'bold 18px system-ui, sans-serif';
    const pulse = 0.6 + 0.4 * Math.sin(performance.now() / 250);
    c.globalAlpha = pulse;
    c.fillText('Zum Starten springen', W / 2, 256);
    c.globalAlpha = 1;
  }

  private player() {
    const c = this.ctx;
    const x = PLAYER_SCREEN_X;
    const y = this.py;
    const sq = this.squash;
    const w = PW * (1 + sq * 0.5);
    const h = PH * (1 - sq * 0.5);
    const ox = x + (PW - w) / 2;
    const oy = y + (PH - h);
    const air = !this.onGround;

    // Beine
    c.strokeStyle = '#073b4c';
    c.lineWidth = 3;
    c.lineCap = 'round';
    const legSwing = air ? 0.6 : Math.sin(this.runAnim) * 0.9;
    for (const side of [-1, 1]) {
      const lx = ox + w / 2 + side * 7;
      const ly = oy + h - 2;
      c.beginPath();
      c.moveTo(lx, ly);
      c.lineTo(lx + Math.sin(legSwing * side) * 8, ly + 9);
      c.stroke();
    }

    // Körper: Karteikarte
    c.save();
    c.translate(ox + w / 2, oy + h / 2);
    c.rotate(air ? -0.08 : Math.sin(this.runAnim) * 0.04);
    c.fillStyle = '#fffdf5';
    c.strokeStyle = '#073b4c';
    c.lineWidth = 2;
    this.roundRect(-w / 2, -h / 2, w, h, 5);
    c.fill();
    c.stroke();
    c.strokeStyle = '#ef476f';
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(-w / 2 + 3, -h / 2 + 9);
    c.lineTo(w / 2 - 3, -h / 2 + 9);
    c.stroke();
    c.strokeStyle = '#8ecae6';
    for (let i = 0; i < 2; i++) {
      c.beginPath();
      c.moveTo(-w / 2 + 3, 6 + i * 7);
      c.lineTo(w / 2 - 3, 6 + i * 7);
      c.stroke();
    }
    // Gesicht
    c.fillStyle = '#073b4c';
    c.beginPath();
    c.arc(-5, -3, 2.6, 0, Math.PI * 2);
    c.arc(7, -3, 2.6, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#073b4c';
    c.lineWidth = 1.6;
    c.beginPath();
    if (this.invincible > 0) c.arc(1, 5, 3, Math.PI * 1.1, Math.PI * 1.9);
    else c.arc(1, 1, 4, Math.PI * 0.15, Math.PI * 0.85);
    c.stroke();
    c.fillStyle = 'rgba(239,71,111,0.35)';
    c.beginPath();
    c.arc(-9, 2, 2.5, 0, Math.PI * 2);
    c.arc(11, 2, 2.5, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }

  private forgotCard(x: number, y: number, w: number, h: number, rot: number) {
    const c = this.ctx;
    c.save();
    c.translate(x + w / 2, y + h);
    c.rotate(rot);
    c.fillStyle = '#ef476f';
    c.strokeStyle = '#9d0b3a';
    c.lineWidth = 2;
    this.roundRect(-w / 2, -h, w, h, 4);
    c.fill();
    c.stroke();
    c.strokeStyle = '#fff';
    c.lineWidth = 3;
    c.lineCap = 'round';
    const cy = -h / 2;
    c.beginPath();
    c.moveTo(-6, cy - 6);
    c.lineTo(6, cy + 6);
    c.moveTo(6, cy - 6);
    c.lineTo(-6, cy + 6);
    c.stroke();
    c.restore();
  }

  private star(x: number, y: number, r: number, t: number) {
    const c = this.ctx;
    c.save();
    c.translate(x, y);
    c.rotate(Math.sin(t * 2) * 0.2);
    c.beginPath();
    for (let i = 0; i < 10; i++) {
      const rr = i % 2 === 0 ? r : r * 0.45;
      const a = (Math.PI / 5) * i - Math.PI / 2;
      c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    c.closePath();
    c.fillStyle = '#ffd166';
    c.fill();
    c.strokeStyle = '#e09f3e';
    c.lineWidth = 1.5;
    c.stroke();
    c.restore();
  }

  private cloud(x: number, y: number, s: number) {
    const c = this.ctx;
    c.fillStyle = 'rgba(255,255,255,0.85)';
    c.beginPath();
    c.arc(x, y, 18 * s, 0, Math.PI * 2);
    c.arc(x + 20 * s, y - 8 * s, 22 * s, 0, Math.PI * 2);
    c.arc(x + 44 * s, y, 17 * s, 0, Math.PI * 2);
    c.fill();
  }

  private hills(parallax: number, baseY: number, amp: number, color: string, freq: number) {
    const c = this.ctx;
    const off = this.camX * parallax;
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(0, H);
    for (let x = 0; x <= W; x += 8) {
      const wx = x + off;
      c.lineTo(x, baseY - Math.sin(wx * freq) * amp - Math.sin(wx * freq * 2.3 + 1) * amp * 0.35);
    }
    c.lineTo(W, H);
    c.closePath();
    c.fill();
  }

  private roundRect(x: number, y: number, w: number, h: number, r: number) {
    const c = this.ctx;
    const rr = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + rr, y);
    c.arcTo(x + w, y, x + w, y + h, rr);
    c.arcTo(x + w, y + h, x, y + h, rr);
    c.arcTo(x, y + h, x, y, rr);
    c.arcTo(x, y, x + w, y, rr);
    c.closePath();
  }
}

export const GAME_WIDTH = W;
export const GAME_HEIGHT = H;
