"use strict";

// Shared by the two offline simulations. Fields contain amounts per equal-volume
// control volume. A face flux is taken from one volume and given to its neighbor.
const Multiscale = (() => {
  const fraction = (rate, dt) => -Math.expm1(-rate * dt);
  const monod = (x, half) => x / (x + half);
  const q10 = (value, temperature, reference) => value ** ((temperature - reference) / 10);

  class Budget {
    constructor(initial) {
      this.initial = {...initial};
      this.keys = Object.keys(initial);
      this.net = Object.fromEntries(this.keys.map(k => [k, 0]));
      this.fluxes = {};
      this.peak = 0;
      this.check(initial);
    }

    boundary(reason, key, amount) {
      const byElement = this.fluxes[reason] ||= {};
      byElement[key] = (byElement[key] || 0) + amount;
      this.net[key] += amount;
    }

    check(inventory) {
      this.current = inventory;
      this.errors = {};
      this.relative = 0;
      for (const key of this.keys) {
        const target = this.initial[key] + this.net[key];
        const error = inventory[key] - target;
        this.errors[key] = error;
        const relative = Math.abs(error) / Math.max(1, Math.abs(target));
        if (!(relative <= 1e-9)) throw new Error(`Unbalanced ${key}: ${error}`);
        this.relative = Math.max(this.relative, relative);
      }
      this.peak = Math.max(this.peak, this.relative);
      return this.relative;
    }
  }

  // Directionally split backward Euler. A zero face conductance terminates
  // each tridiagonal block, including internal holes and dry boundaries.
  class Sweep {
    constructor(mask, mobility, stride, lambda) {
      const n = mask.length;
      this.stride = stride;
      this.lo = new Float64Array(n);
      this.inv = new Float64Array(n);
      this.hi = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        if (!mask[i]) continue;
        const a = mobility[i];
        const left = i - stride, right = i + stride;
        const conduct = j => mask[j] ? lambda * 2 * a * mobility[j] / (a + mobility[j]) : 0;
        const l = conduct(left), r = conduct(right);
        this.lo[i] = l;
        this.inv[i] = 1 / (1 + l + r - (l ? l * this.hi[left] : 0));
        this.hi[i] = r * this.inv[i];
      }
    }

    apply(field, nodes) {
      const {lo, inv, hi, stride} = this;
      for (let k = 0; k < nodes.length; k++) {
        const i = nodes[k];
        field[i] = (field[i] + lo[i] * field[i - stride]) * inv[i];
      }
      for (let k = nodes.length - 1; k >= 0; k--) {
        const i = nodes[k];
        field[i] += hi[i] * field[i + stride];
      }
    }
  }

  class Transport {
    // Both grids have one ring of inactive ghost cells.
    constructor(width, mask, mobility = null) {
      this.width = width;
      this.mask = mask;
      this.mobility = mobility || mask;
      const nodes = [];
      for (let i = 0; i < mask.length; i++) if (mask[i]) nodes.push(i);
      this.nodes = Int32Array.from(nodes);
      this.temp = new Float64Array(mask.length);
      this.factors = new Map();
      this.left = new Float64Array(mask.length);
      this.top = new Float64Array(mask.length);
    }

    diffuse(fields, lambda) {
      if (!lambda) return;
      let sweeps = this.factors.get(lambda);
      if (!sweeps) {
        sweeps = [1, this.width].map(d => new Sweep(this.mask, this.mobility, d, lambda));
        if (this.factors.size >= 6) this.factors.clear();
        this.factors.set(lambda, sweeps);
      }
      for (const f of fields) {
        sweeps[0].apply(f, this.nodes);
        sweeps[1].apply(f, this.nodes);
      }
    }

    advect(fields, u, v, ratio) {
      const {nodes, mask, width, temp, left, top} = this;
      let maxOut = 0;
      for (let k = 0; k < nodes.length; k++) {
        const i = nodes[k];
        left[i] = mask[i - 1] * u[i] * ratio;
        top[i] = mask[i - width] * v[i] * ratio;
        maxOut = Math.max(maxOut, Math.max(0, -left[i]) + Math.max(0, -top[i])
          + mask[i + 1] * Math.max(0, u[i + 1] * ratio)
          + mask[i + width] * Math.max(0, v[i + width] * ratio));
      }
      if (!maxOut) return;
      const steps = Math.ceil(maxOut / 0.86);
      for (let j = 0; j < steps; j++) {
        for (const f of fields) {
          temp.set(f);
          for (let k = 0; k < nodes.length; k++) {
            const i = nodes[k];
            const x = left[i] * (left[i] > 0 ? temp[i - 1] : temp[i]) / steps;
            const y = top[i] * (top[i] > 0 ? temp[i - width] : temp[i]) / steps;
            f[i] += x + y;
            f[i - 1] -= x;
            f[i - width] -= y;
          }
        }
      }
    }
  }

  return {fraction, monod, q10, Budget, Transport};
})();

if (typeof module !== "undefined") module.exports = Multiscale;
