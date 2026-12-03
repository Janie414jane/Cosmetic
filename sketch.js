/* =============================================================
   ÉCLAT — a perfume flacon made of light
   p5.js 2.x · particle system · force-based motion

   구조
   1. 3D 병 표면 좌표를 생성한다 (회전체 profile)
   2. 매 프레임 Y축 회전 + 원근 투영 → 2D 목표점
   3. 스프링 / 감쇠 / 유동장 / 마우스 척력으로 파티클을 움직인다
   4. 깊이에 따라 밝기·크기를 바꿔 회전 착시를 강화한다
   ============================================================= */

// ── 튜닝 값 ──────────────────────────────────────────────────
const CFG = {
  fov: 820,          // 원근 강도 (작을수록 과장)
  spin: 0.0046,      // 기본 자전 속도
  tilt: 0.10,        // 카메라 기울기 (살짝 내려다보는 각)
  spring: 0.16,      // 목표점으로 당기는 힘
  damping: 0.15,     // 공기 저항
  flow: 0.05,        // 유동장 힘
  repelRadius: 150,  // 마우스 척력 반경
  repelStrength: 2.0,
  maxVelocity: 22,
};

const PAL = {
  neck: [255, 210, 132],
  neckDeep: [255, 186, 96],
  bodyTop: [255, 226, 168],
  bodyDeep: [255, 168, 72],
  ridge: [255, 236, 180],
  helix: [255, 198, 108],
  liquid: [255, 164, 78],
  spark: [255, 250, 240],
  halo: [232, 186, 132],
  base: [242, 238, 222],
};

// J'adore 실루엣: 큰 진주 구슬 → 위로 벌어지는 트럼펫형 골드 넥
// → 잘록한 목 → 물방울(티어드롭) 앰버 바디
// 옆선(profile): [y, 반지름]
const PROFILE = [
  // 크리스털 진주
  [-230, 0],
  [-228, 13],
  [-224, 25],
  [-218, 35],
  [-212, 42],
  [-205, 45],
  [-198, 45],
  [-191, 43],
  [-184, 38],
  [-178, 31],
  [-173, 23],
  [-169, 15],
  [-166, 8],
  [-164, 3],
  // 골드 넥: 위로 벌어지는 트럼펫
  [-161, 42],
  [-156, 42],
  [-150, 41],
  [-144, 39.5],
  [-138, 37.5],
  [-132, 35.5],
  [-126, 33.5],
  [-120, 31],
  [-114, 28.5],
  [-108, 26],
  [-102, 23.8],
  [-96, 21.8],
  [-90, 20],
  [-84, 18.4],
  [-78, 17],
  [-72, 15.8],
  [-66, 14.8],
  [-60, 14],
  [-54, 13.4],
  [-48, 13],
  [-42, 12.7],
  [-36, 12.5],
  [-30, 12.4],
  [-24, 12.4],
  [-18, 12.5],
  [-12, 12.8],
  [-6, 13.4],
  [0, 14.5],
  // 앰버 티어드롭 바디
  [8, 23],
  [18, 33],
  [30, 43],
  [42, 51],
  [54, 58],
  [66, 64],
  [78, 70],
  [90, 75],
  [102, 79],
  [114, 83],
  [126, 85.5],
  [138, 86.5],
  [150, 86.5],
  [162, 85],
  [174, 82],
  [186, 77.5],
  [196, 71],
  [205, 65],
  [212, 61],
  [218, 58],
  [224, 57],
  [229, 56],
];

const Y_MIN = PROFILE[0][0];
const Y_MAX = PROFILE[PROFILE.length - 1][0];
const RIBBONS = 7;

// ── 상태 ─────────────────────────────────────────────────────
let particles = [];
let rotation = 0;
let spinVel = 0;
let tilt = CFG.tilt;
let zoom = 1;
let flash = 0;
let shockwaves = [];

let bgCanvas = null;
let glowSprite = null;
let auraGold = null;
let auraRose = null;

let pointerActive = false;
let dragging = false;
let dragDist = 0;
let lastPX = 0;

// ── 유틸 ─────────────────────────────────────────────────────
function clampV(v, a, b) {
  return v < a ? a : v > b ? b : v;
}

function lerpRGB(a, b, t) {
  t = clampV(t, 0, 1);
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

function radiusAt(y) {
  if (y <= Y_MIN || y >= Y_MAX) return 0;

  let r = 0;

  for (let i = 0; i < PROFILE.length - 1; i++) {
    const p0 = PROFILE[i];
    const p1 = PROFILE[i + 1];

    if (y >= p0[0] && y <= p1[0]) {
      const t = (y - p0[0]) / (p1[0] - p0[0]);
      r = p0[1] + (p1[1] - p0[1]) * t;
      break;
    }
  }

  return r;
}

// 표면적에 비례해서 y를 뽑기 위한 누적분포
const CDF = (() => {
  const samples = 700;
  const table = new Array(samples);
  let total = 0;

  for (let i = 0; i < samples; i++) {
    const y = Y_MIN + (i / (samples - 1)) * (Y_MAX - Y_MIN);
    total += Math.max(radiusAt(y), 16);
    table[i] = total;
  }

  return { samples, table, total };
})();

function sampleProfileY() {
  const r = Math.random() * CDF.total;
  let lo = 0;
  let hi = CDF.samples - 1;

  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (CDF.table[mid] < r) lo = mid + 1;
    else hi = mid;
  }

  return Y_MIN + (lo / (CDF.samples - 1)) * (Y_MAX - Y_MIN);
}

// ── 3D 형태 생성 ─────────────────────────────────────────────
function surfacePoint() {
  const y = sampleProfileY();
  const a = Math.random() * Math.PI * 2;
  let r = radiusAt(y);

  // 골드 넥의 세로 플루팅(홈) — 참조 이미지의 물결 리브
  if (y > -160 && y < 0) {
    r *= 1 + 0.045 * Math.sin(a * 14 + Math.sin(y * 0.05) * 0.6);
  }

  r = Math.max(0.5, r + (Math.random() - 0.5) * 1.6);

  return {
    x: Math.cos(a) * r,
    y,
    z: Math.sin(a) * r,
  };
}

// 병을 감아 도는 나선 리본 — 회전이 눈에 보이게 만드는 핵심
function helixPoint() {
  const y = 10 + Math.random() * 195; // 유리 몸통 구간
  const t = (y - 10) / 195;
  const ribbon = Math.floor(Math.random() * RIBBONS);
  const phase = (ribbon / RIBBONS) * Math.PI * 2;
  const turns = 0.92 + ribbon * 0.055;
  const theta = phase + t * Math.PI * 2 * turns + (Math.random() - 0.5) * 0.06;
  const r = radiusAt(y) + (Math.random() - 0.5) * 1.2;

  return {
    x: Math.cos(theta) * r,
    y: y + (Math.random() - 0.5) * 1.4,
    z: Math.sin(theta) * r,
  };
}

// 골드 넥의 세로 리브(ridge)를 따라 흐르는 입자
const RIDGES = 14;

function neckRidgePoint() {
  const k = Math.floor(Math.random() * RIDGES);
  const theta = (k / RIDGES) * Math.PI * 2 + (Math.random() - 0.5) * 0.09;
  const y = -158 + Math.random() * 158;
  const sway = 1 + 0.05 * Math.sin(y * 0.09 + k * 1.9);
  const r = radiusAt(y) * sway + (Math.random() - 0.5) * 0.8;

  return {
    x: Math.cos(theta) * r,
    y,
    z: Math.sin(theta) * r,
  };
}

// 병 안쪽의 액체
function liquidPoint() {
  const y = 18 + Math.random() * 192;
  const a = Math.random() * Math.PI * 2;
  const r = Math.sqrt(Math.random()) * radiusAt(y) * 0.82;

  return {
    x: Math.cos(a) * r,
    y,
    z: Math.sin(a) * r,
  };
}

// 바닥을 도는 먼지 링
function haloPoint() {
  const a = Math.random() * Math.PI * 2;
  const r = 108 + Math.pow(Math.random(), 1.4) * 84;

  return {
    x: Math.cos(a) * r,
    y: 238 + (Math.random() - 0.5) * 7,
    z: Math.sin(a) * r,
  };
}

// ── 파티클 ───────────────────────────────────────────────────
class Particle {
  constructor(home, kind) {
    this.hx = home.x;
    this.hy = home.y;
    this.hz = home.z;
    this.kind = kind;

    // 표면 법선 방향 (조명 계산용)
    const theta = Math.atan2(home.z, home.x);
    this.cTheta = Math.cos(theta);
    this.sTheta = Math.sin(theta);

    // 화면 밖에서 흩어진 채로 시작 → 로딩 시 모여드는 인트로
    this.px = Math.random() * width;
    this.py = Math.random() * height;
    this.vx = (Math.random() - 0.5) * 2.4;
    this.vy = (Math.random() - 0.5) * 2.4;

    this.phase = Math.random() * Math.PI * 2;
    this.tw = 1.1 + Math.random() * 1.9;
    this.scatterUntil = 0;

    this.depth01 = 1;
    this.shade = 1;
    this.sizeScale = 1;

    this.setStyle(kind);
  }

  setStyle(kind) {
    let base;
    let alpha;
    let size;
    let glow;

    switch (kind) {
      case "helix":
        base = PAL.helix;
        alpha = 0.5 + Math.random() * 0.32;
        size = 1.1 + Math.random() * 1.3;
        glow = 0.5;
        break;

      case "ridge":
        base = PAL.ridge;
        alpha = 0.55 + Math.random() * 0.32;
        size = 1.0 + Math.random() * 1.0;
        glow = 0.6;
        break;

      case "liquid":
        base = PAL.liquid;
        alpha = 0.16 + Math.random() * 0.24;
        size = 0.8 + Math.random() * 1.0;
        glow = 0.12;
        break;

      case "sparkle":
        base = PAL.spark;
        alpha = 0.7 + Math.random() * 0.3;
        size = 1.3 + Math.random() * 1.7;
        glow = 1;
        break;

      case "halo":
        base = PAL.halo;
        alpha = 0.12 + Math.random() * 0.2;
        size = 0.7 + Math.random() * 1.1;
        glow = 0.1;
        break;

      default:
        if (this.hy < -163) {
          // 큰 진주 스토퍼
          base = PAL.spark;
          alpha = 0.7 + Math.random() * 0.28;
          size = 1.3 + Math.random() * 1.5;
          glow = 1;
        } else if (this.hy < 0) {
          // 트럼펫형 골드 넥
          base = PAL.neck;
          alpha = 0.38 + Math.random() * 0.3;
          size = 0.95 + Math.random() * 1.0;
          glow = 0.26;
        } else if (this.hy > 212) {
          // 바닥의 투명 유리 풋
          base = PAL.base;
          alpha = 0.08 + Math.random() * 0.12;
          size = 0.8 + Math.random() * 0.7;
          glow = 0.02;
        } else {
          // 앰버 몸통: 위에서 아래로 골드 그라데이션
          const t = clampV(this.hy / 212, 0, 1);
          base = lerpRGB(PAL.bodyTop, PAL.bodyDeep, t);
          alpha = 0.26 + Math.random() * 0.28;
          size = 0.9 + Math.random() * 1.15;
          glow = 0.06;
        }
        break;
    }

    this.alpha = alpha;
    this.size = size;
    this.glow = glow;
    this.glint = kind === "sparkle" && Math.random() < 0.45;

    const j = 0.92 + Math.random() * 0.16;
    this.colorStr = `rgb(${Math.round(clampV(base[0] * j, 0, 255))},${Math.round(
      clampV(base[1] * j, 0, 255)
    )},${Math.round(clampV(base[2] * j, 0, 255))})`;
  }

  update(cx, cy, scale, cosA, sinA, cosX, sinX, t, now, dt) {
    // 1) 3D 회전 (Y축 자전 → X축 카메라 기울기)
    let x = this.hx * cosA + this.hz * sinA;
    let z = -this.hx * sinA + this.hz * cosA;
    const y = this.hy * cosX - z * sinX;
    z = this.hy * sinX + z * cosX;

    // 2) 원근 투영
    const persp = CFG.fov / (CFG.fov - z);
    const tx = cx + x * scale * persp;
    const ty = cy + y * scale * persp;

    // 3) 힘: 스프링
    const scattering = now < this.scatterUntil;
    const k = scattering ? 0.008 : CFG.spring;
    let fx = (tx - this.px) * k;
    let fy = (ty - this.py) * k;

    // 4) 힘: 공기 저항
    fx -= this.vx * CFG.damping;
    fy -= this.vy * CFG.damping;

    // 5) 힘: 유동장 (저렴한 의사 커럴 노이즈)
    const flowK = scattering ? 0.34 : CFG.flow;
    const ang =
      (Math.sin(this.px * 0.0075 + t * 0.7) +
        Math.cos(this.py * 0.009 - t * 0.55)) *
      Math.PI;
    fx += Math.cos(ang) * flowK;
    fy += Math.sin(ang) * flowK;

    // 6) 힘: 마우스 척력
    if (pointerActive) {
      const dx = this.px - mouseX;
      const dy = this.py - mouseY;
      const d2 = dx * dx + dy * dy;
      const r2 = CFG.repelRadius * CFG.repelRadius;

      if (d2 < r2 && d2 > 1) {
        const d = Math.sqrt(d2);
        const f = (1 - d / CFG.repelRadius) * CFG.repelStrength;
        fx += (dx / d) * f;
        fy += (dy / d) * f;
      }
    }

    // 7) 적분
    this.vx = (this.vx + fx * dt) * 0.992;
    this.vy = (this.vy + fy * dt) * 0.992;

    const v2 = this.vx * this.vx + this.vy * this.vy;
    if (v2 > CFG.maxVelocity * CFG.maxVelocity) {
      const s = CFG.maxVelocity / Math.sqrt(v2);
      this.vx *= s;
      this.vy *= s;
    }

    this.px += this.vx * dt;
    this.py += this.vy * dt;

    // 8) 깊이 & 조명
    this.depth01 = clampV((persp - 0.84) / 0.38, 0, 1);

    const nx = this.cTheta * cosA + this.sTheta * sinA;
    const nz = this.sTheta * cosA - this.cTheta * sinA;
    const dot = -0.38 * nx + 0.92 * nz;
    const lit = 0.38 + 0.62 * Math.max(0, dot);

    this.shade =
      (0.3 + 0.7 * this.depth01) * (0.55 + 0.45 * lit);
    this.sizeScale = 0.8 + 0.45 * this.depth01;
  }

  display(ctx, t) {
    const tw = 0.72 + 0.28 * Math.sin(t * this.tw + this.phase);
    const a = this.alpha * this.shade * tw;
    if (a <= 0.012) return;

    const s = Math.max(0.9, this.size * this.sizeScale);

    if (this.glow > 0) {
      const g = s * (7 + 7 * this.glow) * (0.75 + 0.5 * this.depth01);
      ctx.globalAlpha = Math.min(0.8, a * 0.4 * this.glow);
      ctx.drawImage(glowSprite, this.px - g / 2, this.py - g / 2, g, g);
    }

    ctx.globalAlpha = Math.min(1, a);
    ctx.fillStyle = this.colorStr;
    ctx.fillRect(this.px - s / 2, this.py - s / 2, s, s);

    if (this.glint) {
      const L = s * 4.2;
      ctx.globalAlpha = Math.min(1, a * 0.4);
      ctx.fillRect(this.px - L / 2, this.py - 0.5, L, 1);
      ctx.fillRect(this.px - 0.5, this.py - L / 2, 1, L);
    }
  }
}

// ── 스프라이트 & 배경 ────────────────────────────────────────
function makeSprite(size, stops) {
  const cv = document.createElement("canvas");
  cv.width = cv.height = size;
  const g = cv.getContext("2d");
  const grd = g.createRadialGradient(
    size / 2,
    size / 2,
    0,
    size / 2,
    size / 2,
    size / 2
  );

  for (const [pos, col] of stops) grd.addColorStop(pos, col);

  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  return cv;
}

function buildSprites() {
  glowSprite = makeSprite(64, [
    [0, "rgba(255,246,226,1)"],
    [0.22, "rgba(255,208,164,0.7)"],
    [0.55, "rgba(255,150,120,0.16)"],
    [1, "rgba(255,140,110,0)"],
  ]);

  auraGold = makeSprite(256, [
    [0, "rgba(255,178,112,0.85)"],
    [0.35, "rgba(255,138,92,0.28)"],
    [0.7, "rgba(190,92,80,0.06)"],
    [1, "rgba(0,0,0,0)"],
  ]);

  auraRose = makeSprite(256, [
    [0, "rgba(255,150,96,0.66)"],
    [0.4, "rgba(226,112,68,0.18)"],
    [1, "rgba(0,0,0,0)"],
  ]);
}

function buildBackground() {
  bgCanvas = document.createElement("canvas");
  bgCanvas.width = Math.max(1, Math.floor(width));
  bgCanvas.height = Math.max(1, Math.floor(height));

  const b = bgCanvas.getContext("2d");
  const cx = width / 2;
  const cy = height * 0.5;
  const maxDim = Math.max(width, height);

  // 세로 그라데이션
  let g = b.createLinearGradient(0, 0, 0, height);
  g.addColorStop(0, "#0c0812");
  g.addColorStop(0.45, "#0a070d");
  g.addColorStop(1, "#050406");
  b.fillStyle = g;
  b.fillRect(0, 0, width, height);

  // 중앙의 따뜻한 빛
  g = b.createRadialGradient(cx, cy, 0, cx, cy, maxDim * 0.62);
  g.addColorStop(0, "rgba(120,62,48,0.34)");
  g.addColorStop(0.42, "rgba(62,34,34,0.14)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  b.fillStyle = g;
  b.fillRect(0, 0, width, height);

  // 브랜드 링
  b.strokeStyle = "rgba(230,190,140,0.035)";
  b.lineWidth = 1;
  for (let i = 0; i < 5; i++) {
    b.beginPath();
    b.arc(cx, cy, maxDim * (0.14 + i * 0.075), 0, Math.PI * 2);
    b.stroke();
  }

  // 비네트
  g = b.createRadialGradient(
    cx,
    height * 0.5,
    maxDim * 0.2,
    cx,
    height * 0.5,
    maxDim * 0.78
  );
  g.addColorStop(0, "rgba(0,0,0,0)");
  g.addColorStop(0.65, "rgba(0,0,0,0.28)");
  g.addColorStop(1, "rgba(0,0,0,0.86)");
  b.fillStyle = g;
  b.fillRect(0, 0, width, height);

  // 정적 필름 그레인
  b.globalAlpha = 0.05;
  for (let i = 0; i < 5200; i++) {
    const v = 120 + Math.random() * 120;
    b.fillStyle = `rgb(${v},${v},${v})`;
    b.fillRect(Math.random() * width, Math.random() * height, 1, 1);
  }
  b.globalAlpha = 1;
}

// ── 파티클 생성 ──────────────────────────────────────────────
function spawnParticles() {
  particles.length = 0;

  const count = Math.round(
    clampV((width * height) / 330, 2500, 4800)
  );

  const nShell = Math.round(count * 0.55);
  const nHelix = Math.round(count * 0.17);
  const nRidge = Math.round(count * 0.06);
  const nLiquid = Math.round(count * 0.09);
  const nSparkle = Math.round(count * 0.05);
  const nHalo = count - nShell - nHelix - nRidge - nLiquid - nSparkle;

  for (let i = 0; i < nShell; i++) {
    particles.push(new Particle(surfacePoint(), "shell"));
  }
  for (let i = 0; i < nHelix; i++) {
    particles.push(new Particle(helixPoint(), "helix"));
  }
  for (let i = 0; i < nRidge; i++) {
    particles.push(new Particle(neckRidgePoint(), "ridge"));
  }
  for (let i = 0; i < nLiquid; i++) {
    particles.push(new Particle(liquidPoint(), "liquid"));
  }
  for (let i = 0; i < nSparkle; i++) {
    particles.push(new Particle(surfacePoint(), "sparkle"));
  }
  for (let i = 0; i < nHalo; i++) {
    particles.push(new Particle(haloPoint(), "halo"));
  }
}

// ── 셋업 / 루프 ─────────────────────────────────────────────
function setup() {
  const c = createCanvas(windowWidth, windowHeight);
  pixelDensity(1);

  c.elt.addEventListener("pointerenter", () => (pointerActive = true));
  c.elt.addEventListener("pointerleave", () => (pointerActive = false));

  buildSprites();
  buildBackground();
  spawnParticles();

  frameRate(60);
}

function draw() {
  const now = millis();
  const t = now / 1000;
  const dt = clampV(deltaTime / 16.667, 0.4, 2);

  // 자전 & 관성
  spinVel *= Math.pow(0.94, dt);
  rotation += (CFG.spin + spinVel) * dt;

  // 마우스 높이에 따른 미세한 카메라 기울기
  const tiltTarget = CFG.tilt + (mouseY / height - 0.5) * 0.06;
  tilt += (tiltTarget - tilt) * 0.06 * dt;

  const ctx = drawingContext;
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;

  if (bgCanvas && bgCanvas.width === Math.floor(width) && bgCanvas.height === Math.floor(height)) {
    ctx.drawImage(bgCanvas, 0, 0);
  } else {
    buildBackground();
    ctx.drawImage(bgCanvas, 0, 0);
  }

  const cx = width / 2;
  const cy = height * 0.5;
  const scale =
    Math.min(height * 0.00127, width * 0.00255) *
    zoom *
    (1 + Math.sin(t * 0.7) * 0.006);

  // ── 빛무리 ──
  ctx.globalCompositeOperation = "lighter";

  const maxDim = Math.max(width, height);
  const pulse = 0.14 + 0.04 * Math.sin(t * 0.9) + flash * 0.25;
  let s1 = maxDim * 0.95;
  ctx.globalAlpha = pulse;
  ctx.drawImage(auraGold, cx - s1 / 2, cy - s1 / 2, s1, s1);

  let s2 = maxDim * 0.55;
  ctx.globalAlpha = pulse * 0.75;
  ctx.drawImage(auraRose, cx - s2 / 2, cy - s2 * 0.55, s2, s2);

  const fw = maxDim * 0.7;
  const fh = fw * 0.22;
  ctx.globalAlpha = 0.34 + flash * 0.4;
  ctx.drawImage(
    auraGold,
    cx - fw / 2,
    cy + 238 * scale - fh / 2,
    fw,
    fh
  );

  // ── 파티클 ──
  const cosA = Math.cos(rotation);
  const sinA = Math.sin(rotation);
  const cosX = Math.cos(tilt);
  const sinX = Math.sin(tilt);

  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    p.update(cx, cy, scale, cosA, sinA, cosX, sinX, t, now, dt);
    p.display(ctx, t);
  }

  // ── 충격파 링 ──
  for (let i = shockwaves.length - 1; i >= 0; i--) {
    const sw = shockwaves[i];
    sw.r += 16 * dt;
    sw.life -= 0.022 * dt;

    if (sw.life <= 0) {
      shockwaves.splice(i, 1);
      continue;
    }

    ctx.globalAlpha = sw.life * 0.35;
    ctx.strokeStyle = "rgba(255,196,150,1)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(cx, cy, sw.r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // ── 마우스 인터랙션 링 ──
  if (pointerActive) {
    const pr = 12 + Math.sin(t * 3) * 2.5;
    ctx.globalAlpha = 0.16;
    ctx.strokeStyle = "rgba(255,210,170,1)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(mouseX, mouseY, pr, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;
  flash *= Math.pow(0.9, dt);
}

// ── 인터랙션 ────────────────────────────────────────────────
function burst() {
  const cx = width / 2;
  const cy = height * 0.5;
  const now = millis();

  for (const p of particles) {
    let dx = p.px - cx;
    let dy = p.py - cy;
    let d = Math.sqrt(dx * dx + dy * dy);

    if (d < 12) {
      const a = Math.random() * Math.PI * 2;
      dx = Math.cos(a);
      dy = Math.sin(a);
      d = 1;
    }

    const power = 7 + Math.random() * 14;
    p.vx += (dx / d) * power + (Math.random() - 0.5) * 4;
    p.vy += (dy / d) * power + (Math.random() - 0.5) * 4;
    p.scatterUntil = now + 900 + Math.random() * 1100;
  }

  shockwaves.push({ r: 36, life: 1 });
  flash = 1;
}

function mousePressed() {
  pointerActive = true;
  dragging = true;
  dragDist = 0;
  lastPX = mouseX;
}

function mouseDragged() {
  pointerActive = true;

  const dx = mouseX - lastPX;
  dragDist += Math.abs(dx) + Math.abs(mouseY - pmouseY);

  rotation += dx * 0.006;
  spinVel = clampV(spinVel + dx * 0.0014, -0.16, 0.16);

  lastPX = mouseX;
}

function mouseReleased() {
  dragging = false;

  if (dragDist < 9) burst();
}

function mouseMoved() {
  pointerActive = true;
}

function mouseWheel(event) {
  zoom = clampV(zoom * (1 - event.delta * 0.0006), 0.72, 1.5);
  return false;
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
  buildBackground();
}
