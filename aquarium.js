"use strict";

(() => {
  const $ = id => document.getElementById(id);
  const canvas = $("pond"), panel = $("panel"), content = $("content");
  const icon = id => `<svg aria-hidden="true"><use href="#${id}"/></svg>`;
  const params = new URLSearchParams(location.search);
  const requested = Number(params.get("sections"));
  const volume = new PondVolume.Volume(PondVolume.modes.includes(requested) ? requested : 1);
  const view = new Habitat(canvas);
  let world = volume.layers[0];
  const {clamp, ground, species, additions, flora, microbes, bear, rotifers, STEP} = Pond;
  const mobile = () => window.innerWidth < 690;
  const featured = ["Tokophrya", "Asterionella", "Vampyrella", "Loxodes", "Epistylis", "Chaos"].map(name => Pond.types[name]);
  const catalogue = [...rotifers.kinds, ...featured, bear, ...microbes, ...Object.values(flora),
    ...species.filter(s => !featured.includes(s)).sort((a, b) => a.name.localeCompare(b.name))];
  const pad = n => String(Math.floor(n)).padStart(2, "0");
  const clock = t => `${pad(t / 3600)}:${pad(t / 60 % 60)}:${pad(t % 60)}`;
  const pct = x => Math.round(x * 100) + "%";
  const hasPanel = () => !panel.hidden;
  const pointers = new Map();
  let mode = "inspect", chosen, selected, hover, pointer, drag, pinch, page, lastEvent;
  let following = false, speed = 1, paused = false, dirty = true, timer, lastFeed = -1;
  let panelOpener = null;
  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  // Local-only presentation preference; the simulation and its seed stay unchanged.
  let introSeen = false;
  try { introSeen = sessionStorage.getItem("protistIntroSeen") === "1"; } catch {}
  function hideWelcome() {
    $("welcome").hidden = true;
    try { sessionStorage.setItem("protistIntroSeen", "1"); } catch {}
  }
  let foodType = "mixed";
  let watched = null, sampleIndex = 0;
  let specimen = -1;
  let cellTrace = [];
  const engine = new PondEngine.Engine(world, () => queueMicrotask(engineChanged));
  const invalidate = () => engine.invalidate();
  let sampleTime = performance.now(), sampleTick = 0, ticksPerSecond = 0;

  function engineChanged() {
    dirty = true;
    if (engine.gpu && !view.particles) {
      const layer = view.particles = new ParticleGPU(view, world.limits.food);
      layer.start().catch(() => layer.stop()).finally(() => { dirty = true; });
    } else if (!engine.gpu && view.particles) {
      view.particles.stop();
      view.particles = null;
    }
  }

  function engineReadout() {
    const waiting = !engine.ready && engine.mode !== "cpu";
    $("engineMode").value = engine.mode;
    $("adapter").textContent = engine.adapter ? `Hardware: ${engine.adapter}` : "";
    $("computePath").textContent = waiting ? "Starting..." : engine.gpu ?
      (engine.worker ? "WebGPU + worker" : "WebGPU") : engine.worker ? "CPU worker" : "CPU";
    $("engineStats").innerHTML = row("Simulation ticks / s", paused ? "Paused" : ticksPerSecond.toFixed(1)) +
      row("Particle layer", view.particles?.ready ? "WebGPU" : "Canvas 2D") +
      row("Water updates", `${engine.completed} offloaded / ${engine.localSteps} local`) +
      (volume.size > 1 && engine.gpu ? row("GPU sections", `${engine.sections.size} / ${volume.size}`) : "") +
      (engine.gpu ? row("GPU tracer updates", engine.gpuTransport) : "") +
      (engine.completed ? row("Last water round trip", `${engine.elapsed.toFixed(1)} ms`) : "");
    $("engineNote").textContent = (volume.size > 1 && engine.gpu ? "One GPU queue serves every section. " : "") +
      (waiting ? "The pond keeps running while the water engine starts." :
      engine.gpu ? "GPU: flow, light, pH and four tracers. CPU: living cells and conserved material. Strong currents use CPU tracer substeps." :
      engine.reason ? "Acceleration unavailable. The pond continues on CPU." :
      engine.worker ? "The worker handles water and chemistry. Cells and interactions stay on the main thread." :
      "All calculations run locally on the main thread. The browser may still accelerate Canvas 2D.");
  }

  function toast(message) {
    clearTimeout(timer);
    $("notice").textContent = message;
    $("notice").hidden = false;
    timer = setTimeout(() => { $("notice").hidden = true; }, 2300);
  }

  function setMode(next, type) {
    mode = next;
    chosen = type;
    hover = null;
    for (const btn of document.querySelectorAll("[data-mode]")) {
      btn.setAttribute("aria-pressed", String(btn.dataset.mode === mode));
    }
    if (next !== "inspect") hideWelcome();
    const hint = $("hint");
    hint.hidden = mode === "inspect";
    hint.textContent = mode === "stir" ? "Drag to stir the water" :
      mode === "feed" ? (foodType === "flake" ? "Tap to drop a food flake" : "Tap to scatter food") :
      chosen ? `Tap to place ${chosen.name}${chosen.anchor ? " on the bed" : ""}` : "";
    canvas.style.cursor = mode === "inspect" ? "grab" : "crosshair";
    dirty = true;
  }

  function open(title, name, html, back) {
    const keyboard = document.activeElement?.matches("button, a");
    hideWelcome();
    if (panel.hidden) panelOpener = keyboard ? document.activeElement : null;
    panel.classList.remove("microscope");
    panel.classList.toggle("lab", ["web", "waterLab", "atlas", "depth"].includes(name));
    $("depth").setAttribute("aria-expanded", String(name === "depth"));
    $("microLab").setAttribute("aria-expanded", String(name === "microLab"));
    $("atlas").setAttribute("aria-expanded", String(name === "atlas"));
    page = name;
    if (page !== "watch") watched = null;
    panel.querySelector("h2").textContent = title;
    panel.hidden = false;
    $("prev").hidden = !back;
    $("prev").onclick = back || null;
    content.innerHTML = html;
    content.scrollTop = 0;
    $("guide").classList.toggle("active", name === "guide");
    $("encounters").classList.toggle("active", name === "encounters" || name === "watch");
    $("settings").classList.toggle("active", name === "settings" || name === "seasons");
    $("web").classList.toggle("active", name === "web");
    $("waterLab").classList.toggle("active", name === "waterLab");
    $("events").classList.toggle("active", name === "events");
    $("help").classList.toggle("active", name === "help");
    $("discover").classList.toggle("active", name === "discover");
    if (keyboard) panel.focus({preventScroll: true});
    if (name !== "detail") { selected = null; following = false; }
    dirty = true;
  }

  function close() {
    panel.hidden = true;
    $("atlas").setAttribute("aria-expanded", "false");
    $("depth").setAttribute("aria-expanded", "false");
    $("microLab").setAttribute("aria-expanded", "false");
    panel.classList.remove("microscope");
    selected = page = watched = null;
    following = false;
    for (const id of ["guide", "settings", "encounters", "events", "help", "web", "waterLab", "discover"]) $(id).classList.remove("active");
    if (panelOpener?.isConnected && !panelOpener.closest("[hidden]")) panelOpener.focus({preventScroll: true});
    panelOpener = null;
    dirty = true;
  }

  function toggle(name, show) {
    if (page === name) close();
    else { setMode("inspect"); show(); }
  }

  function centerOn(c) {
    const point = c.plant ? c.points[Math.floor(c.points.length / 2)] :
      c === selected && c.s.bacterium && specimen >= 0 ? Microcosm.position(c, specimen, ground, {}) : c;
    view.cx = point.x + (hasPanel() && !mobile() ? Math.min(197, view.width * 0.21) / view.z : 0);
    view.cy = point.y + (hasPanel() && mobile() ? panel.offsetHeight * 0.45 / view.z : 0);
    view.constrain(); dirty = true;
  }

  function find(s) {
    if (s === bear) return world.tardigrade;
    const all = s.rotifer ? world.rotifers : s.bacterium ? world.food : s.diet ? world.cells : world.plants;
    let best = Infinity, result;
    for (const c of all) {
      if (c.s !== s) continue;
      const d = Math.hypot(c.x - view.cx, c.y - view.cy);
      if (d < best) { best = d; result = c; }
    }
    return result;
  }

  function portrait(el, s, w, h) {
    if (!s.diet) {
      el.innerHTML = icon("leaf");
      el.firstElementChild.classList.add("leafIcon");
      return;
    }
    const c = document.createElement("canvas");
    c.width = w * 2; c.height = h * 2;
    c.style.width = w + "px"; c.style.height = h + "px";
    const g = c.getContext("2d");
    g.scale(2, 2);
    const r = s.rays || s.trunk ? h * 0.2 : s.suctor || s.flags || s.rotifer ? h * 0.28 :
      s.colony || s.bottom || s.name === "Micrasterias" ? h * 0.38 : Math.min(w * 0.36, h * 0.55);
    Specimens.draw(g, {s, r, x: s.trunk ? w * 0.36 : w / 2, y: h / 2, phase: 0, ext: 1, a: s.anchor ? -0.91 : -0.38}, 0, 1.3);
    el.append(c);
  }

  function guide(add = false, saved = {}) {
    const tabs = add ? ["All", "Protists", "Bacteria", "Animal"] : ["All", "Protists", "Bacteria", "Plants", "Animal"];
    const habitats = [...new Set([...species, ...rotifers.kinds].map(s => s.habitat))];
    let category = saved.category || "All";
    open(add ? "Add life" : "Field guide", add ? "add" : "guide", `
      <p>${add ? "Choose a protist, rotifer or bacterial group, then tap the pond. Stalked cells and biofilms attach to the bed." :
        `${species.length} protist types, ${microbes.length} bacterial groups, 3 rotifers, ${Object.keys(flora).length} kinds of vegetation and a rare water bear. Select a name to locate it.`}</p>
      <div class="guideTabs">${tabs.map(tab => `<button aria-pressed="${category === tab}">${tab}</button>`).join("")}</div>
      <div class="guideFilters">
        <button id="newTaxa" aria-pressed="${!!saved.recent}">New &middot; ${additions.length}</button>
        <select id="habitat" aria-label="Filter protists by habitat or rarity">
          <option value="">All habitats</option><option value="east">Eastern additions (11)</option>${habitats.map(h => `<option>${h}</option>`).join("")}
          <option value="rare">Rare at start (1 or 2)</option>
          <option value="founders">30 new founders</option>
        </select>
      </div>
      <input type="search" id="search" placeholder="Search by name, group or role" aria-label="Search by name, group or role">
      <small id="matches" role="status"></small>
      <div id="list"></div>`);
    $("search").value = saved.query || "";
    $("habitat").value = saved.habitat || "";
    const filter = () => {
      const match = $("search").value.trim().toLowerCase();
      const recent = $("newTaxa").getAttribute("aria-pressed") === "true";
      const habitat = $("habitat").value;
      content.querySelector(".guideFilters").hidden = !["All", "Protists"].includes(category);
      const list = $("list");
      list.replaceChildren();
      for (const s of catalogue) {
        const kind = s.animal ? "Animal" : s.bacterium ? "Bacteria" : !s.diet ? "Plants" : "Protists";
        if ((add && (!s.diet || s === bear)) || (category !== "All" && category !== kind)) continue;
        if (recent && !additions.includes(s)) continue;
        if (habitat === "founders" ? !s.rare : habitat === "rare" ? !(s.count <= 2) : habitat === "east" ? !s.eastOnly : habitat && s.habitat !== habitat) continue;
        if (![s.name, s.group, s.role, kind, s.habitat].join(" ").toLowerCase().includes(match)) continue;
        const entry = document.createElement("button");
        const n = s === bear ? 1 : s.bacterium ? world.food.filter(p => p.s === s).length :
          s.diet ? world.abundance(s) : world.plants.filter(p => p.s === s).length;
        entry.className = "entry";
        if (kind === "Protists") entry.dataset.taxon = s.name;
        if (s.rotifer) entry.dataset.rotifer = s.name;
        entry.innerHTML = `<span></span><span><strong>${s.name}</strong><small>${s === bear ? "Rare tardigrade" : s.role}</small></span>
          <span class="count">${n}</span>${icon(add ? "plus" : "chev")}`;
        portrait(entry.firstElementChild, s, 48, 43);
        entry.onclick = () => {
          if (add) { close(); setMode("add", s); }
          else {
            const state = {category, recent, habitat, query: $("search").value, scroll: content.scrollTop};
            detail(find(s), s, true, () => guide(false, state));
          }
        };
        list.append(entry);
      }
      $("matches").textContent = `${list.children.length} ${list.children.length === 1 ? "entry" : "entries"}  /  Counts in pond`;
      if (!list.children.length) list.innerHTML = '<p class="muted">No matches. Try another habitat or search term.</p>';
    };
    for (const tab of content.querySelectorAll(".guideTabs button")) tab.onclick = () => {
      category = tab.textContent;
      for (const button of tab.parentElement.children) button.setAttribute("aria-pressed", String(tab === button));
      $("search").value = "";
      $("habitat").value = "";
      $("newTaxa").setAttribute("aria-pressed", "false");
      filter();
    };
    $("newTaxa").onclick = () => {
      const b = $("newTaxa");
      b.setAttribute("aria-pressed", String(b.getAttribute("aria-pressed") !== "true"));
      filter();
    };
    $("habitat").onchange = filter;
    $("search").oninput = filter;
    filter();
    content.scrollTop = saved.scroll || 0;
  }

  function detail(c, s, locate = false, back = () => guide(), k = -1) {
    if (c && c.section != null && c.section !== world.section) {
      chooseSection(c.section);
      back = depth.show;
    }
    setMode("inspect");
    if (selected !== c) cellTrace = [];
    selected = c;
    specimen = c && s.bacterium ? (k < 0 ? 31 - Math.clz32(c.live) : k) : -1;
    const eats = s.diet?.map(name => name === "Bacteria" ? "bacteria" : name) || [];
    if (s.filmGrazer) eats.push("biofilm");
    if (s.leafGrazer) eats.push("leaf film");
    if (s.source) eats.push(s.source);
    if (s.photo || !s.diet) eats.unshift("light + nutrients");
    if (s.uptake) eats.push("dissolved organics");
    const enemies = [...species, ...rotifers.kinds, bear].filter(o => Pond.eats(o, s)).map(o => o.name);
    const cellular = !!s.diet;
    open(s.name, "detail", `
      <div id="stage">
        <div class="portrait" id="portrait">${cellular ? '<canvas id="lens" width="990" height="696" aria-label="Live microscope view"></canvas>' : ""}</div>
        ${cellular ? `<div class="split labButtons"><button id="lensButton">${icon("expand")}Microscope</button>
          ${s.diet.length ? `<button id="offer">${icon("feed")}${s.parasite ? "Offer host" : "Offer food"}</button>` : ""}</div>
          <div class="lensOnly split">
            <button id="vectors" aria-pressed="false">${icon("stir")}Flow</button>
            ${s.habituates ? `<button id="tap">Tap</button>` : ""}
            <button id="pulse">Stir</button>
            <button id="freeze"></button>
          </div>
          <div class="lensOnly">${Microscopy.controls()}</div>
          ${s.habituates ? '<button class="wide lensOnly" id="injure">Injure oral crown</button>' : ""}
          ${c?.mito ? `<div class="lensOnly" id="cellTools">
            <div class="split labButtons">
              ${c.vacuoles && !s.colony && !s.contractile ? '<button id="organelleLabels" aria-pressed="true">Labels</button>' : ""}
              <button id="restrict"></button>
            </div>
            <small>Pause this cell's respiration for 9 simulated seconds. Watch the membrane potential fall before ATP runs low.</small>
          </div>` : ""}
          <p class="lensOnly muted">${s.rotifer ? "Watch the beating crown, paired jaws and food moving through the gut." :
            s.animal ? "Animal-aligned view. Watch the clawed legs and pumping pharynx." :
            s.bacterium ? "This view centers one moving sample from a shared bacterial patch." :
            "Cell-aligned view. Pink rims mark fused food vacuoles. Organelle positions are schematic."} Arrows show the local current.</p>` : ""}
      </div>
      <div id="readings">
      <div class="eyebrow" style="color:${s.color}">${s.group} &middot; ${s.role}</div>
      ${c?.mito ? `<div class="lensOnly" id="cellLab">
        <h3>Cell energy &middot; last 20 s</h3>
        <canvas id="cellTrace" width="640" height="158" aria-label="Relative ATP and mitochondrial potential over time"></canvas>
        <div class="plotKey"><span id="atpKey"></span><span id="mitoKey"></span></div>
        <div id="cellStats"></div>
        ${c.vacuoles ? `<label class="row">Water influx <output id="inflowValue"></output></label>
          <input id="inflow" aria-label="Section osmotic water influx" type="range" min="0" max="2.5" step="0.1" value="${world.osmosis}">
          <small>Applies to this section. 1&times; is normal freshwater. Excess water slows movement and pumping.</small>` : ""}
      </div>` : ""}
      ${s.habitat ? row("Typical habitat", s.habitat) : ""}
      <div id="individual"></div>
      ${c && PondWindow.supported(s) ? `<button class="wide" id="dive">${icon("expand")}Explore this cell in 3D</button>
        <small>Step a local pond sample. Its survivors and nutrients return when you close the window.</small>` : ""}
      ${c?.lineage ? `<button class="wide" id="ancestry">${icon("net")}Life history &amp; family tree</button>` : ""}
      ${cellular && !s.bacterium ? `<button id="expose" class="wide">${icon("drop")}Release plastic nearby</button>` : ""}
      <button class="wide" id="pairView" hidden>${icon("pair")}Watch encounter</button>
      <div id="lastContact" hidden></div>
      <div class="split">
        <button class="primary" id="track">${icon("home")}Follow</button>
        ${cellular && s !== bear ? `<button id="introduce">${icon("plus")}Add life</button>` : ""}
      </div>
      <h3>Field notes</h3><p>${s.info}</p>
      ${s.matingTypes ? `<p>This model uses ${s.matingTypes} mating types. Mature cells of different types can conjugate when food is scarce. Division inherits the resulting traits.</p>` : ""}
      <h3>Food web</h3>
      <button id="actualMeals" class="wide">${icon("net")}See observed meals</button>
      <p>Energy source: ${eats.join(", ")}.${enemies.length ? "<br>Prey of: " + enemies.join(", ") + "." : ""}</p>
      <div id="local"></div></div>`, back);
    $("actualMeals").onclick = () => lab.web(s.name);
    if ($("ancestry")) $("ancestry").onclick = () => studio.show("family", c);
    if ($("dive")) $("dive").onclick = () => studio.dive(selected, specimen);
    if (cellular) Microscopy.bind(() => { dirty = true; });
    if ($("organelleLabels")) $("organelleLabels").onclick = () => {
      const btn = $("organelleLabels");
      btn.setAttribute("aria-pressed", String(btn.getAttribute("aria-pressed") !== "true"));
      dirty = true;
    };
    if ($("restrict")) $("restrict").onclick = () => {
      if (selected.dead || selected.cyst) return;
      const m = selected.mito;
      m.restrictedUntil = m.restrictedUntil > selected.age ? 0 : selected.age + 9;
      if (paused) toast("Resume to see the cell respond.");
      dirty = true;
    };
    if ($("inflow")) $("inflow").oninput = () => {
      world.osmosis = Number($("inflow").value);
      dirty = true;
    };
    if ($("expose")) $("expose").onclick = () => lab.expose(selected);
    if (cellular) {
      if (!c) {
        const g = $("lens").getContext("2d");
        Specimens.draw(g, {s, r: s.rays ? 132 : 190, x: 495, y: 348, a: -0.28, phase: 0, ext: 1}, 0, 1);
      }
      if ($("introduce")) $("introduce").onclick = () => { close(); setMode("add", s); };
      $("lensButton").onclick = () => {
        const wide = panel.classList.toggle("microscope");
        $("lensButton").innerHTML = wide ? `${icon("shrink")}Collapse` : `${icon("expand")}Microscope`;
        content.scrollTop = 0;
        dirty = true;
      };
      $("vectors").onclick = () => {
        $("vectors").setAttribute("aria-pressed", String($("vectors").getAttribute("aria-pressed") !== "true"));
        dirty = true;
      };
      $("pulse").onclick = () => {
        if (!selected || selected.dead) return;
        invalidate();
        world.stir(selected.x + selected.r * 0.65, selected.y, 19, -9, true);
        if (paused) toast("Resume to see the disturbance.");
        dirty = true;
      };
      $("freeze").onclick = pause;
      if ($("injure")) $("injure").onclick = () => {
        if (!selected || selected.dead || selected.repair) return;
        invalidate();
        world.injure(selected);
        dirty = true;
      };
      if ($("tap")) $("tap").onclick = () => {
        invalidate();
        if (!selected || selected.dead) return;
        world.contacts.disturb(selected, 0.39);
        world.ripple(selected.x, selected.y, "#ade8ff", 76);
        dirty = true;
      };
      $("pairView").onclick = () => {
        const other = Encounters.focus(selected);
        if (other) watch([selected, other]);
        else toast("That encounter has ended.");
      };
      if ($("offer")) $("offer").onclick = () => {
        invalidate();
        const name = world.offer(selected);
        toast(name ? `${name} added nearby${paused ? " - Resume to watch" : ""}` : "No room to add prey right now.");
        dirty = true;
      };
    } else portrait($("portrait"), s, 226, 127);
    $("track").onclick = () => {
      if (!selected || selected.dead || sampleLost()) {
        const other = find(s);
        if (!other) { toast("No living example. Use Add life."); return; }
        detail(other, s, true, back);
      }
      following = !following;
      if (following) {
        if (panel.classList.contains("microscope")) $("lensButton").click();
        view.mag = s.animal ? 1.1 : s.bacterium ? 14 : s.nano ? 9 : Math.max(view.mag, 1.43); view.constrain();
        centerOn(selected);
      }
      updateDetail();
    };
    updateDetail();
    if (c && (locate || mobile() || view.screen(c.x, c.y).x > view.width - 406)) {
      if (locate) view.mag = s.animal ? 1.1 : s.bacterium ? 14 : s.nano ? 9 : Math.max(1.25, view.mag);
      view.constrain();
      centerOn(c);
    }
  }

  function row(title, value) {
    return `<div class="row"><span>${title}</span><b>${value}</b></div>`;
  }

  function meter(name, fraction, color) {
    const value = pct(clamp(fraction, 0, 1));
    return row(name, value) + `<div class="barValue"><span style="width:${value};background:${color}"></span></div>`;
  }

  function lifeReadings(c, group = false) {
    const tag = group ? ` #${c.id}` : "";
    let html = "";
    if (c.patch && c.age < c.patch.until) {
      html += row("Patch memory" + tag, `${(c.patch.until - c.age).toFixed(1)} s`) +
        row("Last meal site", `${Math.round(Math.hypot(c.x - c.patch.x, c.y - c.patch.y))} &micro;m away`);
    }
    if (c.revisits) html += row("Fed on return" + tag, c.revisits);
    if (c.failedDiet && c.age < c.cautionUntil && c.energy > 0.25) {
      html += row("Avoiding" + tag, `${c.failedDiet.name} / ${(c.cautionUntil - c.age).toFixed(1)} s`);
    }
    if (c.s.name === "Vorticella") {
      if (c.departure) html += row("From old stalk" + tag, `${Math.round(Math.hypot(c.x - c.departure.x, c.y - c.departure.y))} &micro;m`);
      else if (!c.dispersal) html += row("Poor feeding" + tag, `${c.poorSite.toFixed(1)} s`);
    }
    if (c.plastic) {
      html += row("Plastic inside" + tag, `${c.plastic} ${c.plastic === 1 ? "piece" : "pieces"}`);
      if (!group) {
        const pieces = world.pollution.particles.filter(p => p.host === c);
        html += `<small class="polymer">${pieces.map(p => `${p.shape} #${p.id} / ${Pollution.dimensions(p)}${p.transfers ? " via prey" : ""}`).join("<br>")}</small>` +
          row("Dry plastic mass", `${pieces.reduce((v, p) => v + p.massPg, 0).toFixed(2)} pg`) +
          row("Pollutant on plastic", pieces.reduce((v, p) => v + p.bound, 0).toFixed(4));
      }
    }
    if (c.s.rotifer) {
      html += meter("Crown extension" + tag, c.crown, c.s.color);
      if (c.s.paddles) html += row("Paddles", c.startle > 0 ? `${c.startle.toFixed(1)} s recovery` : "Ready");
      if (c.s.spiny) html += row("Hunter exposure" + tag, pct(c.exposure)) + row("Spines at birth", pct(c.spines));
      if (c.broodC) {
        html += meter(c.s.jaws ? "Internal brood" : "Egg development", c.eggAge, "#ffcd91");
        if (c.s.spiny) html += row("Daughter spines", pct(c.eggSpines));
      }
    }
    if (c.matingType) {
      html += row("Mating type" + tag, `${c.matingType} / ${c.s.matingTypes}`);
      if (c.mate && (!group || c.id < c.mate.id)) html += meter("Conjugation", c.exchange, "#96ffe4");
      if (c.exchanges) html += row("Exchanges" + tag, `${c.exchanges} &middot; last #${c.lastMate}`);
    }
    if (c.s.speed && (!group || c.matingType)) {
      html += row("Pace / vigilance" + tag, `${pct(c.pace)} / ${pct(c.vigilance)}`);
      if (!group) html += row("Founder", "#" + c.lineage);
    }
    if (c.s.brooding && c.division) {
      html += meter(LifeCycles.stage(c) + tag, c.division, "#cafa82");
      html += row("Brood investment", `${c.broodC.toFixed(3)} C`);
    }
    if (c.carrier || (!group && c.infection)) {
      const parasite = c.infection || c;
      html += meter("Sporangium", parasite.load, "#ffa88d") +
        row("Host reserves", `${parasite.carrier.energy.toFixed(3)} C`);
    }
    return html;
  }

  function cellReadings(c) {
    if (c.s === bear) return lifeReadings(c) + meter("Energy reserves", c.energy, "#efcf94") +
      row("Water bears in pond", "1") + row("Meals", c.meals) + row("Walking speed", `${c.swim.toFixed(1)} &micro;m/s`) +
      row("Molts / deposited eggs", `${c.molts} / ${c.laid}`) + row("Dormant", c.dormant ? "Yes" : "No");
    if (c.s.bacterium) return meter("Metabolic activity", c.rate, c.s.color) +
      row("Sample / remaining", `${specimen + 1} / ${c.samples} left`) + row("Patch biomass", `${c.mass.toFixed(4)} C`) +
      row("Estimated cells", c.cells.toLocaleString("en")) +
      row("Motion", c.s.taxis) + row("Swim / glide", `${c.swim.toFixed(1)} &micro;m/s`) +
      row("Tumbles", c.tumbles) +
      row("Habitat", c.attached ? "Biofilm" : c.substrate && !c.substrate.dead ? "Organic particle" : "Suspended") +
      row("Patches in pond", world.food.filter(p => p.s === c.s).length);
    let html = meter("Energy reserves", c.energy / 1.24, "#bdf492") + meter("ATP availability", c.atp, "#85dedc");
    html += lifeReadings(c);
    if (c.s.name === "Difflugia") html += row("Daughter shell", `${c.grains} / 12 grains`) + row("Inherited grains", c.shell);
    if (c.zooids) html += row("Feeding branches", `${c.zooids} / 5`);
    if (c.s.diatom) html += row("Valve size", pct(c.valve));
    if (c.s.name === "Arcella" && c.division) html += meter("New test", c.test, "#ffd58d");
    if (c.s.brooding) html += row("Steering bias", `${(c.bias * 100).toFixed(1)}%`);
    if (c.s.contractile || c.s.name === "Vorticella") html += row("Relayed contractions", c.relayed);
    if (c.s.neck) html += row("Tip offset", `${Math.hypot(c.reach || c.r, c.bend).toFixed(1)} &micro;m`);
    if (c.division && !c.s.brooding) html += meter("Division", c.division, "#e3baff");
    if (c.dispersal) html += row("Life stage", "Telotroch");
    else if ((c.s.anchor && !c.s.rigid) || c.s.contractile) html += row("Extension", pct(c.ext));
    if (c.held) html += meter(`Feeding on ${c.held.s.name}`, c.drain, c.s.color);
    if (c.s.trichocysts) html += meter("Trichocysts ready", c.defense, "#a8eaff");
    if (c.s.inducible) html += meter("Raft defense", c.armor, "#d2f58a");
    if (c.s.habituates) {
      html += meter("Habituation", c.habituation, "#9fdfff") + meter("Oral crown", 1 - c.repair, "#94fcb7");
      $("injure").disabled = c.repair > 0;
    }
    if (c.s.filmGrazer) html += row("EPS scraped", `${(c.scraped || 0).toFixed(3)} C`);
    if (c.s.host) html += row("Partner biomass", `${c.partnerC.toFixed(3)} C`) +
      row("Partner sugar", `${c.partnerSugar.toFixed(4)} C/s`);
    else if (c.s.photo) html += row("Organics released", `${c.exudate.toFixed(4)} C/s`);
    if (c.wrap > 0) html += row("Engulfment", pct(c.wrap));
    html += row("Meals / Generation", `${c.meals} / ${c.gen}`);
    if (c.mealBags.length) {
      html += `<div class="digestion">${c.mealBags.map(b =>
        `<span style="--progress:${pct(b.progress)}" title="${b.name}: ${pct(b.progress)}">${b.name} ${pct(b.progress)}</span>`).join("")}</div>`;
    }
    return html;
  }

  function drawLens() {
    if (page === "watch") { Optics.encounter($("lens"), world, watched); return; }
    if (page !== "detail" || !selected || selected.plant || selected.dead || sampleLost()) return;
    Optics.lens($("lens"), world, selected, panel.classList.contains("microscope"), $("vectors").getAttribute("aria-pressed") === "true",
      $("organelleLabels")?.getAttribute("aria-pressed") === "true", specimen);
  }

  function cellScope(c) {
    const m = c.mito;
    const remaining = m.restrictedUntil - c.age;
    $("restrict").textContent = remaining > 0 ? `Restore / ${remaining.toFixed(1)} s` : "Pause respiration";
    $("restrict").disabled = !!c.cyst;
    $("atpKey").textContent = `ATP ${pct(c.atp)}`;
    $("mitoKey").textContent = `Potential ${pct(m.potential)}`;
    if (!cellTrace.length || world.time > cellTrace.at(-1).time) {
      cellTrace.push({time: world.time, atp: c.atp, potential: m.potential});
      while (world.time - cellTrace[0].time > 20) cellTrace.shift();
    }
    Optics.traces($("cellTrace"), cellTrace, ["atp", "potential"], 1, true);
    let html = row("ATP synthesis", `${m.synthesis.toFixed(3)} /s`) +
      row("Oxygen index", pct(c.oxygen)) + row("Respiration", `${c.respiration.toFixed(4)} C/s`);
    html += meter("Cell damage", c.damage, "#f8948d") + row("Lysosome fusions", c.fusions);
    if (c.powerhouses) html += row("Local potentials", c.powerhouses.map(p => pct(p.potential)).join(" / "));
    if (c.intake && !c.dispersal) html += row("Mouth inflow", `${world.water.intakeAt(c, {}).inward.toFixed(1)} &micro;m/s`);
    if (c.s.diet.length) {
      html += `<h3>Food vacuoles &middot; ${c.mealBags.length}</h3>`;
      html += c.mealBags.length ? c.mealBags.map(b =>
        meter(`${b.name} / pH ${b.ph.toFixed(1)}`, b.progress, b.fused ? "#ff9bc9" : "#ffe1f2") +
        `<small>${b.fused ? "Lysosome fused" : b.transit ? "Oral transit" : "Acidifying / docking " + pct(b.dock)} &middot; ${b.remaining.toFixed(3)} C left</small>`).join("") :
        "<small>No meal inside. Offer food to try a capture.</small>";
    }
    if (c.vacuoles) {
      html += `<h3>Contractile vacuoles</h3>` +
        c.vacuoles.map((f, j) => meter(`Filling ${j + 1}`, f, "#91eefa")).join("") +
        row("Discharges", c.pulses) + row("Water backlog", `${c.waterLoad.toFixed(2)} units`);
      $("inflowValue").textContent = `${world.osmosis.toFixed(1)}\u00d7`;
    }
    $("cellStats").innerHTML = html;
  }

  function sampleLost() {
    return specimen >= 0 && selected && !(selected.live & (1 << specimen));
  }

  function updateDetail() {
    const c = selected;
    const inactive = !c || c.dead || sampleLost();
    if ($("dive")) $("dive").disabled = inactive || !PondWindow.available(c);
    if ($("cellLab")) {
      $("cellLab").hidden = $("cellTools").hidden = inactive;
      if (!inactive && panel.classList.contains("microscope")) cellScope(c);
    }
    $("pairView").hidden = inactive || !Encounters.focus(c);
    if ($("expose")) $("expose").disabled = inactive;
    $("lastContact").hidden = !c?.encounter;
    if (c?.encounter) $("lastContact").innerHTML = eventText(c.encounter);
    if ($("lensButton")) {
      $("lensButton").disabled = inactive && !panel.classList.contains("microscope");
      $("pulse").disabled = inactive;
      if ($("tap")) $("tap").disabled = inactive || c.age < c.nextStimulus;
      if ($("offer")) $("offer").disabled = inactive || !!c.dispersal || !!c.carrier || !!c.mate;
      $("freeze").textContent = paused ? "Resume" : "Pause";
    }
    if (inactive) {
      following = false;
      $("individual").innerHTML = `<p>${sampleLost() ? "This sample was grazed." : c ? c.fate : "Not currently in the pond."}</p>`;
      $("track").textContent = "Find another";
      $("local").replaceChildren();
      return;
    }
    const status = c.plant ? (c.rate > 0.116 ? "Growing" : "Using reserves") : c.activity;
    $("individual").innerHTML = row("Activity", status) + (c.plant ?
      meter("Vitality", c.vitality, "#bdf492") + row("Segments / Shed", `${c.points.length} / ${c.shed}`) +
      row("Photosynthesis index", pct(c.rate)) : cellReadings(c));
    $("track").innerHTML = `${icon("home")}${following ? "Unfollow" : "Follow"}`;
    const w = world.water;
    const i = c.plant ? c.points[Math.floor(c.points.length / 2)].i : w.cell(c.x, c.y);
    const flow = Math.hypot(w.u[i], w.v[i]);
    const re = (Math.abs(c.swim) || flow) * (2 * c.r) * 1e-6 / 1.024 ** (21 - world.waterTemperature);
    const physiology = c.plant || c.s.animal || c.s.bacterium ? "" : `<h3>Cell physiology</h3>` +
      row("Age", Math.floor(c.age) + " s") + row("Respiration", `${c.respiration.toFixed(4)} C/s`) +
      row("Food absorbed", `${c.assimilation.toFixed(4)} C/s`) +
      (c.s.photo ? row("Photosynthesis index", pct(c.production)) : "") +
      (c.symbionts ? row("Algal partners", pct(c.symbionts)) : "") +
      (c.vacuoles ? row("Vacuole pulses", c.pulses) : "") +
      (c.parent ? row("Parent cell", "#" + c.parent) : "") +
      '<p class="muted">Relative rates and stores, not laboratory measurements.</p>';
    $("local").innerHTML = physiology + `<h3>Local water</h3>` + row("Habitat", Watershed.reaches[Watershed.zone(c.x)].name) +
      (c.crossings ? row("Boundary crossings", c.crossings) : "") +
      row("pH / Light", `${w.ph[i].toFixed(2)} / ${pct(w.light[i])}`) +
      row("Oxygen index", pct(w.o[i])) + row("DIC / Free CO2", `${w.dic[i].toFixed(3)} / ${w.co2[i].toFixed(3)}`) +
      row("Nitrate / Phosphate", `${w.n[i].toFixed(3)} / ${w.phosphate[i].toFixed(3)}`) +
      row("Ammonium / Nitrite", `${w.ammonium[i].toFixed(3)} / ${w.nitrite[i].toFixed(3)}`) +
      row("Free NH3 / Sulfide", `${w.nh3[i].toFixed(4)} / ${w.sulfide[i].toFixed(4)}`) +
      row("DOM / POM", `${w.carbon[i].toFixed(3)} / ${w.pom[i].toFixed(3)}`) +
      row("Grazer cue index", w.cue[i].toFixed(4)) +
      row("Turbidity / pollutant", `${w.turbidity[i].toFixed(3)} / ${w.pollutant[i].toFixed(3)}`) +
      row("Flow", `${flow.toFixed(1)} &micro;m/s`) + (c.plant ? "" : row("Estimated Re", re.toExponential(1)));
  }

  function eventText(e) {
    return `<div class="contactNote"><time>${clock(e.time)}</time><strong>${e.text}</strong><small>${e.detail}</small></div>`;
  }

  function encounters(preset) {
    if (Encounters.samples.includes(preset)) sampleIndex = Encounters.samples.indexOf(preset);
    open("Encounters", "encounters", `
      <h3>Microscope experiments</h3>
      <button id="openCell" class="pairLink"><span>Inside Paramecium<small>Watch ATP, digestion and water pumps</small></span>${icon("chev")}</button>
      <div class="split labButtons" id="bellTrials">${Encounters.samples.filter(s => s.currents).map(s =>
        `<button>${s.title}</button>`).join("")}</div>
      <small>Choose a Vorticella pair to compare their feeding currents.</small>
      <h3>Introduce a group</h3>
      <div class="trial">
        <select id="scenario" aria-label="Encounter to introduce">${Encounters.samples.map((s, i) =>
          `<option value="${i}">${s.title}</option>`).join("")}</select>
        <div id="pairPreview"></div><small id="trialNote"></small>
        <button id="startTrial" class="primary wide">${icon("plus")}Introduce &amp; watch</button>
      </div>
      <small>Adds real organisms to this pond. Outcomes depend on nearby life and conditions.</small>
      <h3>Decisions in progress</h3>
      <div id="strategies"></div>
      <h3>Watch in the pond &middot; <span id="activeCount"></span></h3>
      <div id="activePairs"></div>
      <h3>Since startup</h3><div id="outcomes"></div>
      <div class="split"><h3>Latest encounters</h3>
        <select id="eventFilter" aria-label="Filter encounters">
          <option value="">All events</option><option value="captures">Captures</option>
          <option value="escapes">Escapes</option><option value="contests">Contests</option>
          <option value="refuges">Shelter</option><option value="defenses">Defenses</option>
          <option value="partners">Partners</option><option value="exchanges">Conjugation</option>
          <option value="infections">Parasitism</option><option value="broods">Daughters</option>
          <option value="dispersal">Dispersal</option><option value="hatches">Rotifer births</option>
          <option value="departures">Stalk departures</option><option value="settlements">Settlement</option>
          <option value="revisits">Patch revisits</option><option value="switches">Prey switches</option>
        </select>
      </div><div id="contacts"></div>`);
    $("scenario").value = String(sampleIndex);
    $("openCell").onclick = () => {
      const c = find(Pond.types.Paramecium);
      if (!c) return toast("No Paramecium here. Introduce one with Add life.");
      detail(c, c.s, true, encounters);
      $("lensButton").click();
    };
    for (const btn of $("bellTrials").children) btn.onclick = () => {
      $("scenario").value = Encounters.samples.findIndex(s => s.title === btn.textContent);
      $("scenario").onchange();
      $("startTrial").scrollIntoView({block: "nearest"});
    };
    $("scenario").onchange = () => {
      sampleIndex = Number($("scenario").value);
      const s = Encounters.samples[sampleIndex];
      $("trialNote").textContent = (s.predator ? `Also introduces ${s.predator}. ` : "") + s.note;
      $("pairPreview").innerHTML = `<div><span></span>${s.rival ? "2 " : ""}${s.actor}</div>${icon("pair")}
        <div><span></span>${s.neighbor ? "2 " : ""}${s.target}</div>`;
      for (const [i, slot] of [...$("pairPreview").querySelectorAll("span")].entries()) {
        portrait(slot, Pond.types[i ? s.target : s.actor], 86, 66);
      }
    };
    $("scenario").onchange();
    $("startTrial").onclick = () => {
      invalidate();
      const sample = Encounters.samples[sampleIndex];
      const {x, y} = Encounters.site(world, sample, view.cx, view.cy);
      const group = world.contacts.introduce(sample, x, y);
      if (!group) { toast("Not enough room for all participants, food or plastic in this section."); return; }
      watch(group, sample);
    };
    $("eventFilter").onchange = refreshEncounters;
    refreshEncounters();
  }

  function refreshEncounters() {
    const {history, totals} = world.contacts;
    const decisions = $("strategies");
    if (!decisions.matches(":hover, :focus-within") || !decisions.children.length) {
      const subjects = [
        world.cells.find(c => c.activity === "Returning to feeding patch") ||
          world.cells.find(c => c.activity === "Searching around last meal"),
        world.cells.find(c => c.departure) ||
          world.cells.find(c => c.s.name === "Vorticella" && c.energy < 0.51 && c.poorSite > 4),
        world.cells.find(c => c.failedDiet && c.age < c.cautionUntil && c.energy > 0.25)
      ];
      decisions.replaceChildren();
      for (const c of subjects.filter(Boolean)) {
        const el = document.createElement("button");
        const note = c.failedDiet && c.age < c.cautionUntil ? `After a failed strike on ${c.failedDiet.name}` :
          c.departure ? "Looking for a new stalk site" : c.s.anchor ? "Poor feeding, low reserves" : c.activity;
        el.className = "pairLink";
        el.innerHTML = `<span>${c.s.name} #${c.id}<small>${note}</small></span>${icon("chev")}`;
        el.onclick = () => {
          if (c.dead) { toast("That cell has died."); el.remove(); return; }
          if (c.section !== world.section) return detail(c, c.s, true);
          const other = Encounters.focus(c);
          watch(other ? [c, other] : [c]);
        };
        decisions.append(el);
      }
      if (!decisions.children.length) decisions.innerHTML = "<small>Waiting for a patch search, a hungry bell or a hunter recovering from a failed strike.</small>";
    }
    const list = $("activePairs");
    const rank = c => c.mate || c.carrier ? 2 : c.held ? 1 : 0;
    const pairs = world.individuals().filter(c => c.carrier || (c.mate && c.id < c.mate.id) || c.held || c.pursuit || c.caught || (c.wrap > 0 && c.chase?.id))
      .filter(c => Encounters.focus(c)).sort((a, b) => rank(b) - rank(a));
    $("activeCount").textContent = pairs.length;
    // Keep buttons stable while the user is pointing at a moving target.
    if (!list.matches(":hover, :focus-within") || !list.children.length) {
      const signature = pairs.slice(0, 5).map(c => `${c.id}:${Encounters.focus(c).id}:${!!c.held}`).join(",");
      if (list.dataset.pairs !== signature) {
        list.dataset.pairs = signature;
        list.replaceChildren();
        if (!pairs.length) list.innerHTML = "<small>No active pairs right now. Resume the pond or introduce a group.</small>";
        for (const a of pairs.slice(0, 5)) {
          const b = Encounters.focus(a);
          const btn = document.createElement("button");
          btn.className = "pairLink";
          btn.innerHTML = `<span><strong>${a.s.name} &middot; ${b.s.name}</strong>
            <small>${a.mate ? "Conjugation" : a.carrier ? "Parasitism" : a.held ? "In contact" : a.caught || a.wrap > 0 ? "Capturing" : "In pursuit"} &nbsp; #${a.id} / #${b.id}</small></span>${icon("chev")}`;
          btn.onclick = () => {
            if (a.dead || b.dead || Encounters.focus(a) !== b) {
              toast("That encounter has ended.");
              btn.remove(); list.removeAttribute("data-pairs");
              return;
            }
            watch([a, b]);
          };
          list.append(btn);
        }
      }
    }
    $("outcomes").innerHTML = [["captures", "Captures"], ["escapes", "Escapes"], ["contests", "Contests"],
      ["defenses", "Defenses"], ["refuges", "Shelter"], ["partners", "Partners"],
      ["infections", "Infections"], ["exchanges", "Exchanges"], ["broods", "Daughters"],
      ["revisits", "Fed on return"], ["switches", "Prey switches"], ["departures", "Left stalk"]].map(([k, title]) =>
      `<div><b>${totals[k]}</b><small>${title}</small></div>`).join("");
    const kind = $("eventFilter").value;
    $("contacts").innerHTML = history.filter(e => !kind || e.kind === kind).slice(0, 10).map(eventText).join("") ||
      "<small>No matching observations in the last 80 events.</small>";
  }

  function watch(group, sample) {
    watched = group;
    const pumps = group.length === 2 && group.every(c => c.intake);
    open(sample?.title || "Live encounter", "watch", `
      <div id="stage">
        <canvas id="lens" width="990" height="696" aria-label="Shared microscope for this group"></canvas>
        <div class="split labButtons">
          <button id="freeze"></button>
          <button id="nextTick" title="Pause and advance 0.1 simulation seconds">+0.1 s</button>
          <button id="pulse">${icon("stir")}Stir</button>
        </div>
        <small>${sample?.note || "Numbered rings follow these individuals. A dashed line shows a target; a solid line shows a grip."}
          ${pumps ? "Arrows follow the water at each mouth. Negative inflow means water is moving away." :
            group.some(c => c.s.grazer || c.s.name === "Vorticella") ? "Dotted rings mark recent feeding sites or abandoned stalks." : ""}
          ${group.some(c => c.s.inducible) ? "Amber shading shows local grazing cues." : ""}</small>
      </div>
      <div id="readings">
        <h3>Under the lens</h3>
        <div id="members">${group.map((c, j) => `<button class="pairLink">
          <b style="background:${Optics.marks[j]}">${j + 1}</b>
          <span><strong>${c.s.name} #${c.id}</strong><small></small></span>${icon("chev")}</button>`).join("")}</div>
        ${pumps ? `<h3>Live mouth flow</h3>
          <div id="mouthFlow"></div>
          <div class="split labButtons"><button id="recoil">Recoil #2</button><button id="feedPair">Feed both</button></div>
          <div class="flowTest">
            <div class="ends"><strong>Neighbor effect</strong><button id="comparePumps">Resample</button></div>
            <div id="pumpTest"></div>
            <small>Inflow at #1 with and without #2. Same positions and effort, no background current or other pumps. The live pond is unchanged.</small>
          </div>` : ""}
        <div id="contactState"></div>
        <button class="wide" id="trialPlastic">${icon("drop")}Release plastic nearby</button>
        <button class="wide" id="watchWeb">${icon("net")}See feeding map</button>
        <button id="offspring" class="wide" hidden>Watch offspring</button>
        <h3>Group observations</h3><div id="groupHistory"></div>
      </div>`, encounters);
    panel.classList.add("microscope");
    $("watchWeb").onclick = () => lab.web(group[0].s.name);
    const local = c => !c.dead && c.section === world.section;
    if (pumps) {
      const [a, b] = group;
      $("comparePumps").onclick = () => {
        const {time, alone, together} = world.comparePumps(a, b);
        const delta = together - alone;
        $("pumpTest").innerHTML = row("#1 alone", `${alone.toFixed(1)} &micro;m/s`) +
          row("With #2", `${together.toFixed(1)} &micro;m/s`) +
          row(`Change at ${time.toFixed(1)} s`, `${delta > 0 ? "+" : ""}${delta.toFixed(1)} &micro;m/s`);
      };
      if (group.every(c => local(c) && !c.dispersal)) $("comparePumps").click();
      $("recoil").onclick = () => {
        world.contract(b);
        if (paused) toast("Advance a step or resume to see #2 contract.");
        dirty = true;
      };
      $("feedPair").onclick = () => {
        if (world.food.length + 48 > world.limits.food) return toast("Not enough space for two food pulses.");
        invalidate();
        for (const c of group) world.offer(c);
        dirty = true;
      };
    }
    $("trialPlastic").onclick = () => lab.expose(group.find(c => local(c) && (c.s.corona || c.s.diet.includes("Bacteria"))) || group.find(local));
    for (const [j, btn] of [...$("members").children].entries()) {
      btn.onclick = () => detail(group[j], group[j].s, true, () => watch(group, sample));
    }
    $("freeze").onclick = pause;
    $("offspring").onclick = () => {
      const children = world.individuals().filter(c => watched.some(p => p.id === c.parent));
      if (!children.length) return;
      if (children.length === 1) detail(children[0], children[0].s, true, () => watch(group, sample));
      else watch(children.slice(0, 3));
    };
    $("nextTick").onclick = () => {
      if (!paused) pause();
      debt = 0;
      invalidate();
      const end = world.tick + 3;
      while (volume.tick < end) volume.step();
      dirty = true;
      refreshWatch();
    };
    $("pulse").onclick = () => {
      const target = group.find(c => local(c) && c.held) || group.find(local);
      if (!target) return;
      invalidate();
      world.stir(target.x, target.y, 19, -9, true);
      dirty = true;
      refreshWatch();
    };
    refreshWatch();
  }

  function refreshWatch() {
    $("freeze").textContent = paused ? "Resume" : "Pause";
    $("pulse").disabled = watched.every(c => c.dead || c.section !== world.section);
    $("trialPlastic").disabled = $("pulse").disabled;
    if ($("mouthFlow")) {
      const active = c => !c.dead && c.section === world.section && !c.dispersal;
      const b = watched[1];
      $("recoil").disabled = !active(b) || b.recoil > 0 || b.ext <= 0.88;
      $("comparePumps").disabled = $("feedPair").disabled = !watched.every(active);
      $("mouthFlow").innerHTML = watched.map((c, j) => active(c) ?
        row(`#${j + 1} &middot; ${c.meals} meals`, `${world.water.intakeAt(c, {}).inward.toFixed(1)} &micro;m/s`) +
        meter(`Pump ${j + 1}`, c.ext > 0.85 ? c.motor : 0, Optics.marks[j]) :
        row(`#${j + 1}`, "No longer attached")).join("");
    }
    $("offspring").hidden = !world.individuals().some(c => c.parent && watched.some(p => p.id === c.parent));
    let readings = "";
    for (const [j, c] of watched.entries()) {
      const button = $("members").children[j];
      button.disabled = !!c.dead;
      button.querySelector("small").textContent = c.dead ? c.fate : c.section !== world.section ? `Moved to Z${c.section + 1} / Follow` : c.activity;
      if (c.dead || c.section !== world.section) continue;
      readings += lifeReadings(c, true);
      if (c.s.name === "Vorticella") readings += meter(`Reserves #${c.id}`, c.energy / 1.24, "#bdf492");
      if (c.held) readings += meter("Capture", c.drain, "#ffcd82");
      if (c.wrap > 0) readings += meter("Engulfment", c.wrap, "#ffcd82");
      if (c.s.trichocysts) readings += meter("Trichocysts ready", c.defense, "#a8eaff");
      if (c.s.inducible) readings += meter(`Raft defense #${c.id}`, c.armor, "#d2f58a");
      if (c.s.host) readings += row("Partner biomass", `${c.partnerC.toFixed(3)} C`) +
        row("Partner sugar", `${c.partnerSugar.toFixed(4)} C/s`);
    }
    $("contactState").innerHTML = readings;
    const relevant = world.contacts.history.filter(e => watched.some(c => e.a === c.id || e.b === c.id));
    $("groupHistory").innerHTML = relevant.slice(0, 5).map(eventText).join("") || "<small>No recent observations for this group.</small>";
  }

  function budgetReadout() {
    engineReadout();
    const {current, net, peak} = world.budget;
    const fmt = n => n.toLocaleString("en", {maximumFractionDigits: 2, minimumFractionDigits: 2});
    $("massRows").innerHTML = ["C", "N", "P"].map(key =>
      `<tr><th>${key}</th><td>${fmt(current[key])}</td><td>${net[key] > 0 ? "+" : ""}${fmt(net[key])}</td></tr>`).join("");
    $("residual").textContent = peak.toExponential(1);
    $("gasN").textContent = fmt(world.water.n2Gas);
    $("dayPhase").textContent = `${world.cycle ? (world.sun > 0 ? "Day" : "Night") : world.climate.season} / ${pct(world.sun)}`;
    $("cycleLength").textContent = world.seasonal ? `${world.yearSeconds / 8} s` : "3 min";
    $("seasonStatus").textContent = `${world.climate.season} / ${world.waterTemperature.toFixed(1)} \u00b0C`;
  }

  function changeLayer(name) {
    if (!name) return view.layer;
    view.layer = name;
    $("layerKey").hidden = name === "Natural";
    const scale = Habitat.fields[name];
    if (scale) {
      const [, low, high, from, to] = scale;
      $("layerKey").innerHTML = `${name} &nbsp; ${low}<i style="background:linear-gradient(90deg,${from},${to})"></i>${high}`;
    } else {
      $("layerKey").textContent = name === "Food web" ? "Gold: grip / Mint: mates / Peach: host" :
        "Flow  /  Longer arrows = faster water";
    }
    dirty = true;
  }

  function settings() {
    const controls = [
      ["current", "Background current", 0, 2.5, 0.05],
      ["aeration", "Surface gas exchange", 0, 2, 0.05],
      ["light", "Sunlight", 0, 1.25, 0.05],
      ["photoperiod", "Daylight per cycle", 0, 24, 1],
      ["richness", "Nutrient supply", 0, 1.6, 0.05],
      ["osmosis", "Osmotic water influx", 0, 2.5, 0.1],
      ["temperature", "Temperature", 8, 31, 1],
      ["q10", "Metabolic Q10", 1, 3, 0.1]
    ];
    open("Environment", "settings", `
      <div class="ends"><h3>Pond map &middot; ${Pond.W / 1000} mm</h3><button id="atlasLink">Explore habitats ${icon("chev")}</button></div>
      <canvas id="map" width="600" height="216" aria-label="Pond map. Click to move the viewing area, or use arrow keys to pan."></canvas>
      <small>Select a spot to move there.</small>
      <button class="wide" id="snapshots">${icon("log")}Saved aquariums ${icon("chev")}</button>
      <button class="wide" id="depthLink">Depth lab &amp; larger aquariums ${icon("chev")}</button>
      <button class="wide" id="liveWindow">Explore nearby pond life in 3D ${icon("expand")}</button>
      <button class="wide" id="seasons">${icon("leaf")}Seasons &amp; pond states ${icon("chev")}</button>
      <div id="seasonStatus"></div>
      <button class="wide" id="qualityLink">${icon("drop")}Pollution lab ${icon("chev")}</button>
      <details class="accounting" id="enginePanel">
        <summary>Acceleration <b id="computePath"></b></summary>
        <label class="row">Engine<select id="engineMode">
          <option value="auto">High performance / WebGPU</option>
          <option value="worker">CPU worker</option>
          <option value="cpu">CPU reference</option>
        </select></label>
        <small id="adapter"></small>
        <div id="engineStats"></div>
        <small id="engineNote"></small>
      </details>
      <label class="row">Display quality<select id="displayQuality" aria-label="Display quality">
        <option value="auto">Balanced (recommended)</option><option value="low">Low power</option><option value="high">Detailed (up to 2× DPI)</option>
      </select></label><small id="renderQualityNote">Only rendering detail changes; cell physics, counts and all experiment inputs are preserved.</small>
      <h3>View layer</h3>
      <div class="layers">${["Natural", "Flow", "Food web", ...Object.keys(Habitat.fields)].map(name =>
        `<button aria-pressed="${view.layer === name}">${name}</button>`).join("")}</div>
      <h3>Feed tool</h3>
      <div class="split" id="foodType">
        <button data-food="mixed">Bacteria + debris</button><button data-food="flake">Food flake</button>
      </div>
      <small>Choose a food, then tap the water to add it.</small>
      <details class="accounting"><summary>Element balance</summary>
        <table><thead><tr><th>Pool</th><th>Inventory</th><th>Net input</th></tr></thead><tbody id="massRows"></tbody></table>
        <div class="row">Nitrogen in N2<b id="gasN"></b></div>
        <div class="row">Peak relative error<b id="residual"></b></div>
        <small>Model units at the last tick. Includes dissolved, particulate, living and sediment pools. Net input counts gas exchange, arrivals and feeding.</small>
      </details>
      <h3>Water conditions</h3>
      <div class="row">Surface light<b id="dayPhase"></b></div>
      <label class="row"><span>Day / night cycle &middot; <span id="cycleLength"></span></span><input type="checkbox" id="cycle"></label>
      <label class="row">Close automatic exchanges<input type="checkbox" id="closed"></label>
      ${controls.map(([id, label, min, max, step]) =>
        `<label class="row" for="${id}">${label}<output id="${id}Out"></output></label>
         <input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${world[id]}">`).join("")}
      <label class="row">Upstream immigration<input type="checkbox" id="immigration"></label>
      <p class="muted">Closing exchanges stops gas transfer, spring oxygen, leaf fall, nutrient inputs, upstream bacteria and immigration. You can still add food and organisms manually. Q10 is the metabolic multiplier for a 10-degree rise.</p>
      <button id="surface" class="wide">${icon("leaf")}Visit duckweed at the surface</button>
      <button id="restore" class="wide">Restore water settings</button>`);
    view.overview($("map"), world);
    $("displayQuality").value = view.quality;
    const showQuality = () => { $("renderQualityNote").textContent = "Render scale " + view.dpr.toFixed(2) + "× · " + view.canvas.width.toLocaleString() + " × " + view.canvas.height.toLocaleString() + " pixels. Simulation detail unchanged."; };
    showQuality();
    $("displayQuality").onchange = () => { view.quality = $("displayQuality").value; view.resize(); dirty = true; showQuality(); };
    $("atlasLink").onclick = () => atlas.show();
    $("depthLink").onclick = depth.show;
    $("snapshots").onclick = savedPonds;
    $("liveWindow").onclick = () => {
      const distance = c => Math.hypot(c.x - view.cx, c.y - view.cy);
      const near = world.cells.filter(PondWindow.available).sort((a, b) => distance(a) - distance(b))[0];
      if (near) studio.dive(near);
      else toast("No compatible free swimmers in this section.");
    };
    $("seasons").onclick = almanac;
    $("qualityLink").onclick = lab.quality;
    $("engineMode").onchange = () => {
      engine.configure($("engineMode").value);
      engineChanged();
      engineReadout();
    };
    budgetReadout();
    for (const b of $("foodType").children) {
      b.setAttribute("aria-pressed", String(b.dataset.food === foodType));
      b.onclick = () => {
        foodType = b.dataset.food;
        close(); setMode("feed");
      };
    }
    $("map").onclick = e => {
      const b = e.currentTarget.getBoundingClientRect();
      view.cx = Pond.W * (e.clientX - b.left) / b.width;
      view.cy = Pond.H * (e.clientY - b.top) / b.height;
      view.constrain();
      close();
    };
    for (const b of content.querySelectorAll(".layers button")) {
      b.onclick = () => {
        changeLayer(b.textContent);
        for (const option of b.parentElement.children) option.setAttribute("aria-pressed", String(b === option));
      };
    }
    for (const [id] of controls) {
      const el = $(id);
      el.oninput = () => {
        if (world[id] !== Number(el.value)) invalidate();
        world[id] = Number(el.value);
        world.climate.force(world, 0);
        $(id + "Out").textContent = id === "temperature" ? el.value + " \u00b0C" :
          id === "photoperiod" ? `${el.value} h` : id === "q10" ? `${world[id].toFixed(1)}x` : pct(world[id]);
        dirty = true;
      };
      el.oninput();
    }
    function sync() {
      for (const id of ["immigration", "aeration", "richness"]) $(id).disabled = world.closed;
      $("photoperiod").disabled = !world.cycle && !world.seasonal;
    }
    for (const id of ["cycle", "immigration", "closed"]) {
      $(id).checked = world[id];
      $(id).onchange = () => { invalidate(); world[id] = $(id).checked; world.climate.force(world, 0); sync(); dirty = true; };
    }
    sync();
    $("surface").onclick = () => {
      close(); view.cy = 0; view.mag = 1; view.constrain(); dirty = true;
    };
    $("restore").onclick = () => {
      invalidate();
      Object.assign(world.basin, {drift: 0.52, rain: true});
      Object.assign(world, {current: 1, aeration: 1, light: 1, richness: 1, osmosis: 1, temperature: 21, q10: 2,
        photoperiod: 14, closed: false, cycle: false, seasonal: false, yearSeconds: 240, immigration: true});
      world.climate.force(world, 0);
      settings();
    };
  }

  function almanac() {
    open("Seasons & pond states", "seasons", `
      <div id="calendar">
        <label class="row">Seasonal cycle<input id="seasonal" type="checkbox"></label>
        <div id="months">${Succession.seasons.map(s => `<button>${s}</button>`).join("")}</div>
        <div id="yearTrack"><i></i></div>
        <div id="weather"></div>
        <label class="row">Year length<select id="yearSeconds">${[120, 240, 480, 720].map(n =>
          `<option value="${n}">${n / 60} min</option>`).join("")}</select></label>
        <small>Choose a season to jump to its midpoint. Temperature and daylight vary around the water settings. With day/night on, each year spans eight light cycles.</small>
      </div>
      <h3>Algae &middot; live pond</h3>
      <div id="algaeLegend" class="plotKey"></div>
      <canvas id="succession" width="620" height="220" aria-label="Recent diatom and green algae carbon"></canvas>
      <small id="spanLabel"></small>
      <h3>Light and the bed</h3>
      <div id="bedStats"></div>
      <div class="split labButtons"><button id="suspend">Suspend fines</button><button id="settle">Settle fines</button></div>
      <small>These pulses move mineral particles in the live pond. Cloudy water shades plants. A less stable bed releases more fines into the current.</small>
      <h3>Same conditions, two starts</h3>
      <p>Compare a settled bed with a disturbed one. Both use the same light, mixing and plant support, held fixed for two minutes.</p>
      <button id="compare" class="wide">${icon("pair")}Compare starting states</button>
      <div id="comparison" hidden>
        <div class="plotKey"><span>Settled start</span><span>Disturbed start</span></div>
        <canvas id="branches" width="620" height="220" aria-label="Suspended fraction over 120 seconds for both starting states"></canvas>
        <div id="endpoints"></div>
        <small id="fixedInputs"></small>
      </div>
      <small>This comparison uses only the bed feedback model. It does not change the pond or predict which organisms will survive.</small>`, settings);
    const climate = world.climate;
    const set = () => { invalidate(); climate.force(world, 0); refreshAlmanac(); dirty = true; };
    $("seasonal").checked = world.seasonal;
    $("seasonal").onchange = () => { world.seasonal = $("seasonal").checked; set(); };
    $("yearSeconds").value = String(world.yearSeconds);
    $("yearSeconds").onchange = () => { world.yearSeconds = Number($("yearSeconds").value); set(); };
    for (const [j, b] of [...$("months").children].entries()) b.onclick = () => {
      world.seasonal = $("seasonal").checked = true;
      climate.year = Math.floor(climate.year) + (j + 0.5) / 4;
      set();
    };
    for (const id of ["suspend", "settle"]) $(id).onclick = () => {
      climate.pulse(id === "suspend");
      world.water.equilibrate(world);
      set();
    };
    $("compare").onclick = () => {
      const series = climate.compare(world), end = series.at(-1);
      const [light, mixing, support] = climate.forcing(world);
      $("comparison").hidden = false;
      Optics.traces($("branches"), series, ["clear", "cloudy"], 1, true);
      $("endpoints").innerHTML = row("Suspended at 120 s", `${pct(end.clear)} / ${pct(end.cloudy)}`);
      $("fixedInputs").textContent = `At ${clock(world.time)}: light ${pct(light)}, mixing ${pct(mixing)}, plant support ${pct(support)}.`;
    };
    refreshAlmanac();
  }

  function refreshAlmanac() {
    const climate = world.climate, chart = $("succession");
    for (const b of $("months").children) b.setAttribute("aria-pressed", String(b.textContent === climate.season));
    $("yearTrack").hidden = !world.seasonal;
    $("yearTrack").firstElementChild.style.left = `${100 * (climate.year % 1)}%`;
    $("weather").innerHTML = row("Water temperature", `${world.waterTemperature.toFixed(1)} &deg;C`) +
      row("Daylight / mixing", `${climate.dayLength.toFixed(1)} h / ${pct(climate.mix * world.current)}`);
    $("bedStats").innerHTML = meter("Suspended fines", climate.silt, "#f0b36e") +
      meter("Bed stabilization", climate.cover, "#a6edb8");
    const last = climate.history.at(-1);
    if (chart.dataset.sample === String(last.time)) return;
    chart.dataset.sample = String(last.time);
    const series = climate.history.slice(-world.yearSeconds - 1);
    const max = Math.ceil(Math.max(...series.map(p => Math.max(p.diatoms, p.greens)), 1) / 10) * 10;
    Optics.traces(chart, series, ["greens", "diatoms"], max);
    $("algaeLegend").innerHTML = `<span>Greens ${last.greens.toFixed(1)}</span><span>Diatoms ${last.diatoms.toFixed(1)}</span>`;
    $("spanLabel").textContent = `Body, brood and reserves in model C units. Last ${last.time - series[0].time} s.`;
  }

  function log() {
    open("Activity log", "events", `<h3>Population history</h3>
      <canvas id="plot" width="600" height="240" aria-label="Population counts over the last three minutes"></canvas>
      <div id="guilds"></div><div id="rates"></div>
      <h3>Recent events</h3>
      <p>Select a living participant to locate it.</p><div id="logRows"></div>`);
    lastEvent = undefined;
    refreshLog();
  }

  function refreshLog() {
    const el = $("logRows");
    const latest = world.history.at(-1), start = world.history.at(-61) || world.history[0];
    if ($("plot").dataset.sample !== String(latest.time)) {
      Optics.plot($("plot"), world.history);
      $("plot").dataset.sample = String(latest.time);
      $("guilds").innerHTML = Optics.guilds.map(([key, label, color]) =>
        `<span style="color:${color}">${label} <b>${latest[key]}</b></span>`).join("");
      $("rates").innerHTML = `<h3>Last ${latest.time - start.time} seconds</h3>` +
        row("Protist births / other deaths", `${latest.born - start.born} / ${latest.lost - start.lost}`) +
        row("Protists eaten", latest.hunted - start.hunted) + row("Filter / grazer meals", latest.filtered - start.filtered) +
        row("Debris scavenged", latest.scavenged - start.scavenged) +
        row("Rotifers eaten", latest.rotifersEaten - start.rotifersEaten) +
        `<h3>Living rotifers</h3>` + rotifers.kinds.map(s => row(s.name, world.abundance(s))).join("") +
        row("Mean oxygen / Organics", `${pct(latest.oxygen)} / ${pct(latest.carbon)}`) +
        `<h3>Bacterial patches</h3>` + microbes.map(s => row(s.name, latest.patches[s.name])).join("");
    }
    if (!world.events.length) { el.textContent = "Watching for activity..."; return; }
    if (world.events[0] === lastEvent) return;
    lastEvent = world.events[0];
    el.replaceChildren();
    for (const e of world.events) {
      const btn = document.createElement("button");
      btn.className = "event";
      btn.innerHTML = `<time>${clock(e.time)}</time><span>${e.text}</span>`;
      btn.disabled = e.c.dead;
      btn.onclick = () => detail(e.c, e.c.s, true);
      el.append(btn);
    }
  }

  const tours = [
    {key: "vorticella", name: "Vorticella · a cellular spring", note: "Inspect an attached bell. In its microscope, stir the water to watch the modeled stalk coil and recover.", biology: "In Vorticella convallaria, calcium-driven contraction of the spasmoneme coils the stalk.", url: "https://pubmed.ncbi.nlm.nih.gov/17933875/", taxon: "Vorticella"},
    {key: "stentor", name: "Stentor · habituation without neurons", note: "Open the microscope and tap repeatedly. Watch the modeled cell response and compare its contraction state.", biology: "Single-cell experiments in Stentor coeruleus demonstrate response habituation after repeated mechanical stimulation.", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC9877177/", taxon: "Stentor"},
    {key: "paramecium", name: "Paramecium · inside a living cell", note: "Inspect food vacuoles and relative ATP. Use the respiration control and osmotic influx to explore their modeled trade-off.", biology: "The organelles and cellular energy variables here are schematic teaching representations; their magnitudes are not fitted to a particular cell.", taxon: "Paramecium"},
    {key: "predator", name: "Didinium · a specialist hunt", note: "Choose Introduce & watch in Encounters to set up a real model encounter; outcomes emerge from the current simulated habitat.", biology: "Laboratory observations document prey recognition and capture in Didinium nasutum hunting Paramecium.", url: "https://www.nature.com/articles/283869a0", trial: "Specialist hunt"},
    {key: "volvox", name: "Volvox · a colony inside a colony", note: "Look inside a green sphere. The model labels its daughter colonies and supports a colony nursery encounter.", biology: "Volvox carteri juveniles develop inside parental spheroids and are released during hatching.", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC1626617/", taxon: "Volvox"},
    {key: "habitats", name: "Pond transect · from sunlight to sediment", note: "Open the Pond atlas to visit contrasting reaches and see modeled communities, light, oxygen and nutrients.", biology: "The regional differences are scenario assumptions, not a recorded freshwater transect."}
  ];

  function launchTour(key) {
    const t = tours.find(t => t.key === key);
    if (!t) return;
    hideWelcome();
    if (t.trial) {
      const sample = Encounters.samples.find(s => s.title === t.trial);
      encounters(sample);
    } else if (t.taxon) {
      const taxon = Pond.types[t.taxon];
      if (!taxon) return toast("No matching species record in this pond.");
      const c = find(taxon);
      detail(c, taxon, true, discover);
      if ($("lensButton")) $("lensButton").click();
      if (!c) toast("No living sample remains here. The species portrait is shown; use Add life if you want to introduce one.");
    } else atlas.show();
  }

  function discover() {
    open("Guided observations", "discover", `
      <div class="discover-intro"><small>FIELD STATION · CHOOSE A QUESTION</small><h3>What makes microscopic life move?</h3>
      <p>Each route opens an existing live view of the same pond. It does not add organisms or reset your experiment automatically. Observed outcomes are simulation results, not microscopy measurements.</p></div>
      <div class="tour-grid">${tours.map((t, i) => `<article class="tour-card"><span class="tour-number">0${i + 1}</span><div><h3>${t.name}</h3><p>${t.note}</p><button class="wide" data-tour="${t.key}">Open observation ${icon("chev")}</button><details><summary>Biology and limits</summary><p>${t.biology}</p>${t.url ? `<a href="${t.url}" target="_blank" rel="noopener">Primary research ↗</a>` : ""}</details></div></article>`).join("")}</div>
      <button class="wide" id="returnOpening">${icon("home")}Return to opening view</button><small>Recenter the camera; keep all living cells and model state.</small>
      <p class="about-link"><a href="about.html">About the simulation, sources &amp; design ↗</a></p>`);
    for (const b of content.querySelectorAll("[data-tour]")) b.onclick = () => launchTour(b.dataset.tour);
    $("returnOpening").onclick = home;
  }

  function help() {
    open("How to explore", "help", `
      <button class="wide" id="helpDiscover">Guided observations ${icon("chev")}</button><p class="about-link"><a href="about.html">About the model and source studies ↗</a></p><h3>Start here</h3>
      <p>Drag to look around. Scroll or pinch to zoom in on a cell, up to 32&times; to see single bacteria.</p>
      <p>Select a cell or plant to see its biology. Use Follow to move with a swimmer, or Microscope to see its organelles and food vacuoles.</p>
      <p>Stir moves the water, Feed scatters bacteria and Add life introduces a species you pick.</p>
      <h3>Things to try</h3>
      <p><strong>Encounters</strong> (I) stages hunts and partnerships. Stirring can interrupt a grip. Pause and use +0.1 s to follow a strike. Try Ciliate conjugation, Diatom parasite or Colony nursery.</p>
      <p><strong>Side by side</strong> or <strong>Staggered bells</strong>, also in Encounters, introduces a pair of Vorticella. Compare their flows and make the second one recoil.</p>
      <p><strong>Inside Paramecium</strong> follows ATP and mitochondrial potential. Pause respiration or increase water influx to see how the contractile vacuoles respond.</p>
      <p><strong>Pollution lab</strong> (P) adds a runoff plume or microplastics. Try releasing plastic beside a Brachionus, then open the <strong>Feeding map</strong> (W) to see actual meals, including plastic carried from prey to predators.</p>
      <h3>The labs</h3>
      <p><strong>Micro lab</strong> (B): follow a flagellate, add a carbon plume or stir a microbial mat. Change illumination and focus to reveal different planes.</p>
      <p><strong>Depth lab</strong> (D): start a multi-section pond, pulse dye and follow a swimmer between sections. The full volume trades playback speed for scale.</p>
      <p><strong>Observatory</strong> (O): a 3D chamber, nutrient tracing, family trees, replay and field trials.</p>
      <p><strong>Environment</strong> (E): Seasons &amp; pond states shows changing algal biomass and lets you compare two sediment histories. Grazer cues shows the signal left by algal grazing.</p>
      <p>The activity log records how the populations change over time.</p>
      <h3>The model</h3>
      <p>This ${Pond.W / 1000} mm wide freshwater cross-section uses approximate sizes, enlarged cell details and accelerated life cycles. The units and Reynolds numbers illustrate scale, not measurements of particular species.</p>
      <p>The low-Reynolds-number water model balances forcing against viscous drag and pressure. Swimming, ciliary pumping, terrain and vegetation alter the flow. There is no inertial coasting.</p>
      <p>Digestion and photosynthesis refill reserves. Cells consume reserves and oxygen to maintain an ATP pool that powers movement and water pumping. Detritus releases organic carbon; its breakdown uses oxygen and returns nutrients.</p>
      <p>Choose Food flake in Environment and follow sinking particles with POM. Hydrolysis transfers particulate organic matter (POM) to dissolved organics (DOM). In oxygen-poor sediment, nitrate can be reduced to nitrogen gas. Stir near the bed to lift sediment solutes.</p>
      <p>Photosynthesis removes dissolved inorganic carbon (DIC), raising pH at fixed alkalinity. Respiration returns carbon. EPS is the organic matrix around microbial films. Colors show relative model units; pH is a carbonate-only estimate.</p>
      <p>Population limits, a background bacterial supply and optional immigration keep this an open habitat. Cell chemistry, membrane mechanics and groups of beating cilia are simplified, not molecular simulations.</p>
      <h3>Shortcuts</h3>${row("Pause / resume", "Space")}${row("Pan", "Arrow keys")}
      ${row("Zoom / return", "+ &minus; / Home")}${row("Tools", "1 2 3 4")}
      ${row("Habitats / pollution / feeding map", "M P W")}
      ${row("Guided observations / guide / environment", "T G E")}${row("Labels", "L")}${row("Exit a tool", "Esc")}`);
    $("helpDiscover").onclick = discover;
  }

  function pick(pt) {
    const q = view.world(pt.x, pt.y);
    let best = Infinity, choice;
    for (const c of [world.tardigrade, ...world.individuals()]) {
      const dx = q.x - c.x, dy = q.y - c.y;
      const distance = Math.hypot(dx, dy);
      const radius = Math.max(c.r * (c.s.rays ? 1.5 : 1), 13 / view.z);
      if (distance <= radius && distance / radius < best) {
        best = distance / radius;
        choice = c;
      }
    }
    if (view.z > 1.55) {
      let near = Infinity, patch;
      const hit = {};
      for (const p of world.food) {
        if (!p.points || Math.abs(p.x - q.x) > 44 || Math.abs(p.y - q.y) > 44) continue;
        const d = Microcosm.closest(p, q.x, q.y, ground, hit);
        if (d < near && d < Math.max(8 / view.z, p.r) ** 2) { patch = p; near = d; }
      }
      if (patch && (!choice || view.z > 6 && best > 0.8)) return patch;
    }
    if (choice) return choice;
    for (const p of world.plants) {
      if (Math.abs(p.x - q.x) > 264) continue;
      if (p.s === flora.Duckweed && Math.abs(p.x - q.x) < 180 && q.y < 48) return p;
      for (const point of p.points) {
        const d = Math.hypot(point.x - q.x, point.y - q.y);
        if (d < Math.max(14 / view.z, p.s === flora.Hornwort ? 42 : 14) && d < best) {
          best = d; choice = p;
        }
      }
    }
    return choice;
  }

  function zoom(mag, x = view.width / 2, y = view.height / 2) {
    const before = view.world(x, y);
    view.mag = mag; view.constrain();
    const after = view.world(x, y);
    view.cx += before.x - after.x; view.cy += before.y - after.y;
    view.constrain(); dirty = true;
  }

  function home() {
    close(); setMode("inspect");
    view.home();
    view.constrain();
  }

  function pause() {
    paused = !paused;
    sampleTime = performance.now(); sampleTick = volume.tick;
    $("playback").innerHTML = icon(paused ? "play" : "pause");
    $("playback").title = (paused ? "Resume" : "Pause") + " (Space)";
    $("playback").setAttribute("aria-label", paused ? "Resume" : "Pause");
    $("live").innerHTML = `<i></i>${paused ? "Paused" : "Live"}`;
    $("live").classList.toggle("paused", paused);
    dirty = true;
  }

  function interact(pt, dx, dy, start) {
    invalidate();
    const p = view.world(pt.x, pt.y);
    if (mode === "stir") world.stir(p.x, p.y, dx / view.z, dy / view.z, start);
    if (mode === "feed" && (start || world.time - lastFeed > 0.22)) {
      if (foodType === "flake") world.flake(p.x, p.y);
      else {
        if (world.food.length >= world.limits.food) { toast("Food limit reached. Let the grazers feed."); return; }
        world.feed(p.x, p.y);
      }
      lastFeed = world.time;
    }
    if (mode === "add" && chosen && start) {
      if (chosen.bacterium) {
        if (world.food.length > world.limits.food - 20) { toast("Food limit reached. Let the grazers feed."); return; }
        const y = chosen.benthic ? ground(p.x) - 12 : Math.min(p.y, ground(p.x) - 12);
        for (let j = 0; j < 20; j++) {
          const x = p.x + 70 * (world.rand() - 0.5);
          world.particle(x, chosen.benthic ? ground(x) - 5 - 13 * world.rand() : y + 60 * (world.rand() - 0.5), false, chosen);
        }
        world.ripple(p.x, y, chosen.color, 67);
        if (!view.visible({x: p.x, y}, 0)) centerOn({x: p.x, y});
        dirty = true;
        return;
      }
      if (chosen.rotifer ? world.rotifers.length >= rotifers.limit : world.cells.length >= world.limits.cells) {
        toast(chosen.rotifer ? "The rotifer population is full." : "The pond is full.");
        return;
      }
      const c = world.add(chosen.name, p.x, chosen.bottom ? ground(p.x) - chosen.r * 1.3 : p.y);
      world.record(c, "introduced");
      world.ripple(c.x, c.y, chosen.color, c.r * 1.6);
      if (!view.visible(c, 0)) centerOn(c);
    }
    dirty = true;
  }

  function twoFingers() {
    const [a, b] = pointers.values();
    return {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y))};
  }

  canvas.onpointerdown = e => {
    if (e.button > 1) return;
    const p = {x: e.clientX, y: e.clientY};
    pointers.set(e.pointerId, p);
    if (e.isTrusted) canvas.setPointerCapture(e.pointerId);
    if (pointers.size > 1) { pinch = twoFingers(); drag = null; return; }
    drag = {start: p, last: p, active: false, pan: mode === "inspect" || e.button === 1 || e.shiftKey};
    hover = null;
    if (!drag.pan && e.pointerType !== "touch") interact(p, 0, 0, true);
  };
  canvas.onpointermove = e => {
    const p = {x: e.clientX, y: e.clientY};
    pointer = p;
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, p);
    if (pointers.size > 1) {
      const now = twoFingers();
      zoom(view.mag * now.d / pinch.d, now.x, now.y);
      pinch = now; return;
    }
    if (drag) {
      const dx = p.x - drag.last.x, dy = p.y - drag.last.y;
      if (Math.hypot(p.x - drag.start.x, p.y - drag.start.y) > 4) drag.active = true;
      if (drag.active && drag.pan) {
        following = false;
        view.cx -= dx / view.z; view.cy -= dy / view.z;
        view.constrain();
      } else if (drag.active && mode !== "add") interact(p, dx, dy, false);
      drag.last = p;
    } else if (mode === "inspect" && e.pointerType !== "touch") {
      hover = pick(p); canvas.style.cursor = hover ? "pointer" : "grab";
    }
    dirty = true;
  };
  canvas.onpointerup = e => {
    const p = {x: e.clientX, y: e.clientY};
    if (drag && !drag.active && mode === "inspect") {
      const c = pick(p);
      if (c?.s.bacterium) {
        const q = view.world(p.x, p.y), hit = {};
        Microcosm.closest(c, q.x, q.y, ground, hit);
        detail(c, c.s, false, undefined, hit.index);
      } else if (c) detail(c, c.s); else close();
    } else if (drag && !drag.pan && e.pointerType === "touch" && (!drag.active || mode === "add")) {
      interact(p, 0, 0, true);
    }
    pointers.delete(e.pointerId); drag = null; pinch = pointers.size > 1 ? twoFingers() : null;
    if (e.pointerType === "touch") pointer = null;
    dirty = true;
  };
  canvas.onpointercancel = e => { pointers.delete(e.pointerId); drag = null; pinch = pointers.size > 1 ? twoFingers() : null; };
  canvas.onpointerleave = () => { hover = pointer = null; dirty = true; };
  canvas.addEventListener("wheel", e => {
    e.preventDefault();
    zoom(view.mag * Math.exp(clamp(-e.deltaY * 0.0016, -0.55, 0.55)), e.clientX, e.clientY);
  }, {passive: false});
  for (const btn of document.querySelectorAll("[data-mode]")) btn.onclick = () => {
    close();
    if (btn.dataset.mode === "add") { setMode("inspect"); guide(true); }
    else setMode(btn.dataset.mode);
  };
  let lab, atlas, micro;
  function chooseSection(index) {
    world = volume.layers[index];
    lab = pondLab({world, view, $, open, catalogue, portrait, detail, find, clock, row, icon, toast, changeLayer, close, encounters, invalidate});
    atlas = pondAtlas({world, view, $, open, close, detail, clock, row, icon, toast, changeLayer, lab, invalidate});
    micro = microLab({world, view, $, panel, open, detail, pause, paused: () => paused, redraw: () => { dirty = true; }, toast, invalidate, row});
    $("sectionLabel").textContent = volume.size > 1 ? `Z${index + 1} / ${volume.size}` : "Depth lab";
    hover = null;
    dirty = true;
  }
  chooseSection(0);
  const depthControls = () => depthLab({volume, current: () => world, choose: chooseSection, $, open, close, detail, row, icon, clock, changeLayer, invalidate, encounters});
  let depth = depthControls();
  const studio = observatory({$, volume, current: () => world, detail, row, icon, toast, onMerge: ({cell, sample}) => {
    invalidate();
    dirty = true;
    if (cell) {
      detail(cell, cell.s, true, undefined, sample);
      following = true;
    } else toast("Sample returned. That individual did not survive.");
  }});
  let saving = false, loading = false, automatic = false, lastSaved;
  const snapshotState = () => {
    if (studio.refining()) throw Error("Return the 3D sample first.");
    return {volume, tank: studio.snapshot(), view: {section: world.section, layer: view.layer,
      cx: view.cx, cy: view.cy, mag: view.mag, labels: view.labels, engine: engine.mode}};
  };
  const revision = () => `${volume.tick}:${studio.snapshot()?.tick}`;
  function resume(saved) {
    if (!paused) pause();
    close();
    setMode("inspect");
    Object.assign(volume, saved.volume);
    for (const w of volume.layers) if (volume.size > 1) w.volume = volume;
    depth = depthControls();
    chooseSection(saved.view.section);
    studio.restore(saved.tank);
    engine.world = volume.layers[0];
    engine.configure(saved.view.engine);
    engineChanged();
    const {cx, cy, mag, labels, layer} = saved.view;
    Object.assign(view, {cx, cy, mag, labels});
    $("labels").setAttribute("aria-pressed", String(labels));
    view.constrain(); changeLayer(layer);
    lastEvent = null; lastFeed = -1; debt = ticksPerSecond = 0;
    last = sampleTime = performance.now(); sampleTick = volume.tick;
    lastSaved = revision();
    instruments();
    toast("Restored paused. Press Space to continue.");
  }
  async function savePond(name, auto = false) {
    if (saving || loading || studio.refining()) return;
    saving = true;
    const key = revision();
    try {
      await Snapshots.save(name, snapshotState, auto);
      lastSaved = key;
      if (!auto) toast("Snapshot saved in this browser.");
    } catch (error) {
      automatic = false;
      toast(`Could not save: ${error.message}`);
    } finally {
      saving = false;
      if (page === "saves") savedPonds();
    }
  }
  setInterval(() => {
    if (automatic && lastSaved !== revision() && volume.layers.length === volume.size)
      savePond("Rolling autosave", true);
  }, 60000);
  async function savedPonds() {
    open("Saved aquariums", "saves", `
      <h3>Capture this moment</h3>
      <small>Section ${world.section + 1} of ${volume.size} &middot; ${clock(world.time)} &middot; Seed ${volume.seed}</small>
      <label class="row" for="pondName">Name a new snapshot</label>
      <input id="pondName" maxlength="60" placeholder="Pond at ${clock(world.time)}">
      <button class="primary wide" id="savePond">Save snapshot</button>
      <label class="row">Autosave every minute<input type="checkbox" id="autoSave"></label>
      <small>While this tab is open. One rolling slot per pond size. Named snapshots stay separate.</small>
      <h3>Restore a branch</h3>
      <small>Loading replaces the active run and pauses it. Saves include all sections, chamber, family records and population history, not replay footage. Save first to keep both futures.</small>
      <div id="pondList" aria-live="polite">Reading local saves...</div>
      <p class="muted">Stored in this browser, not in the aquarium folder. Private windows and clearing site data can erase local saves.</p>`, settings);
    const list = $("pondList"), write = $("savePond");
    write.disabled = saving || loading;
    $("autoSave").checked = automatic;
    $("autoSave").onchange = e => { automatic = e.target.checked; };
    write.onclick = () => {
      write.disabled = true; write.textContent = "Saving...";
      savePond($("pondName").value.trim() || $("pondName").placeholder);
    };
    try {
      const all = await Snapshots.list();
      list.textContent = all.length ? "" : "No local snapshots yet.";
      for (const item of all) {
        const b = document.createElement("button");
        b.className = "pairLink";
        b.innerHTML = `<span><strong></strong><small></small></span>${icon("chev")}`;
        b.querySelector("strong").textContent = item.name;
        b.querySelector("small").textContent = `${new Date(item.date).toLocaleString()} / ${item.size}Z / ${clock(item.tick * STEP)}` +
          (item.chamber == null ? "" : ` / drop ${item.chamber.toFixed(1)} s`);
        b.disabled = saving || loading;
        b.onclick = async () => {
          if (saving || loading) return;
          loading = true;
          if (!paused) pause();
          $("aquarium").inert = true;
          toast("Loading aquarium...");
          try { resume(await Snapshots.load(item)); }
          catch (error) { toast(`Could not load: ${error.message}`); }
          finally { loading = false; $("aquarium").inert = false; }
        };
        list.append(b);
      }
    } catch {
      list.textContent = "Storage unavailable. Allow this browser to store site data.";
      write.disabled = true;
    }
  }
  $("observatory").onclick = () => studio.show("chamber");
  $("depth").onclick = () => toggle("depth", depth.show);
  $("microLab").onclick = () => toggle("microLab", micro.show);
  $("atlas").onclick = () => toggle("atlas", () => atlas.show());
  $("web").onclick = () => toggle("web", () => lab.web());
  $("waterLab").onclick = () => toggle("waterLab", lab.quality);
  $("dismiss").onclick = close;
  $("guide").onclick = () => toggle("guide", guide);
  $("encounters").onclick = () => toggle("encounters", encounters);
  $("settings").onclick = () => toggle("settings", settings);
  $("events").onclick = () => toggle("events", log);
  $("help").onclick = () => toggle("help", help);
  $("discover").onclick = () => toggle("discover", discover);
  $("startExplore").onclick = discover;
  $("welcomeClose").onclick = hideWelcome;
  $("freeExplore").onclick = () => { hideWelcome(); canvas.focus({preventScroll: true}); };
  canvas.addEventListener("pointerdown", hideWelcome, {once: true});
  $("observatory").addEventListener("click", hideWelcome);
  $("playback").onclick = pause;
  $("labels").onclick = () => {
    view.labels = !view.labels; dirty = true;
    $("labels").setAttribute("aria-pressed", String(view.labels));
  };
  $("speed").onclick = () => {
    $("speeds").hidden = !$("speeds").hidden;
    $("speed").setAttribute("aria-expanded", String(!$("speeds").hidden));
  };
  for (const rate of [0.25, 0.5, 1, 2, 4]) {
    const btn = document.createElement("button");
    btn.innerHTML = rate + "&times;";
    btn.setAttribute("aria-pressed", String(speed === rate));
    btn.onclick = () => {
      speed = rate;
      for (const b of $("speeds").children) b.setAttribute("aria-pressed", String(b === btn));
      $("speed").firstElementChild.innerHTML = btn.innerHTML;
      $("speed").click();
      if (paused) pause();
    };
    $("speeds").append(btn);
  }
  document.addEventListener("pointerdown", e => {
    if (!$("speeds").hidden && !$("timeline").contains(e.target)) $("speed").click();
  });
  $("more").onclick = () => zoom(view.mag * 1.3);
  $("less").onclick = () => zoom(view.mag / 1.3);
  $("mag").onclick = () => zoom(1);
  $("reset").onclick = home;
  $("fullscreen").hidden = !document.fullscreenEnabled;
  $("fullscreen").onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { toast("Full screen is unavailable in this window."); }
  };
  document.onfullscreenchange = () => {
    $("fullscreen").innerHTML = icon(document.fullscreenElement ? "shrink" : "expand");
    $("fullscreen").title = document.fullscreenElement ? "Exit full screen" : "Full screen";
    $("fullscreen").setAttribute("aria-label", $("fullscreen").title);
  };
  window.onresize = () => { view.resize(); dirty = true; };
  window.onkeydown = e => {
    if (loading) return;
    if ($("studio").open) return;
    if (volume.layers.length < volume.size) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "Escape") {
      close(); setMode("inspect"); $("speeds").hidden = true; $("speed").setAttribute("aria-expanded", "false"); return;
    }
    if (e.target.matches("input, select, textarea, button, a, summary, [contenteditable=true]")) return;
    if (e.key.toLowerCase() === "s") toggle("saves", savedPonds);
    if (e.key.toLowerCase() === "o") $("observatory").click();
    if (e.key === " " && !e.repeat) { e.preventDefault(); pause(); }
    const name = {t: "discover", b: "microLab", g: "guide", i: "encounters", e: "settings", m: "atlas", d: "depth", w: "web", p: "waterLab", l: "labels", "?": "help", home: "reset", "+": "more", "=": "more", "-": "less"}[e.key.toLowerCase()];
    if (name) $(name).click();
    if (/^[1-4]$/.test(e.key)) document.querySelectorAll("[data-mode]")[Number(e.key) - 1].click();
    if (e.key.startsWith("Arrow")) {
      following = false;
      view.cx += (Number(e.key === "ArrowRight") - Number(e.key === "ArrowLeft")) * 55 / view.z;
      view.cy += (Number(e.key === "ArrowDown") - Number(e.key === "ArrowUp")) * 55 / view.z;
      view.constrain(); dirty = true;
    }
  };

  function instruments() {
    $("elapsed").textContent = clock(world.time);
    $("population").textContent = `${world.cells.length} protists`;
    atlas.indicator();
    if (page === "atlas") atlas.update();
    if (page === "depth") depth.update();
    if (page === "microLab") micro.update();
    $("mag").innerHTML = view.mag.toFixed(1) + "&times;";
    const unit = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].filter(v => v * view.z <= 118).pop() || 1;
    $("ruler").style.width = (unit * view.z) + "px";
    $("scaleName").innerHTML = unit + " &micro;m";
    if (page === "detail") updateDetail();
    if (page === "encounters") refreshEncounters();
    if (page === "watch") refreshWatch();
    if (page === "guide" || page === "add") {
      for (const el of content.querySelectorAll("[data-taxon], [data-rotifer]")) {
        const count = el.querySelector(".count"), n = String(world.abundance(Pond.types[el.dataset.taxon || el.dataset.rotifer]));
        if (count.textContent !== n) count.textContent = n;
      }
    }
    if (page === "events") refreshLog();
    if (page === "seasons") refreshAlmanac();
    if (page === "web") lab.updateWeb();
    if (page === "waterLab") lab.updateQuality();
    if (page === "settings") { view.overview($("map"), world); budgetReadout(); }
  }

  let last = performance.now(), lastUI = 0, debt = 0;
  function frame(now) {
    if (volume.layers.length < volume.size) {
      $("aquarium").inert = true;
      if (!volume.tick && volume.layers.length === 1) view.draw(world, null, null, null, mode);
      $("notice").hidden = false;
      $("notice").textContent = `Building section ${volume.layers.length + 1} of ${volume.size}`;
      volume.addSection();
      if (volume.layers.length === volume.size) {
        $("aquarium").inert = false;
        $("notice").hidden = true;
        last = sampleTime = performance.now();
        depth.show();
      }
      requestAnimationFrame(frame);
      return;
    }
    if ($("studio").open) {
      studio.paint(now);
      last = sampleTime = now;
      sampleTick = volume.tick;
      requestAnimationFrame(frame);
      return;
    }
    if (!paused) debt += Math.min(0.1, (now - last) / 1000) * speed;
    last = now;
    let iterations = 0;
    // Never queue a long catch-up run at the expense of input and painting.
    const started = performance.now();
    const frameBudget = 24 * Math.max(1, Math.min(3, speed));
    while (!paused && debt >= STEP && iterations < 6 && (!iterations || performance.now() - started < frameBudget)) {
      if (!volume.step(engine, started + frameBudget)) break;
      studio.capture();
      debt -= STEP; iterations++;
    }
    if (!paused && now - sampleTime >= 1000) {
      ticksPerSecond = (volume.tick - sampleTick) * 1000 / (now - sampleTime);
      sampleTime = now; sampleTick = volume.tick;
    }
    debt = Math.min(STEP, debt);
    if (dirty || iterations) {
      if (selected && !selected.dead && selected.section != null && selected.section !== world.section) {
        const cell = selected, lens = panel.classList.contains("microscope"), track = following;
        detail(cell, cell.s, true, depth.show);
        if (lens) $("lensButton").click();
        following = track;
        toast(`${cell.s.name} crossed into Z${cell.section + 1}`);
      }
      if (following && selected && !selected.dead) centerOn(selected);
      if ((dirty && !following) || now - lastUI > 240 || paused) { instruments(); lastUI = now; }
      view.draw(world, selected, hover, pointer, mode);
      if (page === "microLab") micro.draw();
      drawLens();
      dirty = false;
    }
    requestAnimationFrame(frame);
  }
  if (params.get("paused") === "1" || (reducedMotion && params.get("paused") !== "0")) pause();
  if (!introSeen && !params.has("lab") && !params.has("tour") && !params.has("sections") && params.get("paused") !== "1") $("welcome").hidden = false;
  if (volume.size === 1 && !params.has("lab") && params.has("tour")) launchTour(params.get("tour"));
  if (volume.size === 1 && params.get("lab") === "micro") micro.show();
  if (volume.size === 1 && ["chamber", "family", "tracer", "replay", "trials"].includes(params.get("lab"))) {
    studio.show(params.get("lab"));
  }
  instruments();
  frame(last);
})();
