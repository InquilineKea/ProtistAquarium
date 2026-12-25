"use strict";

// Short-lived links join real agents. History stores IDs, never chains of
// references to old meals or dead animals.
const Encounters = (() => {
  const rotifers = typeof module === "undefined" ? Rotifers : require("./rotifers.js");
  const behavior = typeof module === "undefined" ? Strategies : require("./strategies.js");
  const {abs, atan2, cos, hypot, max, min, sin} = Math;
  const distance = (a, b) => hypot(a.x - b.x, a.y - b.y);
  const samples = [
    {title: "Specialist hunt", actor: "Didinium", target: "Paramecium", gap: 147,
      note: "Can the hunter hold on? Stir during capture to break the grip."},
    {title: "Two hunters, one meal", actor: "Didinium", target: "P. bursaria", gap: 134, rival: true,
      note: "Two Didinium approach from opposite sides. Watch which one yields."},
    {title: "Defensive discharge", actor: "Bursaria", target: "Paramecium", gap: 153,
      note: "A well-powered Paramecium can repel a generalist. Its trichocysts take time to recharge."},
    {title: "Algal partnership", actor: "P. bursaria", target: "Chlorella", gap: 47,
      note: "Watch the host retain part of the green meal. Compare partner carbon in light and darkness."},
    {title: "Grazer and raft", actor: "Frontonia", target: "Scenedesmus", gap: 144,
      note: "The grazer leaves a chemical cue. A nearby second raft can respond even if the first is eaten.", neighbor: true},
    {title: "Stalked ambush", actor: "Tokophrya", target: "Tetrahymena", gap: 58,
      note: "Knobbed tentacles hold the swimmer. Stir before feeding completes to free it."},
    {title: "Diatom parasite", actor: "Ectrogella", target: "Cyclotella", gap: 29,
      note: "Watch the swimmer attach, then compare host reserves with sporangium development. A hungry grazer can intervene."},
    {title: "Ciliate conjugation", actor: "Tetrahymena", target: "Tetrahymena", gap: 49, conjugation: true,
      note: "Two mature, compatible cells can exchange traits if food is scarce. Stir to interrupt them. Conjugation is not division."},
    {title: "Colony nursery", actor: "Volvox", target: "Volvox", gap: 196, nursery: true,
      note: "Compare a brooding colony with a resting one. Stored carbon funds the two internal daughters. Release ends the mother's life."},
    {title: "A meal inside a meal", actor: "Brachionus", target: "Chlorella", gap: 66, predator: "Asplanchna",
      note: "Will the grazer eat first? If the hunter catches it before digestion ends, look for a three-step route in the feeding map."},
    {title: "Paddle escape", actor: "Asplanchna", target: "Polyarthra", gap: 191,
      note: "Watch the twelve paddles flare when the hunter gets close. A second approach can arrive before the paddles recover."},
    {title: "Maternal defense", actor: "Brachionus", target: "Asplanchna", gap: 172, maternal: true,
      note: "A well-fed mother senses the hunter in the water. Keep her alive to see how much protection her daughter develops. Stir to break a grip."},
    {title: "Plastic food chain", actor: "Brachionus", target: "Asplanchna", gap: 188, plasticTrial: true,
      note: "Releases 45 pieces near a filtering rotifer. The hunter begins with its crown withdrawn. Will plastic move with the prey, or stay in the water?"},
    {title: "Side by side", actor: "Vorticella", target: "Vorticella", gap: 116, currents: true, rise: 0,
      note: "Two mouths at the same height can compete for inflow. Compare the first bell alone and with its neighbor, then make the neighbor recoil."},
    {title: "Staggered bells", actor: "Vorticella", target: "Vorticella", gap: 58, currents: true, rise: 136,
      note: "The second bell sits higher. Its downstream flow can strengthen the first bell's intake. Compare the pumps, then try adding food."},
    {title: "Patch revisits", actor: "Tetrahymena", target: "Colpidium", gap: 95, patchTrial: true,
      note: "Two grazers share a small bacterial patch. After a meal, stir to displace them. Can either return and feed again before the patch is exhausted?"},
    {title: "A better stalk site", actor: "Vorticella", target: "Vorticella", gap: 265, stalkTrial: true,
      note: "Two low-reserve bells, with food added only beside the second. After sustained scarcity a bell can leave its stalk and seek a new site. Other food may drift in."},
    {title: "A change of prey", actor: "Bursaria", target: "Paramecium", gap: 82, alternative: "Tetrahymena",
      note: "Bursaria meets defended Paramecium and a smaller Tetrahymena. After a failed strike it favors a different prey type for a short time. Watch which meal succeeds."}
  ];

  function focus(c) {
    if (!c || c.dead || c.cyst || c.dispersal || c.digesting) return null;
    const other = c.mate || c.carrier || c.infection || c.heldBy || c.held || c.pursuer || c.pursuit || c.caught ||
      (c.wrap > 0 && c.chase) || (c.fear && c.fear.chase === c && c.fear);
    return other?.id && !other.dead && !other.cyst ? other : null;
  }

  function inCover(w, p) {
    return p.r < 41 && w.canopy[w.cell(p.x, p.y)] > 0.65;
  }

  // Look for free space near the camera, never remove bystanders or assign
  // targets. Score clearance along the entire line of new arrivals.
  function site(world, sample, x, y) {
    const w = world.water;
    const half = sample.predator ? 240 : sample.rival ? sample.gap : sample.gap / 2;
    const attached = sample.actor === "Tokophrya" || sample.stalkTrial || sample.currents;
    const hunter = sample.target === "Asplanchna" && rotifers.kinds.find(s => s.jaws);
    let best = -Infinity, point;
    const nearby = world.individuals();
    const reach = sample.currents ? 12 : hunter ? 6 : 3;
    const first = sample.currents ? 0 : -reach;
    for (let j = first; j <= (sample.currents ? 2 : attached ? first : reach); j++) for (let k = -reach; k <= reach; k++) {
      const cx = min(w.nx * w.dx - 330, max(330, x + (sample.currents ? 50 : 120) * k));
      const bed = offset => w.surfaceDepth(Math.floor((cx + offset) / w.dx)) * w.dx;
      const cy = sample.currents ? min(bed(-half), bed(half)) - 108 - j * 45 : attached ? bed(-half) - 128 :
        min(max(210, y + j * 110), min(bed(-half), bed(0), bed(half)) - 190);
      let clearance = 250, competition = 0;
      for (const c of nearby) {
        if (sample.currents) {
          // The two bells need space at their mouths, not an empty corridor
          // between stalks. Don't trigger an immediate recoil on placement.
          const d = min(hypot(c.x - cx + half, c.y - cy), hypot(c.x - cx - half, c.y - cy + sample.rise));
          if (!c.s.anchor && c.r > 25 && d < 58 + c.r) competition++;
          clearance = min(clearance, d - c.r);
          continue;
        }
        if (hunter && hunter.diet.includes(c.s.name) && hypot(c.x - cx - half, c.y - cy) < 240) competition++;
        const dy = abs(c.y - cy);
        if (c.dead || dy > clearance + c.r) continue;
        const dx = max(0, abs(c.x - cx) - half);
        clearance = min(clearance, hypot(dx, dy) - c.r);
      }
      let patches = 0;
      if (sample.conjugation || sample.stalkTrial) {
        for (const p of world.food) {
          const dx = sample.stalkTrial ? p.x - (cx - half) : max(0, abs(p.x - cx) - half);
          if (p.s.bacterium && hypot(dx, p.y - cy) < 125) patches++;
        }
      }
      const score = clearance - 0.12 * hypot(cx - x, cy - y) - 80 * max(0, patches - (sample.stalkTrial ? 0 : 2)) - 75 * competition;
      if (score > best) { best = score; point = {x: cx, y: cy}; }
    }
    return point;
  }

  // A swimmer samples nearby plant cover, not the whole tank. Prefer
  // reachable gaps that don't require swimming toward the pursuer.
  function refuge(w, c, threat) {
    if (!threat || !threat.s.hunter || c.r >= 41 || c.s.speed <= 5 || c.s.bottom) return null;
    const here = w.cell(c.x, c.y);
    if (w.canopy[here] > 0.65) return {x: c.x, y: c.y};
    let best = 0, target = null;
    const away = atan2(c.y - threat.y, c.x - threat.x);
    for (let j = -3; j <= 3; j++) for (let k = -3; k <= 3; k++) {
      const i = here + k + j * w.nx;
      if (!w.open[i] || w.canopy[i] <= 0.65 || abs(i % w.nx - here % w.nx) > 3) continue;
      const x = (i % w.nx + 0.5) * w.dx, y = (Math.floor(i / w.nx) + 0.5) * w.dx;
      const alignment = cos(atan2(y - c.y, x - c.x) - away);
      const score = (0.52 + alignment) / (20 + hypot(x - c.x, y - c.y));
      if (score > best) { best = score; target = {x, y}; }
    }
    return target;
  }

  class Network {
    constructor(world) {
      this.world = world;
      this.history = [];
      this.totals = {captures: 0, escapes: 0, contests: 0, defenses: 0, partners: 0, refuges: 0,
        infections: 0, exchanges: 0, broods: 0, dispersal: 0, hatches: 0,
        departures: 0, settlements: 0, revisits: 0, switches: 0};
    }

    note(kind, a, b, verb, detail) {
      const event = {time: this.world.time, kind, a: a.id, b: b?.id,
        text: `${a.s.name} #${a.id} ${verb}${b ? ` ${b.s.name} #${b.id}` : ""}`, detail};
      this.history.unshift(event);
      if (this.history.length > 80) this.history.pop();
      a.encounter = event;
      if (b) b.encounter = event;
      if (Object.hasOwn(this.totals, kind)) this.totals[kind]++;
    }

    introduce(sample, x, y) {
      const world = this.world;
      if (!samples.includes(sample)) return null;
      const {actor, target, gap} = sample;
      const names = [actor, target];
      if (sample.rival) names.push(actor);
      if (sample.neighbor) names.push(target);
      if (sample.alternative) names.push(sample.alternative);
      if (sample.predator) names.push(sample.predator);
      const animals = names.filter(n => rotifers.kinds.some(s => s.name === n)).length;
      if (sample.plasticTrial && world.pollution.particles.length + 45 > world.pollution.limit) return null;
      if ((sample.patchTrial || sample.stalkTrial) && world.food.length + 32 > world.limits.food) return null;
      if (world.cells.length + names.length - animals > world.limits.cells || world.rotifers.length + animals > rotifers.limit) return null;
      const a = world.add(actor, x - (sample.rival ? gap : gap / 2), y, 1, 0);
      const onBed = sample.stalkTrial || sample.currents;
      const px = onBed ? x + gap / 2 : a.x + gap * cos(a.a);
      const py = onBed ? y - (sample.rise || 0) : a.y + gap * sin(a.a);
      const b = world.add(target, px, py, 1, sample.currents ? 0 : a.a + Math.PI);
      if (sample.conjugation) {
        a.readyAt = b.readyAt = 0;
        b.matingType = a.matingType % a.s.matingTypes + 1;
      }
      if (sample.nursery) {
        // Introduce a mature, well-provisioned mother. Only the difference
        // from the normal inoculum is an additional boundary flux.
        world.provision(a, 1.18);
        a.division = 0.001;
      }
      const group = [a, b];
      if (sample.patchTrial || sample.stalkTrial) {
        if (sample.stalkTrial) for (const c of group) world.provision(c, 0.45);
        for (let j = 0; j < 32; j++) {
          const c = sample.stalkTrial || j % 2 ? b : a;
          world.particle(c.x + 0.45 * c.r * cos(c.a) + 64 * (world.rand() - 0.5),
            c.y + 0.45 * c.r * sin(c.a) + 64 * (world.rand() - 0.5));
        }
      }
      if (sample.alternative) group.push(world.add(sample.alternative, a.x - 110, py + 39));
      if (sample.predator) group.push(world.add(sample.predator, a.x - 215, a.y, 1, 0));
      if (sample.plasticTrial) {
        b.withdraw = 5;
        world.pollution.dose("mixed", a.x + 0.65 * a.r * cos(a.a), a.y + 0.65 * a.r * sin(a.a), 0.5, 60);
      }
      if (sample.maternal) {
        world.provision(a, 1.2);
        a.cycleAge = 14;
        // The predator starts in recovery, without crediting a fictitious meal.
        b.withdraw = 9;
        b.a = Math.PI;
      }
      if (sample.rival) group.push(world.add(actor, px + gap, py, 1, Math.PI));
      if (sample.neighbor) group.push(world.add(target, px + 19, py + 39));
      this.note("intro", a, b, "introduced near", "New arrivals in the current pond. Other organisms can intervene.");
      return group;
    }

    // Pursuit and physical capture are separate: a claim only governs
    // interference between active hunters. A forager can still take the prey.
    clear(c) {
      const p = c.pursuit;
      if (p?.pursuer === c) p.pursuer = null;
      c.pursuit = null;
      c.pursuitTime = 0;
    }

    disengage(c, seconds) {
      const prey = c.held || c.pursuit || c.chase;
      if (c.held) { c.held.heldBy = null; c.held = null; }
      if (c.caught) c.caught.stun = 0;
      this.clear(c);
      c.avoidPrey = prey?.id;
      c.retryAt = c.age + seconds;
      c.chase = c.caught = null;
      c.drain = 0;
      if (c.edge) c.wrap = 0;
    }

    release(c, reason) {
      const p = c.held || c.pursuit || (c.wrap > 0 && c.chase?.id ? c.chase : null);
      if (p && !p.dead) {
        behavior.miss(c, p);
        this.note("escapes", p, c, "escaped", reason);
        if (p.s.speed) p.a = atan2(p.y - c.y, p.x - c.x);
        this.world.ripple(p.x, p.y, "#79e4ff", p.r + 42);
      }
      this.disengage(c, 3.5);
    }

    unlink(c) {
      if (c.pursuer) this.disengage(c.pursuer, 0);
      if (c.heldBy) this.disengage(c.heldBy, 0);
      this.disengage(c, 0);
    }

    select(c, victim, threat) {
      if (c.held) return c.held;
      if (c.cyst || c.heldBy || c.digesting || c.dispersal || c.stun > 0 || threat) {
        if (c.pursuit) this.release(c, threat ? "A larger predator interrupted the hunt." : "The hunter stopped moving.");
        return c.cyst ? victim : null;
      }
      if (c.pursuit && c.pursuit !== victim) {
        const p = c.pursuit;
        if (!p.dead && inCover(this.world.water, p)) {
          this.note("refuges", p, c, "hid from", "Plant cover broke the line of attack.");
          this.disengage(c, 2.2);
        } else if (!p.dead && (p.cyst || p.burst || distance(c, p) > 224)) {
          this.release(c, p.cyst ? "The prey encysted." : "The prey left striking range.");
        } else this.clear(c);
      }
      if (!victim?.id || !c.s.hunter || c.s.anchor || victim === c.pursuit) return victim;
      const other = victim.pursuer;
      if (other && other !== c && !other.dead) {
        const priority = a => distance(a, victim) / (a.r * (0.45 + a.atp));
        const winner = other.caught || other.held || priority(other) < priority(c) * 1.25 ? other : c;
        const loser = winner === c ? other : c;
        this.disengage(loser, 3.8);
        loser.avoidPrey = victim.id;
        loser.yieldUntil = loser.age + 1.2;
        loser.a = atan2(loser.y - winner.y, loser.x - winner.x);
        loser.atp = max(0, loser.atp - 0.035);
        this.note("contests", loser, winner, "yielded to", `Both targeted ${victim.s.name} #${victim.id}. Distance, body size and ATP favor the better-positioned hunter.`);
        if (winner !== c) return null;
      }
      c.pursuit = victim;
      victim.pursuer = c;
      c.pursuitTime = 0;
      return victim;
    }

    pursue(c, dt) {
      const p = c.pursuit;
      if (!p || c.held) return;
      c.pursuitTime += dt;
      if (c.pursuitTime > 6 + 6 * c.atp || c.atp < 0.11) {
        this.release(c, "The chase exhausted the hunter's attack budget.");
      }
    }

    // The discharge is costly and cannot be repeated until recharged.
    // Didinium is a specialist; unlike generalists it can penetrate this defense.
    repel(c, p) {
      if (!p?.id || !c.s.hunter || c.s.specialist || p.defense < 1 || !p.s.trichocysts ||
          p.atp < 0.2 || p.cyst || p.heldBy || distance(c, p) > c.r * 0.92 + p.r * 0.84) return false;
      p.defense = 0;
      p.atp -= 0.14;
      p.firedAt = p.age;
      c.repelUntil = c.age + 1.25;
      behavior.miss(c, p);
      c.a = atan2(c.y - p.y, c.x - p.x);
      this.disengage(c, 4);
      this.note("defenses", p, c, "repelled", "A trichocyst discharge bought time to escape. Recharging costs ATP.");
      this.world.ripple(p.x, p.y, "#baf8ff", 1.8 * p.r);
      return true;
    }

    // The cue is an intensity, not another carbon pool. Grazing releases
    // a local pulse; handling a recent meal leaves a weaker moving trail.
    signal(c, dt, i) {
      const w = this.world.water;
      if (c.s.trichocysts && c.defense < 1 && c.atp > 0.3) {
        const charge = min(1 - c.defense, dt * c.atp / 11);
        c.defense += charge;
        c.atp -= charge * 0.07;
      }
      if (c.s.inducible) {
        const target = w.cue[i] / (0.012 + w.cue[i]);
        const rate = target > c.armor ? 0.38 * c.atp : 0.033;
        const change = (target - c.armor) * -Math.expm1(-dt * rate);
        c.armor += change;
        if (change > 0) c.atp = max(0, c.atp - 0.16 * change);
      }
      if (c.gut > 0 && c.lastGraze) w.cue[i] += dt * 0.48;
      if (c.s.algalGrazer && c.chase?.s.photo && !c.chase.dead) w.cue[i] += dt * 0.25;
    }

    // Repeated mild pulses raise the contraction threshold of Stentor.
    // Passive recovery is in simulation time and strong stimuli still work.
    disturb(c, intensity) {
      const world = this.world;
      if (c.s.habituates) {
        if (c.age < c.nextStimulus) return;
        c.nextStimulus = c.age + 0.7;
        const threshold = 0.22 + 0.77 * c.habituation;
        c.habituation += 0.32 * (1 - c.habituation);
        if (intensity < threshold) {
          c.ignoredAt = c.age;
          return;
        }
      }
      world.contract(c);
    }

    reject(c, p) {
      if (!p.s.inducible || p.armor < 0.38 || p.r * (1 + 1.7 * p.armor) < c.r * 0.55) return false;
      behavior.miss(c, p);
      this.disengage(c, 5);
      c.gut = 0.8;
      c.lastMeal = null;
      c.lastGraze = false;
      this.note("defenses", p, c, "resisted", "The defended raft exceeded the grazer's handling width.");
      return true;
    }
  }
  return {Network, samples, focus, refuge, inCover, site};
})();

if (typeof module !== "undefined") module.exports = Encounters;
