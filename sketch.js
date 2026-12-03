
let system;
let repeller;
let assembled = true;

const PARTICLE_COUNT = 2500;

function setup() {
  createCanvas(windowWidth, windowHeight);
  pixelDensity(1);

  system = new ParticleSystem();
  repeller = new Repeller(mouseX, mouseY);

  for (let i = 0; i < PARTICLE_COUNT; i++) {
    let target = createProductTarget();
    system.addParticle(target);
  }
}

function draw() {
  background(7, 10, 15);

  repeller.position.set(mouseX, mouseY);

  drawBackground();
  system.run();
  drawTypography();
}

// ──────────────────────────
// 제품 형태 좌표 생성
// ──────────────────────────

function createProductTarget() {
  let x, y;
  let valid = false;

  while (!valid) {
    x = random(-100, 100);
    y = random(-180, 130);

    // 향수병 본체
    let body =
      abs(x) < 95 &&
      y > -65 &&
      y < 130;

    // 향수병 어깨
    let shoulder =
      y >= -95 &&
      y <= -65 &&
      abs(x) < map(y, -95, -65, 30, 95);

    // 향수병 목
    let neck =
      abs(x) < 24 &&
      y >= -120 &&
      y < -95;

    // 향수병 뚜껑
    let cap =
      abs(x) < 42 &&
      y >= -180 &&
      y < -120;

    valid = body || shoulder || neck || cap;
  }

  return createVector(x, y);
}

// ──────────────────────────
// Particle 클래스
// ──────────────────────────

class Particle {
  constructor(target) {
    this.position = createVector(
      random(width),
      random(height)
    );

    this.velocity = p5.Vector.random2D();
    this.acceleration = createVector(0, 0);

    this.target = target.copy();

    this.mass = random(0.8, 1.5);
    this.size = random(1, 3);
    this.alpha = random(80, 255);

    this.phase = random(TWO_PI);

    this.col = color(
      random(195, 255),
      random(145, 220),
      random(65, 140)
    );
  }

  // 힘 적용: F = ma
  applyForce(force) {
    let f = p5.Vector.div(force, this.mass);
    this.acceleration.add(f);
  }

  // 목표 지점으로 끌어당기는 힘
  attract() {
    let scaleFactor = min(width / 650, height / 720);

    let destination = createVector(
      width / 2 + this.target.x * scaleFactor,
      height * 0.44 + this.target.y * scaleFactor
    );

    let force = p5.Vector.sub(
      destination,
      this.position
    );

    force.mult(0.018);
    force.limit(3);

    this.applyForce(force);
  }

  // 공기 저항
  drag() {
    let force = this.velocity.copy();
    force.mult(-0.12);

    this.applyForce(force);
  }

  // 자연스러운 유동
  flow() {
    let angle = noise(
      this.position.x * 0.005,
      this.position.y * 0.005,
      frameCount * 0.008
    ) * TWO_PI * 2;

    let force = p5.Vector.fromAngle(angle);

    force.mult(assembled ? 0.025 : 0.35);

    this.applyForce(force);
  }

  update() {
    this.velocity.add(this.acceleration);
    this.velocity.limit(12);

    this.position.add(this.velocity);

    this.acceleration.mult(0);

    if (!assembled) {
      this.edges();
    }
  }

  edges() {
    if (this.position.x > width) {
      this.position.x = 0;
    }

    if (this.position.x < 0) {
      this.position.x = width;
    }

    if (this.position.y > height) {
      this.position.y = 0;
    }

    if (this.position.y < 0) {
      this.position.y = height;
    }
  }

  display() {
    let sparkle = map(
      sin(frameCount * 0.035 + this.phase),
      -1, 1, 0.4, 1
    );

    let r = red(this.col);
    let g = green(this.col);
    let b = blue(this.col);

    noStroke();

    // 입자 외곽의 은은한 빛
    fill(r, g, b, this.alpha * 0.06);

    circle(
      this.position.x,
      this.position.y,
      this.size * 4
    );

    // 입자 중심
    fill(r, g, b, this.alpha * sparkle);

    circle(
      this.position.x,
      this.position.y,
      this.size
    );
  }
}

// ──────────────────────────
// Particle 상속: 빛나는 입자
// ──────────────────────────

class GlowParticle extends Particle {
  constructor(target) {
    super(target);

    this.size = random(1.5, 3.5);
    this.col = color(255, 230, 170);
  }

  display() {
    super.display();

    let glow = map(
      sin(frameCount * 0.05 + this.phase),
      -1, 1, 10, 65
    );

    noStroke();
    fill(255, 220, 140, glow);

    circle(
      this.position.x,
      this.position.y,
      this.size * 6
    );
  }
}

// ──────────────────────────
// Repeller 클래스
// ──────────────────────────

class Repeller {
  constructor(x, y) {
    this.position = createVector(x, y);
    this.radius = 110;
    this.strength = 9;
  }

  repel(particle) {
    let force = p5.Vector.sub(
      particle.position,
      this.position
    );

    let distance = force.mag();

    if (distance > 0 && distance < this.radius) {
      force.normalize();

      let strength = map(
        distance,
        0, this.radius,
        this.strength, 0
      );

      force.mult(strength);

      return force;
    }

    return createVector(0, 0);
  }
}

// ──────────────────────────
// ParticleSystem 클래스
// ──────────────────────────

class ParticleSystem {
  constructor() {
    this.particles = [];
  }

  addParticle(target) {
    if (random(1) < 0.08) {
      this.particles.push(
        new GlowParticle(target)
      );
    } else {
      this.particles.push(
        new Particle(target)
      );
    }
  }

  run() {
    for (let p of this.particles) {
      if (assembled) {
        p.attract();
      }

      p.applyForce(repeller.repel(p));

      p.drag();
      p.flow();
      p.update();
      p.display();
    }
  }

  explode() {
    let center = createVector(
      width / 2,
      height * 0.44
    );

    for (let p of this.particles) {
      let force = p5.Vector.sub(
        p.position,
        center
      );

      if (force.mag() < 1) {
        force = p5.Vector.random2D();
      }

      force.normalize();
      force.mult(random(10, 35));

      p.applyForce(force);
    }
  }
}

// ──────────────────────────
// 광고 디자인
// ──────────────────────────

function drawBackground() {
  noFill();

  for (let i = 0; i < 20; i++) {
    stroke(205, 170, 100, 3);

    ellipse(
      width / 2,
      height * 0.44,
      200 + i * 25,
      200 + i * 25
    );
  }

  stroke(210, 180, 120, 70);

  line(30, 30, 65, 30);
  line(30, 30, 30, 65);

  line(width - 30, 30, width - 65, 30);
  line(width - 30, 30, width - 30, 65);

  line(30, height - 30, 65, height - 30);
  line(30, height - 30, 30, height - 65);

  line(
    width - 30, height - 30,
    width - 65, height - 30
  );

  line(
    width - 30, height - 30,
    width - 30, height - 65
  );
}

function drawTypography() {
  noStroke();

  textAlign(LEFT, CENTER);
  textFont("Georgia");

  fill(210, 180, 125);
  textSize(11);
  text("MATTER / 001", 50, 65);

  textAlign(CENTER, CENTER);

  fill(220, 195, 145);
  textSize(12);
  text("E A U   D E   P A R F U M", width / 2, height * 0.73);

  fill(245, 228, 190);
  textSize(min(48, width * 0.08));
  text("E S S E N C E", width / 2, height * 0.79);

  fill(190, 170, 135);
  textSize(12);
  text("Every particle tells a story.", width / 2, height * 0.85);

  fill(140);
  textFont("Arial");
  textSize(10);

  text(
    assembled
      ? "MOVE TO INTERACT  /  CLICK TO RELEASE"
      : "PRESS SPACE TO REASSEMBLE",
    width / 2,
    height * 0.94
  );
}

// ──────────────────────────
// 사용자 인터랙션
// ──────────────────────────

function mousePressed() {
  assembled = false;
  system.explode();
}

function keyPressed() {
  if (key === " ") {
    assembled = true;
    return false;
  }
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
}
