const GROWTH_FRAMES = 160; // grow-in duration (60 frames ≈ 1 second)

const SWAY = {
  speed: 0.01, // how fast branches sway (higher = faster)
  degrees: 2.7, // how far they sway (0 = no sway at all)
  tipBoost: 0, // extra sway at the twigs compared with the trunk
};

const LEAN_STRENGTH = 0.07; // sex-ratio lean: 0 = always symmetric, 0.1 = strong lean

let PALETTE = {
  bg: [11, 13, 18],
  halo: [90, 190, 255],
  branch: [190, 240, 255],
  focusHalo: [255, 170, 220],
  focusCore: [255, 255, 255],
  petalHalo: [214, 92, 176],
  petalCore: [244, 143, 200],
};

function loadPalette() {
  const css = getComputedStyle(document.documentElement);

  const read = (name, fallback) => {
    const value = css.getPropertyValue(name).trim();
    const match = /^#([0-9a-f]{6})$/i.exec(value);

    if (!match) {
      console.warn(`${name} must be a 6-digit hex colour. Using default.`);
      return fallback;
    }

    const number = parseInt(match[1], 16);

    return [(number >> 16) & 255, (number >> 8) & 255, number & 255];
  };

  PALETTE = {
    bg: read("--tree-bg", PALETTE.bg),
    halo: read("--tree-halo", PALETTE.halo),
    branch: read("--tree-branch", PALETTE.branch),
    focusHalo: read("--tree-focus-halo", PALETTE.focusHalo),
    focusCore: read("--tree-focus-core", PALETTE.focusCore),
    petalHalo: read("--petal-halo", PALETTE.petalHalo),
    petalCore: read("--petal-core", PALETTE.petalCore),
  };
}

class LSystem {
  constructor(axiom, rules, iterations) {
    this.axiom = axiom;
    this.rules = rules;
    this.iterations = iterations;
    this.sentence = this.generate();
    this.levels = this.countLevels();
  }

  generate() {
    let sentence = this.axiom;

    for (let i = 0; i < this.iterations; i++) {
      sentence = this.expand(sentence);
    }

    return sentence;
  }

  expand(sentence) {
    return sentence
      .split("")
      .map((char) => this.rules[char] || char)
      .join("");
  }

  countLevels() {
    let depth = 0;
    let max = 0;

    for (const char of this.sentence) {
      if (char === "[") {
        depth++;
        max = Math.max(max, depth);
      }

      if (char === "]") depth--;
    }

    return max + 1;
  }
}

const lsystemCache = {};

function getLSystem(tree) {
  const key = tree.axiom + JSON.stringify(tree.rules) + tree.iterations;

  if (!lsystemCache[key]) {
    lsystemCache[key] = new LSystem(tree.axiom, tree.rules, tree.iterations);
  }

  return lsystemCache[key];
}

function growthProgress(age) {
  const t = constrain(age / GROWTH_FRAMES, 0, 1);

  return 1 - pow(1 - t, 3);
}

function regionForDepth(depth, levels) {
  const fraction = levels > 1 ? depth / (levels - 1) : 0;

  if (fraction < 0.15) return "trunk";
  if (fraction < 0.45) return "branch";
  if (fraction < 0.75) return "canopy";

  return "twig";
}

function modeFor(region, focus) {
  if (!focus) return "normal";
  if (focus === "glow") return "halo";

  return focus === region ? "focus" : "dim";
}

function drawLSystemTree(tree, growth, baseLength, options = {}) {
  const lsystem = getLSystem(tree);

  drawTreeSentence(lsystem, tree.params, growth, baseLength, options);
}

function drawTreeSentence(lsystem, params, growth, baseLength, options) {
  const sentence = lsystem.sentence;
  const reveal = growth * (lsystem.levels + 1);
  const stack = [];

  const { focus = null, onSegment = null, pg = null } = options;
  const time = options.time ?? frameCount;
  const g = pg || window;
  const lean = params.lean ?? 0;

  let x = 0;
  let y = 0;
  let angle = -HALF_PI;
  let depth = 0;
  let lengthScale = 1;

  for (let i = 0; i < sentence.length; i++) {
    const char = sentence[i];

    const staticJitter = map(
      noise(i * 0.1 + params.seed * 0.01, 0),
      0,
      1,
      -params.jitter,
      params.jitter,
    );

    const depthFraction = lsystem.levels > 1 ? depth / (lsystem.levels - 1) : 0;

    const sway =
      (noise(i * 0.05 + params.seed * 0.01 + 50, time * SWAY.speed) - 0.5) *
      2 *
      SWAY.degrees *
      (1 + SWAY.tipBoost * depthFraction);

    const wobble = staticJitter + sway;

    if (char === "F" || char === "X") {
      const t = constrain(reveal - depth, 0, 1);

      if (t <= 0) continue;

      const region = regionForDepth(depth, lsystem.levels);
      const length = baseLength * pow(0.8, depth) * lengthScale * t;
      const segmentAngle = angle + radians(wobble);

      const nextX = x + cos(segmentAngle) * length;
      const nextY = y + sin(segmentAngle) * length;

      const thickness = max(
        0.8,
        params.trunkThickness * pow(params.branchThickness, depth),
      );

      drawGlowBranch(
        g,
        x,
        y,
        nextX,
        nextY,
        thickness,
        params.glow,
        modeFor(region, focus),
      );

      if (onSegment) {
        onSegment({ x1: x, y1: y, x2: nextX, y2: nextY, thickness, region });
      }

      x = nextX;
      y = nextY;

      if (char === "X") {
        const size = params.petalSize * t;

        drawPetal(g, x, y, size, params.glow, modeFor("petal", focus));

        if (onSegment) {
          onSegment({
            x1: x,
            y1: y,
            x2: x,
            y2: y,
            thickness: size,
            region: "petal",
          });
        }
      }
    }

    if (char === "+") {
      angle += radians(params.canopyAngle + wobble * 0.5);
      lengthScale *= 1 + lean;
    }

    if (char === "-") {
      angle -= radians(params.canopyAngle + wobble * 0.5);
      lengthScale *= 1 - lean;
    }

    if (char === "[") {
      stack.push({ x, y, angle, depth, lengthScale });
      depth++;
    }

    if (char === "]") {
      const saved = stack.pop();

      if (saved) {
        x = saved.x;
        y = saved.y;
        angle = saved.angle;
        depth = saved.depth;
        lengthScale = saved.lengthScale;
      }
    }
  }
}

function drawGlowBranch(g, x1, y1, x2, y2, thickness, glow, mode = "normal") {
  g.noFill();
  g.strokeCap(ROUND);

  const fade = mode === "dim" ? 0.3 : 1;
  const boost = mode === "halo" ? 2.4 : 1;

  g.strokeWeight(thickness * 2.6 + 2 + (mode === "halo" ? 8 : 0));

  if (mode === "focus") {
    g.stroke(...PALETTE.focusHalo, 120);
  } else {
    g.stroke(...PALETTE.halo, (18 + glow * 60) * boost * fade);
  }

  g.line(x1, y1, x2, y2);

  g.strokeWeight(mode === "focus" ? thickness + 1.5 : thickness);

  if (mode === "focus") {
    g.stroke(...PALETTE.focusCore, 255);
  } else {
    g.stroke(...PALETTE.branch, 235 * fade);
  }

  g.line(x1, y1, x2, y2);
}

function drawPetal(g, x, y, size, glow, mode = "normal") {
  g.noStroke();

  const fade = mode === "dim" ? 0.3 : 1;
  const boost = mode === "halo" || mode === "focus" ? 1.8 : 1;
  const scaleUp = mode === "focus" ? 1.35 : 1;

  g.fill(...PALETTE.petalHalo, (30 + glow * 70) * boost * fade);
  g.circle(x, y, size * 2.4 * scaleUp);

  g.fill(...PALETTE.petalCore, 240 * fade);
  g.circle(x, y, size * scaleUp);
}