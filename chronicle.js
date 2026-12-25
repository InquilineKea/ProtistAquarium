"use strict";

const Chronicle = (() => {
  const {max, min} = Math;
  const stride = 8;
  class Reel {
    constructor(chamber = false) {
      this.chamber = chamber;
      this.frames = [];
      this.events = [];
      this.seen = new WeakSet();
      this.types = [];
      this.byType = new Map();
    }
    capture(world) {
      if (this.section !== world.section) {
        this.frames.length = this.events.length = 0;
        this.section = world.section;
      }
      const last = this.frames.at(-1);
      if (last && world.time - last.time < 0.19999) return;
      const cells = this.chamber ? world.cells : world.individuals();
      const data = new Float32Array(cells.length * stride);
      let j = 0;
      for (const c of cells) {
        if (c.dead) continue;
        if (!this.byType.has(c.s)) {
          this.byType.set(c.s, this.types.length);
          this.types.push(c.s);
        }
        data[j++] = c.id;
        data[j++] = this.byType.get(c.s);
        data[j++] = c.x;
        data[j++] = c.y;
        data[j++] = c.z || 0;
        data[j++] = c.r;
        data[j++] = c.a;
        data[j++] = c.dormant || c.cyst ? -1 : c.meals;
      }
      this.frames.push({time: world.time, data: data.subarray(0, j)});
      while (this.frames.length > 151 || world.time - this.frames[0].time > 30.0001) this.frames.shift();
      const start = this.frames[0].time;
      for (const e of world.events.slice().reverse()) {
        if (this.seen.has(e) || e.time < start) continue;
        this.seen.add(e);
        const id = e.id ?? e.c?.id;
        if (!id || !Number.isFinite(e.x)) continue;
        const kind = /divided|daughter|brood|budded|hatched|develop/.test(e.text) ? "Birth" :
          /ate |caught|filtered |grazed|scavenged/.test(e.text) ? "Feeding" :
          /died|depletion|dorman|resumed/.test(e.text) ? "Survival" : "Behavior";
        this.events.unshift({time: e.time, text: e.text, id, x: e.x, y: e.y, z: e.z || 0, kind});
      }
      this.events = this.events.filter(e => e.time >= start).slice(0, 400);
    }
    stories(filter) {
      const used = new Set();
      return this.events.filter(e => {
        if (filter && filter !== e.kind || used.has(e.id)) return false;
        used.add(e.id);
        return true;
      }).slice(0, 24);
    }
    draw(canvas, index, event) {
      const f = this.frames[index];
      if (!f) return;
      const g = canvas.getContext("2d"), {data} = f;
      const width = this.chamber ? 3200 : 12000, height = this.chamber ? 1800 : 2160;
      const scale = event ? 1200 / (this.chamber ? 1100 : 910) : 1160 / width;
      const x = event ? event.x : width / 2, y = event ? event.y : height / 2;
      const bg = g.createLinearGradient(0, 0, 0, 676);
      bg.addColorStop(0, "#154551"); bg.addColorStop(1, "#061a21");
      g.fillStyle = bg; g.fillRect(0, 0, 1200, 676);
      g.save();
      g.translate(600, 338); g.scale(scale, scale); g.translate(-x, -y);
      g.beginPath(); g.moveTo(0, height);
      for (let X = 0; X <= width; X += 10) g.lineTo(X, this.chamber ? Chamber.bed(X, event?.z ?? 480) : Pond.ground(X));
      g.lineTo(width, height); g.fillStyle = "#b0885444"; g.fill();
      let target;
      for (let j = 0; j < data.length; j += stride) {
        const X = data[j + 2], Y = data[j + 3], r = max(2 / scale, data[j + 5]);
        if (Math.abs(X - x) > 610 / scale + r || Math.abs(Y - y) > 350 / scale + r) continue;
        const s = this.types[data[j + 1]], chosen = data[j] === event?.id;
        const fade = this.chamber && event ? 1 / (1 + Math.abs(data[j + 4] - event.z) / 200) : 1;
        g.globalAlpha = chosen ? 1 : (data[j + 7] < 0 ? 0.24 : 0.75) * fade;
        g.save(); g.translate(X, Y); g.rotate(data[j + 6]);
        Specimens.paint(g, Specimens.oval(0, 0, r, r * 0.54), s.color + "85", s.color, 1.35 / scale);
        if (r * scale > 7) {
          Specimens.paint(g, Specimens.oval(-0.23 * r, 0, r * 0.2), s.color);
          Specimens.line(g, 0.54 * r, 0, r, 0, "#fbfccb", 2 / scale);
        }
        g.restore();
        if (chosen) target = {X, Y, r, meals: data[j + 7]};
      }
      g.globalAlpha = 1;
      if (event) {
        const {X, Y, r} = target || {X: x, Y: y, r: 20};
        Specimens.paint(g, Specimens.oval(X, Y, r + 11 / scale), null, "#ffe897", 2 / scale);
      }
      g.restore();
      g.font = "22px 'Trebuchet MS', sans-serif"; g.fillStyle = "#e3fdf6";
      g.fillText(`${f.time.toFixed(1)} s   /   ${data.length / stride} individuals`, 24, 40);
      if (event) {
        const delta = f.time - event.time;
        g.fillStyle = "#ffeb9b";
        g.fillText(`#${event.id}   ${event.text}   /   ${delta >= 0 ? "+" : ""}${delta.toFixed(1)} s`, 24, 646);
      }
    }
  }

  // Return an ancestry chain even for a split whose parent has died.
  function tree(live, archive, id) {
    const all = new Map();
    for (const c of archive) all.set(c.id, c);
    for (const c of live) if (!c.dead) all.set(c.id, c);
    const selected = all.get(id);
    if (!selected) return null;
    const family = [...all.values()].filter(c => c.lineage === selected.lineage);
    const ancestors = [], daughters = [], siblings = [], kin = [];
    let p = selected;
    while (p.parent && all.has(p.parent)) {
      p = all.get(p.parent); ancestors.unshift(p);
    }
    for (const c of family) {
      if (c === selected || ancestors.includes(c)) continue;
      if (c.parent === id) daughters.push(c);
      else if (selected.parent && c.parent === selected.parent) siblings.push(c);
      else if (c.ended == null) kin.push(c);
    }
    return {selected, ancestors, daughters, siblings, kin, living: family.filter(c => c.ended == null).length};
  }
  return {Reel, tree};
})();

if (typeof module !== "undefined") module.exports = Chronicle;
