"use strict";

// Genus-level representatives, not a claim that every species in a genus
// shares this diet. Each count refers to agents, including whole colonies.
function freshwater(taxon, types) {
  const bacteria = ["Bacteria"];
  const algae = ["Chlorella", "Chlamydomonas", "Cryptomonas", "Cyanophora"];
  const tiny = ["Bodo", "Chilomonas", "Tetrahymena", "Halteria"];

  taxon("Frontonia", "Peniculid ciliate", "Large grazer", "#a6ede4", 81, 15, 3,
    ["Navicula", "Pinnularia", "Cyclotella", "Closterium", "Cosmarium", "Scenedesmus", ...algae],
    "This broad ciliate can stretch its mouth around surprisingly long diatoms. Offer it a Navicula and look for the golden contents in a food vacuole.", {algalGrazer: true});
  taxon("Loxodes", "Karyorelictid ciliate", "Low-oxygen grazer", "#d2b391", 73, 12, 3,
    ["Cyclotella", "Navicula", "Cryptomonas", "Chilomonas", "Bacteria"],
    "Dense inclusions in the cell act as gravity sensors. This model swims down in oxygen-rich water and back up when oxygen runs low, often tracing the boundary above the mud.",
    {oxygenBand: 0.2, oxygenHalf: 0.035});
  taxon("Askenasia", "Jumping ciliate", "Plankton hunter", "#daaffe", 24, 11, 4,
    ["Bodo", "Chilomonas", ...algae],
    "Three bands of cilia encircle this nearly spherical hunter. The middle band powers sudden escape jumps. Try stirring next to it.", {jumper: true, hunter: true});
  taxon("Litonotus", "Pleurostomatid ciliate", "Ciliate hunter", "#ffc5ac", 53, 16, 3,
    ["Colpoda", "Tetrahymena", "Halteria", "Euplotes", "Bodo"],
    "A flat hunter with a curved, tapering front. It glides across sediment and captures smaller ciliates along its mouth edge, rather than filtering the bacterial film.",
    {hunter: true, bottom: true});
  taxon("Stylonychia", "Hypotrich ciliate", "Walking grazer", "#ffe3a5", 57, 12, 4,
    [...bacteria, "Bodo", "Chilomonas", "Navicula", ...algae],
    "Thick bundles of cilia work like feet. Look for three stiff bristles trailing behind as it alternates short steps with pauses on the bottom.", {bottom: true, cirri: true});
  taxon("Tokophrya", "Suctorian ciliate", "Tentacle predator", "#ffc198", 36, 0, 2,
    ["Tetrahymena", "Colpoda", "Halteria", "Chilomonas"],
    "The adult lacks a beating ciliary wreath. Knobbed tentacles hold a passing cell while its contents are drawn in. Unlike Vorticella, its stalk stays straight when stirred.",
    {anchor: true, rigid: true, hunter: true, siphon: 2.4, suctor: true});
  taxon("Epistylis", "Colonial peritrich ciliate", "Filter feeder", "#9fedff", 57, 0, 3,
    [...bacteria, "Fine detritus"],
    "A branching colony of bell-shaped zooids shares one rigid stalk. Disturb it to see the bells shorten without coiling the stalk. Each colony is counted once.",
    {anchor: true, rigid: true, colony: true, pump: 84});

  taxon("Difflugia", "Testate amoeba", "Sediment grazer", "#e4a567", 52, 4, 4,
    ["Navicula", "Cyclotella", ...bacteria, "Chlorella", "Bodo"],
    "Sand grains and fragments of other organisms form a flask-shaped shell. Broad pseudopods reach through the single opening to collect diatoms and bacteria.",
    {bottom: true, shell: "grains", cysts: true});
  taxon("Euglypha", "Filose testate amoeba", "Sediment grazer", "#aed7ef", 31, 5, 3,
    [...bacteria, "Chlorella", "Bodo"],
    "Its transparent test is paved with overlapping silica scales. Fine, threadlike pseudopods probe the film outside the toothed opening.", {bottom: true, shell: "scales"});
  taxon("Raphidiophrys", "Centrohelid", "Ambush predator", "#a7ebda", 27, 0.5, 2,
    ["Bodo", "Chilomonas", "Chlamydomonas", "Cyanophora"],
    "Needle-like axopodia radiate through a coat of spindle-shaped scales. Small passing flagellates can be intercepted well beyond the cell body.", {rays: true});
  taxon("Chaos", "Multinucleate amoeba", "Engulfer", "#e4bcfc", 113, 5, 1,
    ["Paramecium", "Frontonia", "Blepharisma", "Euglena", ...tiny, "Navicula"],
    "Many nuclei share one large, flowing mass of cytoplasm. Its broad lobes slowly enclose prey, including other large protists.", {bottom: true, hunter: true, lobose: true});
  taxon("Vampyrella", "Vampyrellid amoeba", "Algal specialist", "#ff825d", 34, 5, 2,
    ["Closterium", "Cosmarium", "Staurastrum", "Chlorella"],
    "A red amoeboid grazer that attacks algal walls. It pauses against an alga to extract its contents, then rounds up in a digestive cyst. The empty wall is represented as detritus.",
    {bottom: true, algalGrazer: true, siphon: 3.1, digestiveCyst: true});

  taxon("Bodo", "Kinetoplastid flagellate", "Bacterial grazer", "#b0e9d8", 9, 29, 10, bacteria,
    "A small cell with one forward and one trailing flagellum. It changes course around bacterial patches and passes their carbon on to larger hunters.", {flags: 2, trailing: true, seeker: true});
  taxon("Salpingoeca", "Choanoflagellate", "Collar filter feeder", "#b1e3fc", 15, 0, 4, bacteria,
    "A single beating flagellum draws water past a collar of microvilli. This attached form filters bacteria from a transparent cup without a contractile stalk.",
    {anchor: true, rigid: true, collar: true, pump: 24, flags: 1});
  taxon("Chilomonas", "Colorless cryptophyte", "Osmotroph", "#ede2ba", 16, 21, 6, [],
    "This pale relative of Cryptomonas lacks photosynthetic pigments. It takes up dissolved organic matter even in daylight. Look near decaying particles.",
    {flags: 2, uptake: true, osmotroph: true});
  taxon("Peranema", "Colorless euglenid", "Flagellate hunter", "#e9d9a4", 32, 16, 3,
    ["Bodo", "Chilomonas", "Chlamydomonas", "Cyanophora", "Cryptomonas"],
    "The long leading flagellum is stiff except for its beating tip. This nonphotosynthetic euglenid pursues and ingests smaller flagellates.", {hunter: true, flags: 1, leading: true});
  taxon("Phacus", "Flattened euglenid", "Producer", "#aee360", 32, 14, 4, [],
    "A rigid leaf-shaped cell with a pointed tail and conspicuous storage discs. It rolls as it swims toward brighter water.", {photo: 0.92, tax: 0.66, flags: 1, roll: true});
  taxon("Trachelomonas", "Loricate euglenid", "Producer", "#dcb058", 19, 12, 3, [],
    "A green swimmer inside a rust-colored mineralized envelope. One flagellum emerges through an apical pore and pulls the whole shell along.", {photo: 0.9, tax: 0.53, flags: 1, sink: 0.6});
  taxon("Cyanophora", "Glaucophyte", "Producer", "#55dfcd", 12, 13, 4, [],
    "Twin blue-green photosynthetic compartments called cyanelles retain a thin bacterial-type wall. They are plastids inside a eukaryotic cell, not free cyanobacteria.",
    {photo: 0.86, tax: 0.34, flags: 2});
  taxon("Synura", "Colonial golden alga", "Producer", "#f9be53", 40, 12, 4, [],
    "Golden pear-shaped cells meet at their narrow ends. Outward-facing flagella propel this rolling rosette through the lighted water.", {photo: 0.92, tax: 0.5, colony: true});
  taxon("Mallomonas", "Scaled golden alga", "Producer", "#fada7a", 24, 14, 3, [],
    "A solitary golden cell armored with patterned silica scales. Long bristles project beyond the scales as a flagellum pulls the cell along.", {photo: 0.89, tax: 0.42, flags: 1, sink: 0.7});
  taxon("Peridinium", "Thecate dinoflagellate", "Producer", "#f0a666", 33, 12, 3, [],
    "A transverse flagellum circles the plated body in a groove. A second one trails behind. Their combined action produces a turning swim.", {photo: 0.86, tax: 0.44, flags: 1, trailing: true, roll: true});

  taxon("Scenedesmus", "Coenobial green alga", "Producer", "#9bd752", 24, 0, 6, [],
    "A drifting raft of four cells. Nearby grazing cues induce a larger defensive outline, making the raft harder to swallow. Building that defense consumes ATP. Try the Grazer cues layer.", {photo: 1, colony: true, sink: 1.1, inducible: true});
  taxon("Pediastrum", "Coenobial green alga", "Producer", "#a3ee79", 45, 0, 4, [],
    "Flat stars of interlocking green cells drift near the surface. The outer cells carry two horns and the inner cells enclose small windows.", {photo: 1, colony: true, sink: 0.65});
  taxon("Gonium", "Colonial green alga", "Producer", "#aafa87", 28, 13, 4, [],
    "A flat plate of sixteen cells. Paired flagella beat together to turn the whole plate toward light. Compare its flat layout with the sphere of Volvox.", {photo: 1, colony: true, tax: 0.69});
  taxon("Eudorina", "Colonial green alga", "Producer", "#8ce879", 41, 9, 3, [],
    "Widely spaced flagellated cells occupy a common sphere of clear gel. There are far fewer cells than in the much larger Volvox colonies.", {photo: 1, colony: true, tax: 0.58});
  taxon("Cosmarium", "Desmid", "Producer", "#afe776", 22, 0, 5, [],
    "Two rounded, granular semicells meet at a narrow waist. Each half has its own chloroplast; the nucleus occupies the bridge.", {photo: 1, sink: 1.6});
  taxon("Staurastrum", "Desmid", "Producer", "#c2ec58", 27, 0, 4, [],
    "Long angular arms increase drag on this star-shaped desmid. Compare its slow descent with the more compact Cosmarium.", {photo: 1, sink: 0.39});
  taxon("Asterionella", "Colonial pennate diatom", "Producer", "#e9ca7d", 51, 0, 3, [],
    "Eight narrow silica frustules meet at one end, forming a floating star. The open geometry slows its descent through still water.", {photo: 0.95, colony: true, sink: 0.46});
  taxon("Tabellaria", "Colonial pennate diatom", "Producer", "#f0c284", 42, 0, 4, [],
    "Neighboring silica boxes join at alternating corners. The resulting zigzag chain follows local water rotation and slowly settles.", {photo: 0.97, colony: true, sink: 0.95});
  taxon("Cyclotella", "Centric diatom", "Producer", "#e8cc8b", 17, 0, 6, [],
    "Viewed from above, the round silica valve has a ring of radial striations. These small discs settle and are eaten by ciliates and testate amoebae.", {photo: 1, sink: 2.3});
  taxon("Pinnularia", "Pennate diatom", "Gliding producer", "#e8bc5b", 53, 4, 4, [],
    "A central slit called the raphe runs along this striped diatom. It glides over sediment and periodically reverses direction without turning its shell around.",
    {photo: 0.95, bottom: true, glide: true});

  const east = {eastOnly: true};
  taxon("Oxytricha", "Hypotrich ciliate", "Marsh crawler", "#fad98a", 41, 17, 10,
    [...bacteria, "Goniomonas", "Chlorella", "Navicula"],
    "Bundles of stiff cilia act like legs. Watch it step among ribbon roots and graze exposed film on the bed.",
    {...east, bottom: true, cirri: true, marsh: true});
  taxon("Cyclidium", "Scuticociliate", "Jumping bacterivore", "#91ebeb", 13, 18, 18, bacteria,
    "A tiny, restless bacterial feeder. It can interrupt feeding with a jump and return to colonized leaf fragments.",
    {...east, grazer: true, woodland: true, jumper: true});
  taxon("Colpidium", "Hymenostome ciliate", "Leaf-film grazer", "#ffe2b1", 33, 23, 15, bacteria,
    "This kidney-shaped swimmer exploits bacterial growth around decomposing material. Watch a leaf lose film after a visit.",
    {...east, woodland: true, grazer: true, oxygenHalf: 0.085});
  taxon("Urocentrum", "Turbine ciliate", "Spinning grazer", "#8ee0ff", 35, 20, 8,
    [...bacteria, "Goniomonas"], "A girdle of cilia turns the cell like a top. It circles when searching, then steers toward a bacterial patch.",
    {...east, turbine: true, spring: true, grazer: true});
  taxon("Goniomonas", "Colorless cryptomonad", "Bacterial grazer", "#f7bfa3", 12, 21, 16, bacteria,
    "A relative of the photosynthetic cryptomonads, but without their chloroplasts. Two flagella carry it toward bacterial food.",
    {...east, flags: 2, woodland: true, seeker: true});
  taxon("Anisonema", "Colorless euglenid", "Surface grazer", "#bfc5ef", 21, 12, 8,
    [...bacteria, "Bodo", "Chlorella"], "One long flagellum trails behind this gliding bottom feeder. It follows edible cells across films.",
    {...east, flags: 2, trailing: true, bottom: true, marsh: true});
  taxon("Lesquereusia", "Testate amoeba", "Shell-bearing grazer", "#eeb676", 45, 5, 4,
    [...bacteria, "Chlorella", "Goniomonas"], "An asymmetric flask-shaped test shelters the cell while it probes the sediment for bacteria and tiny flagellates.",
    {...east, bottom: true, shell: "grains", woodland: true, cysts: true});
  taxon("Saccamoeba", "Lobose amoeba", "Leaf-film engulfer", "#ffb99d", 39, 8, 6,
    [...bacteria, "Goniomonas", "Cyclidium", "Chlorella"], "A soft, often elongated amoeba creeps around fallen leaves. It wraps small swimmers and can rest during oxygen shortages.",
    {...east, bottom: true, lobose: true, woodland: true, cysts: true});
  taxon("Aulacoseira", "Chain-forming diatom", "Producer", "#efb958", 47, 0, 10, [],
    "A chain of cylindrical silica shells. The chain settles in still water, but the spring plume can lift it back into light.",
    {...east, photo: 1, colony: true, spring: true, sink: 3.3});
  taxon("Fragilaria", "Ribbon diatom", "Producer", "#ffd68f", 42, 0, 9, [],
    "Long narrow cells line up side by side to form a ribbon. The broad face resists settling more than a compact chain.",
    {...east, photo: 1, colony: true, marsh: true, sink: 0.65});
  taxon("Pandorina", "Colonial green alga", "Producer", "#b1ed70", 30, 14, 10, [],
    "A compact, rolling colony of tightly packed cells. Their outward-facing flagella steer the entire group toward light.",
    {...east, photo: 0.98, colony: true, spring: true, roll: true, tax: 0.6});

  const nano = {nano: true, flags: 2, seeker: true};
  taxon("Spumella", "Colorless chrysophyte", "Nanograzer", "#b5f4e2", 3.4, 26, 17, bacteria,
    "Two unequal flagella steer a tiny grazer. It bends toward individual bacterial swimmers and engulfs one at a time.", nano);
  taxon("Ochromonas", "Golden flagellate", "Mixotroph", "#ffd16c", 5, 22, 12, bacteria,
    "Light powers its golden plastids. In shade, bacterial prey make a larger contribution to its reserves.",
    {...nano, photo: 0.43, tax: 0.38});
  taxon("Rhynchomonas", "Kinetoplastid", "Surface nanograzer", "#efc691", 4.6, 13, 10, bacteria,
    "A short mobile snout probes bacteria on sediment while a trailing flagellum follows the cell.",
    {...nano, trailing: true, bottom: true, snout: true});
  taxon("Petalomonas", "Gliding euglenid", "Surface nanograzer", "#efa9cf", 6.4, 10, 8, bacteria,
    "A flattened, colorless euglenid slides along the film, sampling attached bacteria with its leading end.",
    {...nano, flags: 1, leading: true, bottom: true});
  taxon("Monosiga", "Choanoflagellate", "Collar nanograzer", "#89e2ff", 4.2, 14, 12, bacteria,
    "A single flagellum pulls water past a collar of microvilli. The collar intercepts small cells ahead of the swimmer.",
    {...nano, collar: true, flags: 1});
  taxon("Desmarella", "Colonial choanoflagellate", "Collar nanograzer", "#96fbcf", 7.8, 11, 6, bacteria,
    "A short row of flagellated cells swims together. The shared front intercepts bacteria across a wider band.",
    {...nano, flags: 1, colony: true, collar: true, row: true});
  taxon("Paraphysomonas", "Scaled chrysophyte", "Nanograzer", "#c7beff", 5.1, 20, 9, bacteria,
    "Tiny silica scales surround the cell. Two flagella direct bacteria toward the feeding pole.", {...nano, scales: true});
  taxon("Heteromita", "Cercozoan flagellate", "Surface nanograzer", "#87e6d8", 4, 18, 8, bacteria,
    "A trailing flagellum skims the substrate. Attached microbes and suspended cells are both food.",
    {...nano, trailing: true, bottom: true});
  const nanograzers = Object.values(types).filter(s => s.nano).map(s => s.name);
  for (const name of ["Frontonia", "Stentor", "Lacrymaria", "Askenasia", "Dileptus", "Amoeba", "Halteria"]) {
    types[name].diet.push(...nanograzers);
  }
  for (const name of ["Dileptus", "Lacrymaria", "Tokophrya"]) types[name].diet.push("Cyclidium", "Colpidium");
  for (const name of ["Peranema", "Raphidiophrys", "Stentor"]) types[name].diet.push("Goniomonas");
  types.Bursaria.diet.push("Oxytricha", "Urocentrum", "Anisonema");
  types.Frontonia.diet.push("Fragilaria", "Aulacoseira", "Pandorina");
  types.Chaos.diet.push("Saccamoeba");

  // Add prey to the original food web without changing the first offering
  // in the microscope, or teaching every bacterivore the same new diet.
  for (const name of ["Stentor", "Bursaria", "Amoeba", "Lacrymaria", "Actinosphaerium"]) {
    types[name].diet.push("Bodo", "Cyanophora", "Chilomonas", "Cyclotella");
  }
  for (const name of ["Bursaria", "Lacrymaria", "Dileptus"]) types[name].diet.push("Askenasia");
  for (const name of ["Euplotes", "Arcella", "Blepharisma"]) types[name].diet.push("Cyclotella");
  types.Bursaria.diet.push("Stylonychia", "Phacus", "Gonium");
  types.Amoeba.diet.push("Pinnularia", "Cosmarium", "Peranema", "Scenedesmus");
  types.Actinosphaerium.diet.push("Trachelomonas", "Mallomonas", "Peranema");
}

if (typeof module !== "undefined") module.exports = freshwater;
