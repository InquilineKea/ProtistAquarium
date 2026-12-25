"use strict";

const Optics = (() => {
  const {paint, oval, line, radial} = Specimens;
  const {sin, cos, PI} = Math;

  function localFlow(g, water, x, y, radius, z) {
    const delta = radius / 5, v = {};
    g.lineWidth = 1.7 / z;
    g.strokeStyle = "#9dffeea6";
    g.beginPath();
    for (let j = -6; j <= 6; j++) {
      for (let i = -6; i <= 6; i++) {
        const px = x + i * delta, py = y + j * delta;
        if (py < 25 || py >= Pond.ground(px) || px < 25 || px > Pond.W - 25) continue;
        water.flow(px, py, v);
        const speed = Math.hypot(v.u, v.v);
        if (speed < 0.3) continue;
        const length = delta * Math.min(0.84, 0.1 + 0.18 * Math.log1p(speed));
        const dx = v.u * length / speed, dy = v.v * length / speed;
        g.moveTo(px, py); g.lineTo(px + dx, py + dy);
        g.lineTo(px + dx * 0.65 - dy * 0.24, py + dy * 0.65 + dx * 0.24);
        g.moveTo(px + dx, py + dy);
        g.lineTo(px + dx * 0.65 + dy * 0.24, py + dy * 0.65 - dx * 0.24);
      }
    }
    g.stroke();
  }

  function cellLabels(g, c, ox, oy, z, angle) {
    const scale = c.r * z / 100;
    function callout({x, y}, label, color, left, top) {
      const px = ox + scale * (x * cos(angle) - y * sin(angle));
      const py = oy + scale * (x * sin(angle) + y * cos(angle));
      const edge = left ? 34 : g.canvas.width - 34;
      const elbow = left ? 244 : g.canvas.width - 244;
      g.strokeStyle = color; g.lineWidth = 2;
      g.beginPath(); g.moveTo(px, py); g.lineTo(elbow, top); g.lineTo(edge, top); g.stroke();
      paint(g, oval(px, py, 5), color, "#06212e", 1.5);
      g.fillStyle = color; g.textAlign = left ? "left" : "right";
      g.fillText(label, edge, top - 12);
    }
    g.save();
    g.font = "bold 28px 'Trebuchet MS', sans-serif";
    g.shadowBlur = 7; g.shadowColor = "#04161e";
    callout({x: 23, y: -19}, "Mitochondria", "#ffd491", false, 84);
    callout(Specimens.waterSite(c, 0), "Water pump", "#94f8ff", true, 545);
    if (c.mealBags.length) callout(Specimens.mealSite(c, 0), "Food vacuole", "#ffbcdb", false, 545);
    g.restore();
  }

  function lens(canvas, world, c, expanded, vector, labels) {
    const g = canvas.getContext("2d"), w = canvas.width, h = canvas.height;
    const {r, x, y, s} = c;
    const radius = c.s.rays ? 2.68 : c.s.neck ? 3.3 : c.division || c.edge || s.trunk || s.suctor || s.collar ? 2.05 : 1.72;
    const z = h / (radius * r * 2);
    const tilt = (s.animal && c.direction < 0 ? PI : 0) + (s.anchor && !c.dispersal ? -0.92 : -0.21) - c.a;
    const ox = w * (s.neck || s.trunk ? 0.35 : 0.5), oy = h * 0.5;
    g.clearRect(0, 0, w, h);
    g.fillStyle = radial(g, w / 2, oy, w * 0.59, [[0, "#153a46"], [0.72, "#08222c"], [1, "#051820"]]);
    g.fillRect(0, 0, w, h);
    if (expanded) {
      for (let i = 1; i <= 4; i++) paint(g, oval(ox, oy, i * h * 0.113), null, "#b3ffea12", 1.4);
      for (let j = 0; j < 72; j++) {
        const a = j * PI / 36, R = h * 0.451, R2 = R - (j % 6 ? 7 : 17);
        line(g, ox + cos(a) * R, oy + sin(a) * R, ox + cos(a) * R2, oy + sin(a) * R2, "#dafbed4d", 1.8);
      }
    }
    g.save();
    g.translate(ox, oy); g.scale(z, z); g.rotate(tilt); g.translate(-x, -y);
    if (expanded && vector) localFlow(g, world.water, x, y, r * radius, z);
    if (expanded) {
      for (const p of world.food) {
        if (p === c || Math.abs(p.x - x) + Math.abs(p.y - y) > 3 * r * radius) continue;
        if (p.s.bacterium) Specimens.draw(g, p, world.time, z);
        else line(g, p.x - p.r, p.y, p.x + p.r, p.y, "#c58647cc", p.r);
      }
      const prey = Encounters.focus(c) || c.chase;
      if (prey?.id && !prey.dead && !c.cyst && !c.dispersal && (c.gut <= 0 || c.pursuer) && prey !== c.infection) {
        Specimens.draw(g, prey, world.time, z);
      }
    }
    Specimens.draw(g, c, world.time, z);
    if (expanded && c.infection) Specimens.draw(g, c.infection, world.time, z);
    for (const p of world.pollution.particles) {
      if (p.host === c || (!p.host && expanded && Math.hypot(p.x - x, p.y - y) < 3 * radius * r)) {
        Specimens.plastic(g, p, z);
      }
    }
    g.restore();
    if (expanded) {
      if (labels && c.vacuoles && !c.s.colony && !c.cyst && !c.heldBy && !c.s.contractile) {
        cellLabels(g, c, ox, oy, z, c.a + tilt);
      }
      const scale = [1, 2, 5, 10, 20, 50, 100].filter(d => d * z < 0.19 * w).pop() || 1;
      const end = 32 + scale * z;
      const color = "#c2e6db";
      line(g, 32, h - 26, end, h - 26, color, 2.6);
      for (const x0 of [32, end]) line(g, x0, h - 36, x0, h - 26, color, 2.6);
      g.fillStyle = color; g.font = "21px Consolas, monospace";
      g.fillText(`${scale} \u00b5m`, 31, h - 45);
      g.textAlign = "right";
      g.fillText(s.rotifer ? `ROTIFER #${c.id}` : s.animal ? "WATER BEAR" : s.bacterium ? "BACTERIA" : `#${String(c.id).padStart(4, "0")}`, w - 25, h - 26);
      g.textAlign = "left";
    }
  }

  const marks = ["#ffbd96", "#77e8f7", "#d0fb91"];

  // Backtrack instantaneous streamlines from the intake transect. Arrowheads
  // point downstream, also when the net current is flowing out of the mouth.
  function feedingCurrents(g, w, c, z, color) {
    if (c.dispersal || c.ext <= 0.85) return;
    const dx = cos(c.a), dy = sin(c.a), v = {};
    const x = c.x + 1.1 * c.r * dx, y = c.y + 1.1 * c.r * dy;
    g.save();
    for (let j = -2; j <= 2; j++) {
      const side = 0.275 * j * c.r;
      let px = x - dy * side, py = y + dx * side;
      const track = new Path2D();
      track.moveTo(px, py);
      for (let k = 0; k < 36; k++) {
        if (px < 25 || px >= Pond.W - 25 || py < 25 || py >= Pond.ground(px)) break;
        w.flow(px, py, v);
        const speed = Math.hypot(v.u, v.v);
        if (speed < 0.5) break;
        const ux = v.u / speed, uy = v.v / speed;
        if (k === 4 || k === 17) {
          for (const sign of [-1, 1]) line(g, px, py, px - (11 * ux + sign * 5 * uy) / z,
            py - (11 * uy - sign * 5 * ux) / z, color, 2.3 / z);
        }
        px -= 4 * ux; py -= 4 * uy;
        track.lineTo(px, py);
      }
      paint(g, track, null, color + "a0", 1.7 / z);
    }
    const r = 0.55 * c.r;
    line(g, x - dy * r, y + dx * r, x + dy * r, y - dx * r, color, 3 / z);
    g.restore();
  }

  // A common, unrotated coordinate frame keeps both sides of the encounter in
  // view. Only the lens changes scale; agents stay in their original tank.
  function encounter(canvas, world, group) {
    const g = canvas.getContext("2d"), w = canvas.width, h = canvas.height;
    const alive = group.filter(c => !c.dead && c.section === world.section);
    const pumps = group.length === 2 && group.every(c => c.intake);
    const frame = alive.length ? alive : group;
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    for (const c of frame) {
      const r = c.r * (pumps ? 2.55 : c.s.neck ? 3 : c.s.suctor || c.s.rays ? 2 : 1.35) + 20;
      left = Math.min(left, c.x - r); right = Math.max(right, c.x + r);
      top = Math.min(top, c.y - r); bottom = Math.max(bottom, c.y + r);
    }
    const z = Math.min((w - 94) / (right - left), (h - 132) / (bottom - top), 6);
    const ox = w / 2 - z * (left + right) / 2, oy = h / 2 - z * (top + bottom) / 2;
    g.fillStyle = radial(g, w * 0.48, h * 0.42, w * 0.67, [[0, "#1a4550"], [0.73, "#08232f"], [1, "#04141e"]]);
    g.fillRect(0, 0, w, h);
    g.save();
    g.translate(ox, oy); g.scale(z, z);
    const water = world.water, cues = group.some(c => c.s.inducible);
    const dx = water.dx;
    const x1 = Math.max(0, Math.floor(-ox / (z * dx)));
    const x2 = Math.min(water.nx, Math.ceil((w - ox) / (z * dx)));
    const y1 = Math.max(0, Math.floor(-oy / (z * dx)));
    const y2 = Math.min(water.ny, Math.ceil((h - oy) / (z * dx)));
    for (let j = y1; j < y2; j++) for (let i = x1; i < x2; i++) {
      const k = j * water.nx + i;
      if (water.sediment[k]) g.fillStyle = "#ad805c3a";
      else if (water.canopy[k] > 0.65) g.fillStyle = "#9bde6840";
      else if (cues && water.cue[k] > 0.0005) g.fillStyle = `rgba(255,164,73,${Math.min(0.43, water.cue[k] * 8)})`;
      else continue;
      g.fillRect(dx * i, dx * j, dx, dx);
    }
    const inside = c => c.x > left && c.x < right && c.y > top && c.y < bottom;
    g.globalAlpha = 0.31;
    for (const c of world.individuals()) {
      if (inside(c) && !group.includes(c)) Specimens.draw(g, c, world.time, z);
    }
    for (const p of world.food) {
      if (inside(p)) paint(g, oval(p.x, p.y, p.r), p.s.color);
    }
    g.globalAlpha = 1;
    for (const c of alive) {
      if (pumps) feedingCurrents(g, water, c, z, marks[group.indexOf(c)]);
      const site = c.patch && c.age < c.patch.until ? c.patch : c.departure;
      if (site) {
        const color = marks[group.indexOf(c)];
        g.setLineDash([6 / z, 7 / z]);
        line(g, c.x, c.y, site.x, site.y, color, 2 / z);
        paint(g, oval(site.x, site.y, c.patch ? 48 : 18), color + "12", color, 2 / z);
        g.setLineDash([]);
      }
      const prey = c.mate || c.carrier || c.held || c.pursuit || c.chase;
      if (prey && alive.includes(prey) && !c.fear) {
        g.setLineDash(c.held || c.mate || c.carrier ? [] : [10 / z, 9 / z]);
        g.lineDashOffset = -world.time * 37 / z;
        line(g, c.x, c.y, prey.x, prey.y, c.mate ? "#95f9df" : c.held ? "#ffdd90" : "#faac91cc", 3 / z);
        g.setLineDash([]);
      }
    }
    for (const c of alive) if (!c.carrier) Specimens.draw(g, c, world.time, z);
    for (const c of alive) if (c.carrier) Specimens.draw(g, c, world.time, z);
    for (const p of world.pollution.particles) if (inside(p.host || p)) Specimens.plastic(g, p, z);
    g.restore();
    g.save();
    for (const c of alive) {
      const j = group.indexOf(c), color = marks[j];
      const x = ox + z * c.x, y = oy + z * c.y, r = c.r * z;
      paint(g, oval(x, y, r + 11), null, color + "84", 2);
      const u = x + (j === 0 ? -1 : 1) * (r * 0.75 + 11);
      const v = y + (j === 1 ? 1 : -1) * (r * 0.75 + 11);
      paint(g, oval(u, v, 20), color, "#06212a", 3);
      g.font = "bold 25px Consolas, monospace"; g.textAlign = "center";
      g.fillStyle = "#08212c"; g.fillText(j + 1, u, v + 8);
    }
    const scale = [5, 10, 20, 50, 100, 200, 500, 1000].filter(n => n * z < 0.2 * w).pop() || 5;
    const end = 34 + scale * z;
    line(g, 34, h - 32, end, h - 32, "#cae9df", 3);
    for (const x of [34, end]) line(g, x, h - 40, x, h - 26, "#cae9df", 3);
    g.fillStyle = "#cae9df"; g.font = "24px Consolas, monospace"; g.textAlign = "left";
    g.fillText(`${scale} \u00b5m`, end + 16, h - 25);
    g.textAlign = "right";
    g.fillText(alive.length ? `t ${world.time.toFixed(1)} s` : "No local survivors", w - 32, h - 25);
    g.restore();
  }

  const guilds = [
    ["producers", "Photosynthetic", "#b4f382"],
    ["grazers", "Other feeders", "#8de1e7"],
    ["predators", "Predators", "#ff9d80"]
  ];

  function traces(canvas, series, keys, ceiling, percentage = false) {
    const g = canvas.getContext("2d"), w = canvas.width, h = canvas.height;
    const start = series[0].time, duration = Math.max(1, series.at(-1).time - start);
    const x = p => 68 + (w - 85) * (p.time - start) / duration;
    const y = v => h - 42 - (h - 65) * v / ceiling;
    const colors = ["#a5ecb9", "#ffc27c"];
    g.clearRect(0, 0, w, h);
    g.fillStyle = "#b2cec8"; g.font = "22px Consolas, monospace";
    g.textAlign = "right";
    for (const v of [0, ceiling / 2, ceiling]) {
      line(g, 68, y(v), w - 16, y(v), "#a6d6cc38", 2);
      g.fillText(percentage ? `${v * 100}%` : v, 61, y(v) + 6);
    }
    g.fillText(`${+series.at(-1).time.toFixed(1)}s`, w - 15, h - 9);
    g.textAlign = "left"; g.fillText(`${+start.toFixed(1)}s`, 68, h - 9);
    for (const [i, key] of keys.entries()) {
      g.beginPath();
      for (const p of series) g.lineTo(x(p), y(p[key]));
      g.strokeStyle = colors[i];
      g.lineWidth = 4;
      g.stroke();
      const last = series.at(-1);
      paint(g, oval(x(last), y(last[key]), 6), colors[i]);
    }
  }

  function plot(canvas, history) {
    const g = canvas.getContext("2d"), w = canvas.width, h = canvas.height;
    const high = Math.ceil(Math.max(50, ...history.map(p => Math.max(p.producers, p.grazers, p.predators))) / 50) * 50;
    const last = history[history.length - 1];
    const duration = Math.max(30, history.length - 1);
    g.clearRect(0, 0, w, h);
    g.font = "20px Consolas, monospace"; g.fillStyle = "#b1c8c8";
    for (let j = 0; j <= 2; j++) {
      const y = 18 + (h - 60) * j / 2;
      line(g, 54, y, w - 12, y, "#b1c8c840", 1.6);
      g.fillText(String(high * (1 - j / 2)), 6, y + 6);
    }
    g.fillText(`-${duration}s`, 50, h - 8); g.fillText("Now", w - 50, h - 8);
    for (const [key, , tint] of guilds) {
      let x, y;
      g.beginPath();
      for (const p of history) {
        x = w - 12 - (w - 66) * (last.time - p.time) / duration;
        y = 18 + (h - 60) * (1 - p[key] / high);
        g.lineTo(x, y);
      }
      g.strokeStyle = tint; g.lineWidth = 3.2; g.stroke();
      paint(g, oval(x, y, 5.5), tint);
    }
  }
  return {lens, encounter, marks, plot, traces, guilds};
})();
