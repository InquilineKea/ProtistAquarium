"use strict";

function observatory({$, volume, current, detail, row, icon, toast, onMerge}) {
  const {max, min, floor, round, log2} = Math;
  const {clamp} = Pond;
  const dialog = $("studio"), station = $("station");
  const tabs = {chamber: "3D chamber", tracer: "Nutrients", family: "Family tree", replay: "Replay", trials: "Field trials"};
  const camera = new ChamberView.Camera();
  let pondReel = new Chronicle.Reel();
  const options = list => Object.entries(list).map(([key, text]) => `<option value="${key}">${text}</option>`).join("");
  const fmt = n => n.toFixed(2);
  const percent = n => (100 * n).toFixed(2) + "%";
  const track = (n, color = "#ebcc7b") => `<span class="studioTrack"><i style="width:${clamp(n, 0, 1) * 100}%;--ink:${color}"></i></span>`;
  const canvas = (id, label) => `<canvas id="${id}" class="studioScreen" width="1200" height="676" aria-label="${label}"></canvas>`;
  const sources = `<select id="recordSource" aria-label="Observation source"><option value="pond">Main pond</option><option value="chamber">3D chamber</option></select>`;
  const speciesOptions = Chamber.species.map(s => `<option value="${s.kind}">${s.name} / ${s.group}</option>`).join("");
  let tab, tank, film, focus, follow = false, drag, subject, source = "pond", stamp = 0, elapsed = 0;
  let speed = 1, running = true, element = "C", needDraw = true, nextRead = 0;
  let replay, result, day = 180, metric = "biomass", dayPlay = false, guide = false, lastStory = 0;
  let story, window3, parked;
  let gpu, pending, inFlight, started = false, gpuSteps = 0, solver = "Starting 3D solver";
  function fallback() {
    gpu?.device.destroy();
    gpu = null;
    pending = inFlight = null;
    solver = "CPU reference";
  }
  function startFlow() {
    if (started) return;
    started = true;
    Flow3.accelerate().then(engine => {
      gpu = engine;
      solver = `WebGPU / ${engine.device.label}`;
    }).catch(fallback);
  }
  // Accept a complete grid only at the tick it was requested for. Pausing,
  // stepping manually or loading a pond never commits a late GPU readback.
  function ready() {
    if (!gpu || tank.tick % 5) return true;
    if (pending) return !!pending.result;
    if (inFlight) return false;
    const job = pending = inFlight = {};
    const timer = setTimeout(() => { if (inFlight === job) fallback(); }, 3000);
    gpu.solve(tank.velocity, Flow3.forcing(tank)).then(result => {
      if (pending === job) job.result = result;
    }).catch(() => { if (inFlight === job) fallback(); }).finally(() => {
      if (inFlight === job) inFlight = null;
      clearTimeout(timer);
    });
    return false;
  }
  const ambient = () => tab === "chamber" || tab === "tracer";
  const byId = id => tank.cells.find(c => c.id === id);
  const live = () => source === "pond" ? volume.layers.flatMap(w => w.individuals()) : tank.cells;
  const archive = () => source === "pond" ? volume.layers.flatMap(w => w.archive) : tank.archive;
  const nameOf = c => c.name ?? c.s.name;
  const capture = () => pondReel.capture(current());
  capture();

  function reset() {
    if (!tank && !gpu) startFlow();
    pending = null;
    tank = new Chamber.Tank(volume.seed, {grid: true});
    gpuSteps = 0;
    film = new Chronicle.Reel(true);
    film.capture(tank);
    camera.home();
    focus = tank.cells.find(c => c.kind === 9);
    follow = false;
    running = true;
    speed = 1;
    subject = null;
    story = null; lastStory = 0;
  }
  function show(key, c) {
    if (!tank) reset();
    if (ambientKey(key)) startFlow();
    if (!dialog.open) {
      capture();
      source = c || !ambientKey(key) ? "pond" : "chamber";
      dialog.showModal();
    }
    if (c) { source = "pond"; subject = c.id; }
    tab = key;
    drag = null;
    dayPlay = false;
    stamp = elapsed = 0;
    station.innerHTML = "";
    for (const b of $("studioTabs").children) b.setAttribute("aria-pressed", b.dataset.page === key);
    if (ambient()) {
      source = "chamber"; subject = focus?.id; buildChamber();
    } else if (tab === "family") family();
    else if (tab === "trials") trials();
    else documentary();
    dialog.scrollTop = 0;
  }
  const ambientKey = key => key === "chamber" || key === "tracer";
  for (const [key, text] of Object.entries(tabs)) {
    const b = document.createElement("button");
    b.textContent = text;
    b.dataset.page = key;
    b.id = "visit-" + key;
    b.onclick = () => show(key);
    $("studioTabs").append(b);
  }
  function dive(c, sample) {
    const win = PondWindow.open(current(), c, sample);
    if (!win) { toast("Choose a free, living cell for the 3D window."); return; }
    if (!tank) reset();
    parked = {tank, film, focus, running, speed, gpuSteps};
    window3 = win;
    tank = win.tank;
    focus = win.focus;
    pending = story = null;
    running = guide = follow = false;
    speed = 1; gpuSteps = 0;
    film = new Chronicle.Reel(true);
    film.capture(tank);
    camera.home();
    $("studioTitle").textContent = `Pond window / Z${current().section + 1}`;
    show("chamber");
    aim(focus);
  }
  function leave() {
    dialog.close();
    if (!window3) return;
    const selected = focus?.dead ? byId(focus.eatenBy) || tank.cells.find(q => q.origin === focus.origin) : focus;
    const result = PondWindow.commit(window3, selected);
    ({tank, film, focus, running, speed, gpuSteps} = parked);
    follow = guide = false;
    pending = story = subject = window3 = parked = null;
    camera.home();
    $("studioTitle").textContent = "Observatory";
    onMerge(result);
  }
  $("leaveStudio").onclick = leave;
  dialog.oncancel = e => { e.preventDefault(); leave(); };
  dialog.onclose = () => { stamp = elapsed = 0; drag = null; };
  function aim(c, automatic = false) {
    if (!c) return;
    if (!automatic) guide = false;
    focus = c; subject = c.id; follow = true;
    camera.focus = 0;
    camera.center = c;
    camera.zoom = clamp((automatic ? 310 : 430) / c.r, 1.4, 110);
    if (ambient()) { sync(); render(); }
  }
  function sync() {
    $("findAnimal").value = focus?.kind ?? "";
    $("angle3").value = round(camera.angle * 180 / Math.PI);
    $("focal3").value = camera.focus;
    $("zoom3").value = log2(camera.zoom);
    $("follow3").setAttribute("aria-pressed", String(follow));
    $("director3").setAttribute("aria-pressed", String(guide));
    $("showFlow3").setAttribute("aria-pressed", String(camera.vectors));
    $("time3").textContent = running ? "Pause" : "Resume";
    $("rate3").value = speed;
    if (tab === "chamber") {
      $("plume3").setAttribute("aria-pressed", String(tank.collective));
      $("light3").value = tank.light;
      $("plumeRead").textContent = tank.collective ? "Coupled" : "Uncoupled";
    }
    $("angle3Value").textContent = $("angle3").value + "\u00b0";
    $("focal3Value").textContent = camera.focus + " \u00b5m";
    $("zoom3Value").textContent = camera.zoom.toFixed(1) + "\u00d7";
    needDraw = true;
  }

  function buildChamber() {
    const marked = tab === "tracer";
    station.innerHTML = `<div class="studioGrid"><section>
      <div class="studioStrip studioKey"><span>3.2 &times; 1.8 &times; 0.96 mm</span><span id="chamberClock"></span></div>
      ${canvas("chamberLens", "Rotatable freshwater chamber. Use the subject menu or tap a specimen to follow it.")}
      <div class="studioBar">
        <button class="primary" id="time3"></button><button id="frame3">+1 s</button>
        <select id="rate3" aria-label="Chamber speed">${options({0.25: "0.25x", 1: "1x", 3: "3x", 8: "8x"})}</select>
        <button id="whole3">Whole drop</button><button id="visitLeaf3">Leaf</button>
        <button id="showFlow3">${icon("stir")} Flow</button><button id="director3" title="Automatically follow recent events">Documentary</button>
      </div>
      <div class="studioDials">${[["zoom3", "Zoom", 0, 7, 0.01], ["angle3", "Rotation", -90, 90, 1], ["focal3", "Focus", -950, 950, 5]].map(
        ([id, name, lo, hi, step]) => `<label>${name}<input type="range" id="${id}" min="${lo}" max="${hi}" step="${step}"><output id="${id}Value"></output></label>`).join("")}</div>
      <p class="studioCaption" id="chamberCaption"></p>
      <div class="studioStrip studioKey"><span id="flowDevice"></span><span id="flowStats"></span></div>
      <small>${window3 ? `Live refinement / ${window3.groups.length} source cells and patches. Run this local sample while the wider pond waits. Close to return survivors, meals and nutrients to Z${current().section + 1}. Depth is reconstructed. Labels apply only here.` :
        "This chamber runs independently. To sample live pond cells, select Environment > Explore nearby pond life in 3D. Tap a swimmer or drag the field."}</small>
      </section><aside>
      <div class="studioBar"><select id="findAnimal" aria-label="Locate a species">${speciesOptions}</select>
        <button id="nextAnimal">Next</button></div>
      <div id="animalData"></div>
      <div class="studioBar"><button id="follow3">Follow</button><button id="tree3">Family</button><button id="story3">Replay</button></div>
      ${marked ? `<h3>Follow a label</h3><small>Gold rings show tagged tissue or meals. Marking replaces the previous label without adding food.</small>
        <div class="studioBar"><select id="labelStock" aria-label="Label material"><option value="leaf">Leaf litter</option><option value="focus">Selected tissue</option><option value="fungus">Fungi</option><option value="minerals">Mineral pool</option></select>
        <button id="label3" class="primary">Mark</button>
        <select aria-label="Tagged element" id="labelElement">${options({C: "Carbon", N: "Nitrogen", P: "Phosphorus"})}</select></div>
        <div id="tracerData"></div><small>C, N and P travel in fixed proportions, including the bundled mineral pool. These are relative mass units, not independent isotope kinetics.</small>` :
        `<div class="studioBar"><button id="trace3">Trace nutrients</button><button id="plume3">Bioconvection</button></div>
        <div class="studioLine"><label for="light3">Illumination</label><output id="plumeRead"></output></div>
        <input id="light3" aria-label="Chamber illumination" type="range" min="0" max="2" step=".1">
        <div class="studioBar"><button id="deplete3">Lower oxygen</button><button id="aerate3">Reaerate</button></div>
        <div id="tankData"></div><small>Switch off bioconvection to remove density-driven rolls and alignment. Background circulation remains.</small>`}
      <div class="studioBar"><button id="reset3">Restart chamber</button><button id="image3">Export PNG</button></div>
      </aside></div>`;
    if (window3) {
      $("visitLeaf3").hidden = true;
      $("findAnimal").options.length = 5;
      if (marked) {
        $("labelStock").value = "focus";
        for (const o of $("labelStock").options) if (["leaf", "fungus"].includes(o.value)) o.disabled = true;
      }
    }
    $("time3").onclick = () => { running = !running; elapsed = 0; sync(); };
    $("rate3").onchange = e => { speed = Number(e.target.value); };
    $("frame3").onclick = () => {
      running = false; elapsed = 0;
      pending = null;
      for (let j = 0; j < 20; j++) advance();
      sync(); render();
    };
    $("findAnimal").onchange = () => next(false);
    $("nextAnimal").onclick = () => next(true);
    function next(cycle) {
      const kind = Number($("findAnimal").value);
      const group = tank.cells.filter(c => c.kind === kind);
      const i = cycle ? group.indexOf(focus) + 1 : 0;
      if (group.length) aim(group[i % group.length]);
      else {
        guide = follow = false; focus = null; subject = null;
        sync(); $("findAnimal").value = kind; render();
      }
    }
    $("follow3").onclick = () => {
      if (!follow) aim(focus);
      else { guide = follow = false; camera.center = {x: focus.x, y: focus.y, z: focus.z}; sync(); }
    };
    $("tree3").onclick = () => { subject = focus.id; show("family"); };
    $("story3").onclick = () => show("replay");
    $("whole3").onclick = () => { camera.home(); guide = follow = false; sync(); render(); };
    $("visitLeaf3").onclick = () => {
      guide = follow = false; camera.home(); camera.zoom = 4;
      camera.center = tank.leaf; sync(); render();
    };
    $("director3").onclick = () => {
      guide = !guide;
      if (guide) { lastStory = -10; story = null; running = true; }
      sync(); render();
    };
    $("showFlow3").onclick = () => { camera.vectors = !camera.vectors; sync(); render(); };
    if (window3) {
      $("reset3").textContent = "Return to pond";
      $("reset3").classList.add("primary");
      $("reset3").onclick = leave;
    } else $("reset3").onclick = () => { reset(); show(tab); };
    $("image3").onclick = () => $("chamberLens").toBlob(blob => save(blob, "chamber-" + tank.tick + ".png"));
    for (const id of ["angle3", "focal3", "zoom3"]) $(id).oninput = () => {
      camera.angle = Number($("angle3").value) * Math.PI / 180;
      camera.focus = Number($("focal3").value);
      camera.zoom = 2 ** Number($("zoom3").value);
      sync(); render();
    };
    if (marked) {
      $("labelElement").value = element;
      $("labelElement").onchange = e => { element = e.target.value; render(); };
      $("label3").onclick = () => {
        const key = $("labelStock").value;
        if (tank.mark(key === "focus" ? focus : tank[key])) render();
        else $("chamberCaption").textContent = "No live material there. Choose another source.";
      };
    } else {
      $("trace3").onclick = () => show("tracer");
      $("plume3").onclick = () => { pending = null; tank.collective = !tank.collective; tank.currents(); sync(); render(); };
      $("light3").oninput = e => { tank.light = Number(e.target.value); needDraw = true; };
      for (const id of ["deplete3", "aerate3"]) $(id).onclick = () => {
        for (const w of tank.water) w.oxygen = id === "deplete3" ? 0.04 : 0.93;
        render();
      };
    }
    const lens = $("chamberLens");
    const xy = e => {
      const r = lens.getBoundingClientRect();
      return [(e.clientX - r.left) * 1200 / r.width, (e.clientY - r.top) * 676 / r.height];
    };
    lens.onpointerdown = e => {
      const [x, y] = xy(e);
      drag = {x, y, start: {...camera.center}};
      lens.setPointerCapture(e.pointerId);
    };
    lens.onpointermove = e => {
      if (!drag) return;
      const [x, y] = xy(e);
      if (Math.hypot(drag.x - x, drag.y - y) < 9 && !drag.moved) return;
      const dx = (drag.x - x) / camera.scale;
      drag.moved = true; guide = follow = false;
      camera.center = {x: clamp(drag.start.x + dx * camera.cos, 0, Chamber.W),
        y: clamp(drag.start.y + (drag.y - y) / camera.scale, 0, Chamber.H),
        z: clamp(drag.start.z + dx * camera.sin, 0, Chamber.D)};
      sync();
    };
    lens.onpointercancel = () => { drag = null; };
    lens.onpointerup = e => {
      if (drag && !drag.moved) aim(camera.pick(...xy(e)));
      drag = null;
    };
    sync(); render();
  }

  function render(read = true) {
    if (follow && focus && !focus.dead) camera.center = focus;
    camera.draw($("chamberLens"), tank, focus, tab === "tracer");
    needDraw = false;
    if (!read) return;
    $("chamberClock").textContent = `${tank.time.toFixed(1)} s  /  ${tank.cells.length} lives`;
    $("flowDevice").textContent = solver;
    $("flowStats").textContent = `64 x 36 x 20 / ${tank.solves} solves / ${gpuSteps} GPU this session`;
    const c = focus, k = c?.kind;
    $("follow3").disabled = !c || c.dead;
    $("tree3").disabled = !c;
    let text = "";
    if (c) {
      text = `<h3 style="color:${c.s.color}">${c.name} #${c.id}</h3><small>${c.s.note}</small>`;
      if (c.dead) {
        const cause = tank.archive.findLast(l => l.id === c.id)?.cause || "No longer present";
        text += row("Last observed", cause);
      } else {
        text += row("Activity", c.activity) + row("Age / generation", `${c.age.toFixed(1)} s / ${c.gen}`) +
          row("Depth / pitch", `${round(c.z)} &micro;m / ${round(c.pitch * 180 / Math.PI)}&deg;`) +
          row("Body / gut C", `${c.mass.toFixed(4)} / ${c.gut.mass.toFixed(4)}`) + row("Meals / offspring", `${c.meals} / ${c.offspring}`);
        if (k === 9 || k === 8) text += row("Molts", c.molts);
        if (k >= 5) text += row("Life stage", c.stage) + row(k === 10 ? "Bud" : "Brood", c.brood.mass.toFixed(4) + " C") +
          row("Development", Chamber.embryo(c)) + track(c.development, c.s.color);
        if (c.partner) text += row("Green symbionts", c.partner.mass.toFixed(4) + " C") + row("Sugar to host", c.sugar.toFixed(4) + " C");
        if (c.epibiont) text += row("Attached ciliates", c.epibiont.mass.toFixed(4) + " C") + row("Rods filtered", c.filtered);
        if (k < 2) text += row("Division threshold", percent(c.mass / (2 * c.quota))) + track(c.mass / (2 * c.quota), c.s.color);
      }
    } else text = "<p>No survivors of that type. Try another species or restart the chamber.</p>";
    $("animalData").innerHTML = text;
    const event = guide ? story : tank.events.find(e => /caught|released|budded|shed|dormancy/.test(e.text)) || tank.events[0];
    $("chamberCaption").textContent = event ? `${event.time.toFixed(1)} s / ${event.text}.` +
      (guide && c ? ` ${c.s.note}` : "") : guide ? "Waiting for a capture, molt or birth..." :
      window3 ? `${tank.source} is marked. Resume or step +1 s, then open Nutrients to follow the label.` :
        "The cast includes six animals, two independent bacterial populations and three protist groups. Look for the branching fungus on the leaf.";
    if (tab === "tracer") {
      const f = element === "C" ? 1 : Limnology[element], {tag, groups} = tank.inventory();
      let html = row("Source", tank.source) + row("Recovered", `${percent(tag / tank.label)} / ${fmt(f * tag)} ${element}`);
      for (const [name, p] of Object.entries(groups).sort((a, b) => b[1].tag - a[1].tag)) {
        const amount = p.tag * f;
        html += row(name, `${amount > 0 && amount < 0.0001 ? amount.toExponential(1) : amount.toFixed(4)} ${element}`) +
          track(p.tag / tank.label);
      }
      $("tracerData").innerHTML = html + row("Peak balance error", tank.peak.toExponential(2));
    } else {
      const n = tank.counts;
      $("tankData").innerHTML = row("Divisions / captures", `${n.divisions} / ${n.meals}`) +
        row("Dormant / awakenings", `${tank.cells.filter(c => c.dormant).length} / ${n.wakes}`) +
        (window3 ? row("Material error", tank.peak.toExponential(2)) : row("Leaf / fungi", `${fmt(tank.leaf.mass)} / ${fmt(tank.fungus.mass)} C`)) +
        row("Roll amplitude", `${fmt(tank.plume)} &micro;m/s`) +
        row("Bubbles / vented", `${tank.bubbles.length} / ${n.vents}`) +
        row(window3 ? "Local oxygen" : "Oxygen at leaf", percent(tank.water[Chamber.at(window3 && c ? c : tank.leaf)].oxygen));
    }
  }

  function visit(c) {
    if (source === "pond") { dialog.close(); detail(c, c.s, true); }
    else { show("chamber"); aim(c); }
  }
  function changeSource(rebuild) {
    $("recordSource").value = source;
    if (window3) { $("recordSource").disabled = true; $("recordSource").selectedOptions[0].text = "Pond window"; }
    $("recordSource").onchange = e => {
      source = e.target.value;
      subject = source === "chamber" ? focus?.id : null;
      rebuild();
    };
  }
  function family() {
    const residents = live(), past = archive();
    const preferred = residents.find(c => c.parent) || residents.find(c => c.s.name === "Paramecium") || residents[0];
    let branch = Chronicle.tree(residents, past, subject) || Chronicle.tree(residents, past, preferred?.id);
    station.innerHTML = `<div class="studioBar">${sources}<select id="kinSpecies" aria-label="Species"></select>
      <select id="kinId" aria-label="Individual"></select><button id="newestKin">Newest family</button></div>
      <div class="studioGrid"><section><div id="lineage"></div></section><aside id="lifeCard"></aside></div>`;
    changeSource(family);
    if (!branch) { $("lineage").textContent = "No recorded lives."; return; }
    const {selected: c, ancestors, daughters, siblings, kin, living} = branch;
    subject = c.id;
    const records = [...residents, ...past];
    const name = nameOf(c);
    const choose = id => { subject = id; family(); };
    for (const n of [...new Set(records.map(nameOf))].sort()) $("kinSpecies").add(new Option(n, n, false, n === name));
    $("kinSpecies").onchange = e => choose(records.find(q => nameOf(q) === e.target.value).id);
    for (const q of records.filter(o => nameOf(o) === name)) {
      $("kinId").add(new Option(`#${q.id} / G${q.gen}${q.ended != null ? " / ended" : ""}`, q.id, false, q.id === subject));
    }
    $("kinId").onchange = e => choose(Number(e.target.value));
    const recent = records.filter(q => q.parent).sort((a, b) => b.born - a.born)[0];
    $("newestKin").disabled = !recent;
    $("newestKin").onclick = () => choose(recent.id);
    const node = q => `<button data-life="${q.id}" aria-pressed="${q === c}"><span>${nameOf(q)} #${q.id}</span>
      <span>G${q.gen} / ${q.cause || (q.dormant || q.cyst ? "Resting" : "Living")}</span></button>`;
    const group = (title, members) => members.length ? `<h3>${title} / ${members.length}</h3><div class="tree">${members.map(node).join("")}</div>` : "";
    $("lineage").innerHTML = `<div class="studioKey">FOUNDER #${c.lineage} &nbsp; / &nbsp; ${living} LIVING</div>
      ${group("Ancestors", ancestors)}<h3>Selected life</h3><div class="tree">${node(c)}</div>
      ${group("Daughters", daughters)}${group("Siblings", siblings)}${group("Other living relatives", kin)}
      ${!c.parent && !c.offspring ? "<p>This founder has no offspring yet. Try Newest family after the first division.</p>" : ""}
      <small>Generations follow descent. Pond fission keeps one original ID; chamber fission retires the parent. Ended lives expire from the archive, so old branches may be incomplete.</small>`;
    for (const b of $("lineage").querySelectorAll("button")) b.onclick = () => choose(Number(b.dataset.life));
    const pop = residents.filter(o => nameOf(o) === name);
    $("lifeCard").innerHTML = `<h3>${name} #${c.id}</h3>` +
      row("Born / age", `${fmt(c.born)} s / ${fmt(c.age)} s`) +
      row("Meals / offspring", `${c.meals} / ${c.offspring}`) + row("Inherited pace", fmt(c.pace) + "x") +
      (c.lastMeal ? row("Last meal", c.lastMeal) : "") +
      (source === "pond" ? row("Threats detected", c.attacks) + row("Oxygen affinity", fmt(c.adaptation) + "x") +
        row("Stress exposure", fmt(c.exposureTime) + " s") + row("Damage / repaired", `${fmt(c.damage)} / ${fmt(c.repairs)}`) +
        row("Vigilance", fmt(c.vigilance) + "x") + row("Section / now or last", `Z${c.birthSection + 1} / Z${c.section + 1}`) : "") +
      (c.ended == null ? '<div class="studioBar"><button id="findKin" class="primary">Locate individual</button></div>' :
        row("Ended at", fmt(c.ended) + " s") + row("Outcome", c.cause)) +
      `<h3>Selection / ${pop.length} living</h3><small>Swimming pace by generation. Faster swimmers pay for extra work. Changes can also reflect chance and migration.</small>` +
      [[1, 1], [2, 2], [3, Infinity]].map(([a, b]) => {
        const group = pop.filter(q => q.gen >= a && q.gen <= b);
        if (!group.length) return "";
        const avg = group.reduce((s, q) => s + q.pace, 0) / group.length;
        return row(`G${a}${a === 3 ? "+" : ""} / ${group.length}`, fmt(avg) + "x") + track((avg - 0.5), "#92decf");
      }).join("");
    if ($("findKin")) $("findKin").onclick = () => visit(c);
  }

  function documentary() {
    const reel = source === "pond" ? pondReel : film;
    const end = reel.frames.length - 1;
    replay = {reel, index: max(0, end - 25), event: null, playing: end > 0, speed: 1};
    station.innerHTML = `<div class="studioGrid"><section>
      <div class="studioStrip studioKey"><span>FIELD RECORDING / 5 HZ</span><span id="reelClock"></span></div>
      ${canvas("filmLens", "Recorded movement and feeding events")}
      <input type="range" min="0" max="${end}" id="filmScrub" aria-label="Replay time">
      <div class="studioBar"><button id="roll" class="primary"></button><button id="rewind">Rewind 30 s</button>
        <select id="filmSpeed" aria-label="Replay speed">${options({0.25: "0.25x", 0.5: "0.5x", 1: "1x", 2: "2x"})}</select>
        <button id="filmWide">Wide view</button><button id="filmLocate">Find live</button></div>
      <p id="filmNote" class="studioCaption"></p>
      <small>Position replay, not video. The last 30 simulated seconds are sampled at 5 Hz. Ovals show body position, radius and heading; paused review never rewinds the ecosystem. Changing pond sections starts a new reel.</small></section>
      <aside><h3>Observed events</h3><div class="studioBar">${sources}
        <select id="storyFilter" aria-label="Event type"><option value="">All events</option><option>Feeding</option><option>Birth</option><option>Behavior</option><option>Survival</option></select></div>
        <div class="studioList" id="reelEvents"></div></aside></div>`;
    changeSource(documentary);
    $("filmSpeed").value = "1";
    $("filmSpeed").onchange = e => { replay.speed = Number(e.target.value); };
    $("roll").disabled = $("rewind").disabled = !end;
    $("roll").onclick = () => {
      if (replay.index >= end) replay.index = 0;
      replay.playing = !replay.playing;
      screenFilm();
    };
    $("rewind").onclick = () => { replay.index = 0; replay.playing = true; screenFilm(); };
    $("filmWide").onclick = () => { replay.event = null; screenFilm(); };
    $("filmScrub").oninput = e => { replay.playing = false; replay.index = Number(e.target.value); screenFilm(); };
    $("filmLocate").onclick = () => {
      const c = live().find(q => q.id === replay.event?.id);
      if (c) visit(c);
    };
    function stories() {
      const list = reel.stories($("storyFilter").value);
      $("reelEvents").innerHTML = list.map((e, i) => `<button data-story="${i}"><time>${e.time.toFixed(1)}s</time>${e.text}</button>`).join("") ||
        "<p>No matching events yet. Run this habitat for a few seconds, then reopen Replay.</p>";
      for (const b of $("reelEvents").querySelectorAll("button")) b.onclick = () => {
        replay.event = list[b.dataset.story];
        replay.index = max(0, reel.frames.findIndex(f => f.time >= replay.event.time - 2.6));
        replay.playing = true; elapsed = 0; screenFilm();
      };
    }
    $("storyFilter").onchange = stories;
    stories(); screenFilm();
  }
  function screenFilm() {
    const {event, reel, index, playing} = replay;
    const f = reel.frames[index];
    $("roll").textContent = playing ? "Pause" : "Play";
    $("filmScrub").value = index;
    $("filmLocate").disabled = !event || !live().some(q => q.id === event.id);
    $("reelClock").textContent = `${f.time.toFixed(1)} s / ${reel.frames.at(-1).time.toFixed(1)} s`;
    $("filmNote").textContent = event ? `${event.kind} at ${event.time.toFixed(1)} s: ${event.text}.` :
      "Pick an event to center its location. Set playback to 0.25x to slow down the approach.";
    reel.draw($("filmLens"), index, event);
  }

  function trials() {
    result ??= FieldTrials.run("drought", volume.seed);
    station.innerHTML = `<form class="trialForm" id="trialForm">
      <label>Treatment<select id="scenario">${options(FieldTrials.treatments)}</select></label>
      <label>First seed<input required type="number" id="fieldSeed" min="0" max="4294967295" value="${result.seed}"></label>
      <label>Pairs<select id="repeats"><option>1</option><option>6</option><option>12</option><option>24</option></select></label>
      <label>Days<select id="horizon"><option>180</option><option>365</option><option>730</option></select></label>
      <button class="primary" type="submit" id="runSeason">Run pairs</button></form>
      <div class="studioGrid"><section>
      <div class="studioStrip"><span class="studioKey" id="trialTitle"></span>
      <select id="stat" aria-label="Plot metric">${options(FieldTrials.metrics)}</select></div>
      <canvas id="seasonChart" class="studioScreen" width="960" height="340" aria-label="Control and treatment means over simulated days"></canvas>
      <div class="studioLegend"><span style="color:#8fe0e8">Control mean</span><span style="color:#ffd289">Treatment mean</span><span>Shading: days 35&ndash;154 each year</span></div>
      <div class="studioBar"><button id="playYear">Play year</button><output id="whichDay"></output><button id="trialCSV">Export CSV</button></div>
      <input id="trialDay" type="range" aria-label="Day to inspect" min="0">
      <div class="trialPair">${["Control", "Treatment"].map((label, i) => `<div><strong>${label} / active C</strong>
        <canvas width="470" height="120" aria-label="${label} guild biomass" id="stock${i}"></canvas></div>`).join("")}</div>
      <div class="studioLegend">${FieldTrials.names.map((n, j) => `<span style="color:${FieldTrials.colors[j]}">${n}</span>`).join("")}</div>
      </section><aside><div id="trialReport"></div>
      <h3>How to read this</h3><small>Each pair starts from the same eight guilds with matched weather. Curves show means. The difference is treatment minus control; SD describes spread across paired differences, not uncertainty in a real pond.</small>
      <p>Drying moves biomass into resting stages. Refill starts on day 155. Litter adds carbon on day 35; exclusion exports predator biomass. Other treatments change rates only.</p>
      <small>This day-scale model is separate from the spatial pond. Stocks use relative carbon units and fixed nitrogen and phosphorus quotas. Richness counts guilds above 0.01 C.</small></aside></div>`;
    $("scenario").value = result.treatment;
    $("repeats").value = result.pairs.length;
    $("horizon").value = result.days;
    $("stat").value = metric;
    let points;
    function compute() {
      points = FieldTrials.series(result, metric);
      $("trialDay").max = result.days;
      day = min(day, result.days);
      $("trialTitle").textContent = FieldTrials.treatments[result.treatment] + " / " + result.pairs.length + " pairs";
      renderChart();
    }
    $("trialForm").onsubmit = e => {
      e.preventDefault();
      result = FieldTrials.run($("scenario").value, Number($("fieldSeed").value), Number($("repeats").value), Number($("horizon").value));
      day = 100;
      dayPlay = false;
      compute();
    };
    $("stat").onchange = e => { metric = e.target.value; compute(); };
    $("trialDay").oninput = e => { dayPlay = false; day = Number(e.target.value); renderChart(); };
    $("playYear").onclick = () => {
      if (day >= result.days) day = 0;
      dayPlay = !dayPlay; renderChart();
    };
    $("trialCSV").onclick = () => save(new Blob([FieldTrials.csv(result)], {type: "text/csv"}), `pond-${result.treatment}-${result.seed}.csv`);
    function renderChart() {
      const p = points[day], F = FieldTrials;
      $("trialDay").value = day;
      $("playYear").textContent = dayPlay ? "Pause" : "Play year";
      $("whichDay").textContent = `Day ${day} / ${result.days}`;
      const g = $("seasonChart").getContext("2d"), top = max(0.01, ...points.map(q => max(q.control, q.treatment))) * 1.05;
      const x = d => 80 + 856 * d / result.days, y = v => 288 - 260 * v / top;
      g.clearRect(0, 0, 960, 340);
      g.font = "20px 'Trebuchet MS', sans-serif";
      for (let i = 35; i < result.days; i += 365) {
        g.fillStyle = "#f1c36a13"; g.fillRect(x(i), 16, x(i + 120) - x(i), 272);
      }
      for (let j = 0; j <= 4; j++) {
        const v = j * top / 4;
        Specimens.line(g, 80, y(v), 936, y(v), "#9cdddd33", 1);
        g.fillStyle = "#bed4cd"; g.fillText(fmt(v), 10, y(v) + 6);
        const t = round(result.days * j / 4);
        g.fillText(t, x(t) - 16, 320);
      }
      for (const arm of ["control", "treatment"]) {
        g.beginPath(); g.lineWidth = 3;
        for (const q of points) g.lineTo(x(q.day), y(q[arm]));
        g.strokeStyle = arm === "control" ? "#8fe0e8" : "#ffd289"; g.stroke();
      }
      Specimens.line(g, x(day), 16, x(day), 293, "#e5fce3", 1.8);
      const means = ["control", "treatment"].map(key => {
        const list = result.pairs.map(pair => pair[key][day]);
        const avg = fn => list.reduce((s, v) => s + fn(v), 0) / list.length;
        return {stocks: F.names.map((_, i) => avg(q => q.live[i])), water: avg(q => q.water), rest: avg(q => q.bank)};
      });
      const high = max(1e-6, ...means.flatMap(v => v.stocks));
      means.forEach((m, j) => {
        const ctx = $("stock" + j).getContext("2d");
        ctx.clearRect(0, 0, 470, 120);
        m.stocks.forEach((v, i) => {
          ctx.fillStyle = F.colors[i]; ctx.fillRect(i * 59, 117 - v / high * 110, 50, v / high * 110);
        });
      });
      $("trialReport").innerHTML = `<h3>${F.metrics[metric]}</h3>` + row("Control", fmt(p.control)) + row("Treatment", fmt(p.treatment)) +
        row("Paired difference", fmt(p.delta)) + row("Paired SD", p.sd == null ? "Needs two pairs" : fmt(p.sd)) +
        row("Treatment water", percent(means[1].water)) + row("Resting C", fmt(means[1].rest)) +
        row("Peak ledger error", result.peak.toExponential(2));
    }
    trials.draw = renderChart;
    compute();
  }
  function save(blob, name) {
    if (!blob) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
  function advance() {
    if (pending?.result) gpuSteps++;
    tank.step(pending?.result);
    pending = null;
    film.capture(tank);
    if (guide && tank.time - lastStory >= 4 && tank.tick % 5 === 0) {
      const recent = tank.events.filter(e => e.time > lastStory && e.time >= tank.time - 4 && e.id !== focus?.id);
      const pick = recent.find(e => /shed|budded|released|resumed/.test(e.text) && byId(e.id)) ||
        recent.find(e => /caught/.test(e.text) && byId(e.id)) ||
        recent.find(e => /divided/.test(e.text) && tank.cells.some(c => c.parent === e.id));
      if (pick) {
        story = pick; lastStory = tank.time;
        aim(byId(pick.id) || tank.cells.find(c => c.parent === pick.id), true);
      }
    }
    if (follow && focus?.dead) { follow = false; $("follow3").setAttribute("aria-pressed", "false"); }
    needDraw = true;
  }
  function paint(now) {
    const delta = stamp ? clamp((now - stamp) / 1000, 0, 0.12) : 0;
    stamp = now;
    if (ambient()) {
      if (running) elapsed += delta * speed;
      let n = 0;
      while (running && elapsed >= Chamber.dt && n++ < 12 && ready()) { elapsed -= Chamber.dt; advance(); }
      elapsed = min(elapsed, 0.35);
      if (needDraw || now >= nextRead) {
        render(now >= nextRead);
        if (now >= nextRead) nextRead = now + 260;
      }
    } else if (tab === "replay" && replay.playing) {
      elapsed += delta * replay.speed;
      if (elapsed >= 0.2) {
        elapsed -= 0.2;
        replay.index = min(replay.index + 1, replay.reel.frames.length - 1);
        if (replay.index >= replay.reel.frames.length - 1) replay.playing = false;
        screenFilm();
      }
    } else if (tab === "trials" && dayPlay) {
      elapsed += delta * 16;
      if (elapsed >= 1) {
        day = min(day + floor(elapsed), result.days); elapsed %= 1;
        if (day === result.days) dayPlay = false;
        trials.draw();
      }
    }
  }
  function restore(drop) {
    pending = story = subject = null;
    tank = drop;
    running = guide = follow = false;
    stamp = elapsed = lastStory = gpuSteps = 0;
    camera.home();
    pondReel = new Chronicle.Reel();
    capture();
    film = new Chronicle.Reel(true);
    focus = tank?.cells.find(c => c.kind === 9) || tank?.cells[0];
    if (tank) film.capture(tank);
  }
  return {show, paint, capture, dive, restore, snapshot: () => window3 ? null : tank, refining: () => !!window3};
}
