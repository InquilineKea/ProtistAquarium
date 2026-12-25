"use strict";

// A rolling observation log, not an inventory. Never retain the agent itself.
const Trophic = (() => {
  const colors = {
    Bacteria: "#79ddd6", Algae: "#bbeb82", Detritus: "#edbb74", Grazers: "#9cc9fe",
    Hunters: "#ff9d89", Rotifers: "#f2d79c", Tardigrade: "#fdaebc"
  };

  function guild(s) {
    if (s.rotifer) return "Rotifers";
    if (s.animal) return "Tardigrade";
    if (s.bacterium || s.name === "Biofilm") return "Bacteria";
    if (s.detritus) return "Detritus";
    if (s.hunter || s.rays || s.suctor || s.parasite) return "Hunters";
    if (s.photo || !s.diet) return "Algae";
    return "Grazers";
  }

  class Meals {
    constructor() {
      this.slots = Array.from({length: 181}, () => ({second: -1, events: []}));
    }

    record(time, prey, eater, carbon) {
      if (!(carbon > 0)) return;
      const second = Math.floor(time), slot = this.slots[second % this.slots.length];
      if (slot.second !== second) {
        slot.second = second;
        slot.events.length = 0;
      }
      // A meal not yet digested at capture is part of the prey's inventory.
      // Only this subset supports a verified three-step route.
      const relay = prey.mealBags?.map(b => ({name: b.name, carbon: 0.76 * b.remaining})) || [];
      slot.events.push({time, carbon, relay, plastic: prey.plastic || 0,
        from: prey.s.name, to: eater.s.name, source: guild(prey.s), sink: guild(eater.s),
        prey: prey.id, consumer: eater.id, x: eater.x, y: eater.y});
    }

    query(now, seconds, {source, sink, species, mode, area} = {}) {
      const pairs = new Map(), routes = new Map();
      let carbon = 0, count = 0, plastic = 0, relays = 0;
      for (let i = Math.floor(now); i >= Math.max(0, Math.floor(now - seconds)); i--) {
        const slot = this.slots[i % this.slots.length];
        if (slot.second !== i) continue;
        for (let j = slot.events.length - 1; j >= 0; j--) {
          const e = slot.events[j];
          if (e.time > now || e.time <= now - seconds || (area && (e.x < area.left || e.x >= area.right)) ||
              (mode === "plastic" && !e.plastic) ||
              (mode === "relays" && !e.relay.length) || (species && e.from !== species && e.to !== species)) continue;
          const key = `${e.source}:${e.sink}`;
          if (!routes.has(key)) routes.set(key, {source: e.source, sink: e.sink, carbon: 0});
          routes.get(key).carbon += e.carbon;
          if ((source && source !== e.source) || (sink && sink !== e.sink)) continue;
          const link = `${e.from}:${e.to}`;
          if (!pairs.has(link)) pairs.set(link, {last: e, count: 0, carbon: 0, plastic: 0, relay: null});
          const row = pairs.get(link);
          row.count++; row.carbon += e.carbon; row.plastic += e.plastic;
          if (e.relay.length) { relays++; row.relay ??= e; }
          carbon += e.carbon; count++; plastic += e.plastic;
        }
      }
      return {count, carbon, plastic, relays, routes: [...routes.values()],
        pairs: [...pairs.values()].sort((a, b) => b.carbon - a.carbon)};
    }
  }
  return {Meals, colors};
})();

if (typeof module !== "undefined") module.exports = Trophic;
