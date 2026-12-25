"use strict";

// Orthographic microscope: rotate the water volume around the vertical
// axis, then depth-sort specimens and focus relative to the camera target.
const ChamberView = (() => {
  const {sin, cos, abs, min, max, PI, hypot, atan2} = Math;
  const {W, H, D} = Chamber;
  const {oval, line, paint, radial} = Specimens;
  const {TAU, clamp} = Pond;
  const random = Pond.random(883);
  const motes = Array.from({length: 460}, () => ({x: W * random(), y: H * random(), z: D * random()}));
  const shell = "#ffefbc";
  const organ = "#fca575";
  const silver = "#c7fafa";
  const red = "#ff7974";
  const glow = "#ffce69";

  function tissue(g, path, color) {
    paint(g, path, color + "28", color + "e8", 1.25);
    g.save(); g.clip(path);
    g.fillStyle = radial(g, -24, -45, 122, [[0, color + "42"], [0.64, color + "0a"], [1, color + "34"]]);
    g.fillRect(-130, -130, 260, 260);
    const rand = Pond.random(175);
    for (let i = 0; i < 58; i++) paint(g, oval(rand() * 200 - 100, rand() * 116 - 58, 0.45 + rand() * 1.9), color + "8e");
    g.restore();
  }

  function stem(g, x, y, a, b, X, Y, color, width = 1) {
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(a, b, X, Y);
    g.strokeStyle = color; g.lineWidth = width; g.stroke();
  }

  function eye(g, x, y, r) {
    paint(g, oval(x, y, r), "#120e17", "#f9ac62", 1.6);
    paint(g, oval(x - 0.3 * r, y - 0.34 * r, r * 0.27), "#fff2bc");
  }

  function eggs(g, c, x, y) {
    const f = min(1, c.brood.mass / (c.s.quota * 0.55));
    if (!f) return;
    const d = c.development, X = x + 7, Y = y + 7;
    paint(g, oval(X, Y, 6 + f * 10, 5 + f * 8, -0.4), "#cfb8487c", shell, 1);
    if (d < 0.42) {
      const cells = 2 ** Math.floor(9 * d);
      for (let j = 0; j < cells; j++) {
        const a = TAU * j / cells, radius = cells === 1 ? 0 : 7;
        paint(g, oval(X + radius * cos(a), Y + radius * sin(a), 8 * f / Math.sqrt(cells)), "#ffe09eab", shell, 0.6);
      }
    } else {
      stem(g, X - 9, Y + 6, X - 4, Y - 10, X + 8, Y - 3, "#ffe1b7", 6);
      if (d > 0.6) eye(g, X + 7, Y - 4, 2.4);
      if (d > 0.74) for (let j = 0; j < 3; j++)
        line(g, X + j * 3, Y, X + 6 + j * 2, Y + 6 + sin(c.beat + j), shell, 1);
    }
  }

  function antenna(g, x, y, length, beat, color) {
    const angle = -0.94 + 0.46 * sin(beat), bend = 11 * sin(beat);
    const X = x + length * 0.68 * cos(angle), Y = y + length * 0.68 * sin(angle);
    line(g, x, y, X, Y, color, 3);
    paint(g, oval(X, Y, 2.6), color, shell, 0.8);
    for (const side of [-1, 1]) {
      const a = angle - 0.64 + side * 0.61 + 0.27 * sin(beat - 0.9);
      const tip = X + length * 0.61 * cos(a), top = Y + length * 0.61 * sin(a);
      line(g, X, Y, tip, top, color, 1.9);
      for (let j = 0; j < 5; j++) {
        const f = 0.17 + j / 5, tx = X * (1 - f) + tip * f, ty = Y * (1 - f) + top * f;
        stem(g, tx, ty, tx + side * 14, ty - 8, tx + side * 29 + bend * 0.5, ty - 26, color + "ac", 0.76);
      }
    }
  }

  function flea(g, c) {
    const t = c.beat;
    antenna(g, 58, -28, 59, t + 1, "#bea174");
    const valve = new Path2D("M-122 52 Q-86 36 -85 8 C-87 -55 -30 -72 34 -47 Q64 -65 89 -38 Q111 -16 83 1 L68 6 L63 23 Q44 15 41 7 Q43 59 -31 51 Q-79 39 -122 52Z");
    tissue(g, valve, shell);
    stem(g, -90, 28, 3, 83, 48, -4, "#fff6c6b5", 2);
    stem(g, -84, 22, -51, -88, 60, -11, "#ffe79888", 1);
    for (let j = 0; j < 5; j++) {
      const x = 31 - j * 18, f = sin(t * 1.85 - j * 0.7);
      for (let i = 0; i < 10; i++) stem(g, x, 0, x - 5 + f * 7, 17, x - 15 + i * 2 + f * 12, 35 + i % 3, shell + "a6", 0.83);
      paint(g, oval(x, 3, 6, 10, f * 0.6), "#feb9798c", shell, 0.8);
    }
    const gut = new Path2D("M56 12 Q47 -22 29 -19 Q-12 -14 -79 21");
    paint(g, gut, null, "#784b2b", 8);
    paint(g, gut, null, c.gut.mass ? "#b9cb58" : "#efba6e", 4.5);
    for (let j = 0; j < 22; j++) {
      const a = t * 0.09 + j * 2.4;
      paint(g, oval(-15 + cos(a) * 61, -4 + sin(a) * 36, 1.25), "#fff7cab0");
    }
    eggs(g, c, -47, -35);
    const pulse = 1 + 0.19 * sin(c.heart);
    paint(g, oval(9, -36, 12 * pulse, 6 * pulse, 0.23), red + "c4", "#ffe5a1", 1.4);
    eye(g, 73 + cos(t * 0.3) * 2, -24, 12);
    antenna(g, 51, -20, 64, t, shell);
    if (c.molt) paint(g, valve, null, "#ffffffbb", 5);
  }

  function copepod(g, c) {
    const t = c.beat;
    if (c.stage === "Nauplius") {
      tissue(g, oval(0, 0, 72, 51), silver);
      eye(g, 44, 0, 10);
      for (const side of [-1, 1]) for (let j = 0; j < 3; j++) {
        const x = 46 - 40 * j, f = sin(t - j);
        const elbow = x + 22 * f;
        line(g, x, 28 * side, elbow, 68 * side, silver, 5);
        line(g, elbow, 68 * side, elbow - 27, (88 + f * 9) * side, silver, 3);
        for (let k = 0; k < 4; k++) line(g, elbow - 27, (88 + f * 9) * side, elbow - 54 + k * 9, 108 * side, shell, 1);
      }
      return;
    }
    for (const side of [-1, 1]) {
      g.save(); g.scale(1, side);
      const v = 1 + 0.06 * sin(t);
      for (let j = 0; j < 8; j++) {
        const x = 57 - j * 15, y = v * (16 + 6 * j);
        line(g, x, y, x - 15, y + 6 * v, silver, 2.6 - j * 0.2);
        line(g, x, y, x - 10, y + 17, silver + "9c", 0.8);
      }
      for (let j = 0; j < 5; j++) {
        const x = 34 - j * 15, tip = x - 22 + 10 * sin(t - j);
        const hinge = x + 8 * sin(t - j - 0.8);
        line(g, x, 12, hinge, 28, silver, 3);
        line(g, hinge, 28, tip, 43, silver, 2);
        paint(g, oval(hinge, 28, 2.6), "#96b7ee", silver, 0.6);
        for (let k = 0; k < 4; k++) line(g, tip, 43, tip - 18 + k * 4, 57, silver + "80", 0.8);
      }
      for (let k = 0; k < 4; k++) line(g, -87, 5, -135, 9 + k * 4, silver + "b4", 1);
      g.restore();
    }
    for (let i = 0; i < 8; i++) {
      const x = -84 + 15 * i;
      tissue(g, oval(x, 0, 12, 7 + 0.45 * i * i), "#bddafa");
    }
    tissue(g, new Path2D("M12 -32 Q85 -41 90 0 Q85 41 12 32 Q25 0 12 -32Z"), silver);
    paint(g, oval(10, 0, 53, 5), c.gut.mass ? "#adcf80a9" : "#faac7570");
    eye(g, 74, 0, 7);
    eggs(g, c, -58, -10);
    if (c.epibiont.mass) {
      const count = min(5, Math.ceil(c.epibiont.mass / 0.018));
      for (let j = 0; j < count; j++) {
        const x = -28 + j * 12, bend = 4 * sin(t * 0.23 + j);
        const y = -47 - 6 * sin(j * 4) + (c.nextFilter > c.age + 1 ? 9 : 0);
        stem(g, x, -14, x + bend * 2, -35, x + bend, y, "#dfffe6", 1.4);
        paint(g, oval(x + bend, y - 4, 5, 8), "#90ffcfba", "#ddfff5", 1);
        paint(g, oval(x + bend, y - 11, 7, 2 + sin(t)), "#d1fff7");
      }
    }
  }

  function polyp(g, c) {
    tissue(g, new Path2D("M-100 -12 Q-38 -7 42 -21 Q70 -25 88 0 Q70 25 42 21 Q-38 7 -100 12Z"), "#a7efac");
    paint(g, oval(24, 0, 45, 12), c.gut.mass ? "#ceac70ae" : "#76b88457");
    for (let j = 0; j < 160 * c.partner.mass; j++) {
      const x = 77 * sin(j * 13.17);
      paint(g, oval(x, (j % 2 ? 1 : -1) * (8 + 3 * sin(j * 3.41) + (x + 77) / 32), 1.9), "#c0fb6a", "#4a945d", 0.5);
    }
    paint(g, oval(-96, 0, 6, 19), "#e0fac9a0");
    if (c.brood.mass) {
      const d = min(1, c.brood.mass / (c.s.quota * 0.65)) * (0.32 + 0.68 * c.development);
      stem(g, -31, 6, -35, 37 * d, 8 * d - 20, 71 * d, "#a7efaca8", 14);
      if (c.development > 0.5) for (let j = -2; j <= 2; j++) line(g, 8 * d - 20, 71 * d, -13 + j * 11 * d, 93 * d, "#d3ffbc", 1.5);
    }
  }

  function crawler(g, c) {
    const k = c.kind, t = c.beat, tone = c.s.color;
    if (k === 6) {
      const y = j => 14 * sin(j * 0.056 - t);
      for (let j = -100; j < 100; j += 2) {
        const r = min(10, 2 + (j + 100) * 0.32, 5 + 100 - j);
        line(g, j, y(j), j + 2, y(j + 2), tone + "72", r * 2);
        line(g, j, y(j), j + 2, y(j + 2), j > 62 ? organ : "#8d8a48", r * 0.62);
        for (const side of [-1, 1]) line(g, j, y(j) + side * r, j + 2, y(j + 2) + side * r, shell, 0.9);
      }
      paint(g, oval(64, y(64), 8, 4 + 2 * sin(t * 3)), "#ffe7cc");
      return;
    }
    const extension = c.attached ? 1 : 0.82 + 0.14 * cos(t * 0.5);
    g.scale(extension, 1);
    if (k === 7) {
      for (let j = 0; j < 7; j++) tissue(g, oval(-77 + j * 20, 0, 19, 12 + 14 * sin(j * 0.47)), tone);
      for (const side of [-1, 1]) {
        line(g, -85, 0, -114, side * 12, tone, 4);
        const y = side * (c.attached ? 19 : 8);
        tissue(g, oval(69, y, 19, c.attached ? 20 : 8), tone);
        if (c.attached) for (let j = -13; j <= 13; j++) line(g, 84, y + j, 105 + 4 * cos(t + j), y + j * 1.42 + 5 * sin(t + j), "#fffedc", 0.95);
      }
    } else {
      tissue(g, new Path2D("M-84 -10 Q-28 -39 46 -19 C76 -46 114 -10 92 17 Q76 35 46 19 Q-26 39 -84 10Z"), tone);
      for (const side of [-1, 1]) {
        line(g, -77, 0, -106, side * 22, tone, 5);
        for (let i = -15; i <= 12; i++) {
          const x = i * 5;
          line(g, x, 19 * side, x - 9, (26 + 4 * sin(i + t)) * side, tone, 1);
        }
      }
    }
    paint(g, oval(-9, 0, 42, 10), c.gut.mass ? "#9bce6ea0" : "#c37448ba", shell, 1);
    paint(g, oval(45, 0, 11, 7 + 3 * sin(t)), "#ffdda8");
  }

  function animal(g, c) {
    if (c.kind === 9) flea(g, c);
    else if (c.kind === 8) copepod(g, c);
    else if (c.kind === 10) polyp(g, c);
    else crawler(g, c);
  }

  function litter(g, tank) {
    const {leaf, fungus} = tank;
    if (!leaf.mass) return;
    const ratio = min(1, leaf.mass / 18);
    const blade = new Path2D("M-349 0 Q-178 -129 0 -84 Q158 -106 344 0 Q226 74 101 72 Q-111 128 -349 0Z");
    g.save();
    g.globalAlpha *= 0.3 + 0.7 * ratio;
    paint(g, blade, "#a66a2ea9", "#e3b667", 2.6);
    g.clip(blade);
    for (let j = -9; j <= 9; j++) {
      for (const side of [-1, 1]) stem(g, j * 32, 0, 90 + j * 32, 24 * side, 134 + j * 32, 100 * side, "#ffca746e", 3);
    }
    const rand = Pond.random(104);
    for (let j = 0; j < 95 * (1 - ratio); j++) paint(g, oval(rand() * 690 - 345, rand() * 180 - 90, rand() * 19, rand() * 12), "#061f25bb");
    line(g, -342, 0, 331, 0, "#ffdb95", 4);
    g.restore();
    g.beginPath();
    for (const [x, y, X, Y] of fungus.branches) { g.moveTo(x, y); g.lineTo(X, Y); }
    g.strokeStyle = "#fff2cbce"; g.lineWidth = min(3, fungus.mass * 2.2); g.stroke();
    for (const p of fungus.tips) paint(g, oval(p.x, p.y, 3), "#ffebdb");
  }

  const mineral = ["#a3d1dc", "#bf9f89", "#ab7854", "#ffd391", "#e37f46"];
  function stone(g, p) {
    g.rotate(p.angle);
    const color = mineral[p.kind];
    const path = new Path2D();
    for (let j = 0; j < 7; j++) {
      const a = j * TAU / 7, r = p.r * (0.8 + 0.2 * sin(j * 14 + p.angle));
      path.lineTo(r * cos(a), 0.72 * r * sin(a));
    }
    path.closePath();
    paint(g, path, color + "55", color + "b8", 1.8);
    if (p.kind === 1) for (let j = -2; j <= 2; j++) line(g, -p.r / 2, 4 * j, p.r / 2, 4 * j, "#ffeece88", 1);
    else line(g, -p.r * 0.53, p.r * 0.22, p.r * 0.35, -p.r * 0.42, color + "85", 2);
  }

  class Camera {
    constructor() {
      this.angle = 0;
      this.focus = 0;
      this.vectors = false;
      this.defocus = document.createElement("canvas");
      this.defocus.width = 1200; this.defocus.height = 676;
      this.home();
    }
    home() {
      this.center = {x: W / 2, y: H / 2, z: D / 2};
      this.zoom = 1;
      this.focus = this.angle = 0;
    }
    project(p) {
      const dx = p.x - this.center.x, dz = p.z - this.center.z;
      return {x: 600 + this.scale * (dx * this.cos + dz * this.sin), y: 338 + this.scale * (p.y - this.center.y),
        depth: dz * this.cos - dx * this.sin};
    }
    pick(x, y) {
      let best = Infinity, hit;
      for (const q of this.hits) {
        const d = hypot(x - q.x, y - q.y) / max(12, q.radius);
        if (d <= 1.2 && d + q.blur * 0.4 < best) { hit = q.c; best = d + q.blur * 0.4; }
      }
      return hit;
    }
    draw(canvas, tank, chosen, marked) {
      const screen = canvas.getContext("2d"), plane = this.defocus.getContext("2d");
      let g = screen;
      this.scale = 0.36 * this.zoom;
      this.cos = cos(this.angle); this.sin = sin(this.angle);
      const z = this.scale, t = tank.time;
      const wash = g.createLinearGradient(0, 0, 0, 676);
      wash.addColorStop(0, tank.light > 0.2 ? "#184d52" : "#102b3c");
      wash.addColorStop(0.45, "#072b34"); wash.addColorStop(1, "#03181e");
      g.fillStyle = wash; g.fillRect(0, 0, 1200, 676);
      g.lineCap = "round"; g.lineJoin = "round";
      for (const p of motes) {
        const v = tank.flow(p, {});
        const q = this.project({x: p.x + v.u * sin(t * 0.3), y: p.y + v.v * sin(t * 0.3), z: p.z});
        g.fillStyle = "#d4fbf651"; g.fillRect(q.x, q.y, 2, 2);
      }
      if (this.vectors) for (let x = 100; x < W; x += 150) for (let y = 80; y < H; y += 150) {
        const p = {x, y, z: this.center.z}, v = tank.flow(p, {}), q = this.project(p);
        const b = this.project({x: x + 1.4 * v.u, y: y + 1.4 * v.v, z: p.z + 1.4 * v.w});
        line(g, q.x, q.y, b.x, b.y, "#9deed583", 1.6);
        paint(g, oval(b.x, b.y, 2.8), "#a4f6cd");
      }
      this.hits = [];
      const list = [];
      const push = (c, type, r) => {
        const q = this.project(c);
        if (q.x + 2 * r * z < 0 || q.x - 2 * r * z > 1200 || q.y + 2 * r * z < 0 || q.y - 2 * r * z > 676) return;
        const blur = min(1, abs(q.depth - this.focus) * (0.00135 + 0.00035 * this.zoom));
        if (blur === 1 && this.zoom > 6 && abs(q.depth - this.focus) > 1500 / this.zoom + r * 0.3) return;
        list.push({...q, c, type, radius: r * z, blur});
      };
      for (const p of tank.grains) push(p, "stone", p.r);
      if (tank.leaf.mass) push(tank.leaf, "leaf", 345);
      for (const b of tank.bubbles) push(b, "gas", 56 * Math.cbrt(b.gas));
      for (const c of tank.cells) push(c, "cell", c.r);
      list.sort((a, b) => a.depth - b.depth);
      // Blur the out-of-focus layers once, never each stroke of a moving
      // appendage. Keep the in-focus region sharp between these two passes.
      let layer = 0;
      const flush = () => {
        if (!layer) return;
        screen.save(); screen.filter = `blur(${min(5, 1.8 + this.zoom * 0.29)}px)`;
        screen.drawImage(this.defocus, 0, 0); screen.restore();
        plane.clearRect(0, 0, 1200, 676);
      };
      plane.lineCap = "round"; plane.lineJoin = "round";
      for (const q of list) {
        const {c, type, radius, blur} = q;
        const next = blur < 0.32 ? 0 : q.depth < this.focus ? -1 : 1;
        if (next !== layer) {
          flush(); layer = next; g = next ? plane : screen;
        }
        g.save(); g.translate(q.x, q.y);
        const focal = 1 - blur * 0.77;
        g.globalAlpha = focal;
        if (type === "cell") {
          this.hits.push(q);
          const tagged = (c.tag + c.brood.tag + c.gut.tag + (c.partner?.tag || 0) + (c.epibiont?.tag || 0)) /
            (c.mass + c.gut.mass + c.brood.mass + (c.partner?.mass || 0) + (c.epibiont?.mass || 0));
          if (marked) {
            if (tagged > 1e-7) paint(g, oval(0, 0, radius + 4), "#ffab2930", glow, 1 + 6 * sqrtUnit(tagged));
            else g.globalAlpha *= 0.31;
          }
          if (c.dormant) g.globalAlpha *= 0.38;
          if (radius < 3) {
            g.rotate(c.a);
            paint(g, oval(0, 0, max(1.75, radius), max(0.95, radius / 2)), c.s.color);
          } else {
            if (c.arms) for (const arm of c.arms) {
              let prev = this.project(arm[0]);
              for (let j = 1; j < arm.length; j++) {
                const tip = this.project(arm[j]);
                line(g, prev.x - q.x, prev.y - q.y, tip.x - q.x, tip.y - q.y, "#94eed6bb", max(0.8, radius * (0.055 - j * 0.003)));
                paint(g, oval(tip.x - q.x, tip.y - q.y, max(0.65, radius * 0.014)), "#d4f599");
                prev = tip;
              }
            }
            const u = cos(c.a) * cos(c.pitch) * this.cos + sin(c.pitch) * this.sin, v = sin(c.a) * cos(c.pitch);
            const a = c.kind === 10 ? -PI / 2 : c.kind === 5 || c.kind === 6 ? (u < 0 ? PI : 0) : atan2(v, u);
            g.rotate(a);
            g.scale(c.kind === 10 ? 1 : 0.66 + 0.34 * hypot(u, v), 0.92 + 0.08 * cos(c.roll));
            if (c.kind < 5) {
              const s = c.kind < 2 ? Pond.microbes.find(b => b.name === c.name) : Pond.types[c.name];
              if (c.kind < 2) g.scale(0.84 + c.mass / c.quota * 0.22, 1);
              Specimens.draw(g, {s, r: radius, x: 0, y: 0, a: 0, phase: c.phase, beat: c.beat, ext: 1, attached: c.attached || c.dormant}, t);
              if (c.gut.mass) paint(g, oval(0, 0, 0.21 * radius), organ + "c8", shell);
            } else {
              g.scale(radius / 100, radius / 100); animal(g, c);
            }
          }
        } else if (type === "gas") {
          paint(g, oval(0, 0, radius), "#b8fff523", silver, 1.3);
          paint(g, oval(radius * 0.33, -radius * 0.49, radius * 0.26, radius * 0.12, 0.55), "#f2ffff");
        } else {
          g.scale(z, z);
          if (type === "leaf") litter(g, tank);
          else stone(g, c);
        }
        g.restore();
      }
      flush();
      g = screen;
      g.font = "20px 'Trebuchet MS', sans-serif";
      if (chosen && !chosen.dead) {
        const target = this.project(chosen), r = max(12, chosen.r * z + 8);
        g.setLineDash([4, 8]);
        paint(g, oval(target.x, target.y, r), null, "#d0ffb9c2", 1.6);
        g.setLineDash([]);
        g.fillStyle = "#ddffcd";
        g.fillText(`${chosen.name}  #${chosen.id}`, clamp(target.x + 12, 12, 975), clamp(target.y - r - 9, 30, 632));
      }
      const unit = [500, 200, 100, 50, 20, 10, 5, 2, 1].find(n => n * z < 152);
      g.fillStyle = "#daffed"; g.fillText(`${unit} \u00b5m`, 22, 634);
      line(g, 22, 647, 22 + unit * z, 647, "#daffed", 3);
    }
  }
  const sqrtUnit = n => Math.sqrt(clamp(n, 0, 1));
  return {Camera};
})();
