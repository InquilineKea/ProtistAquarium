"use strict";

function pondAtlas({world, view, $, open, close, detail, clock, row, icon, toast, changeLayer, lab, invalidate}) {
  const {reaches, span, zone} = Watershed, basin = world.basin;
  const percent = x => `${Math.round(x * 100)}%`;
  let active, last, lastSample;
  $("locator").innerHTML = reaches.map(r => `<i style="--ink:${r.color}"></i>`).join("");

  function indicator() {
    const j = zone(view.cx);
    if (j === last) return;
    last = j;
    $("hereName").textContent = reaches[j].name;
    for (const [i, el] of [...$("locator").children].entries()) el.classList.toggle("current", i === j);
  }

  function visit(x, y, layer = "Natural") {
    view.cx = x; view.cy = y; view.mag = 1;
    view.constrain();
    changeLayer(layer);
    close();
  }

  function choose(j) {
    active = j;
    const r = reaches[j];
    $("reachName").textContent = r.name;
    $("reachName").style.color = r.color;
    $("reachNote").textContent = r.note;
    $("atlasStation").textContent = `Station 0${j + 1}  /  ${j * span / 1000} - ${(j + 1) * span / 1000} mm`;
    $("taxa").replaceChildren();
    $("releaseWest").disabled = !j;
    $("releaseEast").disabled = j === reaches.length - 1;
    for (const b of $("reaches").children) b.setAttribute("aria-pressed", String(Number(b.dataset.reach) === j));
    update(true);
  }

  function show(j = zone(view.cx)) {
    open("Pond atlas", "atlas", `
      <div id="transect">
        <canvas id="atlasMap" width="1440" height="290" aria-label="Pond transect with the camera outlined. Choose a habitat below."></canvas>
        <div id="reaches">${reaches.map((r, i) =>
          `<button style="--ink:${r.color}" data-reach="${i}">${r.name}<small></small></button>`).join("")}</div>
      </div>
      <div class="labGrid atlasGrid">
        <section>
      <div id="atlasStation"></div>
          <div class="ends"><strong id="reachName"></strong><button id="visitReach">Visit ${icon("chev")}</button></div>
          <p id="reachNote"></p>
          <div id="habitatStats"></div>
          <div class="localLife"><select id="taxa" aria-label="Local protist"></select><button id="localLens">Inspect ${icon("inspect")}</button></div>
          <button id="localMeals" class="wide">${icon("net")}Meals in this habitat</button>
          <h3>Leaf litter</h3>
          <div id="litter"></div>
          <label class="row">Seasonal leaf fall<input type="checkbox" id="rain"></label>
          <div class="split labButtons"><button id="addLeaf">${icon("leaf")}Drop leaf</button><button id="visitLeaf">Find leaf</button></div>
          <small id="leafNote" role="status"></small>
        </section>
        <section>
          <h3>Trace the current</h3>
          <small>Release a fresh pulse at the edge of this habitat. The surface current turns toward the next station; deeper water flows back.</small>
          <div class="split labButtons"><button id="releaseWest">&larr; Dye west</button><button id="releaseEast">Dye east &rarr;</button></div>
          <label class="row" for="drift">Surface current<output id="direction"></output></label>
          <input id="drift" type="range" min="-100" max="100" step="1">
          <div id="breakdown" hidden>
            <div id="passage"></div>
            <div id="fractions">${reaches.map(r => `<i style="--ink:${r.color}"></i>`).join("")}</div>
            <small id="distribution"></small>
            <div class="split labButtons"><button id="seeDye">Locate dye</button><button id="seeFlow">See flow</button></div>
          </div>
          <div class="ends"><h3>Recent arrivals</h3><small>1 s samples</small></div>
          <div id="arrivals"></div>
        </section>
      </div>
      <div class="labFooter"><small>Numbers are for the selected 2 mm section. The map marks plastic in pink and dye in yellow.</small>
        <button id="plainView" class="wide">Natural view ${icon("chev")}</button></div>`);
    basin.sample(false);
    const center = () => (active + 0.5) * span;
    $("atlasMap").onclick = e => {
      const box = e.currentTarget.getBoundingClientRect();
      choose(zone(Pond.W * (e.clientX - box.left) / box.width));
    };
    for (const el of $("reaches").children) el.onclick = () => choose(Number(el.dataset.reach));
    $("visitReach").onclick = () => visit(center(), reaches[active].depth);
    $("plainView").onclick = () => visit(view.cx, view.cy);
    $("localLens").onclick = () => {
      const c = world.cells.find(c => !c.dead && zone(c.x) === active && c.s.name === $("taxa").value);
      if (c) detail(c, c.s, true, () => show(active));
      else toast("That individual moved or died. Select another resident.");
    };
    $("localMeals").onclick = () => lab.web(null, {name: reaches[active].name, left: active * span, right: (active + 1) * span});
    $("rain").checked = basin.rain;
    $("rain").disabled = world.closed;
    $("rain").onchange = () => { basin.rain = $("rain").checked; };
    $("addLeaf").onclick = () => {
      invalidate();
      if (!basin.addLeaf(center())) return toast("At the litter limit. Wait for a leaf to decompose.");
      basin.sample(false);
      update(true);
      $("leafNote").textContent = `Leaf #${basin.leafId} added near the surface. Use Find leaf to visit it.`;
    };
    $("visitLeaf").onclick = () => {
      const l = basin.leaves.findLast(l => zone(l.x) === active);
      if (l) visit(l.x, l.y);
    };
    $("drift").value = basin.drift * 100;
    $("drift").oninput = () => { invalidate(); basin.drift = Number($("drift").value) / 100; direction(); };
    const release = side => {
      invalidate();
      basin.trace(active, side);
      $("drift").value = side * 100;
      update(true);
    };
    $("releaseWest").onclick = () => release(-1);
    $("releaseEast").onclick = () => release(1);
    $("seeDye").onclick = () => visit(basin.dye.x, basin.dye.y, "Dye");
    $("seeFlow").onclick = () => visit(center(), 390, "Flow");
    choose(j);
  }

  function direction() {
    const v = basin.drift;
    $("direction").textContent = !world.current ? "Off in Environment" :
      !v ? "Local eddies only" : `${percent(Math.abs(v))} ${v < 0 ? "west" : "east"}`;
  }

  function map() {
    const canvas = $("atlasMap"), w = world.water;
    view.overview(canvas, world);
    const g = canvas.getContext("2d");
    g.save();
    g.setTransform(canvas.width / Pond.W, 0, 0, canvas.height / Pond.H, 0, 0);
    g.fillStyle = reaches[active].color + "26";
    g.fillRect(active * span, 0, span, Pond.H);
    for (let x = span; x < Pond.W; x += span) {
      g.fillStyle = "#e1fff455"; g.fillRect(x - 5, 0, 10, Pond.H);
    }
    for (const p of world.pollution.particles) {
      const {x, y} = p.host || p;
      g.fillStyle = "#ff8bbd"; g.fillRect(x - 18, y - 18, 36, 36);
    }
    if (basin.dye && basin.dye.share !== 0) {
      g.fillStyle = "#ffec59";
      for (const i of w.transport.nodes) {
        if (w.dye[i] < 1e-7) continue;
        g.globalAlpha = Math.min(1, Math.sqrt(w.dye[i] * 1100));
        g.fillRect((i % w.nx) * w.dx, Math.floor(i / w.nx) * w.dx, w.dx + 1, w.dx + 1);
      }
      g.globalAlpha = 1;
      g.strokeStyle = "#fff195"; g.lineWidth = 12;
      g.beginPath(); g.arc(basin.dye.x, basin.dye.y, 123, 0, Math.PI * 2); g.stroke();
    }
    g.restore();
  }

  function arrivals(force) {
    const box = $("arrivals");
    if (!force && box.matches(":hover, :focus-within")) return;
    const events = basin.journeys.filter(e => e.to === active && world.time - e.time <= 60).slice(0, 5);
    box.replaceChildren();
    for (const e of events) {
      const b = document.createElement("button");
      b.className = "pairLink";
      b.innerHTML = `<time>${clock(e.time)}</time><span>${e.name} #${e.id}<small>From ${reaches[e.from].name}</small></span>${icon("chev")}`;
      b.onclick = () => {
        const o = (e.plastic ? world.pollution.particles : world.individuals()).find(c => c.id === e.id);
        if (!o || o.dead) return toast("No longer in the water. The record shows its last crossing.");
        if (e.plastic) visit((o.host || o).x, (o.host || o).y, "Microplastics");
        else detail(o, o.s, true, () => show(active));
      };
      box.append(b);
    }
    if (!events.length) box.innerHTML = "<small>No recent crossings into this habitat. Watch for swimmers and plastic.</small>";
  }

  function update(force = false) {
    const second = Math.floor(world.time);
    if (!force && second === lastSample) return;
    lastSample = second;
    const rows = basin.rows, r = rows[active], select = $("taxa");
    map(); direction();
    for (const [i, button] of [...$("reaches").children].entries()) {
      button.firstElementChild.textContent = `${rows[i].cells} protists`;
    }
    $("habitatStats").innerHTML = row("Protist types / rotifers", `${r.taxa.size} / ${r.rotifers}`) +
      row("Bacterial patches", r.bacteria) + row("Mean oxygen / light", `${percent(r.oxygen)} / ${percent(r.light)}`) +
      row("Plastic / pollutant", `${r.plastic} / ${r.chemical.toFixed(2)}`);
    if (force || select !== document.activeElement) {
      const name = select.value || reaches[active].focus;
      select.replaceChildren();
      for (const [s, n] of [...r.taxa].sort(([a], [b]) => a.name.localeCompare(b.name))) {
        select.add(new Option(`${s.name} (${n})`, s.name, false, s.name === name));
      }
      $("localLens").disabled = !r.taxa.size;
    }
    $("litter").innerHTML = row(`${r.leaves} ${r.leaves === 1 ? "leaf" : "leaves"} / film`, `${r.litter.toFixed(2)} / ${r.film.toFixed(2)} C`);
    if (r.leaves) {
      const fungi = basin.leaves.reduce((v, l) => v + (zone(l.x) === active ? l.fungus : 0), 0);
      $("litter").innerHTML += row("Fungal tissue", `${fungi.toFixed(3)} C`);
    }
    $("visitLeaf").disabled = !r.leaves;
    $("leafNote").textContent = world.closed ? "Automatic leaf fall and spring exchange are off." :
      "Stir at the bed to lift a leaf. Its film travels with it.";
    $("breakdown").hidden = !basin.dye;
    if (basin.dye) {
      const {origin, destination, start} = basin.dye;
      $("seeDye").disabled = basin.dye.share === 0;
      $("passage").textContent = `${reaches[origin].name} to ${reaches[destination].name} / ${Math.floor(world.time - start)} s`;
      for (const [i, el] of [...$("fractions").children].entries()) el.style.flex = rows[i].dye;
      $("distribution").textContent = (world.volume ? `Z${world.section + 1}: ${(100 * basin.dye.share).toFixed(2)}% of pulse. ` : "") +
        rows.map((v, i) => v.dye >= 0.0005 ? `${reaches[i].name} ${(100 * v.dye).toFixed(1)}%` : "").filter(Boolean).join(" / ");
    }
    arrivals(force);
  }

  return {show, update, indicator};
}
