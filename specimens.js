"use strict";

const Specimens = (() => {
  const {TAU, random} = Pond;
  const {sin, cos, sqrt, PI} = Math;
  const cache = new Map();
  const path = d => new Path2D(d);

  function oval(x, y, a, b = a, angle = 0) {
    const p = new Path2D();
    p.ellipse(x, y, a, b, angle, 0, TAU);
    return p;
  }

  function radial(g, x, y, r, stops) {
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    stops.forEach(([at, color]) => grad.addColorStop(at, color));
    return grad;
  }

  function paint(g, p, fill, line, width = 1) {
    if (fill) { g.fillStyle = fill; g.fill(p); }
    if (line) { g.strokeStyle = line; g.lineWidth = width; g.stroke(p); }
  }

  function line(g, x, y, X, Y, tint, width = 1) {
    g.beginPath(); g.moveTo(x, y); g.lineTo(X, Y);
    g.strokeStyle = tint; g.lineWidth = width; g.stroke();
  }

  function bubble(g, x, y, r, color, strength = "66") {
    paint(g, oval(x, y, r), radial(g, x, y, r, [
      [0, "#061d2880"], [0.68, color + "25"], [0.92, color + strength], [1, "#ffffff99"]
    ]), color + "a0", 0.72);
    paint(g, oval(x - r * 0.32, y - r * 0.52, r * 0.26, r * 0.115, -0.51), "#ffffffbe");
  }

  function membrane(g, p, col, rand, amount = 800) {
    const grad = g.createLinearGradient(-49, -75, 57, 77);
    grad.addColorStop(0, col + "b3");
    grad.addColorStop(0.24, col + "57");
    grad.addColorStop(0.49, col + "32");
    grad.addColorStop(0.8, col + "7c");
    grad.addColorStop(1, col + "cc");
    paint(g, p, "#08202a8c", col + "25", 9);
    paint(g, p, grad, col + "ea", 2.45);
    g.save();
    g.clip(p);
    paint(g, p, null, col + "45", 13);
    paint(g, p, null, "#fffff7ae", 3.1);
    for (let i = 0; i < amount; i++) {
      g.fillStyle = ["#00131d66", "#ffffed77", col + "9f", col + "8a"][i % 4];
      const d = 0.6 + rand() ** 3 * 3.9;
      g.beginPath();
      g.arc(rand() * 212 - 106, rand() * 212 - 106, d * 0.5, 0, TAU);
      g.fill();
    }
    g.restore();
  }

  function nucleus(g, x, y, w, h, angle, col, rand) {
    g.save();
    g.translate(x, y); g.rotate(angle); g.scale(w / h, 1);
    paint(g, oval(0, 0, h), radial(g, 0, 0, h, [
      [0, col + "df"], [0.53, col + "b4"], [0.93, "#35173299"], [1, "#ffffffbf"]
    ]), col, 1);
    for (let i = 0; i < 55; i++) {
      const a = rand() * TAU, r = rand() * h * 0.87;
      paint(g, oval(cos(a) * r, sin(a) * r, rand() * 1.15), i % 3 ? "#ffffff84" : "#230c2799");
    }
    g.restore();
  }

  const ciliateAxes = {
    Spathidium: [93, 38], Teuthophrys: [98, 67], Urotricha: [76, 65], Lembadion: [87, 60],
    Condylostoma: [97, 32], Climacostomum: [98, 54], Urostyla: [97, 35],
    Colpidium: [91, 53], Cyclidium: [87, 47], Oxytricha: [98, 40], Urocentrum: [82, 72],
    Didinium: [88, 65], Blepharisma: [99, 32], Euplotes: [89, 61],
    Bursaria: [98, 54], Colpoda: [95, 64], Lacrymaria: [91, 53],
    Tetrahymena: [92, 58], Coleps: [89, 50], Halteria: [73, 71],
    Dileptus: [83, 34], Spirostomum: [100, 14], Frontonia: [97, 58],
    Loxodes: [100, 29], Litonotus: [96, 23], Askenasia: [74, 75], Stylonychia: [91, 48]
  };
  function ciliate(g, s, rand) {
    const col = s.color;
    const [a, b] = ciliateAxes[s.name] || [99, 42];
    const outline = {
      Spathidium: "M85 -42 Q104 -39 89 34 Q41 19 -35 38 C-114 54 -122 -38 -35 -36Z",
      Teuthophrys: "M91 -48 Q38 -85 -44 -58 C-119 -44 -114 42 -50 55 Q23 77 91 47 Q38 1 91 -48Z",
      Lembadion: "M76 -38 Q10 -87 -68 -36 C-128 17 -44 86 35 49 Q94 30 76 -38Z",
      Colpidium: "M90,3 C77,-65 -61,-73 -88,-5 C-83,51 -16,70 26,35 Q3,6 90,3Z",
      Cyclidium: "M87,0 C61,-60 -71,-66 -87,0 C-78,49 34,74 87,0Z",
      Oxytricha: "M-99,1 Q-67,-56 68,-33 Q117,-21 91,11 Q65,45 -35,39 Q-95,27 -99,1Z",
      Urocentrum: "M-80,0 C-75,-70 -23,-78 4,-58 C73,-101 123,7 51,61 Q25,79 0,54 Q-65,78 -80,0Z",
      Frontonia: "M99,-5 C101,-71 -75,-83 -98,-9 C-111,69 89,85 99,-5Z",
      Loxodes: "M-99,1 Q-53,-41 68,-27 L105,-3 Q69,-10 51,16 Q-35,48 -99,1Z",
      Litonotus: "M-100,8 C-58,-41 14,4 89,-39 Q115,-44 84,-14 Q1,52 -100,8Z",
      Stylonychia: "M-93,13 C-102,-50 63,-67 89,-17 C114,39 -60,80 -93,13Z",
      Tetrahymena: "M96,-8 C64,-59 -32,-86 -78,-42 C-127,10 -68,71 1,56 Q74,46 96,-8Z",
      Coleps: "M-91,-21 Q-84,-51 -42,-51 L49,-51 Q87,-50 92,-16 L92,19 Q84,47 44,50 L-48,50 Q-94,44 -91,-21Z",
      Dileptus: "M-101,8 Q-56,-39 17,-34 Q39,-31 65,-16 L65,15 Q23,39 -18,30Z",
      Spirostomum: "M-101,2 Q-99,-15 -76,-14 L79,-14 Q109,-11 96,8 Q89,16 66,14 L-81,14Z",
      Paramecium: "M-102,4 Q-84,-34 -21,-41 C44,-51 100,-21 99,3 Q93,38 35,39 Q12,40 -9,34 Q-69,40 -102,4Z",
      "P. bursaria": "M-100,3 Q-88,-43 -9,-44 C84,-46 117,-5 83,20 Q56,41 -6,39 Q-79,43 -100,3Z",
      Blepharisma: "M-104,0 Q-76,-24 -18,-31 Q59,-36 100,0 Q78,28 38,16 Q-24,50 -104,0Z",
      Bursaria: "M92,-42 Q49,-57 -16,-52 C-134,-48 -121,47 -32,52 Q58,62 89,29 Q20,41 -1,12 Q-3,-12 92,-42Z",
      Colpoda: "M94,-2 C89,-80 -74,-87 -93,-6 C-93,72 0,82 29,49 Q37,29 3,11 Q96,51 94,-2Z",
      Didinium: "M-87,1 Q-86,-64 -17,-65 Q59,-65 73,-28 L104,0 L73,26 Q54,69 -6,61 Q-78,63 -87,1Z"
    }[s.name];
    const p = outline ? path(outline) : oval(0, 0, a, b);
    membrane(g, p, col, rand, 1800);
    g.save(); g.clip(p);
    for (let i = -17; i <= 17; i++) {
      const y = i * b / 15;
      g.beginPath(); g.moveTo(-a, 1 + y * 0.46);
      g.bezierCurveTo(-35, y * 1.14 - 4, 49, y * 1.32 + 3, a, y * 0.38);
      g.strokeStyle = i % 3 ? col + "70" : "#fff9ca7d";
      g.lineWidth = 0.77; g.stroke();
    }
    for (let i = 0; i < 33; i++) {
      const x = rand() * 176 - 88, y = rand() * b * 1.83 - b * 0.9;
      if (i % 5) bubble(g, x, y, 1 + rand() ** 2 * 8.5, col);
      else paint(g, oval(x, y, 2 + rand() * 4), "#c68c448c", "#fff0a685");
    }
    if (s.name === "Paramecium" || s.name === "P. bursaria" || s.name === "Blepharisma") {
      paint(g, path("M-25,27 C-7,5 58,32 95,-2 Q77,25 28,31 Q3,30 -25,27Z"), "#4624378a", col, 1.7);
      for (let i = 0; i < 29; i++) {
        const x = -14 + 3.1 * i;
        line(g, x, 23 - 0.0013 * x * x, x + 4, 28 - 0.0018 * x * x, "#fff6c78a", 1.1);
      }
    }
    if (s.contractile) {
      for (let j = 0; j < 18; j++) nucleus(g, -66 + 8 * j, 3 * sin(j * 0.61), 4.6, 3, 0, "#bede8a", rand);
      for (let j = -97; j < 105; j += 5) line(g, j, 14, j + 12, -14, "#edffa990", 0.78);
      bubble(g, -86, 0, 10, col);
    } else {
      nucleus(g, -10, -8, 24, 13, -0.25, s.grazer ? "#53d5ae" : s.name === "Blepharisma" ? "#db608b" : "#e28865", rand);
      bubble(g, 16, -16, 5, "#ffe8a8");
    }
    if (s.turbine) {
      for (let j = -13; j <= 13; j++) {
        line(g, 1, 4.5 * j, 21, 4.5 * j - 5, "#cfffee", 2);
        line(g, -46, 4 * j, -38, 4 * j + 5, col, 2);
      }
    } else if (s.oxygenBand) {
      for (let j = 0; j < 9; j++) bubble(g, -65 + j * 15, -15 - sin(j) * 2, 4.8, "#fff7bb");
    } else if (s.name === "Frontonia") {
      paint(g, oval(24, 21, 28, 14, -0.45), "#12373d99", "#d3fff0", 2);
      for (const x of [-62, 62]) bubble(g, x, 0, 11, col);
    } else if (s.name === "Askenasia") {
      for (const x of [-15, 0, 15]) paint(g, oval(x, 0, 10, 76), "#965dc030", "#f8d2ffcf", 2);
    } else if (s.cirri || s.name === "Litonotus") {
      nucleus(g, -46, 4, 14, 9, -0.2, "#eca493", rand);
      paint(g, path("M-34,19 Q47,16 102,-39"), null, col, 5);
    }
    if (s.grazer) {
      paint(g, oval(45, 12, 25, 10, -0.34), "#0c4f55b2", col, 2.1);
      for (let k = 0; k < 12; k++) line(g, 27 + k * 3.2, 13 - k, 31 + k * 3.2, 23 - k, "#e4ffe6", 1.3);
      bubble(g, -66, 13, 15, col);
    }
    if (s.scavenger) {
      for (let j = -3; j <= 3; j++) {
        for (let k = -5; k <= 5; k++) {
          const x = j * 27 + (k % 2) * 3, y = k * 11;
          paint(g, oval(x, y, 12.2, 5.5), "#8c54243d", "#ffe5accc", 1.27);
          paint(g, oval(x + 4, y, 3, 2), "#3e301d9a");
        }
      }
    }
    g.restore();
    if (s.scavenger) for (let i = -2; i <= 2; i++) line(g, -79, i * 15, -111, i * 21, col, 2.6);
    if (s.cirri) for (let j = -1; j <= 1; j++) line(g, -79, 17 * j, -137, 31 * j, col, 2.5);
    if (s.name === "Didinium") {
      for (const x of [-47, 41]) {
        paint(g, oval(x, 0, 11, 61), "#ffecbe2e", col, 3);
        for (let i = -29; i <= 29; i++) line(g, x + 9, i * 2, x - 7, i * 2.25, "#ffcfafda", 1.3);
      }
    }
    if (s.name === "Euplotes") {
      for (let i = 0; i < 13; i++) {
        const t = i / 13 * TAU;
        line(g, 80 * cos(t), 55 * sin(t), 110 * cos(t) - 15, 89 * sin(t), col, 3);
      }
    }
  }

  function volvox(g, col, rand) {
    paint(g, oval(0, 0, 100), radial(g, 0, 0, 100, [
      [0, "#3f911a34"], [0.73, "#4aab1a55"], [0.91, "#64d62666"], [0.99, "#c3ff9188"], [1, col]
    ]), "#ddffb880", 1.42);
    for (let k = 0; k < 930; k++) {
      const z = 2 * k / 930 - 1, a = k * 2.39996, r = sqrt(1 - z * z) * 97;
      const x = r * cos(a), y = r * sin(a), q = 1.1 + rand() * 1.27;
      if (z > 0) {
        line(g, x, y, x + 6 * cos(a + 0.4), y + 6 * sin(a + 0.4), "#a6ea7550", 0.73);
        paint(g, oval(x, y, q + 1), "#609820b0", "#94e439a6", 0.59);
      }
      paint(g, oval(x, y, q), z > 0 ? (k % 2 ? "#d5ff8d" : "#94e850") : "#a7e77455");
      if (r > 92) line(g, x, y, x * 1.11, y * 1.11, "#beff8b66", 0.86);
    }
  }

  function bell(g, s, rand) {
    const trumpet = s.name === "Stentor", col = s.color;
    const p = trumpet
      ? path("M-102,0 Q-69,-20 -3,-30 Q56,-41 76,-83 Q93,-75 85,1 Q94,84 67,78 Q34,32 -27,24 Q-103,12 -102,0Z")
      : path("M-92,0 C-84,-40 -36,-65 26,-56 Q51,-54 64,-76 Q91,-35 73,66 Q66,83 41,60 C-18,40 -61,59 -92,0Z");
    membrane(g, p, col, rand, 1750);
    g.save(); g.clip(p);
    for (let i = -20; i <= 20; i++) {
      const y = i * 3.9;
      g.beginPath(); g.moveTo(-97, 0); g.bezierCurveTo(-42, y * 0.51, 44, y * 0.42, 76, y);
      g.strokeStyle = i % 3 ? col + "85" : "#e9ffffaf"; g.lineWidth = 0.88; g.stroke();
    }
    for (let i = 0; i < 17; i++) bubble(g, rand() * 128 - 68, rand() * 88 - 44, 3 + rand() * 7, col);
    if (trumpet) {
      for (let i = 0; i < 9; i++) nucleus(g, -64 + i * 13, sin(i * 0.7) * 7, 6.3, 5, 0, "#81bdff", rand);
    } else {
      paint(g, path("M32,-26 C-15,-55 -63,3 -28,22 C-2,36 24,15 32,25"), null, "#093d4bc9", 15);
      paint(g, path("M32,-26 C-15,-55 -63,3 -28,22 C-2,36 24,15 32,25"), null, "#aafff0cc", 9);
    }
    g.restore();
    paint(g, oval(73, 0, 17, 76), "#1b53697b", "#c9fff6", 3);
    paint(g, oval(74, 0, 11, 69), null, col, 2.6);
    for (let i = -23; i <= 23; i++) {
      const y = i * 3.12;
      line(g, 63, y, 83, y - 3, "#cafffc9c", 1.25);
    }
  }

  function sunAnimal(g, col, rand) {
    for (let i = 0; i < 83; i++) {
      const a = TAU * i / 83 + rand() * 0.03, end = 134 + rand() * 96;
      line(g, 73 * cos(a), 73 * sin(a), end * cos(a), end * sin(a), i % 3 ? "#ffdc86b8" : "#ffefc5e3", 0.65 + rand() * 1.25);
      for (let j = 0; j < 4; j++) {
        const r = 91 + rand() * (end - 91);
        paint(g, oval(r * cos(a), r * sin(a), 0.5 + rand() * 2.3), "#ffe696ce");
      }
    }
    membrane(g, oval(0, 0, 98), col, rand, 1700);
    for (let i = 0; i < 96; i++) {
      const a = 2.39996 * i, r = 91 * sqrt(i / 96);
      bubble(g, r * cos(a), r * sin(a), 5 + rand() * 7, "#ffda74");
    }
    nucleus(g, 0, 0, 41, 40, 0, "#eea235", rand);
    for (let i = 0; i < 55; i++) {
      const r = rand() * 40, a = rand() * TAU;
      paint(g, oval(cos(a) * r, sin(a) * r, 1 + rand() * 3.9), "#ffff97bd");
    }
  }

  function alga(g, s, rand) {
    const col = s.color;
    if (s.name === "Closterium") {
      const p = path("M-103,31 Q-4,-101 103,31 Q1,-17 -103,31Z");
      membrane(g, p, col, rand);
      for (let j = 0; j < 6; j++) {
        g.beginPath(); g.moveTo(-93, 24); g.quadraticCurveTo(0, -24 - j * 12, 93, 24);
        g.strokeStyle = "#c6ed65b3"; g.lineWidth = 2.9; g.stroke();
      }
      bubble(g, 0, -17, 9, col);
    } else if (s.name === "Micrasterias") {
      for (let side = 0; side < 2; side++) {
        g.rotate(PI);
        for (let j = -2; j <= 2; j++) {
          g.save(); g.rotate(j * 0.589);
          const p = path("M0,0 Q37,-16 60,-15 L71,-20 L93,-22 L99,-17 L88,-10 L100,-7 L97,-1 L72,1 L97,6 L100,12 L88,14 L97,20 L89,23 L57,14 Q33,17 0,0Z");
          membrane(g, p, col, rand, 320);
          for (let k = -1; k <= 1; k++) {
            line(g, 7, 0, 95, k * 15, "#ceff90bf", 1.8);
            bubble(g, 38 + 17 * (k + 1), k * 5, 3 + rand() * 4, col);
          }
          g.restore();
        }
      }
      nucleus(g, 0, 0, 13, 16, 0, "#97dd5f", rand);
    } else if (s.name === "Navicula") {
      const p = path("M-105,0 Q0,-74 105,0 Q0,74 -105,0Z");
      membrane(g, p, col, rand, 950);
      g.save(); g.clip(p);
      for (let x = -100; x <= 100; x += 5.3) {
        line(g, x, -36, x * 0.84, 0, "#ffdda3da", 2);
        line(g, x * 0.84, 0, x, 36, "#ffdda3da", 2);
        for (let y = -30; y < 37; y += 6) paint(g, oval(x + 2, y, 1.2), "#753200cc");
      }
      g.restore();
      line(g, -99, 0, 99, 0, "#703713", 6);
      line(g, -99, 0, 99, 0, "#fffab1", 2.5);
      bubble(g, 0, 0, 9, col);
    } else if (s.name === "Ceratium") {
      const p = path("M116,0 L37,12 L14,43 L-16,42 Q-48,35 -85,97 L-64,36 L-35,17 L-99,4 L-48,-12 Q-25,-25 -77,-78 Q-20,-49 -11,-39 L17,-40 L40,-12Z");
      membrane(g, p, col, rand, 1500);
      nucleus(g, 1, -3, 18, 22, -0.6, "#ba6b33", rand);
      paint(g, oval(0, 0, 7, 43), null, "#fff0b7", 2);
    } else {
      const p = s.name === "Euglena" ? path("M-108,0 C-33,-11 -11,-46 65,-24 Q105,-4 79,16 Q38,49 -24,18 Q-47,7 -108,0Z")
        : s.name === "Cryptomonas" ? path("M-100,0 Q-24,-82 58,-60 L90,-31 L52,-15 L97,5 Q70,72 -4,52 Q-84,38 -100,0Z")
        : oval(0, 0, 96, s.name === "Chlorella" ? 96 : 78);
      membrane(g, p, col, rand, 1200);
      g.save(); g.clip(p);
      for (let i = 0; i < 46; i++) {
        paint(g, oval(rand() * 176 - 88, rand() * 135 - 67, 8 + rand() * 12, 3 + rand() * 6, rand() * 0.9 - 0.45),
          s.name === "Cryptomonas" ? "#e5794eb6" : "#8ad92cbe", col, 1.4);
      }
      g.restore();
      bubble(g, 12, 1, 15, col);
      if (s.name === "Chlamydomonas" || s.name === "Euglena") {
        paint(g, oval(65, -11, 9, 6, -0.41), "#ff491d", "#ffb441", 1.5);
      }
    }
  }

  function amoeba(g, s, rand, phase, edge) {
    const p = new Path2D(), points = [];
    const n = edge ? edge.length : 72;
    for (let i = 0; i < n; i++) {
      const a = TAU * i / n;
      const r = edge ? edge[i] * 100 : 83 + 19 * sin(5 * a + phase) + 13 * cos(3 * a - phase) + 7 * sin(8 * a + phase * 2);
      points.push([cos(a) * r, sin(a) * r]);
    }
    p.moveTo((points[0][0] + points[n - 1][0]) / 2, (points[0][1] + points[n - 1][1]) / 2);
    for (let i = 0; i < n; i++) {
      const [x, y] = points[i], [u, v] = points[(i + 1) % n];
      p.quadraticCurveTo(x, y, (x + u) / 2, (y + v) / 2);
    }
    p.closePath();
    const col = s.color;
    membrane(g, p, col, rand, edge ? 420 : 2500);
    g.save(); g.clip(p);
    paint(g, p, null, "#f9eaff48", 18);
    for (let i = 0; i < (edge ? 40 : 85); i++) {
      const a = rand() * TAU, d = 65 * sqrt(rand());
      bubble(g, d * cos(a) + 7 * sin(phase + a), d * sin(a) * 0.81, 1 + rand() ** 3 * 10, col);
    }
    if (s.lobose) {
      for (let j = 0; j < 13; j++) {
        const d = 16 * sqrt(j);
        nucleus(g, d * cos(j * 2.4), d * sin(j * 2.4), 7, 6, j, "#cb95ee", rand);
      }
    } else nucleus(g, -17, -7, 23, 19, 0.35, "#b790eb", rand);
    bubble(g, 28, 26, 16, col);
    bubble(g, 22, -38, 10, "#ffde87");
    g.restore();
    if (s.name === "Arcella") {
      paint(g, oval(0, 0, 87), "#9d5016dc", col, 6);
      for (let i = 0; i < 26; i++) {
        g.rotate(TAU / 26);
        line(g, 30, 0, 87, 0, "#ffdb8d9d", 2);
        bubble(g, 72, 0, 7, col);
      }
      paint(g, oval(0, 0, 35), "#402825e6", col, 4);
    }
  }

  function microbe(g, s, rand) {
    if (s.form === "spiral" || s.form === "magnet" || s.form === "curve") {
      const spiral = s.form !== "curve";
      const p = spiral ? path("M-90,0 Q-68,-72 -45,0 T0,0 T45,0 T90,0") : path("M-73,8 Q-8,-59 73,8");
      paint(g, p, null, "#edffffcc", spiral ? 26 : 74);
      paint(g, p, null, "#07242c", spiral ? 22 : 70);
      paint(g, p, null, s.color + "bd", spiral ? 17 : 62);
      if (s.form === "magnet") for (let i = -5; i <= 5; i++) {
        paint(g, oval(i * 7, -34 * sin(i * 7 * PI / 45), 5.2), "#21192a", "#ffcd8c", 1.4);
      }
      return;
    }
    if (s.form === "ribbon") {
      const p = path("M-90,0 Q-68,-72 -45,0 T0,0 T45,0 T90,0");
      paint(g, p, null, s.color + "bb", 17);
      g.scale(1, -1); paint(g, p, null, "#fed29bb0", 8);
      bubble(g, 83, 0, 23, s.color);
      return;
    }
    if (s.form === "cluster") {
      paint(g, oval(0, 0, 101, 71), s.color + "27", s.color + "80", 2);
      for (let j = 0; j < 13; j++) {
        const a = j * 2.4, r = sqrt(j / 12);
        bubble(g, r * 77 * cos(a), r * 48 * sin(a), 15, s.color, "df");
      }
      return;
    }
    if (s.form === "beads" || s.form === "thread" || s.form === "sheath") {
      const beads = s.form === "beads";
      if (s.form === "sheath") paint(g, oval(0, 0, 109, 22), "#b4fff420", "#edffda9f", 2);
      for (let j = -5; j <= 5; j++) {
        const x = j * 18, y = (s.form === "sheath" ? 3 : 14) * sin(0.57 * j);
        const heterocyst = s.name === "Anabaena" && j === 2;
        paint(g, oval(x, y, heterocyst ? 13 : 10, beads ? 12 : 9),
          heterocyst ? "#fff4bbcc" : s.color + "ad", "#ebfff7b2", 1.5);
        if (s.sulfur || beads) bubble(g, x + 1, y - 1, 4 + 2 * rand(), "#fff7b9");
      }
      return;
    }
    const blue = s.form === "coccus";
    const b = blue ? 79 : s.form === "rod" ? 29 : 45;
    if (s.form === "stalk") {
      line(g, -134, 0, -33, 0, s.color, 7);
      bubble(g, -134, 0, 10, s.color);
      g.translate(37, 0); g.scale(0.68, 0.78);
    }
    const capsule = new Path2D();
    capsule.roundRect(-96, -b, 192, 2 * b, b);
    membrane(g, capsule, s.color, rand, 940);
    if (blue || s.benthic) {
      for (let j = 0; j < 5; j++) paint(g, oval(0, 0, 83 - j * 5, b - 8 - j * 4), null, s.color + "a8", 1.9);
    }
    const dna = new Path2D();
    for (let i = -53; i <= 53; i++) dna.lineTo(i, b * (0.24 * sin(i * 0.32) + 0.21 * sin(i * 0.16)));
    paint(g, dna, null, "#ebffffa0", 2.7);
    for (let i = 0; i < 13; i++) paint(g, oval(rand() * 146 - 73, (rand() - 0.5) * b, rand() * 3.2 + 1.3), "#f5ffcfbe");
  }

  function dinobryon(g, rand) {
    for (const [x, y, angle] of [[-93,0,0],[-38,0,-0.72],[-38,0,0.72],[3,-36,-0.32],[3,36,0.32],[3,-36,-1.24],[3,36,1.24],[9,0,0]]) {
      g.save(); g.translate(x, y); g.rotate(angle);
      const cup = path("M0,0 Q15,-20 36,-15 L57,-20 Q67,0 57,20 L36,15 Q13,21 0,0Z");
      paint(g, cup, "#9cd8cd31", "#e9ffe7be", 1.6);
      paint(g, oval(57, 0, 4, 20), null, "#ffebbdc2", 1.4);
      paint(g, oval(38, 0, 16, 10), "#edab2fde", "#ffec8f", 1.4);
      nucleus(g, 39, 0, 5, 5, 0, "#ab661c", rand);
      paint(g, path("M47,0 Q64,-15 77,0 T104,0"), null, "#fff2aacf", 1.3);
      g.restore();
    }
  }

  function rotifer(g, c, t) {
    const {s} = c, {color} = s;
    const crown = c.crown ?? 1, beat = c.beat ?? 15 * t;
    const width = s.jaws ? 60 : s.paddles ? 41 : 57;
    const shell = s.jaws ? path("M72,-30 C39,-93 -124,-80 -103,0 C-99,76 53,84 74,36 Q101,4 72,-30Z") :
      s.paddles ? oval(-8, 0, 87, width) : path("M67,-45 Q18,-73 -64,-48 L-85,-25 L-78,0 L-85,25 Q-71,66 65,46 L51,24 L56,-21Z");
    const stroke = (c.burst || 0) / 0.31;
    for (const side of [-1, 1]) {
      if (s.paddles) {
        for (let j = 0; j < 6; j++) {
          g.save();
          g.translate(31 - 33 * (j % 2), side * 31);
          g.rotate(side * (2.08 + 0.15 * j + 0.08 * sin(t * 4 + j) - 1.22 * stroke));
          const blade = path("M0,0 Q55,-14 130,0 Q64,13 0,0Z");
          paint(g, blade, "#a6eaff43", "#cff7ffb8", 1.1);
          line(g, 2, 0, 129, 0, "#ebffffa3", 1);
          for (let k = 22; k <= 98; k += 9) line(g, k, -4, k + 7, 4, "#cdf8ff82", 0.85);
          g.restore();
        }
      }
      if (s.spiny) {
        const length = 20 + 88 * (c.spines || 0);
        const spike = new Path2D();
        spike.moveTo(-63, side * 45); spike.lineTo(-81 - length, side * (52 + length * 0.37));
        spike.lineTo(-76, side * 21);
        paint(g, spike, "#f7d89170", "#ffe8b9", 1.6);
        for (let k = 1; k <= 3; k++) {
          const h = side * k * 14;
          line(g, 47, h, 78 + k * 4, h * 1.29, "#ffe1a4", 2.8);
        }
        line(g, -78, 0, -119, side * (6 + 3 * sin(t * 4)), "#f2d896", 4);
      }
    }
    paint(g, shell, radial(g, -14, 7, 119, [[0, "#09263288"], [0.63, color + "38"], [1, color + "b0"]]), color, 1.8);
    paint(g, shell, null, color + "35", 7);
    const stomach = oval(-26, 2, 39, width * 0.55);
    paint(g, stomach, "#617c38a8", "#d7e5a68a", 2);
    for (const [j, bag] of (c.mealBags || []).entries()) {
      const a = j * 2.4 + t * 0.45;
      bubble(g, -26 + 19 * cos(a), 2 + 13 * sin(a), (bag.big ? 16 : 8) * (1 - 0.45 * bag.progress), bag.color);
    }
    for (const side of [-1, 1]) {
      const y = width * 0.73 * side;
      paint(g, oval(-9, y, 28, 7, side * 0.19), "#edc68366", color + "a0", 1.2);
      for (let j = 0; j < 7; j++) bubble(g, -36 + j * 8, y + sin(j) * 3, 2.8, color);
      if (s.spiny) line(g, -65, side * 34, 41, side * 41, "#fff3bd9b", 1.6);
    }
    // Paired trophi close over the pharynx. The crown withdraws separately.
    const jaw = c.held ? 0.85 - 0.62 * c.drain : 0.22 + 0.11 * sin(beat);
    const mouth = 53 + 25 * crown;
    for (const side of [-1, 1]) {
      line(g, 12, 0, mouth, side * 9, "#e6ba836a", 8);
      g.save(); g.translate(18, 0); g.rotate(side * jaw);
      paint(g, path("M-6,1 Q8,-13 30,-4 L38,2 L25,0 Q10,-2 2,6Z"), "#fce4b5d9", "#fff2d8", 1.1);
      g.restore();
      paint(g, oval(mouth, side * 24 * crown, 13, 19 * crown + 1), color + "72", "#fff6dfbc", 1.3);
      for (let j = -11; j <= 11; j++) {
        const f = j / 11, wave = sin(beat + 0.47 * j);
        const y = side * (24 + f * 19) * crown, x = mouth + 12 * sqrt(1 - f * f);
        line(g, x, y, x + (14 + 4 * wave) * crown, y + side * (f * 11 + 6 * wave) * crown, "#f9ffedd7", 1.25);
      }
    }
    paint(g, oval(38, -22, 5), "#ff7551", "#ffdda0", 1.5);
    if (c.broodC) {
      const x = s.jaws ? -48 : -95, y = s.jaws ? 22 : 40;
      paint(g, oval(x, y, 30, 21, -0.52), "#182f32dc", "#ffefc7", 2);
      for (let j = 0; j < 1 + c.eggAge * 9; j++) {
        bubble(g, x + 6 * sqrt(j) * cos(2.4 * j), y + 4 * sqrt(j) * sin(2.4 * j), 6, "#ffd493");
      }
    }
  }

  function waterBear(g, c, t) {
    const rand = random(788), stride = c.stride || 0;
    if (c.direction < 0) g.scale(1, -1);
    if (c.dormant) g.scale(0.71, 1.09);
    if (c.molt > 0) paint(g, oval(0, 0, 111, 59), "#fff1bf19", "#ffebafab", 2.2);
    function legs(far) {
      g.save();
      if (far) g.globalAlpha *= 0.56;
      for (let j = 0; j < 4; j++) {
        const a = stride + j * 2.2 + (far ? PI : 0);
        const x = 51 - j * 38 + (far ? 7 : -3);
        const pad = j === 3 ? -20 : 4;
        const reach = 10 * cos(a) + pad, y = (far ? 45 : 56) - 9 * Math.max(0, sin(a));
        g.save(); g.translate(x, 0);
        const leg = new Path2D();
        leg.moveTo(-13, 14);
        leg.bezierCurveTo(-17, 32, reach - 9, y - 3, reach - 6, y);
        leg.quadraticCurveTo(reach, y + 4, reach + 7, y);
        leg.bezierCurveTo(reach + 9, y - 13, 19, 33, 13, 14);
        paint(g, leg, far ? "#977c57" : "#b49c6ecc", "#ffe7b9bd", 1.6);
        line(g, -5, 23, reach - 3, y - 4, "#ffedbb93", 2.9);
        for (let k = -1; k <= 1; k++) {
          const claw = new Path2D();
          claw.moveTo(reach + k * 4, y);
          claw.quadraticCurveTo(reach + k * 6 + 6, y + 10, reach + k * 4 - 2, y + 11);
          paint(g, claw, null, "#fff2cd", 1.5);
        }
        g.restore();
      }
      g.restore();
    }
    legs(true);
    const cuticle = path("M-91,1 Q-95,-33 -61,-36 Q-40,-46 -23,-40 Q-4,-51 19,-40 Q45,-44 59,-31 Q83,-33 96,-7 L98,8 Q88,28 63,25 Q38,39 18,29 Q-2,38 -20,31 Q-43,40 -60,28 Q-86,29 -91,1Z");
    membrane(g, cuticle, "#f2d197", rand, 1250);
    g.save(); g.clip(cuticle);
    for (let i = 0; i < 66; i++) {
      const x = rand() * 162 - 87, y = rand() * 65 - 36;
      bubble(g, x, y, 1 + rand() * 4, "#ebc981");
    }
    for (let i = 0; i < 4; i++) {
      const x = -57 + i * 38;
      paint(g, oval(x, 0, 21, 43, -0.08), "#ffdfa912", "#ffeeb270", 1.6);
    }
    const pump = (c.bite || 0) > 0 ? 3 * sin(t * 18) : 0;
    line(g, -79, 3, 87, 1, "#6f4926b0", 6);
    paint(g, oval(-13, 0, 53, 14, 0.03), c.gut ? "#80ac46ce" : "#a97848a1", "#f7d88f", 1.4);
    for (let j = 0; j < 17; j++) paint(g, oval(-53 + 5 * j, 6 * sin(j + t * 0.6), 2 + rand() * 3), "#dfdf8e99");
    bubble(g, 56, 3, 11 + pump, "#ffe9ad");
    paint(g, oval(76, -14, 3.6), "#281f13", "#fff4c4", 0.95);
    g.restore();
    legs(false);
    for (const side of [-1, 1]) line(g, 65, 4 + 4 * side, 101 + pump, 2 + 1.4 * side, "#fff7ca", 1.5);
    paint(g, oval(98, 2, 4, 6 + pump), "#775938", "#fff0bc", 1.5);
  }

  function branches(count, draw) {
    for (let j = 0; j < count; j++) {
      const f = 2 * j / (count - 1) - 1;
      draw(49 - 37 * Math.abs(f), 76 * f, 0.68 * f, count > 3 ? 0.31 : 0.42);
    }
  }

  function fixedFeeder(g, s, rand, count) {
    const col = s.color;
    if (s.tube) {
      membrane(g, oval(13, 0, 81, 31), col, rand);
      nucleus(g, 11, 0, 15, 11, 0, "#b886ae", rand);
      paint(g, path("M53 -41 Q-103 -44 -105 0 Q-103 44 53 41Z"), "#b88a6354", "#ecc49d", 2);
      paint(g, oval(53, 0, 12, 40), "#ffd69019", "#ffd696", 1.5);
    } else if (s.suctor) {
      membrane(g, path("M-74,0 Q-41,-89 31,-60 Q85,-45 62,0 Q85,45 31,60 Q-41,89 -74,0Z"), col, rand);
      for (const side of [-1, 1]) for (let k = 0; k < 11; k++) {
        const a = side * (0.14 + 0.106 * k), r = 116 + rand() * 62;
        line(g, 46, side * 38, r * cos(a), r * sin(a), col + "c4", 2.1);
        bubble(g, r * cos(a), r * sin(a), 4, col);
      }
      nucleus(g, 0, 0, 28, 23, -0.6, "#ed894b", rand);
    } else if (s.collar) {
      paint(g, path("M46,-71 Q-88,-69 -95,0 Q-88,69 46,71 Q12,0 46,-71Z"), "#baffff1a", col, 2);
      membrane(g, oval(-14, 0, 61, 45), col, rand);
      nucleus(g, -15, 0, 22, 17, 0, "#61c0db", rand);
      for (let j = -10; j <= 10; j++) line(g, 32, j * 2.6, 102, j * 5.7, "#efffffab", 1.7);
      paint(g, oval(102, 0, 11, 57), null, col, 1.5);
    } else {
      branches(count, (x, y, angle, size) => {
        line(g, -97, 0, x, y, "#ddffffbb", 5);
        g.save(); g.translate(x, y); g.rotate(angle); g.scale(size, size);
        bell(g, s, rand); g.restore();
      });
    }
  }

  function amoeboid(g, s, rand) {
    const col = s.color;
    if (s.shell) {
      const p = path(s.name === "Lesquereusia" ?
        "M88,-31 C31,-37 47,-96 -23,-83 C-115,-74 -121,40 -47,61 Q9,82 40,28 L88,31Z" :
        "M89,-31 C29,-27 10,-85 -56,-61 C-111,-44 -111,44 -56,61 C10,85 29,27 89,31Z");
      membrane(g, p, col, rand);
      g.save(); g.clip(p);
      const sand = s.shell === "grains";
      for (let j = -6; j <= 6; j++) for (let k = -5; k <= 5; k++) {
        const x = j * 16 + (k % 2) * 7, y = k * 13;
        if (sand) {
          paint(g, oval(x, y, 5 + rand() * 9, 4 + rand() * 6, rand() * PI),
            ["#9e7752dd", "#f5d091cc", "#634a38cf", "#bf925eec"][Math.floor(rand() * 4)], "#f8dca694");
        } else paint(g, oval(x, y, 9, 7), "#8bdaff34", "#d3f1ffcf", 1.6);
      }
      g.restore();
      paint(g, oval(86, 0, 9, 31), "#122525da", col, 3);
      return;
    }
    const rays = s.rays ? 38 : 21;
    for (let j = 0; j < rays; j++) {
      const a = j * TAU / rays, reach = s.rays ? 155 + rand() * 62 : 73 + rand() * 64;
      line(g, 42 * cos(a), 42 * sin(a), reach * cos(a), reach * sin(a), col + "cd", s.rays ? 1.4 : 3);
      if (s.rays) paint(g, oval(81 * cos(a), 81 * sin(a), 25, 3, a + PI / 2), "#eefffe67", col);
    }
    membrane(g, oval(0, 0, 70, 66), col, rand);
    nucleus(g, -10, -4, 20, 17, 0, col, rand);
    for (let j = 0; j < 25; j++) {
      const d = sqrt(rand()) * 54;
      bubble(g, d * sin(j * 2.4), d * cos(j * 2.4), 3 + 6 * rand(), col);
    }
  }

  function flagellate(g, s, rand) {
    const col = s.color;
    if (s.nano && s.collar) {
      const n = s.row ? 3 : 1;
      for (let j = 0; j < n; j++) {
        g.save();
        g.translate(0, s.row ? (j - 1) * 58 : 0);
        if (s.row) g.scale(0.63, 0.55);
        membrane(g, oval(-26, 0, 63, 48), col, rand, 280);
        nucleus(g, -33, -2, 24, 17, 0, "#feaf6b", rand);
        for (let k = -9; k <= 9; k++) line(g, 21, k * 3, 109, k * 5, "#dcffffbc", 1.75);
        paint(g, oval(109, 0, 11, 45), null, col, 2);
        g.restore();
      }
      return;
    }
    const shape = {
      Spumella: "M83,-8 Q75,-61 1,-64 Q-99,-64 -79,20 Q-60,93 48,46 L86,15 L60,9Z",
      Petalomonas: "M96,0 Q-25,-75 -91,3 Q-41,77 96,0Z",
      Rhynchomonas: "M88,0 Q-32,-86 -82,5 Q-36,86 88,0Z",
      Heteromita: "M88,4 C12,-112 -112,-40 -66,25 Q-6,104 88,4Z",
      Goniomonas: "M87,-3 Q58,-71 -26,-52 Q-90,-43 -75,40 Q-27,71 58,25 L46,4Z",
      Anisonema: "M94,0 Q55,-46 -19,-38 Q-100,-37 -88,4 Q-64,51 28,34 Q75,24 94,0Z",
      Bodo: "M79,-2 Q85,-61 -12,-52 Q-99,-39 -88,19 Q-41,100 79,-2Z",
      Peranema: "M86,-23 Q100,31 31,34 Q-20,30 -113,2 Q-42,-59 86,-23Z",
      Chilomonas: "M87,-20 L55,-7 L94,14 Q75,54 -10,50 Q-77,34 -94,2 Q-26,-86 87,-20Z",
      Phacus: "M82,0 Q69,-87 -49,-43 L-133,16 L-58,13 Q25,89 82,0Z",
      Peridinium: "M90,0 L64,-53 L0,-83 L-66,-65 L-93,-18 L-78,47 L-12,82 L57,68Z"
    }[s.name];
    const p = shape ? path(shape) : oval(0, 0, 88, s.name === "Trachelomonas" ? 84 : 61);
    membrane(g, p, col, rand);
    g.save(); g.clip(p);
    if (s.name === "Cyanophora") {
      for (const j of [-1, 1]) {
        paint(g, oval(-5, j * 25, 57, 23), "#138184ee", "#7affd9", 2);
        for (let k = -2; k <= 2; k++) line(g, -49, j * 25 + 5 * k, 38, j * 25 + 5 * k, "#80ffdb80", 1.4);
      }
    } else if (s.photo) {
      for (let j = 0; j < 55; j++) {
        const tint = s.tax > 0.5 ? "#86e835ae" : "#eaa336b0";
        paint(g, oval(rand() * 168 - 84, rand() * 135 - 68, 15, 7, rand() * PI), tint, col + "ad");
      }
    }
    if (s.name === "Phacus") {
      for (const x of [-23, 21]) bubble(g, x, -6, 17, "#f7ffaf");
      line(g, -97, 5, 79, -4, "#d3ff9c", 2);
    } else if (s.name === "Trachelomonas") {
      paint(g, p, "#9c570f56", "#aa6907ed", 21);
      for (let i = 0; i < 360; i++) paint(g, oval(178 * rand() - 89, 178 * rand() - 89, 1.4), "#482e0fbd");
    } else if (s.name === "Mallomonas") {
      for (let x = -90; x <= 90; x += 15) for (let y = -60; y <= 60; y += 12) {
        paint(g, oval(x + y % 7, y, 10, 7, 0.27), "#e6b63843", "#fff2c9b8", 1.6);
      }
    } else if (s.name === "Peridinium") {
      for (let j = 0; j < 10; j++) line(g, 0, 0, 97 * cos(j * TAU / 10), 97 * sin(j * TAU / 10), "#ffd39a", 2);
      paint(g, oval(4, 0, 13, 82), "#693b19ab", col, 2.7);
    } else if (!s.photo) {
      for (let k = 0; k < 18; k++) bubble(g, rand() * 146 - 73, rand() * 76 - 38, 2 + 8 * rand(), col);
      if (s.name === "Bodo") nucleus(g, 48, -15, 7, 5, -0.3, "#ad90ec", rand);
    }
    nucleus(g, -18, 2, 17, 12, -0.2, "#dfbd7a", rand);
    g.restore();
    if (s.name === "Mallomonas" || s.scales) for (let i = 0; i < 24; i++) {
      const a = TAU * i / 24;
      line(g, 84 * cos(a), 55 * sin(a), 126 * cos(a) - 15, 93 * sin(a), col, 1.8);
    }
    if (s.name === "Trachelomonas") paint(g, oval(85, 0, 11, 17), "#4c371b", col, 4);
  }

  function greenForm(g, s, rand) {
    const col = s.color;
    function unit(x, y, a, b, tilt = 0) {
      paint(g, oval(x, y, a, b, tilt), "#368b3fba", col, 2.1);
      paint(g, oval(x, y, a * 0.74, b * 0.75, tilt), col + "85", "#dbffb6ba");
      bubble(g, x, y, Math.min(a, b) * 0.36, "#fffeae");
    }
    if (s.net) {
      for (const [x, y] of [[0, 0], [0, 54], [0, -54], [-47, 27], [47, 27], [-47, -27], [47, -27]]) {
        for (let j = 0; j < 6; j++) {
          const a = (j + 0.5) * PI / 3;
          unit(x + 27 * cos(a), y + 27 * sin(a), 16, 4, a + PI / 2);
        }
      }
    } else if (s.needles) {
      for (let j = -3; j <= 3; j++) unit(0, j * 8, 94 - Math.abs(j) * 6, 4, 0.12 * j);
    } else if (s.banded) {
      for (const sign of [-1, 1]) unit(sign * 46, 0, 46, 25);
      for (let j = -14; j <= 14; j++) line(g, j * 6, -21, j * 6, 21, "#eaffc388", 1.6);
    } else if (s.name === "Scenedesmus") {
      for (const j of [-3, -1, 1, 3]) unit(j * 21, 0, 19, 55);
      for (const x of [-1, 1]) for (const y of [-1, 1]) line(g, x * 65, y * 52, x * 99, y * 89, col, 3);
    } else if (s.name === "Gonium") {
      for (let i = 0; i < 16; i++) unit((i % 4 - 1.5) * 41, (Math.floor(i / 4) - 1.5) * 41, 19, 19);
    } else if (s.name === "Cosmarium") {
      for (const j of [-1, 1]) {
        unit(j * 47, 0, 46, 70);
        for (let i = 0; i < 40; i++) paint(g, oval(j * 47 + 45 * cos(i * TAU / 40), 68 * sin(i * TAU / 40), 2.6), col);
      }
      bubble(g, 0, 0, 10, "#efffc7");
    } else if (s.name === "Staurastrum") {
      for (let i = 0; i < 6; i++) {
        g.rotate(PI / 3);
        paint(g, path("M13,-36 L95,-7 L114,-14 L103,0 L114,14 L95,7 L13,36Z"), "#76a630d4", col, 2.7);
        for (let k = 0; k < 8; k++) bubble(g, 36 + 7 * k, 0, 5 - 0.4 * k, col);
      }
      unit(0, 0, 29, 29);
    } else if (s.name === "Pandorina") {
      membrane(g, oval(0, 0, 98, 86), col, rand, 150);
      for (const sign of [-1, 1]) {
        for (let j = -2; j <= 2; j++) unit(j * 31, sign * (51 - 5 * j * j), 15, 21, j * 0.25);
        for (let j = -1; j <= 1; j++) unit(j * 34, 15 * sign, 16, 15);
      }
    } else if (s.name === "Synura") {
      for (let i = 0; i < 14; i++) {
        g.rotate(TAU / 14);
        paint(g, path("M0,0 Q70,-32 89,-11 Q107,1 88,13 Q70,31 0,0Z"), "#df9828d6", col, 2);
        bubble(g, 66, 0, 9, "#ffeb93");
      }
    } else if (s.name === "Pediastrum") {
      for (let j = 0; j < 12; j++) {
        g.rotate(TAU / 12);
        paint(g, path("M44,-10 L78,-21 L106,-22 L87,0 L106,22 L78,21 L44,10Z"), "#4eab48c9", col, 2.1);
        bubble(g, 70, 0, 9, col);
        if (j % 2) unit(28, 0, 15, 13);
      }
    } else {
      membrane(g, oval(0, 0, 97), col, rand, 150);
      for (let j = 0; j < 32; j++) {
        const z = 2 * j / 31 - 1, d = sqrt(1 - z * z) * 85;
        unit(d * cos(2.4 * j), d * sin(2.4 * j), 10, 12, j);
      }
    }
  }

  function diatom(g, s) {
    const col = s.color;
    function valve(x, half, h) {
      const p = new Path2D();
      p.roundRect(x - half, -h, 2 * half, 2 * h, h * 0.65);
      paint(g, p, "#a8712aa6", "#ffefc4", 2.2);
      for (let i = -half + 4; i < half - 2; i += 4) line(g, x + i, 1 - h, x + i, h - 1, col, 1.1);
      line(g, x - half, 0, x + half, 0, "#fff3bd", 1.7);
      bubble(g, x, 0, h * 0.56, col);
    }
    if (s.name === "Aulacoseira") {
      for (let j = -3; j <= 3; j++) {
        valve(28 * j, 14, 21);
        paint(g, oval(28 * j + 12, 0, 3, 21), "#b1742f9c", "#ffefa6", 1.1);
      }
    } else if (s.name === "Fragilaria") {
      for (let j = -5; j <= 5; j++) {
        g.save(); g.translate(j * 16, 6 * sin(j)); g.rotate(1.46);
        valve(0, 52, 7); g.restore();
      }
    } else if (s.name === "Asterionella") {
      for (let i = 0; i < 8; i++) { g.rotate(PI / 4); valve(56, 49, 5.5); }
    } else if (s.name === "Tabellaria") {
      for (let i = 0; i < 5; i++) {
        g.save(); g.translate(38 * (i - 2), 0); g.rotate(i % 2 ? 1.09 : -1.09);
        valve(0, 42, 8); g.restore();
      }
    } else if (s.glide) {
      valve(0, 100, 24);
      for (const j of [-1, 1]) for (const k of [-1, 1]) {
        paint(g, oval(48 * j, 10 * k, 34, 6), "#c97a17b8", col);
      }
    } else {
      paint(g, oval(0, 0, 91), "#ca913273", "#fff4d3", 3);
      for (let j = 0; j < 76; j++) {
        g.rotate(TAU / 76);
        line(g, 51, 0, 89, 0, col, 2);
        if (j % 4 === 0) bubble(g, 60, 0, 5, col);
      }
      bubble(g, 0, 0, 44, col);
    }
  }

  function sprite(s, sharp, count = 0) {
    const key = s.name + sharp + count;
    if (cache.has(key)) return cache.get(key);
    const img = document.createElement("canvas");
    const span = s.rays ? 480 : s.suctor ? 380 : 300;
    const size = Math.ceil(Math.max(s.r, s.bacterium ? 62 : 22) * span / 100 * (sharp ? 3.6 : 1.65));
    img.width = img.height = size;
    const g = img.getContext("2d"), rand = random(623 + (s.count ?? s.name.charCodeAt(0)));
    g.translate(size / 2, size / 2); g.scale(size / span, size / span);
    g.lineCap = g.lineJoin = "round";
    g.fillStyle = radial(g, 0, 0, 149, [[0, s.color + "45"], [0.65, s.color + "12"], [1, s.color + "00"]]);
    g.fillRect(-150, -150, 300, 300);
    if (s.bacterium) microbe(g, s, rand);
    else if (s.rigid || s.branched) fixedFeeder(g, s, rand, count || 3);
    else if (s.filose || s.shell || s.digestiveCyst || s.name === "Raphidiophrys") amoeboid(g, s, rand);
    else if (s.needles || s.banded) greenForm(g, s, rand);
    else if (s.flags) flagellate(g, s, rand);
    else if (s.group.includes("diatom") && s.name !== "Navicula") diatom(g, s);
    else if (s.name === "Cosmarium" || s.name === "Staurastrum" || (s.colony && s.name !== "Volvox")) greenForm(g, s, rand);
    else if (s.lorica) dinobryon(g, rand);
    else if (s.anchor) bell(g, s, rand);
    else if (s.rays) sunAnimal(g, s.color, rand);
    else if (s.colony) volvox(g, s.color, rand);
    else if (s.lobose || s.name === "Amoeba" || s.name === "Arcella") amoeba(g, s, rand, 0);
    else if (s.group.includes("ciliate")) ciliate(g, s, rand);
    else alga(g, s, rand);
    const entry = {img, span};
    cache.set(key, entry);
    return entry;
  }

  function motion(g, s, t, c) {
    const col = s.color;
    const beat = c.beat ?? t * 16;
    function phase(f) {
      if (!c.bands) return beat + f * TAU * 4;
      const pos = f * c.bands.length;
      const j = Math.floor(pos) % c.bands.length;
      const next = (j + 1) % c.bands.length;
      const turn = next === 0 ? c.bands.length * c.lag : 0;
      return c.bands[j] + (pos % 1) * (c.bands[next] + turn - c.bands[j]);
    }
    if (s.bacterium && s.speed && !s.benthic && !c.attached) {
      g.beginPath(); g.moveTo(-90, 0);
      for (let i = 1; i <= 26; i++) g.lineTo(-90 - i * 4, i * 0.72 * sin(beat - i * 0.42));
      g.strokeStyle = col + "ad"; g.lineWidth = 2; g.stroke();
    } else if (s.flags) {
      if (s.snout) line(g, 69, 0, 129, 18 * sin(beat), "#ffda97", 13);
      if (s.row) {
        for (const side of [-1, 1]) line(g, 20, 58 * side, 146, side * 58 + 21 * sin(beat + side), col, 2);
      }
      for (let j = 0; j < s.flags; j++) {
        const back = s.trailing && j === s.flags - 1;
        const base = s.collar ? 38 : 78;
        g.beginPath(); g.moveTo(base, 0);
        for (let i = 1; i <= 40; i++) {
          const f = i / 40, flex = s.leading ? f ** 6 : f;
          const sway = 26 * flex * sin(beat * 0.61 - f * 8 + j * PI);
          if (back) g.lineTo(base - 275 * f, 72 * sin(PI * f * 0.94) + sway);
          else g.lineTo(base + f * (s.collar ? 163 : 127 - j * 35), sway + (s.flags === 2 ? (j ? -44 : 44) * f : 0));
        }
        g.strokeStyle = col + "e2"; g.lineWidth = s.leading ? 3.3 : 2.1; g.stroke();
      }
      if (s.name === "Peridinium") {
        g.beginPath();
        for (let y = -80; y <= 80; y += 3) g.lineTo(4 + 4 * sin(y / 9 + beat * 0.4), y);
        g.strokeStyle = "#fff9da"; g.lineWidth = 2.3; g.stroke();
      }
    } else if (s.shell) {
      const wide = s.shell === "grains";
      for (let j = -2; j <= 2; j++) {
        g.beginPath(); g.moveTo(85, j * 8);
        g.quadraticCurveTo(108, j * 12, 125 + 16 * sin(t * 1.2 + 2 * j), j * 24 + 7 * cos(t + j));
        g.strokeStyle = col + "c4"; g.lineWidth = wide ? 10 : 2; g.stroke();
      }
    } else if (s.suctor) {
      if (c.held) {
        const dx = 100 * (c.held.x - c.x) / c.r, dy = 100 * (c.held.y - c.y) / c.r;
        const x = dx * cos(c.a) + dy * sin(c.a), y = dy * cos(c.a) - dx * sin(c.a);
        line(g, 35, 0, x, y, col, 4.6);
        const f = 1 - (c.drain * 4) % 1;
        bubble(g, 35 + (x - 35) * f, y * f, 6, c.held.s.color);
      }
    } else if (s.anchor && s.colony) {
      branches(c.zooids || 3, (x, y, angle, size) => {
        g.save(); g.translate(x, y); g.rotate(angle); g.scale(size / 0.42, size / 0.42);
        for (let i = -12; i <= 12; i++) line(g, 31, 2.6 * i, 45, 3 * i + 5 * sin(beat + i * 0.37), col, 1);
        g.restore();
      });
    } else if (s.colony && s.speed && s.name !== "Volvox") {
      for (let j = 0; j < 16; j++) {
        const a = j * TAU / 16;
        g.save(); g.rotate(a);
        const base = s.name === "Gonium" ? 76 / Math.max(Math.abs(cos(a)), Math.abs(sin(a))) : 91;
        g.beginPath(); g.moveTo(base, 0);
        g.quadraticCurveTo(base + 19, 8 * sin(beat + j), base + 38, 13 * cos(beat + j));
        g.strokeStyle = col + "d4"; g.lineWidth = 1.4; g.stroke();
        g.restore();
      }
    } else if (s.anchor) {
      g.beginPath();
      for (let k = 0; k <= 74 * (1 - (c.repair || 0)); k++) {
        const z = phase(k / 75), y = k * 2 - 74, sway = sin(z);
        g.moveTo(76, y);
        g.quadraticCurveTo(91, y + sway * 8, 101 + 9 * cos(z), y * 1.15 + sway * 13);
      }
      g.strokeStyle = col + "ce"; g.lineWidth = 1.45; g.stroke();
    } else if (s.name === "Didinium") {
      g.beginPath();
      for (const x of [-47, 41]) {
        for (let i = 0; i < 44; i++) {
          const z = phase(i / 44), y = i * 2.76 - 60;
          g.moveTo(x, y); g.lineTo(x - 12 + 6 * sin(z), y * 1.2 + 5 * cos(z));
        }
      }
      g.strokeStyle = col + "cc"; g.lineWidth = 1.3; g.stroke();
    } else if (s.group.includes("ciliate")) {
      const [a, b] = ciliateAxes[s.name] || [99, 42];
      g.beginPath();
      for (let i = 0; i < 170; i++) {
        const k = i * TAU / 170, z = phase(i / 170), dir = c.reverse ? -1 : 1;
        const x = a * cos(k), y = b * sin(k);
        const reach = (sin(z) > 0 ? 11 : 6) * (s.contractile ? 0.37 : 1);
        g.moveTo(x, y);
        g.quadraticCurveTo(x + 4 * cos(k) - dir * 3, y + 5 * sin(k),
          x + reach * cos(k) - dir * (6 + 5 * cos(z)), y + reach * sin(k) + 3 * sin(z));
      }
      g.strokeStyle = col + "a6"; g.lineWidth = 0.82; g.stroke();
      if (s.cirri) {
        for (let j = 0; j < 8; j++) for (const sign of [-1, 1]) {
          const x = -70 + 20 * j, z = 0.58 * beat + 0.88 * j + sign;
          line(g, x, sign * 30, x - 14 + 16 * sin(z), sign * (57 + 8 * cos(z)), col, 3.6);
        }
      }
      if (s.jumper) {
        for (let i = 0; i < 8; i++) {
          const a = TAU * i / 8 + 0.1 * sin(t * 7), sweep = c.burst ? 34 : 0;
          for (let k = -1; k <= 1; k++) {
            line(g, 65 * cos(a), 65 * sin(a), 138 * cos(a + k * 0.023) - sweep, 138 * sin(a + k * 0.023), "#ffedbdd9", 1.8);
          }
        }
      }
      if (s.trunk) {
        const end = (c.probe ?? 0.4) * 173;
        const p = new Path2D();
        p.moveTo(56, -5); p.bezierCurveTo(95, -14, 177, end - 18, 228, end);
        paint(g, p, null, "#f9cde3ec", 14); paint(g, p, null, "#9c456683", 8);
        bubble(g, 52, 5, 10, col);
        for (let i = 0; i < 20; i++) {
          const u = i / 20;
          line(g, 66 + u * 156, end * u - 4, 63 + u * 156, end * u + 8, col, 1.3);
        }
      }
      if (s.neck) {
        const reach = 100 * (c.reach || 3 * c.r) / c.r;
        const bend = 100 * (c.bend || 0) / c.r;
        const p = new Path2D(); p.moveTo(60, 0); p.bezierCurveTo(114, 38 * cos(t), reach * 0.8, bend * 1.1, reach, bend);
        paint(g, p, null, col + "c9", 16); paint(g, p, null, "#093e5390", 10);
        bubble(g, reach, bend, 22, col);
      }
    } else if (s.name === "Euglena" || s.name === "Chlamydomonas" || s.name === "Cryptomonas" || s.name === "Ceratium") {
      for (let j = 0; j < (s.name === "Euglena" ? 1 : 2); j++) {
        g.beginPath(); g.moveTo(82, 0);
        for (let i = 1; i <= 38; i++) {
          const f = i / 38;
          g.lineTo(84 + i * 3.7, f * (sin(beat * 0.5 - i * 0.19 + j * PI) * 41 + (j ? 40 : -40)));
        }
        g.strokeStyle = col + "d1"; g.lineWidth = 2.2; g.stroke();
      }
    }
  }

  function stalk(g, c, time) {
    const {ax, ay, x, y, r, s} = c;
    const p = new Path2D();
    p.moveTo(ax, ay + 4);
    for (let j = 1; j <= 76; j++) {
      const u = j / 76;
      const x0 = ax + (x - ax) * u + (s.rigid ? 0 : sin(u * PI) * (sin(time + c.phase) * 6 - 13));
      const coil = s.rigid ? 0 : (1 - c.ext) * r * 0.32;
      p.lineTo(x0 + sin(u * TAU * 7) * coil, ay + (y - ay) * u + cos(u * TAU * 7) * coil * 0.43);
    }
    const width = s.name === "Stentor" ? r * 0.24 : r * 0.11;
    paint(g, p, null, s.color + "43", width + 3);
    paint(g, p, null, s.color + "b6", width);
    paint(g, p, null, "#eafffcbe", width * 0.28);
  }

  function mealSite(c, j) {
    const f = c.mealBags[j].progress;
    if (c.s.name === "Paramecium" || c.s.name === "P. bursaria") {
      const phase = f * 5.1 + 0.92;
      const d = c.mealBags[j].transit;
      if (d) return {x: 32 + 48 * d, y: 16 + 19 * d};
      return {x: 53 * cos(phase), y: (20 + (j % 3) * 3) * sin(phase)};
    }
    return {x: c.s.anchor ? 55 - 92 * f : 63 - 121 * f,
      y: (j % 2 ? -1 : 1) * (8 + 10 * sin(f * PI))};
  }

  function waterSite(c, j) {
    if (c.vacuoles.length === 2) return {x: j ? 56 : -58, y: -1};
    return c.s.anchor ? {x: 26, y: 26} : {x: -52, y: 4};
  }

  function mitochondrion(m) {
    return {x: 43 * cos(m.phase), y: 21 * sin(m.phase)};
  }

  function organelles(g, c, detailed) {
    if (c.s.name === "P. bursaria") {
      const rand = random(34);
      for (let i = 0; i < 108 * (c.symbionts ?? 0.84); i++) {
        const a = i * 2.39996, d = sqrt(0.14 + 0.8 * rand());
        paint(g, oval(d * 88 * cos(a), d * 35 * sin(a), 3 + 1.7 * rand()), "#78cb32ca", "#e0ff8db5", 0.8);
      }
    }
    if (c.vacuoles && !c.s.colony) {
      for (const [j, fill] of c.vacuoles.entries()) {
        const {x, y} = waterSite(c, j);
        const r = 1.6 + 10.5 * sqrt(fill);
        if (c.vacuoles.length === 2) for (let k = 0; k < 9; k++) {
          line(g, x, y, x + 16 * cos(k * 0.698), 16 * sin(k * 0.698) + y, "#bcfaffdc", 1.15);
        }
        bubble(g, x, y, r, "#74f5ff");
        if (fill < 0.1 && c.pulses) paint(g, oval(x, y, 8 + fill * 85), null, "#adffffbb", 1.1);
      }
    }
    if (detailed && c.powerhouses) {
      for (const m of c.powerhouses) {
        const {x, y} = mitochondrion(m);
        g.save();
        g.translate(x, y); g.rotate(m.phase + PI / 2);
        paint(g, oval(0, 0, 11, 4.7), "#3e261c", "#ffbb76", 1.1);
        g.globalAlpha *= 0.1 + 0.9 * m.potential;
        paint(g, oval(0, 0, 10, 4), "#e37323");
        paint(g, path("M-8,0 L-6,-2 L-4,2 L-2,-3 L0,3 L2,-3 L4,2 L6,-2 L8,0"), null, "#fff5a8", 1.3);
        g.restore();
      }
    }
    if (c.mealBags) for (let j = 0; j < c.mealBags.length; j++) {
      const b = c.mealBags[j], f = b.progress;
      const {x, y} = mealSite(c, j);
      const r = (b.big ? 17 : 10) * (1 - 0.44 * f);
      if (detailed && c.mito && !b.fused) {
        const a = c.streaming + j * 2.4, gap = 1 - b.dock;
        const px = x * b.dock - gap * 37, py = y * b.dock + gap * 18 * sin(a);
        line(g, x, y, px, py, "#ff95ca85", 0.8);
        bubble(g, px, py, 4.2, "#ff7dba");
      }
      bubble(g, x, y, r, b.fused ? "#ffa6cc" : "#fff3e9");
      if (detailed) paint(g, oval(x, y, r + 1), null, b.fused ? "#ff96ca" : "#ffe1f2", 1.55);
      const bits = 1 + Math.floor(5 * (1 - f));
      for (let k = 0; k < bits; k++) {
        const a = TAU * k / bits + f * 5;
        paint(g, oval(x + 0.36 * r * cos(a), y + 0.36 * r * sin(a), r * 0.29), b.color);
      }
    }
    if (c.division && !c.s.colony) {
      const gap = Math.min(32, c.division * 67);
      const rand = random(125);
      for (const sign of [-1, 1]) nucleus(g, sign * gap, 0, 12, 9, sign * 0.3, c.s.color, rand);
    }
  }

  function body(g, c, sharp, t) {
    if (c.edge) {
      amoeba(g, c.s, random(912), t * 0.8, c.edge);
      if (sharp) for (let j = 0; j < c.edge.length; j += 2) {
        const a = j * TAU / c.edge.length, length = 93 * c.edge[j];
        const f = (0.71 * j + c.beat * 0.022) % 1;
        const d = 14 + (length - 14) * (c.edge[j] >= 0.91 ? f : 1 - f);
        paint(g, oval(d * cos(a), d * sin(a), 3, 1.8, a), "#fff7bb9d");
      }
      return;
    }
    const {img, span} = sprite(c.s, sharp, c.zooids);
    const euglenoid = c.s.name === "Euglena";
    if (sharp && (euglenoid || c.s.name === "Paramecium" || c.s.name === "Tetrahymena" || c.s.name === "Stentor")) {
      // Bend the membrane and internal texture together, in local body coordinates.
      const amp = (euglenoid ? 12 : c.s.anchor ? 9 : 4) * (c.motor ?? 1);
      const strips = 56, width = img.width / strips;
      for (let i = 0; i < strips; i++) {
        const x = (i / strips - 0.5) * span, wave = x * 0.036 - t * (euglenoid ? 4 : 6);
        const height = span * (1 + (euglenoid ? 0.17 : 0.04) * cos(wave));
        const bend = amp * sin(wave) * (c.s.anchor ? Math.max(0, (x + 100) / 200) : 1);
        g.drawImage(img, i * width, 0, width, img.height, x, bend - height / 2, span / strips + 0.15, height);
      }
      return;
    }
    g.drawImage(img, -span / 2, -span / 2, span, span);
  }

  function nursery(g, fraction) {
    const d = fraction || 0;
    for (const side of [-1, 1]) {
      const x = side * (32 + 14 * d), y = -side * 21, r = 10 + 26 * d;
      paint(g, oval(x, y, r), radial(g, x, y, r, [[0, "#d1ff8196"], [0.7, "#3c9829bf"], [1, "#bcff7acc"]]), "#e4ffcd99", 1.3);
      const count = d < 0.25 ? 1 : d < 0.5 ? 2 ** (2 + Math.floor((d - 0.25) * 12)) : 32;
      const aperture = d >= 0.5 && d < 0.75 ? 1.1 * sin((d - 0.5) * 4 * PI) : 0;
      for (let j = 0; j < count; j++) {
        const a = aperture + (TAU - 2 * aperture) * j / count;
        const radius = count === 1 ? 0 : r * (0.81 + 0.08 * cos(j * 3));
        paint(g, oval(x + radius * cos(a), y + radius * sin(a), count === 1 ? 5 : 2.3), "#dafc80");
      }
    }
  }

  function draw(g, c, time, zoom = 1) {
    const {s, r, x, y, a} = c, t = time + c.phase;
    const screenR = r * zoom;
    if (s.anchor && !c.dispersal && c.ax !== undefined) stalk(g, c, time);
    if (c.cyst) { bubble(g, x, y, r * 0.67, s.color); return; }
    g.save(); g.translate(x, y); g.rotate(a);
    if (s.animal) {
      if (c.eggs) for (const egg of c.eggs) {
        const dx = egg.x - x, dy = egg.y - y;
        const px = dx * cos(a) + dy * sin(a), py = dy * cos(a) - dx * sin(a);
        bubble(g, px, py, 19, "#f6ca83");
        for (let j = 0; j < 5; j++) bubble(g, px + 9 * cos(j * 2.4), py + 9 * sin(j * 2.4), 5, "#fff8ce");
      }
      g.scale(r / 100, r / 100);
      if (s.rotifer) rotifer(g, c, t);
      else waterBear(g, c, t);
      g.restore();
      return;
    }
    if (c.digesting) {
      g.scale(r / 100, r / 100);
      bubble(g, 0, 0, 82, s.color);
      paint(g, oval(0, 0, 72), "#a6382196", s.color, 4);
      organelles(g, c);
      g.restore();
      return;
    }
    if (s.roll) g.scale(1, 0.78 + 0.22 * cos((c.beat ?? t * 16) * 0.16));
    if (s.contractile) g.scale(c.ext, 1 / sqrt(c.ext));
    if (c.heldBy?.s.specialist) {
      const f = Math.max(0.13, 1 - c.heldBy.drain * 0.86);
      g.scale(f, sqrt(f));
    }
    if (s.specialist && c.held) g.scale(1, 1 + 0.4 * c.drain);
    if (c.gut > 1 && s.hunter) g.scale(1, 1.16);
    if (s.anchor) g.scale(0.68 + 0.32 * c.ext, c.dispersal ? 0.62 : 0.92 + 0.08 * c.ext);
    if (s.name === "Euglena") g.scale(1 + sin(t * 4) * 0.08, 1 - sin(t * 4) * 0.13);
    g.scale(r / 100, r / 100);
    if (s.parasite && c.carrier) {
      paint(g, oval(0, 0, 85, 67), "#8e4639b8", "#ffd7aa", 4);
      for (let j = 0; j < 1 + Math.floor(c.load * 15); j++) {
        const a = j * 2.4, d = 16 * sqrt(j);
        paint(g, oval(d * cos(a), 0.7 * d * sin(a), 13, 9, a), "#ffdab6", "#ff926e", 2);
      }
      g.restore();
      return;
    }
    const split = c.division > 0.36 && !s.colony ? (c.division - 0.36) / 0.64 : 0;
    const sharp = screenR > s.r * 1.55;
    if (split > 0) {
      for (const side of [-1, 1]) {
        g.save();
        if (s.anchor) g.translate(0, side * 56 * split);
        else g.translate(side * 68 * split, 0);
        g.scale(1 - 0.29 * split, 1 - 0.29 * split);
        g.globalAlpha *= 0.62 + 0.38 * split;
        if (s.name === "Arcella" && side > 0 && c.test < 1) {
          g.save(); g.globalAlpha *= 0.26 + 0.74 * c.test;
          body(g, c, sharp, t); g.restore();
          g.beginPath(); g.arc(0, 0, 83, 0, c.test * TAU);
          g.strokeStyle = "#ffde82"; g.lineWidth = 5; g.stroke();
        } else body(g, c, sharp, t);
        if (screenR > 11) motion(g, s, t, c);
        g.restore();
      }
    } else {
      body(g, c, sharp, t);
      if (screenR > 11) motion(g, s, t, c);
      if (s.brooding) nursery(g, c.division);
      else if (s.colony && c.division) {
        g.save();
        const d = 0.15 + 0.28 * c.division;
        g.translate(0, (c.side || 1) * (42 + 81 * c.division ** 4));
        g.scale(d, d); body(g, c, false, t); g.restore();
      }
    }
    if (screenR > 9) organelles(g, c, screenR > 65);
    if (c.grains) for (let j = 0; j < c.grains; j++) {
      const a = j * TAU / 12;
      paint(g, oval(87 + 28 * cos(a), 39 * sin(a), 8, 6, a), j % 2 ? "#dc974d" : "#986944", "#ffeeaf", 1.2);
    }
    if (c.mate) {
      const side = c.id < c.mate.id ? -1 : 1;
      const offset = 10 + 39 * sin(PI * c.exchange);
      paint(g, oval(-14, side * offset, 8), "#ffcda1", "#fff7da", 2);
      paint(g, oval(14, -side * (offset - 44), 6), "#c9ffec", "#faffd2", 1.5);
    }
    if (s.inducible && c.armor > 0.02) {
      for (const x of [-1, 1]) for (const y of [-1, 1]) {
        for (const j of [-1, 1]) {
          const length = 67 * c.armor;
          line(g, x * 81, y * 69, x * (96 + length * (0.55 + 0.25 * j)),
            y * (86 + length * (0.76 - 0.23 * j)), "#dbff9cef", 2.5 + c.armor);
        }
      }
    }
    if (c.age - c.firedAt < 0.85) {
      const f = (c.age - c.firedAt) / 0.85;
      g.save(); g.globalAlpha *= 1 - f;
      for (let j = 0; j < 54; j++) {
        const a = TAU * j / 54, reach = (0.55 + 0.38 * sin(j * 8)) * (20 + 125 * sqrt(f));
        line(g, 94 * cos(a), 39 * sin(a), (94 + reach) * cos(a), (39 + reach) * sin(a), "#d6ffff", 1.6);
      }
      g.restore();
    }
    if (c.flash > 0) {
      g.globalAlpha *= c.flash;
      paint(g, oval(16, 0, 26), "#ffffce8c", "#fff5cd", 1.8);
    }
    g.restore();
  }
  // Body dimensions stay in pond units at every zoom, including inside a host.
  function plasticBody(g, p, z) {
    const {color} = Pollution.shapes[p.shape];
    const half = p.length / 2, r = p.width / 2;
    const detail = p.width * z >= 4;
    if (p.shape === "fiber") {
      const strand = new Path2D();
      strand.moveTo(-half + r, 0);
      strand.bezierCurveTo(-half * 0.38, half * 0.42, half * 0.31, -half * 0.44, half - r, 0);
      g.lineCap = "round";
      paint(g, strand, null, color + "ce", p.width);
      if (detail) paint(g, strand, null, "#e3fbffb0", 0.45 * r);
      return;
    }
    if (p.shape === "bead") {
      const fill = detail ? radial(g, -0.3 * r, -0.36 * r, r * 1.4, [
        [0, "#fff0f8"], [0.24, color + "bf"], [0.79, "#b53179c9"], [1, color]
      ]) : color + "d9";
      paint(g, oval(0, 0, r), fill);
    } else {
      g.scale(half, r);
      const form = path(p.id % 2 ? "M-1,-0.2 L-0.42,-1 L0.73,-0.68 L1,0.26 L0.25,0.47 L0.09,1 L-0.89,0.57Z" :
        "M-1,0.43 L-0.63,-0.86 L0.07,-0.6 L0.52,-1 L1,0.53 L0.3,1Z");
      paint(g, form, color + "d9");
      if (detail) {
        g.clip(form);
        paint(g, path("M-1,-1 H1 L0.24,0.11 L-0.58,0.31Z"), "#fff2bf99");
        paint(g, path("M-1,0 L0.6,0.64 L1,1 H-1Z"), "#954b36aa");
      }
    }
  }

  function plastic(g, p, z, highlight = false) {
    const {color} = Pollution.shapes[p.shape], host = p.host;
    g.save();
    if (host) {
      g.translate(host.x, host.y);
      g.rotate(host.a);
      g.translate(host.r * (-0.17 + 0.18 * cos(2.4 * p.id)), host.r * 0.24 * sin(2.4 * p.id));
    } else g.translate(p.x, p.y);
    if (highlight) {
      const marker = Math.max(4.5 / z, p.length / 2 + 2 / z);
      paint(g, oval(0, 0, marker), color + "21", p.coat > 0.5 ? "#bef790" : color, 1 / z);
      if (p.bound > p.capacity * 0.16) paint(g, oval(marker, 0, 1.6 / z), "#ff4c45", "#fff9c9", 0.5 / z);
    }
    g.rotate(p.a);
    plasticBody(g, p, z);
    g.restore();
  }

  function cohort(g, p, t, z, skip = -1) {
    const sample = {}, simple = p.r * z <= 6.5;
    if (simple) g.beginPath();
    for (let k = 0; k < p.points.length / Microcosm.stride; k++) {
      if (k === skip || !(p.live & (1 << k))) continue;
      const q = Microcosm.position(p, k, Pond.ground, sample);
      if (simple) {
        const dx = 0.6 * q.r * cos(q.a), dy = 0.6 * q.r * sin(q.a);
        g.moveTo(q.x - dx, q.y - dy); g.lineTo(q.x + dx, q.y + dy);
      } else draw(g, q, t, z);
    }
    if (simple) {
      g.strokeStyle = p.s.color + (p.r > 3 ? "7a" : "cc");
      g.lineWidth = 0.8 * p.r;
      g.stroke();
    }
  }

  function mat(g, world, left, right, z) {
    const w = world.water;
    for (let j = Math.max(1, Math.floor(left / w.dx) - 1); j <= Math.min(w.nx - 2, Math.ceil(right / w.dx)); j++) {
      const col = world.micro.columns[j], i = col.sediment;
      const gel = w.eps[i], film = w.biofilm[i], rand = random(7811 * j);
      const height = Math.min(48, 4 + 64 * film + 107 * gel) * (1 - col.scar * 0.65);
      const color = w.o[i] < 0.07 ? "#b77592" : col.green > 0.25 ? "#acda64" : "#58be86";
      const x = col.x, y = Pond.ground(x);
      if (gel + film > 0.004) {
        const profile = new Path2D();
        profile.moveTo(x - 16, Pond.ground(x - 16) + 2);
        for (let k = -16; k <= 16; k += 2) {
          const envelope = Math.max(0, 1 - k * k / 257);
          const top = Pond.ground(x + k) - (0.6 + 0.46 * rand()) * height * envelope;
          profile.lineTo(x + k, top);
        }
        profile.lineTo(x + 16, Pond.ground(x + 16) + 2);
        for (let k = 16; k >= -16; k -= 4) profile.lineTo(x + k, Pond.ground(x + k) + 4);
        profile.closePath();
        const gelColor = g.createLinearGradient(0, y - height, 0, y + 5);
        gelColor.addColorStop(0, "#caf59747"); gelColor.addColorStop(0.6, color + "71");
        gelColor.addColorStop(1, "#2c342c9e");
        paint(g, profile, gelColor, color + "42", 0.57);
      }
      if (z < 0.68) continue;
      const n = Math.min(45, Math.round(film * 145));
      g.beginPath();
      for (let k = 0; k < n; k++) {
        const px = x + 22 * (rand() - 0.5), py = Pond.ground(px) - height * rand();
        g.moveTo(px, py); g.lineTo(px + 2 * rand() - 1, py - 1.8);
      }
      g.lineWidth = 1.12; g.strokeStyle = color + "d0"; g.stroke();
      if (z > 1.4) {
        const gravel = random(1799 * j);
        for (let k = 0; k < col.grains; k++) {
          const px = x + 21 * (gravel() - 0.5);
          paint(g, oval(px, Pond.ground(px) - gravel() * 4, 1.7, 1.1, gravel() * PI), "#edc780a4", "#fae0be9e", 0.24);
        }
      }
    }
  }

  function surface(g, w, point) {
    const i = point.i, stock = w.biofilm[i];
    if (stock < 0.001 || !w.open[i]) return;
    const rand = random(i), size = Math.min(14, 4 + 125 * (stock + w.eps[i]));
    paint(g, oval(point.x, point.y, size, size * 0.66), "#83d7a12a", "#cedc7957", 0.55);
    for (let j = 0; j < Math.min(18, stock * 210); j++) {
      const a = rand() * TAU, r = size * sqrt(rand());
      paint(g, oval(point.x + cos(a) * r, point.y + sin(a) * r * 0.66, 1.3, 0.51, a), "#f3e685bd");
    }
  }

  return {draw, radial, line, oval, paint, plastic, plasticBody, mealSite, waterSite, mitochondrion, cohort, mat, surface};
})();
