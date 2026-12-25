"use strict";

function depthLab({volume, current, choose, $, open, close, detail, row, icon, clock, changeLayer, invalidate, encounters}) {
  const {size, layers} = volume;
  const initial = Pond.species.reduce((sum, s) => sum + s.count, 0);
  const fmt = n => n.toLocaleString("en");
  const total = read => layers.reduce((sum, w) => sum + read(w), 0);
  const preset = n => n === 1 ? "Classic" : n === 3 ? "Three sections" : "Full volume";
  let tilt = 0.58;

  function project() {
    const canvas = $("volumeMap"), g = canvas.getContext("2d");
    const width = canvas.width, height = canvas.height, count = layers.length;
    const bg = g.createLinearGradient(0, 0, 0, height);
    bg.addColorStop(0, "#0a303e"); bg.addColorStop(1, "#04141a");
    g.fillStyle = bg; g.fillRect(0, 0, width, height);
    const spread = count > 1 ? 0.22 * width * tilt : 0;
    const lift = count > 1 ? 0.45 * height * tilt : 0;
    const sx = (width - spread - 92) / Pond.W, sy = (height - lift - 72) / Pond.H;
    for (let k = count - 1; k >= 0; k--) {
      const w = layers[k], z = k / Math.max(1, count - 1), selected = w === current();
      const x = 42 + z * spread, y = 34 + (1 - z) * lift;
      g.save();
      g.translate(x, y);
      g.beginPath(); g.moveTo(0, 0); g.lineTo(Pond.W * sx, 0);
      for (let i = Pond.W; i >= 0; i -= 48) g.lineTo(i * sx, Pond.ground(i) * sy);
      g.closePath();
      g.fillStyle = selected ? "#12464e8c" : "#1f586111"; g.fill();
      g.strokeStyle = selected ? "#afffcf" : "#7dded042";
      g.lineWidth = selected ? 2.4 : 1; g.stroke();
      g.globalAlpha = selected ? 0.97 : 0.16;
      for (const c of w.cells) {
        const r = Math.min(7, 1.6 + c.r * 0.05);
        g.fillStyle = c.s.hunter ? "#ff986c" : c.s.photo ? "#c3f69c" : "#70e1e6";
        g.fillRect(c.x * sx - r / 2, c.y * sy - r / 2, r, r);
      }
      g.fillStyle = "#ff7eb8";
      for (const piece of w.pollution.particles) {
        const p = piece.host || piece;
        g.fillRect(p.x * sx, p.y * sy, 4, 4);
      }
      if (w.basin.dye?.share > 0.0001) {
        g.globalAlpha = 0.9;
        g.beginPath();
        g.arc(sx * w.basin.dye.x, sy * w.basin.dye.y, 6 + 18 * Math.sqrt(w.basin.dye.share), 0, Pond.TAU);
        g.strokeStyle = "#ffe890"; g.lineWidth = 3; g.stroke();
      }
      if (selected) {
        g.globalAlpha = 1;
        g.font = "bold 21px Consolas, monospace";
        g.fillStyle = "#bcffd6"; g.fillText(`Z${k + 1}`, 0, -9);
      }
      g.restore();
    }
  }

  function update() {
    const w = current(), ready = layers.length === size;
    $("depthStatus").textContent = ready ? `${fmt(Pond.NX * Pond.NY * size)} grid cells` :
      `Preparing section ${layers.length + 1} / ${size}`;
    $("volumeCounts").innerHTML = row("Protists", fmt(total(a => a.cells.length))) +
      row("Bacterial patches", fmt(total(a => a.food.reduce((n, p) => n + Number(!!p.s.bacterium), 0)))) +
      row("Bacterial samples", fmt(total(a => a.food.reduce((n, p) => n + (p.samples || 0), 0)))) +
      row("Plastic pieces", `${fmt(total(a => a.pollution.particles.length))} / ${fmt(w.pollution.limit * size)}`);
    project();
    if (size === 1) return;
    $("depthTrack").textContent = `Z${w.section + 1} / ${size}`;
    $("depthStats").innerHTML = row("Protists in section", fmt(w.cells.length)) +
      row("Dye in section", w.basin.dye ? `${(100 * w.basin.dye.share).toFixed(2)}%` : "No pulse") +
      row("Protist crossings", fmt(volume.crossings)) + row("Plastic crossings", fmt(volume.plasticCrossings)) +
      row("Peak budget error", volume.peak.toExponential(1));
    for (const [j, el] of [...$("sections").children].entries()) {
      el.disabled = !layers[j];
      el.setAttribute("aria-pressed", String(j === w.section));
      el.style.setProperty("--share", `${(layers[j]?.basin.dye?.share || 0) * 100}%`);
    }
    $("depthDye").disabled = !ready;
    $("plasticRain").disabled = !ready || layers.some(a => a.pollution.particles.length + 360 > a.pollution.limit);
    const list = $("passengers");
    if (list.matches(":hover, :focus-within") && list.children.length) return;
    list.replaceChildren();
    for (const trip of volume.arrivals.filter(t => !t.c.dead).slice(0, 4)) {
      const {c, from, to, time, why} = trip;
      const b = document.createElement("button");
      b.className = "pairLink";
      b.innerHTML = `<span>${c.s.name} #${c.id}<small>${clock(time)} &middot; Z${from + 1} to Z${to + 1} / ${why}</small></span>${icon("chev")}`;
      b.onclick = () => {
        if (c.dead) { b.disabled = true; return; }
        choose(c.section);
        detail(c, c.s, true, show);
      };
      list.append(b);
    }
    if (!list.children.length) list.innerHTML = "<small>No crossings yet. Resume the pond to watch for arrivals.</small>";
  }

  function show() {
    open("Depth lab", "depth", `
      <div class="ends"><strong id="depthStatus"></strong><small>${preset(size)}</small></div>
      <canvas id="volumeMap" width="1280" height="388" aria-label="Front-to-back projection of the living pond"></canvas>
      <div id="depthKey"><span>Hunters</span><span>Photosynthetic</span><span>Other protists</span><span>Plastic</span></div>
      ${size > 1 ? `<label class="row">Separate sections<input type="range" id="spread" min="0" max="100" value="${Math.round(tilt * 100)}"></label>
        <div id="sections">${Array.from({length: size}, (_, i) => `<button aria-label="Section ${i + 1}">${i + 1}</button>`).join("")}</div>` : ""}
      <div class="labGrid atlasGrid">
        <section>
          ${size > 1 ? `<div class="ends"><strong id="depthTrack"></strong><button id="visitSection">View section ${icon("chev")}</button></div>
            <div id="depthStats"></div>
            <small>Choose a section from front to back. The main view, environment controls and labs act on that section.</small>
            <label class="row" id="mixLabel">Cross-section mixing<output id="mixValue"></output></label>
            <input id="mixing" type="range" min="0" max="100" value="${volume.mixing * 100}">
            <div class="split labButtons"><button id="depthDye">Pulse dye here</button><button id="plasticRain">Plastic rain</button></div>
            <small>Yellow bars show each section's share of one dye pulse. Plastic rain adds 360 pieces per section at the surface.</small>
            <h3>Follow a crossing</h3><div id="passengers"></div>` : `
            <h3>Watch decisions</h3>
            <p>Follow a grazer returning to a meal site, a hungry bell leaving its stalk or a hunter changing prey after a failed attack.</p>
            <div id="behaviorLinks">${Encounters.samples.slice(-3).map(s => `<button class="pairLink">${s.title}${icon("chev")}</button>`).join("")}</div>`}
        </section>
        <section>
          <h3>Whole aquarium</h3><div id="volumeCounts"></div>
          <h3>Start a fresh pond</h3>
          <div id="presets">${PondVolume.modes.map(n => `<a href="?sections=${n}" target="_blank" rel="noopener">
            <strong>${preset(n)}</strong><small>${fmt(initial * n)} protists / ${fmt(Pond.NX * Pond.NY * n)} grid cells</small>${icon("chev")}</a>`).join("")}</div>
          <small>Opens a new tab. Try three sections first. Full volume runs in slow motion and needs several hundred MB of memory. Each section has 2D currents; water chemistry and swimmers can cross between neighbors.</small>
        </section>
      </div>`);
    if (size === 1) {
      [...$("behaviorLinks").children].forEach((el, j) => el.onclick = () => encounters(Encounters.samples.at(j - 3)));
    } else {
      $("spread").oninput = () => { tilt = Number($("spread").value) / 100; project(); };
      [...$("sections").children].forEach((el, j) => el.onclick = () => { choose(j); update(); });
      $("visitSection").onclick = close;
      $("mixing").oninput = () => {
        volume.mixing = Number($("mixing").value) / 100;
        $("mixValue").textContent = volume.mixing ? `${$("mixing").value}%` : "Isolated";
      };
      $("mixing").oninput();
      $("depthDye").onclick = () => {
        invalidate();
        current().basin.trace(3, 1);
        changeLayer("Dye");
        update();
      };
      $("plasticRain").onclick = () => {
        invalidate();
        for (const w of layers) w.pollution.dose("mixed", 6000, 120, 4, 370);
        update();
      };
    }
    update();
  }
  return {show, update};
}
