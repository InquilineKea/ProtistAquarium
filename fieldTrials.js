"use strict";

// A day-scale, closed food web. Members of a pair share their initial
// stocks AND weather draws. Only the treatment changes after day zero.
const FieldTrials = (() => {
  const pond = typeof module === "undefined" ? Pond : require("./pond.js");
  const {min, max, sin, abs, exp, log, sqrt, PI} = Math;
  const {clamp} = pond;
  const names = ["Green algae", "Diatoms", "Bacteria", "Fungi", "Flagellates", "Ciliates", "Rotifers", "Copepods"];
  const colors = ["#c3ef8c", "#f7c967", "#7cdcdc", "#f2cc98", "#87c4ff", "#ff9c83", "#f0a5d5", "#bab0ff"];
  const treatments = {drought: "Dry out and refill", shade: "Heavy shade", predators: "Predator exclusion",
    litter: "Autumn leaf fall", warm: "Warm water", oxygen: "Weak aeration", none: "Identical controls"};
  const metrics = {biomass: "Active biomass", diversity: "Shannon diversity", simpson: "Simpson diversity",
    richness: "Active guilds", production: "Carbon fixation", respiration: "Respiration", oxygen: "Oxygen index",
    bank: "Resting stages", turnover: "Daily turnover", grazing: "Ingested carbon"};
  const sum = list => list.reduce((a, b) => a + b, 0);
  const mean = list => sum(list) / list.length;
  function diversity(list) {
    const total = sum(list);
    let shannon = 0, simpson = total ? 1 : 0;
    if (total) for (const v of list) if (v > 0) {
      const p = v / total;
      shannon -= p * log(p);
      simpson -= p * p;
    }
    return {diversity: shannon, simpson, richness: list.filter(n => n > 0.01).length};
  }

  class Basin {
    constructor(seed, treatment) {
      this.rand = pond.random(seed);
      this.treatment = treatment;
      this.day = this.flux = this.peak = this.grazing = this.production = this.respiration = 0;
      this.oxygen = 0.84;
      this.water = 1;
      this.live = [6, 7, 5, 1, 2.5, 1.8, 1.2, 0.8].map(v => v * (0.8 + this.rand() * 0.4));
      this.rest = this.live.map(n => 0.05 * n);
      this.dead = 12;
      this.mineral = 28;
      this.initial = this.total();
    }
    total() { return sum(this.live) + sum(this.rest) + this.dead + this.mineral; }
    observe(previous = this.live) {
      return {day: this.day, ...diversity(this.live), biomass: sum(this.live), oxygen: this.oxygen, bank: sum(this.rest),
        turnover: sum(this.live.map((n, i) => abs(n - previous[i]))) / max(1e-12, sum(previous) + sum(this.live)),
        production: this.production, respiration: this.respiration, grazing: this.grazing,
        water: this.water, mineral: this.mineral, detritus: this.dead, boundary: this.flux, live: this.live.slice()};
    }
    step() {
      const day = ++this.day, year = (day - 1) % 365 + 1, prev = this.live.slice(), a = this.live;
      const active = year >= 35 && year < 155;
      const treatment = active ? this.treatment : "none";
      const sun = sin((year - 83) * PI / 182.5);
      const light = (0.64 + 0.29 * sun + 0.14 * (this.rand() - 0.5)) * (treatment === "shade" ? 0.19 : 1);
      const rate = exp(0.41 * sun + (treatment === "warm" ? 0.36 : 0));
      const drop = treatment === "drought" ? -0.032 : 0.081;
      this.water = clamp(this.water + drop, 0, 1);
      if (treatment === "litter" && year === 35) { this.dead += 18; this.flux += 18; }
      if (treatment === "predators") {
        this.flux -= a[7] + this.rest[7];
        a[7] = this.rest[7] = 0;
      }
      this.grazing = this.production = this.respiration = 0;
      const activity = min(1, 3 * this.water);
      for (let j = 0; j < a.length; j++) {
        const stress = clamp((0.45 - this.water) * 3 + max(0, 0.2 - this.oxygen), 0, 1);
        const rest = a[j] * stress * (j === 5 ? 0.45 : 0.14 + j * 0.015);
        const wake = this.water > 0.47 ? this.rest[j] * 0.14 * light : 0;
        a[j] += wake - rest;
        this.rest[j] += rest - wake;
        const loss = a[j] * min(0.8, (1 - activity) * 0.44 + (0.009 + 0.003 * this.rand()) * rate);
        a[j] -= loss; this.dead += loss;
      }
      for (let j = 0; j < 2; j++) {
        const season = 1 + (j ? -0.6 : 0.55) * sun;
        const gain = min(this.mineral, a[j] * 0.27 * season * light * activity * this.mineral /
          (3 + this.mineral) / (1 + (a[0] + a[1]) / 24));
        a[j] += gain; this.mineral -= gain; this.production += gain;
      }
      const aerobic = this.oxygen / (0.15 + this.oxygen);
      for (let j = 2; j < 4; j++) {
        const draw = min(this.dead, a[j] * rate * activity * (j === 2 ? 0.31 : 0.22) * aerobic * this.dead / (3 + this.dead));
        this.dead -= draw;
        a[j] += 0.52 * draw; this.mineral += 0.48 * draw; this.respiration += 0.48 * draw;
      }
      const diets = [[2, 3], [0, 1, 2, 4], [0, 1, 4, 5], [4, 5, 6]];
      for (let j = 4; j < a.length; j++) {
        const diet = diets[j - 4], food = sum(diet.map(k => a[k]));
        const demand = a[j] * 0.38 * aerobic * activity * rate / (2 + food);
        for (const k of diet) {
          const bite = a[k] * min(0.45, demand);
          a[k] -= bite; a[j] += 0.52 * bite;
          this.grazing += bite;
          this.dead += 0.48 * bite;
        }
      }
      for (let j = 0; j < a.length; j++) {
        const used = a[j] * (j < 2 ? 0.022 : 0.041) * rate * activity * aerobic;
        this.mineral += used; this.respiration += used; a[j] -= used;
      }
      const air = treatment === "oxygen" ? 0.009 : 0.15;
      this.oxygen = clamp(this.oxygen + (this.water - this.oxygen) * air + 0.037 * this.production - 0.043 * this.respiration, 0, 1.5);
      this.peak = max(this.peak, abs(this.total() - this.initial - this.flux));
      if (!(this.peak < 1e-9)) throw Error("Unbalanced seasonal stocks");
      return this.observe(prev);
    }
  }

  function run(treatment, seed = 909, repeats = 6, days = 365) {
    if (!Object.hasOwn(treatments, treatment) || !Number.isInteger(repeats) || repeats < 1 || repeats > 24 ||
      !Number.isInteger(days) || days < 1 || days > 730) throw RangeError("Invalid experiment");
    const pairs = [];
    let peak = 0;
    for (let n = 0; n < repeats; n++) {
      const key = (seed + n * 104729) >>> 0;
      const pair = ["none", treatment].map(condition => {
        const basin = new Basin(key, condition), rows = [basin.observe()];
        for (let i = 0; i < days; i++) rows.push(basin.step());
        peak = max(peak, basin.peak);
        return rows;
      });
      pairs.push({seed: key, control: pair[0], treatment: pair[1]});
    }
    return {pairs, days, peak, treatment, seed};
  }

  function series(result, metric) {
    const summary = [];
    for (let i = 0; i <= result.days; i++) {
      const control = result.pairs.map(p => p.control[i][metric]), treatment = result.pairs.map(p => p.treatment[i][metric]);
      const differences = treatment.map((x, j) => x - control[j]), delta = mean(differences);
      const sd = differences.length < 2 ? null : sqrt(sum(differences.map(d => (d - delta) ** 2)) / (differences.length - 1));
      summary.push({day: i, control: mean(control), treatment: mean(treatment), delta, sd});
    }
    return summary;
  }

  function csv(result) {
    const keys = ["day", ...Object.keys(metrics), "water", "mineral", "detritus", "boundary"];
    const rows = [["seed", "treatment", "arm", ...keys, ...names].join(",")];
    for (const p of result.pairs) for (const arm of ["control", "treatment"]) for (const row of p[arm])
      rows.push([p.seed, result.treatment, arm, ...keys.map(k => row[k]), ...row.live].join(","));
    return rows.join("\r\n");
  }

  return {Basin, run, series, csv, treatments, metrics, names, colors, diversity};
})();

if (typeof module !== "undefined") module.exports = FieldTrials;
