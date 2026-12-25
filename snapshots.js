"use strict";

// Structured cloning preserves cycles (mates, grips, hosts) and typed-array
// aliases. Omit callbacks, rebuildable solver workspaces and spatial bins.
const Snapshots = (() => {
  const browser = typeof module === "undefined";
  const pond = browser ? Pond : require("./pond.js");
  const volume = browser ? PondVolume : require("./volume.js");
  const chamber = browser ? Chamber : require("./chamber.js");
  const lake = browser ? Limnology : require("./limnology.js");
  const community = browser ? Community : require("./community.js");
  const classes = {
    basin: (browser ? Watershed : require("./watershed.js")).Basin,
    micro: (browser ? Microcosm : require("./microcosm.js")).Bed,
    pollution: (browser ? Pollution : require("./pollution.js")).Load,
    contacts: (browser ? Encounters : require("./encounters.js")).Network,
    climate: (browser ? Succession : require("./succession.js")).Climate,
    feeding: (browser ? Trophic : require("./trophic.js")).Meals,
    budget: lake.core.Budget,
    water: pond.Water
  };
  const catalogue = [...Object.values(pond.types), ...Object.values(pond.flora), ...pond.microbes, pond.bear, community.debris];
  const types = new Map(catalogue.map(s => [s.name, s]));
  const revive = (data, type) => Object.setPrototypeOf(data, type.prototype);
  const version = 1;

  function section(w) {
    return {...w, volume: undefined, bins: w.bins.length, rand: w.rand.state, heredity: w.heredity.state,
      basin: {...w.basin, world: undefined, ground: undefined, lake: undefined, rows: undefined},
      contacts: {...w.contacts, world: undefined},
      micro: {...w.micro, ground: undefined, rand: w.micro.rand.state},
      pollution: {...w.pollution, world: undefined, lake: undefined, ground: undefined, random: w.pollution.random.state},
      water: {...w.water, transport: {mask: w.water.transport.mask, mobility: w.water.transport.mobility}}};
  }

  // The database clones these records synchronously during put(). Headless
  // callers use structuredClone for the same serialization boundary.
  function records(v, tank, view = {}) {
    if (v.layers.length !== v.size || tank?.window) throw Error("Finish building the pond or return from the window first.");
    const state = {...v, layers: undefined, scratch: undefined, rand: v.rand.state,
      arrivals: v.arrivals.map(({c, ...trip}) => ({...trip, id: c.id}))};
    const drop = tank ? {...tank, rand: tank.rand.state} : null;
    return [{version, state, drop, view}, ...v.layers.map(section)];
  }

  function restore([{version: format, state: v, drop, view}, ...layers]) {
    if (format !== version || !volume.modes.includes(v.size) || layers.length !== v.size ||
        !Number.isInteger(v.cursor) || v.cursor < 0 || v.cursor >= v.size) throw Error("Incompatible pond snapshot");
    revive(v, volume.Volume);
    v.rand = pond.random(v.rand);
    v.scratch = new Float64Array(pond.NX * pond.NY);
    v.layers = layers;
    const living = new Map();
    for (const [i, w] of layers.entries()) {
      if (w.section !== i || w.tick !== v.tick + Number(i < v.cursor)) throw Error("Incomplete pond snapshot");
      revive(w, pond.World);
      for (const [key, type] of Object.entries(classes)) revive(w[key], type);
      if (v.size > 1) w.volume = v;
      w.rand = pond.random(w.rand); w.heredity = pond.random(w.heredity);
      w.micro.rand = pond.random(w.micro.rand);
      w.pollution.random = pond.random(w.pollution.random);
      w.micro.ground = w.basin.ground = w.pollution.ground = pond.ground;
      w.basin.lake = w.pollution.lake = lake;
      w.basin.world = w.pollution.world = w.contacts.world = w;
      revive(w.pollution.balance, lake.core.Budget);
      const grid = w.water;
      grid.transport = new lake.core.Transport(grid.nx, grid.transport.mask, grid.transport.mobility);
      w.bins = Array.from({length: w.bins}, () => []);
      for (const c of w.individuals()) living.set(c.id, c);
    }
    // Species comparisons in the model use identity, not just display names.
    // Resolve cross-section references to migrants after all layers exist.
    const seen = new Set();
    function link(obj) {
      if (!obj || typeof obj !== "object" || seen.has(obj) || ArrayBuffer.isView(obj)) return;
      seen.add(obj);
      for (const key of Object.keys(obj)) {
        const item = obj[key];
        if (!item || typeof item !== "object" || item === lake || item === v) continue;
        if (key === "s" || key === "failedDiet") {
          if (types.has(item.name)) obj[key] = types.get(item.name);
        } else if (item.id && item.s && item.section != null && living.has(item.id) && living.get(item.id) !== item) {
          obj[key] = living.get(item.id);
        } else link(item);
      }
    }
    for (const w of layers) {
      link(w);
      w.index();
      w.basin.sample(false);
      w.budget.check(lake.inventory(w));
      w.pollution.check(true);
    }
    v.arrivals = v.arrivals.filter(a => living.has(a.id)).map(({id, ...trip}) => ({...trip, c: living.get(id)}));
    if (drop) {
      revive(drop, chamber.Tank);
      drop.rand = pond.random(drop.rand);
      for (const c of drop.cells) c.s = chamber.species[c.kind];
      const {total, tag} = drop.inventory();
      if (!(Math.abs(total - drop.initial) < 1e-8 && Math.abs(tag - drop.label) < 1e-8))
        throw Error("Unbalanced chamber snapshot");
    }
    return {volume: v, tank: drop, view};
  }

  let connection;
  function database() {
    return connection ??= new Promise((resolve, reject) => {
      const req = indexedDB.open("ProtistAquarium.snapshots", 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore("catalogue");
        req.result.createObjectStore("sections");
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  async function list() {
    const db = await database();
    return new Promise((resolve, reject) => {
      const req = db.transaction("catalogue").objectStore("catalogue").getAll();
      req.onsuccess = () => resolve(req.result.sort((a, b) => b.date - a.date));
      req.onerror = () => reject(req.error);
    });
  }
  // One record per section avoids IndexedDB's per-value size limit on giant
  // ponds. A failed write rolls back the catalogue and every section together.
  async function save(name, capture, auto = false) {
    const db = await database();
    const {volume: v, tank, view} = capture();
    const parts = records(v, tank, view);
    const id = auto ? `auto-${v.size}` : crypto.randomUUID();
    const info = {id, name, size: v.size, tick: v.tick, date: Date.now(), chamber: tank?.time};
    return new Promise((resolve, reject) => {
      const tx = db.transaction(["catalogue", "sections"], "readwrite");
      tx.oncomplete = () => resolve(info);
      tx.onabort = () => reject(tx.error || Error("Snapshot interrupted"));
      try {
        tx.objectStore("catalogue").put(info, id);
        parts.forEach((value, i) => tx.objectStore("sections").put(value, [id, i]));
      } catch (error) { tx.abort(); reject(error); }
    });
  }
  async function load(info) {
    const db = await database();
    if (!volume.modes.includes(info.size)) throw Error("Invalid number of sections");
    const parts = await new Promise((resolve, reject) => {
      const tx = db.transaction("sections");
      const store = tx.objectStore("sections");
      const requests = Array.from({length: info.size + 1}, (_, i) => store.get([info.id, i]));
      tx.oncomplete = () => resolve(requests.map(r => r.result));
      tx.onabort = () => reject(tx.error);
    });
    return restore(parts);
  }
  return {records, restore, list, save, load};
})();

if (typeof module !== "undefined") module.exports = Snapshots;
