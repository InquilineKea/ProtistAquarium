"use strict";

function microLab({world, view, $, open, panel, detail, pause, paused, redraw, toast, invalidate, row}) {
  const {micro, water} = world;
  const {ground, clamp} = Pond;
  const slide = new Microscopy.Slide();
  const trails = [];
  const camera = {x: view.cx, y: view.cy, z: 4, field: true, sample: -1};
  const scenes = [
    ["Nanograzers", "Spumella", 148, "Follow a single flagellate. Offer bacteria, then watch for a new food vacuole."],
    ["Carbon trail", "Limnohabitans", 220, "Release dissolved carbon to the right. Gold contours show its concentration. Compare swimming with navigation on and off."],
    ["Compass", "Magnetospirillum", 160, "Reverse the magnetic field. Watch the path bend as the cell reorients. Oxygen affects its preferred heading."],
    ["Living mat", "Oscillatoria", 205, "The bed changes with oxygen, slime and grazing. Stir it to lift living fragments and expose bare grains."],
    ["Shell builder", "Difflugia", 340, "A testate amoeba collects grains from the bed. A daughter needs twelve. Depleted sites force the parent to move on."],
    ["Hunting tip", "Lacrymaria", 490, "Only the hunting tip catches prey. Watch it sweep, aim and retract after a meal."],
    ["Bell relay", "Vorticella", 540, "Introduce a row of bells. Tap one end to send a mechanical pulse between nearby responsive cells."],
    ["Branching", "Epistylis", 380, "Feed the colony. Extra branches cost reserves and strengthen its feeding current."],
    ["Rod hunter", "Bdellovibrio", 112, "Add rods nearby. Watch the hunter pause after a successful contact. The prey loses one share of its biomass."],
    ["Regeneration", "Stentor", 305, "Injure the oral crown. Watch the cilia return as the cell spends its reserves on repair."]
  ];
  let scene = 0, selected, sample, following, drag, ended, origin, bells = [];
  const valid = () => selected && !selected.dead && (selected.section == null || selected.section === world.section) &&
    (sample < 0 || !!(selected.live & (1 << sample)));
  const point = () => sample < 0 ? selected : Microcosm.position(selected, sample, ground, {});
  const depth = () => sample < 0 ? 0 : (Microscopy.plane(selected, sample) - 2) * 50;

  function aim(p, k = -1) {
    selected = p;
    sample = k;
    ended = "";
    following = !!p;
    trails.length = 0;
    if (p) {
      const q = point();
      camera.x = q.x; camera.y = q.y;
      $("refocus").click();
    }
    redraw();
  }

  function locate(index) {
    scene = index;
    const [, name, width, note] = scenes[index];
    const pool = Pond.types[name] ? world.cells : world.food;
    const match = pool.filter(p => p.s.name === name && !p.dead && !p.dispersal && !p.cyst);
    let best, score = -Infinity;
    for (const p of match) {
      let rank = -Math.hypot(p.x - view.cx, p.y - view.cy) / 4800;
      // Prefer a busy field, not just the nearest isolated specimen.
      if (index < 4) for (const other of world.food) {
        if (other.points && Math.abs(p.x - other.x) < 62 && Math.abs(p.y - other.y) < 46) rank++;
      }
      if (rank > score) { best = p; score = rank; }
    }
    $("sceneNote").textContent = note;
    for (const [j, btn] of [...$("slides").children].entries()) btn.setAttribute("aria-pressed", String(scene === j));
    $("fieldWidth").value = width;
    $("fieldWidth").oninput();
    aim(best, best?.points ? 31 - Math.clz32(best.live) : -1);
    origin = null;
    if (!best) ended = "No live example here. Try Add life.";
    $("challenge").textContent = ["Offer bacteria", "Add carbon", "Reverse field", "Lift film",
      "Offer bacteria", "Offer prey", "Add 4 bells", "Feed colony", "Add rods", "Injure crown"][scene];
    $("tapBell").hidden = scene !== 6;
    $("swarm").hidden = scene !== 1 && scene !== 2;
    $("navigation").hidden = scene !== 1 && scene !== 2;
    $("trail").setAttribute("aria-pressed", String(scene === 1 || scene === 2));
    update();
  }

  function challenge() {
    invalidate();
    if (scene === 1) {
      origin = {x: clamp(camera.x + 45, 34, Pond.W - 34), y: camera.y};
      world.plume(origin.x, origin.y);
      following = false;
    } else if (scene === 2) {
      micro.field *= -1;
    } else if (scene === 3) {
      world.stir(camera.x, ground(camera.x) - 36, 16, -15, true);
    } else if (scene === 6) {
      if (world.cells.length + 4 > world.limits.cells) return toast("Not enough room for four bells.");
      const x = 3000, y = ground(x) - 214;
      bells = [-144, -48, 48, 144].map(offset => world.add("Vorticella", x + offset, y, 0.82, 0));
      aim(bells[0]);
      following = false;
      camera.x = x; camera.y = y + 42;
      $("fieldWidth").value = 620; $("fieldWidth").oninput();
    } else if (scene === 8) {
      if (world.food.length + 5 > world.limits.food) return toast("No room for more bacterial patches.");
      for (let j = 0; j < 5; j++) world.particle(camera.x + 8 * (j - 2), camera.y, false, Community.recycler);
    } else if (scene === 9) {
      if (!valid() || !selected.s.habituates) return toast("Select a living Stentor.");
      world.injure(selected);
    } else if (!valid() || !world.offer(selected)) return toast("No room for prey. Select a live grazer.");
    if (paused()) toast("Resume to see the response.");
    redraw();
  }

  function show() {
    open("Micro lab", "microLab", `
      <div id="stage">
        <div class="slideFrame"><canvas id="liveSlide" width="780" height="508" aria-label="Live microscope field. Tap to follow a cell or drag to pan."></canvas></div>
        <div class="slideStrip"><span id="fieldCount"></span><span id="slideTime"></span></div>
        <label class="dial">Field width<input id="fieldWidth" type="range" min="20" max="820"><output id="fieldWidthValue"></output></label>
        ${Microscopy.controls()}
        <div class="split labButtons"><button id="freeze"></button><button id="trail">Trail</button><button id="lockCell"></button></div>
        <small>Drag to pan. Tap a cell to track it. Focus moves between five illustrative planes within this section.</small>
      </div>
      <div id="readings">
        <h3>Find a live field</h3>
        <div id="slides">${scenes.map(s => `<button>${s[0]}</button>`).join("")}</div>
        <p id="sceneNote"></p>
        <div class="split labButtons"><button id="challenge"></button><button id="tapBell">Tap first</button>
          <button id="swarm">Add swimmers</button></div>
        <button id="navigation" class="wide"></button>
        <button id="inspectPoint" class="pairLink"><span><strong id="sampleName"></strong><small id="sampleInfo"></small></span>&rsaquo;</button>
        <div id="sampleStats"></div>
        <h3>Section census</h3><div id="microCounts"></div>
        <small>Each sample represents a share of a bacterial patch. They move separately but share chemistry. The number drawn is not a measured cell density.</small>
      </div>`);
    panel.classList.add("microscope");
    Microscopy.bind(redraw, () => valid() ? depth() : 0);
    for (const [j, btn] of [...$("slides").children].entries()) btn.onclick = () => locate(j);
    $("fieldWidth").oninput = () => {
      camera.z = $("liveSlide").width / Number($("fieldWidth").value);
      $("fieldWidthValue").textContent = `${$("fieldWidth").value} \u00b5m`;
      redraw();
    };
    $("freeze").onclick = pause;
    $("lockCell").onclick = () => { following = !following; redraw(); };
    $("trail").onclick = () => {
      $("trail").setAttribute("aria-pressed", String($("trail").getAttribute("aria-pressed") !== "true")); redraw();
    };
    $("inspectPoint").onclick = () => {
      if (!valid()) return;
      detail(selected, selected.s, false, show, sample);
      $("lensButton").click();
    };
    $("challenge").onclick = challenge;
    $("tapBell").onclick = () => {
      const bell = bells.find(p => !p.dead && !p.dispersal);
      if (!bell) return toast("Introduce the four bells first.");
      if (bell.ext < 0.89 || bell.recoil > 0) return toast("Wait until the first bell extends.");
      invalidate(); world.contract(bell); redraw();
    };
    $("navigation").onclick = () => { micro.navigation = !micro.navigation; redraw(); };
    $("swarm").onclick = () => {
      if (world.food.length + 8 > world.limits.food) return toast("No room for more bacterial patches.");
      invalidate();
      const s = Pond.microbes.find(s => s.name === scenes[scene][1]);
      for (let j = 0; j < 8; j++) {
        const p = world.particle(camera.x - 28 + j * 6, camera.y + 15 * Math.sin(j), false, s);
        if (!valid()) aim(p, 0);
      }
      redraw();
    };
    const canvas = $("liveSlide");
    canvas.onpointerdown = e => {
      drag = {x: e.clientX, y: e.clientY, cx: camera.x, cy: camera.y, moved: false};
      if (e.isTrusted) canvas.setPointerCapture(e.pointerId);
    };
    canvas.onpointermove = e => {
      if (!drag) return;
      const dx = drag.x - e.clientX, dy = drag.y - e.clientY;
      if (Math.hypot(dx, dy) < 4 && !drag.moved) return;
      drag.moved = true; following = false;
      const scale = canvas.width / canvas.clientWidth / camera.z;
      camera.x = clamp(drag.cx + dx * scale, 25, Pond.W - 25);
      camera.y = clamp(drag.cy + dy * scale, 25, ground(camera.x));
      redraw();
    };
    canvas.onpointercancel = () => { drag = null; };
    canvas.onpointerup = e => {
      const click = drag && !drag.moved;
      drag = null;
      if (!click) return;
      const rect = canvas.getBoundingClientRect();
      const x = camera.x + ((e.clientX - rect.left) / rect.width - 0.5) * canvas.width / camera.z;
      const y = camera.y + ((e.clientY - rect.top) / rect.height - 0.5) * canvas.height / camera.z;
      let pick, best = Infinity;
      for (const hit of slide.hits) {
        const d = Math.hypot(x - hit.x, y - hit.y) / Math.max(17 / camera.z, hit.p.r);
        if (d < 1 && d < best) { best = d; pick = hit; }
      }
      if (pick) aim(pick.p, pick.k);
      else toast("Tap a cell or choose another field.");
    };
    locate(scene);
  }

  function update() {
    const active = valid(), c = selected;
    $("freeze").textContent = paused() ? "Resume" : "Pause";
    $("lockCell").textContent = following ? "Unlock" : "Track";
    $("lockCell").disabled = $("inspectPoint").disabled = !active;
    $("navigation").textContent = `Chemical navigation: ${micro.navigation ? "on" : "off"}`;
    $("navigation").setAttribute("aria-pressed", String(micro.navigation));
    $("sampleName").textContent = c ? c.s.name : "No selection";
    $("sampleInfo").textContent = !active ? ended || c?.fate || "Track ended" :
      sample >= 0 ? `Sample ${sample + 1} / ${micro.count} \u00b7 ${c.s.taxis}` : `#${c.id} \u00b7 ${c.activity}`;
    let html = "";
    if (active) {
      const q = point(), i = water.cell(q.x, q.y);
      html += sample < 0 ? row("Meals / ATP", `${c.meals} / ${Math.round(c.atp * 100)}%`) :
        row("Patch / turns", `${c.samples} left / ${c.tumbles}`) + row("Swimming", `${c.swim.toFixed(1)} &micro;m/s`);
      html += row("Oxygen / DOM", `${water.o[i].toFixed(2)} / ${water.carbon[i].toFixed(2)}`);
      if (c.s.name === "Difflugia") html += row("Daughter shell", `${c.grains} / 12`);
      if (c.zooids) html += row("Feeding branches", c.zooids);
      if (c.s.habituates) html += row("Oral crown", `${Math.round((1 - c.repair) * 100)}%`);
      if (c.s.taxis === "prey") html += row("Hunter", c.handling ? "Processing prey" : "Searching");
      if (c.s.neck) html += row("Tip offset", `${Math.hypot(c.reach || c.r, c.bend).toFixed(1)} &micro;m`);
    }
    if (scene === 2) html += row("Field direction", micro.field > 0 ? "Down-right" : "Up-left");
    if (scene === 1 && origin) {
      let n = 0;
      for (const p of world.food) if (p.points && Math.hypot(p.x - origin.x, p.y - origin.y) < 46) n += p.samples;
      html += row("Samples in nearby patches", n);
    }
    if (scene === 3 || scene === 4) {
      const col = micro.column(camera.x, water), i = col.sediment;
      html += row("Film / slime", `${water.biofilm[i].toFixed(3)} / ${water.eps[i].toFixed(3)} C`) +
        row("Mat phototrophs", `${Math.round(100 * col.green)}%`) +
        row("Oxygen at bed", water.o[i].toFixed(3)) + row("Loose grains", col.grains);
    }
    if (scene === 6) html += row("Relayed contractions", bells.reduce((n, c) => n + c.relayed, 0));
    $("sampleStats").innerHTML = html;
    $("microCounts").innerHTML = row("Bacterial samples", world.history.at(-1).samples.toLocaleString("en")) +
      row("Nanograzer bites", micro.bites) + row("Rods eaten", micro.predation) +
      row("Shed patches", micro.shed) + row("Grains collected", micro.collected);
  }

  function draw() {
    if (selected && !valid()) {
      ended = selected.fate || (selected.points ? "Sample grazed" : "Moved to another section");
      following = false;
    }
    const q = valid() ? point() : null;
    if (q && following) { camera.x = q.x; camera.y = q.y; }
    if (q && trails.at(-1)?.time !== world.time) {
      trails.push({x: q.x, y: q.y, time: world.time});
      while (world.time - trails[0].time > 3) trails.shift();
    }
    const canvas = $("liveSlide"), g = canvas.getContext("2d"), {x, y, z} = camera;
    camera.target = valid() ? selected : null;
    camera.sample = sample;
    slide.render(canvas, world, camera);
    const ink = Microscopy.ink();
    g.save();
    g.translate(canvas.width / 2, canvas.height / 2); g.scale(z, z); g.translate(-x, -y);
    if (origin) {
      const dx = water.dx, radius = canvas.width / z / 2;
      for (let px = Math.floor((x - radius) / dx) * dx; px < x + radius; px += dx) {
        for (let py = Math.floor((y - radius) / dx) * dx; py < y + radius; py += dx) {
          if (py > ground(px) || px < 24 || py < 24 || px > Pond.W - 24) continue;
          const level = water.carbon[water.cell(px + 12, py + 12)];
          g.globalAlpha = Math.min(0.45, Math.max(0, level - 0.08));
          g.fillStyle = "#ffc356"; g.fillRect(px, py, dx, dx);
        }
      }
      g.globalAlpha = 1;
    }
    if (q && $("trail").getAttribute("aria-pressed") === "true") {
      g.beginPath();
      for (const t of trails) g.lineTo(t.x, t.y);
      g.lineWidth = 2 / z; g.strokeStyle = ink; g.stroke();
    }
    if (q) {
      g.setLineDash([10 / z, 8 / z]);
      Specimens.paint(g, Specimens.oval(q.x, q.y, q.r * 1.18 + 12 / z), null, ink, 1.8 / z);
    }
    g.restore();
    const scale = [1, 2, 5, 10, 20, 50, 100].filter(d => d * z <= 140).pop() || 1;
    g.fillStyle = ink; g.font = "bold 21px Consolas, monospace";
    g.fillText(`${scale} \u00b5m`, 26, canvas.height - 38);
    g.fillRect(26, canvas.height - 27, scale * z, 3);
    $("fieldCount").textContent = `${slide.count} bacterial samples in view`;
    $("slideTime").textContent = `${world.time.toFixed(1)} s`;
  }

  return {show, draw, update};
}
