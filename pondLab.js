"use strict";

function pondLab({world, view, $, open, catalogue, portrait, detail, find, clock, row, icon, toast, changeLayer, close, encounters, invalidate}) {
  const filters = {mode: "all", seconds: 60};
  const byName = new Map(catalogue.map(s => [s.name, s]));
  const pct = v => `${Math.round(v * 100)}%`;
  const amount = n => n < 0.01 && n > 0 ? "&lt;0.01" : n.toFixed(2);
  let lastSample = -1;

  function locate(name, id, back) {
    const s = byName.get(name);
    if (!s) return;
    let exact;
    if (id) for (const layer of world.volume?.layers || [world]) {
      exact = layer.individuals().find(c => c.id === id && !c.dead);
      if (exact) break;
    }
    detail(exact || find(s), s, true, back);
    if (!exact && id) toast(`The individual #${id} is gone. Showing the species guide.`);
  }

  function paths(routes) {
    const colors = Trophic.colors;
    const left = ["Bacteria", "Detritus", "Algae", "Grazers", "Hunters", "Rotifers"];
    const right = ["Bacteria", "Grazers", "Algae", "Hunters", "Rotifers", "Tardigrade"];
    const y = (names, name) => (names.indexOf(name) + 0.5) * 300 / names.length;
    const peak = Math.max(0.00001, ...routes.map(r => r.carbon));
    const lines = routes.map(r => {
      const a = y(left, r.source), b = y(right, r.sink);
      const active = (!filters.source || filters.source === r.source) && (!filters.sink || filters.sink === r.sink);
      const curve = `M0 ${a} C85 ${a} 115 ${b} 200 ${b}`;
      return `<g opacity="${active ? 0.85 : 0.09}">
        <path d="${curve}" stroke="${colors[r.source]}" stroke-width="${1 + 18 * Math.sqrt(r.carbon / peak)}"/>
        ${active ? `<path class="flowThread" d="${curve}" stroke="#f2ffe8" stroke-width="1.6"/>` : ""}
        <path d="${curve}" stroke="transparent" stroke-width="13" data-from="${r.source}" data-to="${r.sink}">
          <title>${r.source} to ${r.sink}: ${amount(r.carbon)} C</title></path></g>`;
    });
    const lane = (key, names) => `<div class="nodes">${names.map(n => {
      const mass = routes.reduce((sum, r) => sum + (r[key] === n ? r.carbon : 0), 0);
      return `<button data-guild="${n}" data-side="${key}" style="--tint:${colors[n]}" aria-pressed="${filters[key] === n}">
        ${n}<small>${amount(mass)} C</small></button>`;
    }).join("")}</div>`;
    return `${lane("source", left)}<svg viewBox="0 0 200 300" preserveAspectRatio="none" aria-hidden="true">${lines.join("")}</svg>${lane("sink", right)}`;
  }

  function updateWeb(force = false) {
    const now = Math.floor(world.time);
    if (lastSample === now && !force) return;
    lastSample = now;
    const data = world.feeding.query(world.time, filters.seconds, filters);
    $("webSummary").innerHTML = `<span><b>${amount(data.carbon)}</b> model C</span><span><b>${data.count}</b> meals</span>
      <span><b>${data.relays}</b> relays</span><span><b>${data.plastic}</b> plastic transfers</span>`;
    const plot = $("network");
    const focused = document.activeElement;
    const refocus = plot.contains(focused) && focused.dataset.guild;
    plot.innerHTML = paths(data.routes);
    if (refocus) plot.querySelector(`[data-side="${focused.dataset.side}"][data-guild="${refocus}"]`).focus({preventScroll: true});
    $("webFilter").textContent = (filters.area ? filters.area.name + " / " : "") + (filters.source || filters.sink ?
      `${filters.source || "All food"} to ${filters.sink || "all consumers"}` : "All feeding routes");
    $("resetWeb").hidden = !filters.area && !filters.source && !filters.sink && !filters.species && filters.mode === "all";
    const list = $("mealList");
    if (!force && list.matches(":hover, :focus-within")) return;
    const scroll = list.scrollTop;
    list.replaceChildren();
    if (!data.count) {
      list.innerHTML = `<p>${filters.mode === "plastic" ? "No predators swallowed contaminated prey in this interval. Try a plastic pulse near a feeding crown." :
        filters.mode === "relays" ? "No prey carried a partly digested meal in this interval. Try A meal inside a meal in Encounters." :
        "No matching meals yet. Resume the pond, extend the time window or clear the filters."}</p>`;
    }
    for (const r of data.pairs) {
      const e = filters.mode === "relays" ? r.relay : r.last;
      const btn = document.createElement("button");
      btn.className = "mealLink";
      const carried = r.relay?.relay.reduce((sum, bag) => sum + bag.carbon, 0);
      btn.innerHTML = `<span class="preyArt"></span><span class="mealText">
        <strong>${e.from} &rarr; ${e.to}</strong>
        <small>${r.count} ${r.count === 1 ? "meal" : "meals"} &middot; ${amount(r.carbon)} C &middot; ${clock(e.time)}</small>
        ${r.relay ? `<small class="relay">Inside ${e.from} #${r.relay.prey}: ${[...new Set(r.relay.relay.map(b => b.name))].join(", ")} (${amount(carried)} C)</small>` : ""}
        ${r.plastic ? `<small class="polymer">${r.plastic} plastic transfer${r.plastic === 1 ? "" : "s"}</small>` : ""}</span>${icon("chev")}`;
      if (byName.has(e.to)) portrait(btn.firstElementChild, byName.get(e.to), 44, 40);
      btn.onclick = () => locate(e.to, e.consumer, () => web());
      list.append(btn);
    }
    list.scrollTop = force ? 0 : scroll;
  }

  function web(name, area) {
    if (name || area) Object.assign(filters, {species: name || "", area, source: null, sink: null, mode: "all"});
    open("Feeding map", "web", `
      <div class="labControls">
        <select id="mealMode" aria-label="Transfer type"><option value="all">All meals</option><option value="relays">Meals inside prey</option><option value="plastic">Plastic transfers</option></select>
        <select id="webSpecies" aria-label="Food or consumer"><option value="">All species</option>
          ${[...byName.keys(), "Leaf film", "Biofilm", "Fine detritus", "Detritus"].sort().map(n => `<option>${n}</option>`).join("")}</select>
        <select id="mealSeconds" aria-label="Look back">${[15,60,180].map(n => `<option value="${n}">${n} s</option>`).join("")}</select>
      </div>
      <div id="webSummary"></div>
      <div class="labGrid">
        <section><div class="ends"><h3>Food</h3><h3>Consumer</h3></div>
          <div id="network" aria-label="Filter by food and consumer groups"></div>
          <small>Thicker paths carry more carbon. Pick a group on either side to filter meals. Groups show totals before that filter.</small>
        </section>
        <section><div class="ends"><h3 id="webFilter"></h3><button id="resetWeb">Clear</button></div>
          <div id="mealList"></div><small>Open a route to inspect its consumer. A relay means the prey still had food inside it.</small>
        </section>
      </div>
      <div class="labFooter"><small>Ingestion, not net growth. Includes gut contents, not dissolved uptake or parasitic feeding. Repeated transfers can count the same material again.</small>
      <button id="toWater" class="wide">Pollution lab ${icon("chev")}</button></div>`);
    for (const [id, key] of [["mealMode", "mode"], ["webSpecies", "species"], ["mealSeconds", "seconds"]]) {
      $(id).value = filters[key] || "";
      $(id).onchange = () => {
        filters[key] = key === "seconds" ? Number($(id).value) : $(id).value;
        filters.source = filters.sink = null;
        updateWeb(true);
      };
    }
    $("network").onclick = event => {
      const el = event.target.closest("[data-guild], [data-from]");
      if (!el) return;
      const {from, to, side, guild} = el.dataset;
      if (from) { filters.source = from; filters.sink = to; }
      else filters[side] = filters[side] === guild ? null : guild;
      updateWeb(true);
    };
    $("resetWeb").onclick = () => {
      Object.assign(filters, {species: "", area: null, source: null, sink: null, mode: "all"});
      $("mealMode").value = "all"; $("webSpecies").value = "";
      updateWeb(true);
    };
    $("toWater").onclick = () => $("waterLab").click();
    updateWeb(true);
  }

  const load = world.pollution;
  let site, source = "storm", strength = 1, particleId;
  const full = `No pulse added. This section tracks up to ${load.limit} pieces. Net loose particles or choose a smaller dose.`;

  function expose(c) {
    if (!c || c.dead) return;
    invalidate();
    const d = c.r * 0.72;
    const ok = load.dose("mixed", c.x + d * Math.cos(c.a), c.y + d * Math.sin(c.a), 0.2, Math.max(36, c.r * 0.64));
    toast(ok ? `18 pieces released by ${c.s.name}. Ingestion depends on feeding.` : full);
    changeLayer(changeLayer());
  }

  function target(x, y) {
    x = Pond.clamp(x, 30, Pond.W - 30);
    y = Pond.clamp(y, 30, Pond.ground(x) - 12);
    site = {x, y};
    updateQuality();
  }

  function quality() {
    open("Pollution lab", "waterLab", `
      <div class="labGrid">
        <section>
          <div class="ends"><h3>Release site</h3><button id="here">Use current view</button></div>
          <canvas id="doseMap" width="720" height="260" tabindex="0" aria-label="Release point. Click the map or use arrow keys to move."></canvas>
          <div class="ends"><small id="position"></small><button id="visitSite">View in pond ${icon("chev")}</button></div>
          <div id="inputs"><label>Source<select id="source">${Object.entries(Pollution.sources).map(([id, [name]]) =>
            `<option value="${id}">${name}</option>`).join("")}</select></label>
            <label>Pulse<select id="strength"><option value="0.5">Small</option><option value="1">Medium</option><option value="2">Large</option></select></label></div>
          <small id="doseNote"></small>
          <button id="applyPulse" class="wide primary">${icon("drop")}Add one pulse</button>
          <div id="receipt" role="status"></div>
          <h3>At the marker</h3>
          <div id="sampleSite"></div>
          <div class="layers" id="labLayers">${["Natural","Turbidity","Pollutant","Microplastics","Light","Oxygen"].map(n =>
            `<button>${n}</button>`).join("")}</div>
        </section>
        <section>
          <div class="ends"><h3>Plastic fate</h3><small id="totalPlastic"></small></div>
          <div id="partition"></div>
          <div id="compartments"></div>
          <div class="polyKey"><span>Beads</span><span>Fibers</span><span>Shards</span></div>
          <div id="particleSample" hidden>
            <div class="ends">
              <button id="prevPiece" aria-label="Previous particle">&larr;</button>
              <strong id="pieceName"></strong>
              <button id="nextPiece" aria-label="Next particle">&rarr;</button>
            </div>
            <canvas id="pieceLens" width="640" height="144" aria-label="Magnified plastic particle with a five micrometer scale bar"></canvas>
            <div id="pieceSize"></div>
            <small id="pieceFate"></small>
          </div>
          <small>Natural view shows actual model sizes. Use Microplastics to find tiny pieces. Rings mark positions, green rims show fouling and red dots show bound pollutant.</small>
          <div id="transportStats"></div>
          <div id="carriers"></div>
          <button id="plasticTrial" class="wide">${icon("pair")}Try a plastic food chain</button>
          <button id="transfers" class="wide">${icon("net")}Trace plastic in meals</button>
          <h3>Cleanup</h3>
          <div class="split labButtons"><button id="netFree">Net free pieces</button><button id="filterWater">Filter water</button></div>
          <small>Netting assumes perfect capture of free pieces, even the finest ones. Filtering halves suspended silt and dissolved pollutant. Neither clears sediment or guts.</small>
          <details class="accounting"><summary>Pollution balance</summary><div id="chemicalLedger"></div></details>
          <h3>Recent observations</h3><div id="pollutionHistory"></div>
        </section>
      </div>
      <div class="labFooter"><small>Tap the map to place a pulse. These are relative model units, not toxicity or drinking-water measurements.</small></div>`);
    $("source").value = source;
    $("strength").value = strength;
    const describe = () => {
      source = $("source").value;
      strength = Number($("strength").value);
      $("doseNote").textContent = Pollution.sources[source][1];
    };
    $("source").onchange = $("strength").onchange = describe;
    describe();
    $("doseMap").onclick = event => {
      const box = event.currentTarget.getBoundingClientRect();
      target(Pond.W * (event.clientX - box.left) / box.width, Pond.H * (event.clientY - box.top) / box.height);
    };
    $("doseMap").onkeydown = e => {
      if (!e.key.startsWith("Arrow")) return;
      e.preventDefault(); e.stopPropagation();
      target(site.x + 100 * ((e.key === "ArrowRight") - (e.key === "ArrowLeft")),
        site.y + 100 * ((e.key === "ArrowDown") - (e.key === "ArrowUp")));
    };
    $("here").onclick = () => target(view.cx, view.cy);
    $("visitSite").onclick = () => {
      view.cx = site.x; view.cy = site.y; view.constrain(); close();
    };
    const apply = fn => {
      invalidate();
      const ok = fn();
      $("receipt").textContent = ok === false ? full : load.history[0].text;
      changeLayer(changeLayer());
      updateQuality();
    };
    $("applyPulse").onclick = () => apply(() => {
      const first = load.serial + 1;
      const ok = load.dose(source, site.x, site.y, strength);
      if (load.serial >= first) particleId = load.offset + first;
      return ok;
    });
    $("prevPiece").onclick = () => samplePiece(-1);
    $("nextPiece").onclick = () => samplePiece(1);
    $("filterWater").onclick = () => apply(() => load.clean("filter"));
    $("netFree").onclick = () => apply(() => load.clean("net"));
    $("plasticTrial").onclick = () => encounters(Encounters.samples.find(s => s.plasticTrial));
    $("transfers").onclick = () => {
      Object.assign(filters, {mode: "plastic", seconds: 180, area: null, species: "", source: null, sink: null});
      web();
    };
    for (const b of $("labLayers").children) b.onclick = () => {
      changeLayer(b.textContent); updateQuality();
    };
    if (site) updateQuality(); else target(view.cx, view.cy);
  }

  function sampleMap() {
    const canvas = $("doseMap"), g = canvas.getContext("2d"), w = world.water;
    view.overview(canvas, world);
    g.save();
    g.setTransform(canvas.width / Pond.W, 0, 0, canvas.height / Pond.H, 0, 0);
    for (const i of w.wet) {
      const haze = w.mud[i], chemical = w.pollutant[i];
      if (haze + chemical < 0.002) continue;
      g.globalAlpha = Math.min(0.85, 0.8 * haze + 3 * chemical);
      g.fillStyle = chemical > 0.3 * haze ? "#ff8064" : "#fec676";
      g.fillRect(i % w.nx * w.dx, Math.floor(i / w.nx) * w.dx, w.dx + 1, w.dx + 1);
    }
    g.globalAlpha = 1;
    for (const p of load.particles) {
      const pos = p.host || p;
      g.fillStyle = Pollution.shapes[p.shape].color;
      g.fillRect(pos.x - 13, pos.y - 13, 26, 26);
    }
    g.translate(site.x, site.y);
    g.shadowColor = "#051519"; g.shadowBlur = 4;
    g.lineWidth = 14; g.strokeStyle = "#f7fff7";
    g.beginPath(); g.arc(0, 0, 240, 0, Math.PI * 2);
    g.moveTo(-72, 0); g.lineTo(72, 0); g.moveTo(0, -72); g.lineTo(0, 72); g.stroke();
    g.restore();
  }

  function samplePiece(direction = 0) {
    const pieces = load.particles, count = pieces.length;
    $("particleSample").hidden = !count;
    if (!count) return;
    const index = Math.max(0, pieces.findIndex(p => p.id === particleId));
    const p = pieces[(index + direction + count) % count];
    const canvas = $("pieceLens");
    if (canvas.dataset.piece !== String(p.id)) {
      particleId = p.id;
      canvas.dataset.piece = p.id;
      $("pieceName").textContent = `${p.shape} #${p.id}`;
      $("pieceSize").textContent = `${Pollution.dimensions(p)} / ${p.massPg.toFixed(2)} pg`;
      const g = canvas.getContext("2d"), z = 20;
      g.clearRect(0, 0, canvas.width, canvas.height);
      g.save();
      g.translate(canvas.width / 2, 65);
      g.scale(z, z);
      Specimens.plasticBody(g, p, z);
      g.restore();
      g.fillStyle = "#c1e9df"; g.font = "24px Consolas, monospace";
      g.fillText("5 \u00b5m", 20, 107);
      g.fillRect(20, 118, 5 * z, 3);
    }
    $("prevPiece").disabled = $("nextPiece").disabled = count < 2;
    const location = p.host ? `Inside ${p.host.s.name} #${p.host.id}` : p.bed ? "On bed" : "In water";
    $("pieceFate").textContent = `${location} / ${pct(p.coat)} fouled / ${pct(p.bound / p.capacity)} binding sites occupied`;
  }

  function updateQuality() {
    const w = world.water, i = w.cell(site.x, site.y), s = load.stats;
    sampleMap();
    samplePiece();
    $("position").textContent = `${(site.x / 1000).toFixed(2)} mm / ${(site.y / 1000).toFixed(2)} mm deep`;
    for (const b of $("labLayers").children) b.setAttribute("aria-pressed", String(changeLayer() === b.textContent));
    $("sampleSite").innerHTML = row("Light / oxygen", `${pct(w.light[i])} / ${pct(w.o[i])}`) +
      row("Cloudiness index", w.turbidity[i].toFixed(3)) + row("Dissolved pollutant", w.pollutant[i].toFixed(3)) +
      row("Nitrate / phosphate", `${w.n[i].toFixed(3)} / ${w.phosphate[i].toFixed(3)}`);
    $("totalPlastic").textContent = `${load.serial} added here`;
    const parts = [["Free", s.free], ["Bed", s.bed], ["Inside", s.inside], ["Removed", load.removed]];
    $("partition").innerHTML = parts.map(([, n]) => `<i style="flex:${n}"></i>`).join("");
    $("compartments").innerHTML = parts.map(([name, n]) => `<span>${name}<b>${n}</b></span>`).join("");
    $("transportStats").innerHTML = row("Dry plastic in pond", `${s.polymerPg.toFixed(1)} pg`) +
      (load.balance.fluxes.depth ? row("Net via depth", load.balance.fluxes.depth.plastic || 0) : "") +
      row("Swallowed / expelled", `${load.swallowed} / ${load.egested}`) +
      row("Pieces passed in prey", load.passed);
    const hosts = [...new Set(load.particles.map(p => p.host).filter(Boolean))].sort((a, b) => b.plastic - a.plastic);
    const carriers = $("carriers"), key = hosts.map(c => `${c.id}:${c.plastic}`).join();
    if (key !== carriers.dataset.key) {
      carriers.dataset.key = key;
      carriers.replaceChildren();
      for (const c of hosts) {
        const b = document.createElement("button");
        b.className = "pairLink";
        b.innerHTML = `<b style="background:${c.s.color}">${c.plastic}</b>${c.s.name} ${c.id ? "#" + c.id : ""}${icon("chev")}`;
        b.onclick = () => locate(c.s.name, c.id, quality);
        carriers.append(b);
      }
    }
    $("netFree").disabled = !s.free;
    $("filterWater").disabled = s.suspended + s.dissolved < 1e-8;
    $("chemicalLedger").innerHTML = row("Silt in water / bed", `${amount(s.suspended)} / ${amount(s.deposit)}`) +
      row("Silt added / removed", `${amount(load.mudAdded)} / ${amount(load.cleared)}`) +
      row("Pollutant added", amount(load.chemicalAdded)) + row("Dissolved incl. pores", amount(s.dissolved)) +
      (load.balance.fluxes.depth ? row("Net pollutant via depth", (load.balance.fluxes.depth.chemical || 0).toFixed(3)) : "") +
      row("On plastic", amount(s.bound)) + row("Degraded / removed", `${amount(load.decayed)} / ${amount(load.filtered)}`) +
      row("Peak relative error", load.balance.peak.toExponential(1));
    $("pollutionHistory").innerHTML = load.history.slice(0, 8).map(e =>
      `<small><time>${clock(e.time)}</time> ${e.text}</small>`).join("") || "<small>No releases yet.</small>";
  }

  return {web, updateWeb, quality, updateQuality, expose};
}
