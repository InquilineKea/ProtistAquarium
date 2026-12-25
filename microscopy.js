"use strict";

// Five optical planes within a section. Their offsets model focal contrast,
// not another physical migration axis. Reading the slide never draws random
// numbers from the pond or creates food.
const Microscopy = (() => {
  const {abs, cos, floor, max, min, sin} = Math;
  const {ground, clamp} = Pond;
  const modes = ["Natural", "Brightfield", "Darkfield", "Phase contrast", "DIC", "Polarized", "Fluorescence"];
  const plane = (p, k = 0) => floor((p.phase * 157 + k * 2.61) % 5);
  const settings = {mode: 0, focus: 0, aperture: 55, exposure: 100, contrast: 100, direction: 45};

  function controls() {
    const range = (key, title, min, max) => `<label class="dial">${title}
      <input type="range" id="${key}" min="${min}" max="${max}" value="${settings[key]}">
      <output id="${key}Value"></output></label>`;
    return `<div class="objective">
      <div class="split"><select id="illumination" aria-label="Illumination mode">${modes.map((m, j) =>
        `<option value="${j}"${settings.mode === j ? " selected" : ""}>${m}</option>`).join("")}</select>
        <button id="refocus">Refocus</button></div>
      ${range("focus", "Focus", -100, 100)}
      <details><summary>Condenser &amp; light</summary>
        ${range("aperture", "Aperture", 5, 100)}
        ${range("exposure", "Exposure", 45, 165)}
        ${range("contrast", "Contrast", 50, 180)}
        ${range("direction", "Angle", 0, 360)}
        <small>Angle sets DIC shear and the polarizer. Fluorescence is a false-color view of pigments and structures, not a chemical assay.</small>
      </details></div>`;
  }

  function bind(redraw, focus = () => 0) {
    const $ = id => document.getElementById(id);
    $("illumination").onchange = () => { settings.mode = Number($("illumination").value); redraw(); };
    for (const key of ["focus", "aperture", "exposure", "contrast", "direction"]) {
      const input = $(key);
      input.oninput = () => {
        settings[key] = Number(input.value);
        $(key + "Value").textContent = key === "focus" ? (settings.focus > 0 ? "+" : "") + input.value :
          input.value + (key === "direction" ? "\u00b0" : "%");
        redraw();
      };
      input.oninput();
    }
    $("refocus").onclick = () => { $("focus").value = focus(); $("focus").oninput(); };
  }

  function buffer(width, height, read = false) {
    const c = document.createElement("canvas");
    c.width = width; c.height = height;
    return c.getContext("2d", {willReadFrequently: read});
  }

  // Alpha and luminance provide a relief proxy. Sample opposite edges for
  // directional shear, or the local average for a phase halo.
  function illuminate(g, heights) {
    const {mode, direction, contrast, exposure, aperture} = settings;
    if (!mode && contrast === 100 && exposure === 100) return;
    const {width: w, height: h} = g.canvas, image = g.getImageData(0, 0, w, h), data = image.data;
    const angle = direction * Math.PI / 180, gain = contrast / 100, power = exposure / 100;
    const radius = Math.round(1 + 4 * (1 - aperture / 100));
    const shear = Math.round(radius * cos(angle)) + w * Math.round(radius * sin(angle));
    const rows = radius * w;
    for (let i = 0, k = 0; i < heights.length; i++, k += 4) {
      heights[i] = data[k + 3] * (0.32 + (data[k] + 2 * data[k + 1] + data[k + 2]) / 1500);
    }
    for (let i = 0, k = 0; i < heights.length; i++, k += 4) {
      const v = heights[i], a = data[k + 3] / 255;
      let r = data[k], b = data[k + 2], green = data[k + 1];
      const inside = i > rows + radius && i < heights.length - rows - radius;
      const dx = inside ? heights[i + radius] - heights[i - radius] : 0;
      const dy = inside ? heights[i + rows] - heights[i - rows] : 0;
      const edge = abs(dx) + abs(dy);
      if (mode === 1) {
        const lum = 240 - gain * (v * 0.63 + 0.13 * edge);
        r = lum + a * (r - 172) * 0.38; green = lum + a * (green - 172) * 0.38; b = lum - 12 + a * (b - 172) * 0.38;
      } else if (mode === 2) {
        const scatter = gain * (0.71 * edge + v * 0.14);
        r = 1 + scatter + 0.15 * a * r; green = 6 + scatter + 0.25 * a * green; b = 13 + scatter + 0.26 * a * b;
      } else if (mode === 3) {
        const halo = inside ? (heights[i - radius] + heights[i + radius] + heights[i - rows] + heights[i + rows]) * 0.25 - v : 0;
        const lum = 166 + gain * (1.52 * halo - 0.45 * v);
        r = lum * 0.91; green = lum; b = lum * 1.06;
      } else if (mode === 4) {
        const slope = inside ? (heights[i - shear] - heights[i + shear]) * 0.71 * gain : 0;
        r = 149 + slope + (r - 182) * a * 0.33;
        green = 168 + slope + (green - 180) * a * 0.31;
        b = 178 + slope + (b - 172) * a * 0.27;
      } else if (mode === 5) {
        const strength = gain * (0.06 * v + edge * sin(2 * (Math.atan2(dy, dx) - angle)) ** 2);
        r = 4 + strength * (0.26 + r / 190); green = 7 + strength * (0.13 + green / 200); b = 16 + strength * (0.42 + b / 180);
      } else if (mode === 6) {
        const stain = gain * a, pigment = max(0, green - r);
        r = 5 + stain * (2.2 * pigment + 0.16 * r); green = 3 + stain * max(0, green - 0.68 * b);
        b = 16 + stain * max(0, b - 0.6 * green);
      } else {
        r = 128 + (r - 128) * gain; green = 128 + (green - 128) * gain; b = 128 + (b - 128) * gain;
      }
      data[k] = r * power; data[k + 1] = green * power; data[k + 2] = b * power;
      if (mode) data[k + 3] = 255;
    }
    g.putImageData(image, 0, 0);
  }

  class Slide {
    constructor() {
      this.hits = [];
    }

    render(canvas, world, camera) {
      const {width: w, height: h} = canvas, g = canvas.getContext("2d");
      const {x, y, z, target, tilt = 0, ox = w / 2, oy = h / 2, sample = -1, field = false} = camera;
      if (this.image?.canvas.width !== w || this.image.canvas.height !== h) {
        this.image = buffer(w, h, true);
        this.planes = Array.from({length: 5}, () => buffer(w, h));
        this.heights = new Uint8Array(w * h);
      }
      const range = 0.78 * w / z;
      this.hits.length = 0;
      for (const ctx of this.planes) {
        ctx.resetTransform(); ctx.clearRect(0, 0, w, h);
        ctx.translate(ox, oy); ctx.scale(z, z); ctx.rotate(tilt); ctx.translate(-x, -y);
        ctx.lineCap = ctx.lineJoin = "round";
      }
      const t = world.time;
      if (field && y + range > 810) Specimens.mat(this.planes[1], world, x - range, x + range, z);
      const pt = {};
      let count = 0;
      for (const p of world.food) {
        if (p.dead || abs(p.x - x) > range + 43 || abs(p.y - y) > range + 43) continue;
        if (!p.points) {
          Specimens.paint(this.planes[plane(p)], Specimens.oval(p.x, p.y, p.r, p.r * 0.57, p.a), "#cb974c9c", "#edd197", 0.36);
          continue;
        }
        for (let k = 0; k < world.micro.count; k++) {
          if (!(p.live & (1 << k))) continue;
          const q = Microcosm.position(p, k, ground, pt);
          if (abs(q.x - x) > range + q.r || abs(q.y - y) > range + q.r) continue;
          const depth = !field && p === target && k === sample ? 2 : plane(p, k);
          Specimens.draw(this.planes[depth], q, t, z);
          if (field && abs(q.x - x) * z < w / 2 && abs(q.y - y) * z < h / 2) {
            this.hits.push({p, k, x: q.x, y: q.y, depth});
            count++;
          }
        }
      }
      if (field) {
        for (const c of world.individuals()) {
          if (c === target || abs(c.x - x) > range + 2 * c.r || abs(c.y - y) > range + 2 * c.r) continue;
          const depth = plane(c);
          Specimens.draw(this.planes[depth], c, t, z);
          this.hits.push({p: c, k: -1, x: c.x, y: c.y, depth});
        }
      } else {
        const prey = Encounters.focus(target) || target.chase;
        if (prey?.id && !prey.dead && !target.cyst && !target.dispersal && prey !== target.infection) {
          Specimens.draw(this.planes[1], prey, t, z);
        }
      }
      if (target && !target.points) {
        Specimens.draw(this.planes[2], target, t, z);
        if (target.infection) Specimens.draw(this.planes[2], target.infection, t, z);
      }
      for (const p of world.pollution.particles) {
        const at = p.host || p;
        if (abs(at.x - x) + abs(at.y - y) < 2 * range) Specimens.plastic(this.planes[2], p, z);
      }
      const image = this.image;
      image.clearRect(0, 0, w, h);
      const focus = 2 + settings.focus / 50;
      const order = [0, 1, 2, 3, 4].sort((a, b) => abs(b - focus) - abs(a - focus));
      for (const j of order) {
        const blur = abs(j - focus) * (0.3 + settings.aperture * 0.055);
        image.filter = blur < 0.15 ? "none" : `blur(${blur.toFixed(2)}px)`;
        image.globalAlpha = 1 / (1 + blur * 0.16);
        image.drawImage(this.planes[j].canvas, 0, 0);
      }
      image.filter = "none"; image.globalAlpha = 1;
      illuminate(image, this.heights);
      if (field) {
        g.fillStyle = Specimens.radial(g, w / 2, h / 2, w * 0.61, [[0, "#154650"], [1, "#02131c"]]);
        g.fillRect(0, 0, w, h);
      }
      g.drawImage(image.canvas, 0, 0);
      this.count = count;
    }
  }
  const ink = () => [1, 3, 4].includes(settings.mode) ? "#112636" : "#dbfff1";
  return {Slide, settings, plane, controls, bind, ink};
})();
