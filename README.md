# Flute Generator

Parametric generator for 3D-printable flutes. Pick a mouthpiece, a key and a scale; it works out
where the finger holes go, shows the instrument in 3D and exports print-ready STL files.

**Use it online:** https://akashic-trance-machines.github.io/flute-generator/ · **Gallery of printed flutes:**
https://akashic-trance-machines.github.io/flute-generator/gallery.html

It runs in the browser; designs and tuning notes are kept in the browser only.

Four mouthpieces:

- **Clarinet** – your own B-flat clarinet mouthpiece and reed pushed into a printed barrel.
- **Fipple** – printed kaval-style duct head, modelled on `Caval_Head.stl` (18 mm bore, 8 × 8 mm window): flat mouth end, window at the back facing the player. A recorder-style beak and a front window are options.
- **Irish whistle** – printed tin-whistle style head: long windway under a scooped beak, window at the front. Defaults to D5, six holes, no thumb hole, major scale (preset *Irish whistle in D*).
- **Native** – printed Native American style head with slow air chamber, flue and a separate block.

Switching the mouthpiece changes nothing else: key, scale, bore, wall and the rest stay as they are, so pick a
preset (or set the key yourself) when you want the usual values. A reed pipe sounds an octave below a flute of the
same length, so on the same key a clarinet tube comes out about half as long as a flute's. The printed barrel
narrows to the body in a smooth S-curve of at least 20 mm.

## Start

```bash
npm install
```

```bash
npm start
```

Then open http://localhost:5173.

The settings are grouped in tabs: *Tuning*, *Mouthpiece*, *Fingering*, *Body*, *Decoration* and *Print*.
The Mouthpiece tab shows only the settings of the chosen mouthpiece. Opening it switches the big
view to *Mouthpiece*: a section drawing of the head (also a button next to *Assembled*). Each
dimension has a numbered badge matching its setting; point at one to highlight the other, or click
a dimension to edit it.

The **Tuner** tab (below the 3D view) listens through the microphone. It shows the note, how
many cents it is off, which note of the design it is (also blown harder) and how far it is from
the design, or from the pure octave or twelfth when blown harder. It also shows the spectrum with
each harmonic's level and tuning, and a pitch trace of the last 6 seconds. Nothing is recorded or
sent anywhere. The same tuner runs inside the *Tune after printing* tab (see below).

Presets include an *Irish whistle in D* and a *Low D whistle* (D4, 23 mm bore, about 56 cm).

### Whistle heads

What makers and players report (mostly Chiff & Fipple forum threads, so experience rather than measurement):

- **Windway length** about 20–30 mm on high whistles, longer on low whistles. A longer windway adds back pressure
  and makes the top of the second octave harder; a short one responds quicker but uses more air. Defaults: 26 mm
  for the D whistle, 40 mm for the low D.
- **Windway height** about 1–1.5 mm on high whistles. On low D whistles players call an exit of about 0.8 mm a
  hard blower and about 1 mm a soft one. The windway here narrows from mouth to exit (1.4 → 1.1 mm high D,
  1.5 → 1.0 mm low D); makers taper it to ease the second octave and to keep moisture from building up.
- **Window** about 4–5 mm long and 7–8 mm wide on a high D, about 8 × 12–14 mm on a low D. Here it scales with the
  bore: 4.5 × 7.5 mm and 8.5 × 13.5 mm.
- **Beak**: the underside rises from the tube to a thin tip in a scooped curve, not a straight slant, and the
  sides narrow towards the tip. *Mouthpiece tab → Beak* sets its length, the tip thickness under the windway, the
  tip width and the curve (0 = straight slant, 1 = scooped curve that leaves the tube smoothly).
- **Windway shape** differs by maker: rectangular and flat (Generation, Overton), curved (Burke, Susato), D-shaped
  (Clarke). Players describe the curved ones as sounding purer, the Clarke as breathy and chiffy.
  *Mouthpiece tab → Windway shape* chooses between them:
  - *Flat*: a rectangular windway.
  - *Curved*: the windway and the edge arch round the bore axis, so the jet meets an edge curved the same way. The
    beak tip keeps its thickness under the lowest point of the arch.
    *Arch* sets how much lower the sides of the windway and the edge are than the middle, seen from the mouth
    end. At 0 they follow the bore (about 0.9 mm on an 18 mm kaval bore with an 8 mm window).
- **Exit bow** and **Edge bow** (*Window and edge*, fipple and whistle) curve the window seen from the window side,
  as on wooden kavals. *Exit bow*: the middle of the windway exit (and the face of the block) lies this many mm
  nearer the mouth end than its sides. *Edge bow* curves the other way: the middle of the edge, and the ramp behind
  it, lies further from the mouth end, as a ramp cut through to the round bore leaves it (a 20° ramp on an 18 mm
  bore alone gives about 2.5 mm). Negative values reverse either one. Both work with any windway shape.
  - *D-shaped*: a flat floor under a roof arched from side to side, as where a Clarke's flattened wooden block
    sits in the round tube. The windway heights are taken at the middle; the sides close to a 0.15 mm slit, so
    the jet is thickest in the middle and a D-shaped windway passes about a third less air than a flat one of
    the same height. The edge stays straight.

  The drawing's *Mouth end* view shows which one you have. The pitch model treats them alike.

A design saved before this change keeps its old 16 mm windway; pick the preset again or set *Windway length*.

The printed heads slide over the body as the tuning slide. Round the slide the head thickens to a
collar with a wall of at least 3 mm (or the body wall, if thicker), blended in after the window so
the window and edge keep their shape.

*Mouthpiece tab → Head joint → Glued, flush* (fipple, Irish whistle and Native heads) leaves the slide out. The
head gets the same glued joint as the body pieces: the same socket, the first body piece gets a tenon, there is no
gap, and after the window the head narrows to the outside of the body so the two meet flush. Without a slide the
root is set by the foot: dry-fit the head and tune before gluing it. So that the root never comes out sharp, the
foot is printed a little long: *Root starts flat* (default 25 cents) sets how much, and the setting shows the extra
length (about 4 mm on a D whistle, 7–9 mm on a kaval or low whistle). The corrections then say how much to sand off
the foot. Only a root that still comes out sharp needs the foot piece reprinted from the corrected design.
With a glued head, *Head as wide as the body* makes one straight tube from end to end, like a one-piece wooden
kaval or most Native American flutes. On a Native head the flat nest for the block then gets narrower, and the
block narrows with it (about 15 mm on a 22 mm bore, still 2.5 mm wider than the flue on each side). The generator warns when less than 1.6 mm of material is left over the windway.

Without the browser:

```bash
node src/cli.mjs egyptian-clarinet
```

writes the STL files, a build sheet and the design file to `out/egyptian-clarinet/`.
`node src/cli.mjs` lists all presets; a design saved from the web app works too (`node src/cli.mjs my-design.json`).

## The Egyptian Clarinet

The app starts from *Kaval G4 gypsy – my template*: a kaval-style fipple in G4, gypsy scale, bore 22, wall 4, its
head glued on flush and as wide as the body, curved windway, exit and edge bowed 1 mm as on my wooden kaval, the
root printed 20 cents flat. A design saved in the browser still opens as it was.

The *Egyptian Clarinet – low C#* preset reproduces the Leo Flutes "Egyptian Clarinet". Measured from the two sound samples on the product pages:

| | Notes | Scale |
|---|---|---|
| Hybrid (low C#, A = 440) | C#3 F3 F#3 G#3 A3 C#4 | 1 – 3 – 4 – 5 – ♭6 – 8 |
| Premium hardwood | same scale, root ≈ D3 + 35 cents | 1 – 3 – 4 – 5 – ♭6 – 8 |

Four front holes in two close pairs (3/4 and 5/♭6) plus a thumb hole for the octave: six notes, lift one finger at a time.

## Kaval

Five-hole folk flute from Transylvania, used in Moldavian, Romanian and Hungarian music: two holes for the lower
hand, three for the upper, no thumb hole, window at the back, flat mouth end.

- **Kaval scale** (preset in D, like the wooden one): the holes play D E F G# A B. C and the high D are overblown
  harmonics; the *Notes & fingering* tab lists every register.
- **Gypsy scale**: C D D# F# G G# (preset in C).
- For the A, B, C or E version, change *Lowest note*. Model lengths against real kavals: A 761 vs 760 mm,
  B 676 vs 690, C 637 vs 650, D 566 vs 558, E 502 vs 489.
- There is also a body-only preset that fits the existing printed Caval head.

Every finger hole gets a 0.8 mm chamfer so the finger pad seals on a soft edge (*Fingering tab → Finger hole chamfer*).

## Choosing the bore

The bore slider covers the sensible range for the chosen mouthpiece and lowest note. Its coloured zones run from
too narrow to too wide, the outlined part is the suggested range, and the text underneath says what the current
value does to tone, air and upper notes. The zones come from how slender real instruments are (ideal pipe length
divided by bore): whistles 23–27, kavals 33–40, Native American flutes 15–22, clarinets around 39.

The wall slider works the same way. Wall thickness matters less than bore and acts through the depth of the
finger holes: thin walls sound brighter and more open, thick walls mellower, with the top notes slightly flat.
Under 2.5 mm a printed tube is rarely airtight.

The **largest and smallest finger hole** (*Fingering tab*) have the same kind of slider:

- *Largest hole*: set by your fingers. Fingertips seal about 11.5 mm, the flat of a finger about 13 mm
  (scaled by *Hand size*). Below about half the bore the holes vent the tube poorly: veiled notes, an unsteady
  upper register. The notes underneath list the holes of the design, which ones sit at the limit, and the
  open-hole cutoff frequency: above it, sound leaks out through the open holes, so high harmonics and notes
  weaken. If your second register reaches the cutoff, larger holes help.
- *Smallest hole*: how far the designer may shrink a hole to bring it within reach. Under about a third of the
  bore a hole sounds veiled; under a quarter it gets stuffy. The notes say which holes were shrunk and how many
  cents a 0.2 mm printing error moves the smallest and the largest hole.

Downloads are named after the choices, for example `fipple-D4-kaval-bore18-wall3.5-head.stl`.

## Joints and printing

Body pieces are **glued**. The wall is split at each joint: the tenon is the inner part, the socket the outer
part, each at least *Joint minimum wall* thick (default 1.6 mm; *Body tab*). With a wall of at least twice
that, the outside stays perfectly straight (wall 4 mm, minimum 2 mm → straight). With a thinner wall the tube
swells smoothly round the joint instead of stepping. Only a head with a tuning slide steps over the body;
that joint is not glued. A head set to *Glued, flush* uses the body joint instead.

Body pieces print standing on their socket end, the widest and most stable end. Turn on support "on build plate
only" in the slicer for the small ledge at the bottom of each socket.

*Break-off ties between pieces* (on by default) puts all pieces side by side in a zigzag and links neighbours with
thin ties every 35 mm of height, so tall pieces cannot be knocked over. The ties avoid finger holes, the window and
the glued surfaces, and narrow to a neck where they meet a piece: snip them with side cutters and sand the spot.
Download `…-tied.stl` for the whole set; the single pieces are still there for reprints.

## Decoration

The *Decoration* tab puts a root note marking and pattern rings on the body.

- **Root note**, on the back near the foot: plain letters (`G4`), a medallion, letters between two
  rings, or the note with the name of the scale (or your own text) under it. The letters stand upright
  when you hold the flute with the mouth end up.
- **Pattern rings**, below the head and above the holes, each with its own pattern: stepped peaks,
  double zigzag, teeth, nested diamonds, water, spirals, chevrons, feathers, key, snake, dots, suns,
  bird tracks, eyes and random beadwork, where every number gives another pattern.

The marking and the rings each have a finish:

- *Two colours, flush*: an inlay 0.8 mm deep in a second colour. It downloads as a 3MF file with the
  flute and the decoration as two aligned parts: give the decoration its own filament. The same comes
  as two STL files (`….stl` and `…-colour2.stl`). Do not print the main STL alone, it has recesses.
- *Raised* (0.6 mm) and *Engraved* (0.6 mm): one filament, also good for painting.

Pieces print standing up, so a two-colour ring changes filament on every layer: 12 mm of pattern plus
its borders is about 80 layers of 0.2 mm. The decoration stays clear of finger holes, joints, ties and
the part of the foot that is sanded for tuning, and never touches the bore, so the tuning is the same.
When there is no room (a short whistle has space for one ring) the app says so.

## Tuning after printing

The pitch model is physics, not measurement: expect the first print to be close, not perfect.
Everything is built so that it can be brought to pitch afterwards.

1. **Head test first.** Print only the first body piece (and the head, for the printed heads), play its one note and
   enter the pitch in *Tune after printing → Quick head test* (*From the tuner* fills it in). The design then knows
   your mouthpiece, reed or head.
2. **Holes are printed 0.5 mm small**, so every note starts a little flat and is tuned by filing its hole.
3. **Tuning slide**: the head joint (or the clarinet mouthpiece) moves in and out to set the root note. A glued,
   flush head has no slide: its foot is printed a little long, and the root is raised by sanding the foot before
   the head is glued on.
4. **Measure.** In *Tune after printing*, click *Listen with the microphone* and play the notes of the table, low and
   blown harder, holding each steady for a second: the reading fills itself in. Typing works too. Notes within 60
   cents of a design note are recognised by themselves. For a note further off, or one blown harder that sounds
   like another fingering (the root of the Egyptian fingering blown harder is the thumb-hole note), choose it under
   *Testing* (or click its name): every steady note up to 6 semitones off is then read as that fingering, in the
   register nearest to it or the one you pick (*Low*, *Blown harder*). The readings stay in the browser, per printed
   instrument, so tuning can go on another day.
5. **Correct, one step at a time.** The corrections list says how far to move the slide, then for each hole how
   much to file and where. Mark a step *Done*: its readings become the model's estimate (in italics) until you
   play the note again. While you play, the step for that note shows how far off it still is.
6. **Reprint** if a hole needs more than filing can give: *Use the corrected design* keeps what the readings taught
   the model.

### Filing the holes

The techniques kaval makers use, as Winnie Clement (Fujara Flutes) described them: filing the top or the bottom of
a hole, or angle-filing its inside edge. The effects below come from this app's acoustic model. A hole sounds
higher the bigger it is and the higher it sits on the tube; filing changes both:

| Technique | What it does |
|---|---|
| File the top (towards the mouthpiece) | Raises the note most for the material removed, low and blown-harder notes about alike. The main tool. |
| File the bottom (towards the foot) | Raises it less, the note blown harder a little more than the low one: widens a narrow octave. |
| Undercut, top or bottom (angle-file the inside edge) | A small, gentle change the finger cannot feel; frees the response. The model only estimates it roughly. |
| Fill the top (wax, UV resin) | The only way to lower a note. With filing the bottom, it moves a hole down without changing its size. |

With readings in both registers the app combines two techniques so the low note lands in tune and the note blown
harder comes as close as that hole allows. *Filing finger holes* in the Tune tab shows, hole by hole, how many cents
each technique moves the low and the high note per 0.5 mm on your design. The register balance a hole can change
is small: a few cents. Most of the octave is set by the bore and the head.

## Gallery

`web/gallery.html` lists printed flutes with their STL files, build sheet and design, read from
`web/gallery/gallery.json`. *Open in the generator* loads the design into the app
(`?design=gallery/<id>/<id>-design.json`).

Add a flute, or refresh its files after changing the generator:

```bash
node tools/gallery-add.mjs my-design.json kaval-g4-gypsy "Kaval in G4 – gypsy scale"
```

The first argument is a design saved with *Save design* or a preset name. It writes the files to
`web/gallery/<id>/` and adds the entry to `gallery.json`. Then put photos in that folder and edit
the entry by hand:

```json
"photos": [{ "file": "front.jpg", "caption": "Printed in PLA" }, "detail.jpg"],
"printed": "PLA, 0.2 mm layers, 3 walls",
"video": "https://youtu.be/…"
```

The first photo is shown large. `video` takes a YouTube link or id, as does the `video` at the top of
`gallery.json`, which is shown above the flutes. Keep photos under about 500 kB each.

## Publishing

Every push to `main` runs `.github/workflows/pages.yml`: it runs the self-test, puts `web/`, `src/`
and the three.js and Manifold files together and publishes them on GitHub Pages.

## Sources

What the calculations and the flute knowledge are based on.

**The acoustic model.** Hole positions and pitches come from a one-dimensional model of the air column (transmission-line method), solved for the frequencies at which the tube resonates.

- Tone holes, open and closed: [A. Lefebvre, G. P. Scavone, “Characterization of woodwind instrument toneholes with the finite element method”, *J. Acoust. Soc. Am.* 131 (2012), 3153–3163](https://doi.org/10.1121/1.3685481)
- End correction at the open foot: [J.-P. Dalmont, C. J. Nederveen, N. Joly, “Radiation impedance of tubes with different flanges: numerical and experimental investigations”, *J. Sound Vib.* 244 (2001), 505–534](https://doi.org/10.1006/jsvi.2000.3487)
- Losses at the bore wall: [N. H. Fletcher, T. D. Rossing, *The Physics of Musical Instruments*, 2nd ed., Springer (1998), chapter 8](https://doi.org/10.1007/978-0-387-21603-4)
- Open-hole cutoff frequency, used for the hole size advice: [A. H. Benade, “On the mathematical theory of woodwind finger holes”, *J. Acoust. Soc. Am.* 32 (1960), 1591–1608](https://doi.org/10.1121/1.1907968)

**The tuner.**

- Pitch detection: P. McLeod, G. Wyvill, “A smarter way to find pitch”, *Proc. International Computer Music Conference* (2005), 138–141

**Instruments and makers.**

- Kaval: Toon Nelissen's own wooden Moldavian kaval in D (hole layout, scale, window at the back, bowed edge and windway exit), and the lengths of kavals in A, B, C, D and E to check the model
- Kaval, background: [Duke University Musical Instrument Collections, Caval](https://sites.duke.edu/dumic/instruments/woodwinds/east-europe-and-north-asia/caval-wooden-flute/)
- Egyptian Clarinet, scale and key: [Leo Flutes: measured from the sound sample of the hybrid](https://www.youtube.com/watch?v=yeOkewGXjew)
- Egyptian Clarinet, second sample: [Leo Flutes: measured from the sound sample of the hardwood edition](https://www.youtube.com/watch?v=-h_EA4IB9Ks)
- Whistle windway shapes: [Chiff & Fipple forum, players and makers on flat, curved and D-shaped windways](https://www.chiffandfipple.com/t/wtt-1-windway-shape/6889)
- Whistle windway length and beak: [Chiff & Fipple forum, short and long windways](https://www.chiffandfipple.com/t/short-v-long-windways-beaks/95901)
- Low whistle dimensions: [Chiff & Fipple forum, low D plans and dimensions](https://www.chiffandfipple.com/t/low-d-whistle-plans-or-dimensions/149290)

**Software.**

- Solid modelling: [Manifold](https://github.com/elalish/manifold)
- 3D view: [three.js](https://threejs.org)

**What is not from a source.** Not everything has a published source. The bore, wall and hole size zones and the descriptions of their tone are rules of thumb. The acoustic heights of the window and of the clarinet mouthpiece are estimates, which is why the generator lets you tune with the notes you measure on your own print. Mistakes are the generator's, not those of the authors listed here.

## Credits

Idea and design by Toon Nelissen, [Akashic Trance Machines](https://github.com/Akashic-Trance-Machines).
Vibe coded with [Claude Code](https://claude.com/claude-code).

## License

The code is [MIT](LICENSE). The gallery's designs, STL files and photos (`web/gallery/`) are
[CC BY 4.0](web/gallery/LICENSE.md): print, change and sell them, crediting Akashic Trance Machines.
STL files you generate yourself are yours.

## Files

- `src/music.js` – notes, scales (including quarter-tone maqam scales), temperaments
- `src/acoustics.js` – transmission-line model of bore, tone holes, window and reed
- `src/design.js` – hole placement, ergonomics, body joints, tuning analysis
- `src/decor.js` – patterns, letters and where the decoration goes
- `src/geometry.js` – solid models (Manifold), STL, 3MF and ZIP export
- `src/presets.js` – ready-made instruments
- `web/` – the app and the gallery; `server.mjs` serves it
- `tools/gallery-add.mjs` – adds a flute to the gallery
- `test/selftest.mjs` – `npm test`
