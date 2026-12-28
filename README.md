# ProtistAquarium

[**Open the living pond →**](https://inquilinekea.github.io/ProtistAquarium/) · [Guided observations, model and primary sources](https://inquilinekea.github.io/ProtistAquarium/about.html)

![Actual browser-rendered seeded opening scene](preview.webp)

A freshwater pond you can look into at several magnifications, in one folder of
plain JavaScript. Open `index.html` in a current browser. There is no installer,
no server and no network requirement.

**Written with AI assistance.** The code here was produced by an AI coding
assistant on 2026-12-25: 7,541 lines arrived in the first commit at 15:53 local
time and the remaining 5,370 over eight commits in the next three hours. The
commit history is all under one human name and does not distinguish any
hand-written part, so take the whole of it as assisted work unless you know
otherwise. The human contribution was the specification and the direction.

## What is in it

- **Aquarium** — the pond itself, with named taxa swimming, feeding, dividing
  and eating one another. Zoom, pause, change simulation speed, label species,
  and stir the water to see a *Vorticella* stalk coil.
- **Field guide** and **Pond atlas** — a card per organism, and a transect of the
  pond divided into reaches with their own communities.
- **Micro lab**, **Observatory** — a 3D chamber, nutrient tracing, lineage trees,
  replay and field trials.
- **Feeding map**, **Encounters**, **Activity log** — who eats whom, what has met
  what, and a running record.
- **Pollution lab** — microplastic pieces at physical scale, inspectable one by one.
- **Environment** — depth, optics, flow and limnology, with the flow field and
  particle rendering on WebGPU where the browser has it and a CPU worker where it
  does not.

## What the numbers are, and are not

This is a teaching and exploration model, not a validated ecological simulation.

Every organism in `pond.js` is declared with a radius, a self-propulsion speed, a
starting abundance and a diet. **Those four are illustrative, not measurements**
— the comment at `pond.js:49` says so, and this README repeats it because a code
comment is not where a reader looks. No parameter in this repository is validated against a measured pond. The guided observations and About page link primary studies supporting selected qualitative biological concepts, not the parameter choices.

The descriptive text on the species cards is a separate matter. Some of it
restates real published biology: that repeated mild disturbance raises *Stentor*'s
threshold for contraction, that *Paramecium* discharges trichocysts against
generalist predators while *Didinium* overcomes that defence, that *Volvox*'s
internal spheres are daughter colonies rather than food. The About page now links a small set of primary studies; other field notes remain unvalidated descriptions of biological inspiration. Treat numerical behavior as the model output, not a measurement.

Nothing here has been checked against a measured pond.

## Layout

One file per subsystem, each a plain script loaded by `index.html`: `pond.js`
holds the world and the taxon table, `physiology.js` feeding and swimming,
`encounters.js` predation, `engine.js` the step loop, and the remaining files one
view or lab each, named for what they draw.

## Guided observations and presentation

Six guided routes expose the existing live observations without resetting the aquarium: Vorticella contraction, Stentor habituation, Paramecium physiology, a Didinium hunt, Volvox colony development, and habitat transects. The hunt panel only introduces new organisms when the user chooses **Introduce & watch**. The optional display-quality selector changes framebuffer resolution and not the physical simulation; balanced mode caps retina rendering on phones. Keyboard users can navigate the field guide and open panels, and reduced-motion preferences pause the first scene. Return to the opening camera from Guided observations on narrow screens. The latest presentation polish was also produced with AI coding assistance under human direction.
