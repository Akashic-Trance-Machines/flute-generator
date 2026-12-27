// Solid models of every printable part, built with the Manifold kernel.
//
// Parts are modelled in instrument coordinates: the Z axis runs along the
// instrument from the mouth end (z = 0) to the foot, +Y is the front (the side
// of the window and the finger holes), the thumb hole is at -Y.
// `printable()` re-orients a part so it stands on the print bed. Body pieces stand on
// their socket (the widest end); the slicer adds support under the small ledge at the
// bottom of the socket. `buildTiedGroup()` places all pieces side by side and links them
// with break-off ties so tall pieces cannot be knocked over.

import { beakLayout, windwayBend, windwayShape, dWindwayHeight, windwayArchRadius, windowBowShift } from './design.js';
import { ringLayers, ringBorders, markShape, decorDepth } from './decor.js';

const SEG = 96; // facets around the main tube
const HOLE_SEG = 48;
// Settings of the printed duct head (same as ductParams in design.js).
const ductParams = (spec) => (spec.head === 'naf' ? spec.naf : spec.head === 'whistle' ? spec.whistle : spec.fipple);

export function createGeometry(wasm) {
  const { Manifold, CrossSection } = wasm;
  let trash = [];
  const T = (m) => {
    trash.push(m);
    return m;
  };
  const cyl = (r, z0, z1, seg = SEG) => T(T(Manifold.cylinder(z1 - z0, r, r, seg)).translate([0, 0, z0]));
  const box = (x0, x1, y0, y1, z0, z1) => T(T(Manifold.cube([x1 - x0, y1 - y0, z1 - z0])).translate([x0, y0, z0]));
  const sub = (a, b) => T(a.subtract(b));
  const uni = (list) => T(Manifold.union(list));

  // Solid of revolution from a closed [r, z] outline.
  const revolve = (rz) => {
    let area = 0;
    for (let i = 0; i < rz.length; i++) {
      const [x0, y0] = rz[i];
      const [x1, y1] = rz[(i + 1) % rz.length];
      area += x0 * y1 - x1 * y0;
    }
    const poly = area < 0 ? [...rz].reverse() : rz;
    return T(Manifold.revolve([poly], SEG));
  };

  // Prism from a closed [z, y] outline, spanning x = -width/2 .. +width/2.
  const prismZY = (zy, width) => {
    let area = 0;
    for (let i = 0; i < zy.length; i++) {
      const [x0, y0] = zy[i];
      const [x1, y1] = zy[(i + 1) % zy.length];
      area += x0 * y1 - x1 * y0;
    }
    const poly = area < 0 ? [...zy].reverse() : zy;
    const ex = T(Manifold.extrude([poly], width, 0, 0, 1, true));
    return T(ex.rotate([0, -90, 0])); // local x -> world z, local z -> world x
  };

  // Radial hole through the wall at height z, `angle` degrees round from the front.
  // `chamfer` adds a 45 degree countersink where the hole meets the outside of a tube
  // of radius `Rout`, so the finger pad seals on a soft edge instead of a sharp one.
  const radialHole = (d, z, angle, reach, chamfer = 0, Rout = 0) => {
    let c = T(Manifold.cylinder(reach, d / 2, d / 2, HOLE_SEG));
    const b = d / 2;
    if (chamfer > 0 && Rout > b + chamfer + 0.5) {
      // Start the cone where the tube surface is lowest: at the sides of the hole.
      const y0 = Math.sqrt(Rout * Rout - (b + chamfer) * (b + chamfer)) - chamfer;
      const y1 = Rout + 1;
      const cone = T(T(Manifold.cylinder(y1 - y0, b, b + (y1 - y0), HOLE_SEG)).translate([0, 0, y0]));
      c = T(c.add(cone));
    }
    return T(T(T(c.rotate([-90, 0, 0])).rotate([0, 0, angle])).translate([0, 0, z]));
  };

  // ------------------------------------------------------------------ body
  // Smooth S-curve (zero slope at both ends) from radius r0 at z0 to r1 at z1.
  const blendCurve = (r0, z0, r1, z1, steps = 14) => {
    const pts = [];
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      pts.push([r0 + ((r1 - r0) * (1 - Math.cos(Math.PI * t))) / 2, z0 + (z1 - z0) * t]);
    }
    return pts;
  };

  function body(design, part) {
    const { spec, head } = design;
    const R = spec.bore / 2;
    const Rb = head.bodyOD / 2;
    const J = head.joint;
    const Rt = J.tenonR;
    const Rsi = J.socketR;
    const Rs = J.outerR;
    const bl = J.blend;
    const jl = spec.joint.length;
    const ch = 0.6; // chamfer on free ends
    const e = 0.3; // small edge break where the joint pieces meet
    const { z0, z1, boreTop, boreBot } = part;
    const outer = []; // listed from the top down
    const inner = []; // listed from the bottom up
    let Rmax = Rs;

    // ---- top end
    if (part.topEnd === 'barrel') {
      const Rbar = head.barrelOD / 2;
      Rmax = Math.max(Rmax, Rbar);
      outer.push([Rbar - 1, z0], [Rbar, z0 + 1], [Rbar, head.barrelStraight]);
      const zt = head.barrelStraight + head.barrelTaper;
      if (Rbar > Rb + 0.01) outer.push(...blendCurve(Rbar, head.barrelStraight, Rb, zt, 28), [Rb, zt]);
    } else if (part.topEnd === 'socket') {
      outer.push([Rs - e, z0], [Rs, z0 + e], [Rs, boreTop]);
      if (bl) outer.push(...blendCurve(Rs, boreTop, Rb, boreTop + bl), [Rb, boreTop + bl]);
    } else if (part.topEnd === 'tenon') {
      const zs = z0 + jl; // shoulder: the socket rim of the piece above butts against it
      outer.push([Rt - e, z0], [Rt, z0 + e], [Rt, zs], [Rs, zs]);
      if (bl) outer.push(...blendCurve(Rs, zs, Rb, zs + bl), [Rb, zs + bl]);
    } else {
      outer.push([Rb - ch, z0], [Rb, z0 + ch]);
    }

    // ---- bottom end
    if (part.botEnd === 'socket') {
      if (bl) outer.push([Rb, boreBot - bl], ...blendCurve(Rb, boreBot - bl, Rs, boreBot));
      outer.push([Rs, boreBot], [Rs, z1 - e], [Rs - e, z1]);
      inner.push([Rsi + 0.4, z1], [Rsi, z1 - 0.4], [Rsi, boreBot], [R, boreBot]);
    } else if (part.botEnd === 'tenon') {
      const zs = z1 - jl;
      if (bl) outer.push([Rb, zs - bl], ...blendCurve(Rb, zs - bl, Rs, zs));
      outer.push([Rs, zs], [Rt, zs], [Rt, z1 - e], [Rt - e, z1]);
      inner.push([R, z1]);
    } else {
      outer.push([Rb, z1 - ch], [Rb - ch, z1]);
      inner.push([R, z1]);
    }

    // ---- bore, back up to the top
    if (part.topEnd === 'barrel') {
      const Rk = spec.clarinet.socketDiameter / 2;
      inner.push([R, head.zBoreBody], [Rk, head.zBoreBody], [Rk, z0 + 0.5], [Rk + 0.5, z0]);
    } else if (part.topEnd === 'socket') {
      inner.push([R, boreTop], [Rsi, boreTop], [Rsi, z0 + 0.4], [Rsi + 0.4, z0]);
    } else {
      inner.push([R, z0]);
    }
    // Drop repeated points (a flush joint has no swelling, so some corners coincide).
    const pts = [];
    for (const p of [...outer, ...inner]) {
      const q = pts[pts.length - 1];
      if (!q || Math.abs(q[0] - p[0]) > 1e-6 || Math.abs(q[1] - p[1]) > 1e-6) pts.push(p);
    }
    let solid = revolve(pts);
    if (part.holes.length) {
      solid = sub(solid, uni(part.holes.map((h) => radialHole(h.dPrint, h.z, h.angle, Rmax + 2, spec.holeChamfer || 0, Rb))));
    }
    return solid;
  }

  // Window bow (seen from the window side). The head is built straight, then the whole region
  // round the window is shifted towards the mouth end by windowBowShift(x): the exit, the face
  // of the block, the edge and the ramp all bow together and nothing can come apart. The shift
  // fades out smoothly before the mouth end and before the socket.
  // exitBow: middle of the exit (and block face) nearer the mouth end; edgeBow: middle of the
  // edge (and ramp) further from it, as a ramp cut through to a round bore leaves it.
  function bowWindow(solid, head, exitBow, edgeBow) {
    if (!exitBow && !edgeBow) return solid;
    const w = head.windowWidth;
    const zP = head.zPlug;
    const zE = head.zEdge;
    const a = zP - 6;
    const b = zP - 2;
    const c = head.zRampEnd + 1;
    const d = Math.min(head.zRampEnd + 5, head.zSocketFloor - 0.5);
    const smooth = (t) => t * t * (3 - 2 * t);
    // shift towards the mouth end: the exit's bow upstream, the edge's bow (the other way)
    // downstream, blended across the window and faded out at both ends
    const shift = (x, z) => {
      const ex = windowBowShift(exitBow, w, x);
      const ed = -windowBowShift(edgeBow, w, x);
      if (z <= a || z >= d) return 0;
      if (z < b) return ex * smooth((z - a) / (b - a));
      if (z <= zP) return ex;
      if (z < zE) {
        const t = smooth((z - zP) / (zE - zP));
        return ex * (1 - t) + ed * t;
      }
      if (z <= c) return ed;
      return ed * smooth((d - z) / (d - c));
    };
    // Only the slice round the window is finely divided and bent; the rest stays as it is.
    const [after, upTo] = solid.splitByPlane([0, 0, 1], d).map(T);
    const [mid, before] = upTo.splitByPlane([0, 0, 1], a).map(T);
    const bent = T(
      T(mid.refineToLength(0.7)).warp((v) => {
        v[2] -= shift(v[0], v[2]);
      }),
    );
    return uni([before, bent, after]);
  }

  // A curved windway and edge: the flat shape, finely divided, then bent round the bore axis.
  const bendToBore = (m, R) =>
    T(
      T(m.refineToLength(0.6)).warp((v) => {
        v[1] += windwayBend(R, v[0]);
      }),
    );

  // ------------------------------------------------- window, labium, socket
  // Shared by the fipple head and the Native American style head.
  function cutSoundChamber(solid, design, p) {
    const { spec, head } = design;
    const R = spec.bore / 2;
    const Ro = head.headOD / 2;
    const w = head.windowWidth;
    const zP = head.zPlug;
    const zE = head.zEdge;
    const yLow = R * 0.4;
    const top = Ro + 1;
    const curved = spec.head !== 'naf' && windwayShape(p) === 'curved';
    const Rw = windwayArchRadius(spec, head);
    const bent = (m) => (curved ? bendToBore(m, Rw) : m);
    const cuts = [
      cyl(R, zP, head.zSocketFloor + 0.01), // sounding bore
      cyl(head.jointSocketD / 2, head.zSocketFloor, head.headLength + 1), // socket for the body
      // window and the ramp that forms the sharp edge (curved like the windway when it is)
      bent(prismZY(
        [
          [zP, yLow],
          [zE, yLow],
          [zE, R + p.edgeThickness],
          [zE + (top - R - p.edgeThickness) / Math.tan((p.rampAngle * Math.PI) / 180), top],
          [zP, top],
        ],
        w,
      )),
      // underside of the edge, level with the floor of the windway (the bore itself when curved)
      bent(box(-w / 2, w / 2, yLow, R, zP, head.zRampEnd)),
    ];
    return sub(solid, uni(cuts));
  }

  // Outline of a printed head: mouth end chamfered by c, then the collar round the slide.
  function headOutline(head, c) {
    const Ro = head.headOD / 2;
    const Rc = head.collarOD / 2;
    const L = head.headLength;
    const pts = [
      [0, 0],
      [Ro - c, 0],
      [Ro, c],
    ];
    // Slide: thickens to a collar. Glued: narrows to the outside of the body joint.
    if (Math.abs(Rc - Ro) > 0.01) pts.push([Ro, head.zSocketFloor - head.collarBlend], ...blendCurve(Ro, head.zSocketFloor - head.collarBlend, Rc, head.zSocketFloor));
    const e = head.glued ? 0.3 : 0.8; // a glued joint keeps only a small edge break, like the body joints
    pts.push([Rc, L - e], [Rc - e, L], [0, L]);
    return pts.filter((p, i) => i === 0 || Math.abs(p[0] - pts[i - 1][0]) > 1e-6 || Math.abs(p[1] - pts[i - 1][1]) > 1e-6);
  }

  // ----------------------------------------------------------- fipple head
  function fippleHead(design) {
    const { spec, head } = design;
    const p = ductParams(spec);
    const R = spec.bore / 2;
    const Ro = head.headOD / 2;
    const Lp = head.zPlug;
    let solid = revolve(headOutline(head, 0.8));
    solid = cutSoundChamber(solid, design, p);
    // Windway: flat roof, floor rising towards the exit so the channel narrows.
    const roof = R + p.windwayHeightOut;
    const floorAt = (z) => roof - p.windwayHeightIn + (z / Lp) * (p.windwayHeightIn - p.windwayHeightOut);
    const windway = prismZY(
      [
        [-1, floorAt(-1)],
        [Lp + 0.01, floorAt(Lp + 0.01)],
        [Lp + 0.01, roof],
        [-1, roof],
      ],
      head.windowWidth,
    );
    // Curved: floor and roof arch round the bore axis, so the jet meets a curved edge.
    // D-shaped (Clarke): flat floor, roof arched from side to side, highest in the middle.
    const shape = windwayShape(p);
    const w = head.windowWidth;
    const dShaped = (m) =>
      T(
        T(m.refineToLength(0.6)).warp((v) => {
          const fl = floorAt(v[2]);
          const h = roof - fl;
          v[1] = fl + (v[1] - fl) * (dWindwayHeight(h, w, v[0]) / h);
        }),
      );
    const shaped = shape === 'curved' ? bendToBore(windway, windwayArchRadius(spec, head)) : shape === 'd' ? dShaped(windway) : windway;
    solid = sub(solid, shaped);
    solid = bowWindow(solid, head, p.windowBow || 0, p.edgeBow || 0);
    const bk = beakLayout(spec, head);
    if (bk) {
      // Underside: from the tube up to the thin tip, sampled along the curve.
      const N = 32;
      const zs = Array.from({ length: N + 1 }, (_, i) => (bk.L * i) / N);
      solid = sub(solid, prismZY([[-1, bk.under(0) + (bk.under(0) - bk.under(bk.L / N)) / (bk.L / N)], ...zs.map((z) => [z, bk.under(z)]), [bk.L + 0.5, -Ro - 1], [-1, -Ro - 1]], 2 * Ro + 2));
      // Sides: narrower towards the tip, so the beak sits between the lips.
      if (bk.taper) {
        for (const sgn of [1, -1]) {
          const poly = [[-1, sgn * bk.side(0)], ...zs.map((z) => [z, sgn * bk.side(z)]), [bk.L + 0.5, sgn * (Ro + 1)], [-1, sgn * (Ro + 1)]];
          solid = sub(solid, T(prismZY(poly, 2 * Ro + 2).rotate([0, 0, -90])));
        }
      }
    }
    return solid;
  }

  // ------------------------------------------- Native American style head
  function nafHead(design) {
    const { spec, head } = design;
    const p = spec.naf;
    const R = spec.bore / 2;
    const Ro = head.headOD / 2;
    const L = head.headLength;
    const Rs = head.sacD / 2;
    const w = head.windowWidth;
    const zS = head.zSacEnd;
    const zA = nestStart(head);
    let solid = revolve(headOutline(head, 5));
    solid = cutSoundChamber(solid, design, p);
    // Slow air chamber with a 45 degree roof so it prints without supports.
    const sac = T(
      cyl(Rs, head.cap, zS).intersect(
        prismZY(
          [
            [head.cap - 1, -Rs - 1],
            [zS - 2 * Rs - 1, -Rs - 1],
            [zS + 1, Rs + 1],
            [head.cap - 1, Rs + 1],
          ],
          2 * Rs + 2,
        ),
      ),
    );
    const top = Ro + 1;
    const cuts = [
      cyl(p.breathHole / 2, -1, head.cap + 1, HOLE_SEG),
      sac,
      // exit of the slow air chamber and the flue leading to the window
      box(-w / 2, w / 2, Rs - 3, top, zS - head.exitLength, zS),
      box(-w / 2, w / 2, R, top, zS - head.exitLength, head.zPlug + 0.01),
      // flat nest for the block; rises at 45 degrees behind the edge
      prismZY(
        [
          [zA, head.nestY],
          [head.zEdge, head.nestY],
          [head.zEdge + (top - head.nestY), top],
          [zA, top],
        ],
        2 * Ro + 2,
      ),
    ];
    return sub(solid, uni(cuts));
  }

  const nestStart = (head) => head.zSacEnd - head.exitLength - 8;

  function nafBlock(design) {
    const { head } = design;
    const Ro = head.headOD / 2;
    const flat = 2 * Math.sqrt(Ro * Ro - head.nestY * head.nestY);
    const bw = Math.min(flat - 1, head.windowWidth + 12);
    const z0 = nestStart(head) + 0.3;
    const z1 = head.zPlug;
    const y0 = head.nestY;
    const h = 11;
    const base = box(-bw / 2, bw / 2, y0, y0 + 5, z0, z1);
    const cap = box(-bw / 2 + 3, bw / 2 - 3, y0 + h - 0.5, y0 + h, z0 + 2, z1 - 1);
    let solid = T(Manifold.hull([base, cap]));
    const mid = (z0 + z1) / 2;
    solid = sub(solid, box(-bw, bw, y0 + h - 1.4, y0 + h + 1, mid - 3, mid + 3)); // groove for the tie
    return solid;
  }

  // Simple stand-in for a clarinet mouthpiece, for the preview only.
  function mouthpieceGhost(design) {
    const { spec, head } = design;
    const c = spec.clarinet;
    const Rk = c.socketDiameter / 2 - 0.1;
    const zF = head.zBoreBody - c.pullOut; // end of the tenon
    const top = zF - 89;
    let solid = revolve([
      [c.mouthpieceBore / 2, zF],
      [Rk, zF],
      [Rk, zF - 17],
      [14, zF - 17],
      [14, zF - 22],
      [13, zF - 40],
      [9.5, top],
      [3, top],
      [c.mouthpieceBore / 2, zF - 35],
    ]);
    // slanted beak on the front, reed table on the back
    solid = sub(
      solid,
      prismZY(
        [
          [top - 1, 2],
          [zF - 42, 14.5],
          [top - 1, 14.5],
        ],
        40,
      ),
    );
    solid = sub(solid, box(-20, 20, -20, -8.5, top - 1, zF - 24));
    return solid;
  }

  // ------------------------------------------------------------ decoration
  // Flat shapes are drawn as [z, a] (a = mm round the tube from the front,
  // or from the back for the root note marking), cut into two halves,
  // extruded and bent round the tube. Halves meet at the sides, where equal edges join exactly.
  const ccw = (poly) => {
    let area = 0;
    for (let i = 0; i < poly.length; i++) {
      const [x0, y0] = poly[i];
      const [x1, y1] = poly[(i + 1) % poly.length];
      area += x0 * y1 - x1 * y0;
    }
    return area < 0 ? [...poly].reverse() : poly;
  };
  const flat = (polys) => T(new CrossSection(polys.map(ccw), 'NonZero'));
  function paint(layers) {
    let cs = null;
    for (const l of layers) cs = !cs ? flat(l.polys) : T(l.cut ? cs.subtract(flat(l.polys)) : cs.add(flat(l.polys)));
    return cs;
  }
  // Bend a flat shape round radius R, from radius r0 to r1, at height z.
  function wrap(cs, R, r0, r1, z) {
    const quarter = (Math.PI * R) / 2;
    const halves = [];
    for (const side of [0, 1]) {
      const a0 = side ? quarter : -quarter;
      const half = T(cs.intersect(flat([[[-500, a0], [500, a0], [500, a0 + 2 * quarter], [-500, a0 + 2 * quarter]]])));
      if (half.isEmpty()) continue;
      const slab = T(T(Manifold.extrude(half, r1 - r0)).refineToLength(1.6));
      halves.push(
        T(
          slab.warp((v) => {
            const [zz, a, h] = v;
            const t = a / R;
            const r = r0 + h;
            v[0] = r * Math.sin(t);
            v[1] = r * Math.cos(t);
            v[2] = z + zz;
          }),
        ),
      );
    }
    return uni(halves);
  }
  function decorShape(design, item, R) {
    const { spec } = design;
    const C = 2 * Math.PI * R;
    const band = (z0, z1) => [[z0, -C], [z1, -C], [z1, C], [z0, C]];
    if (item.type === 'mark') {
      const m = markShape(spec, item.scale);
      // drawn from a = 0; decorate() turns it to the back
    return paint([...m.layers, ...(m.rings.length ? [{ cut: false, polys: m.rings.map(([a, b]) => band(a, b)) }] : [])]);
    }
    const h = spec.decor.ringHeight;
    const cs = paint(ringLayers(item.pattern, C, h, spec.decor.seed).map((l) => ({ cut: l.cut, polys: l.polys.map((p) => p.map(([a, z]) => [z, a])) })));
    const borders = ringBorders(h).map(([a, b]) => band(a, b));
    const trimmed = T(cs.intersect(flat([band(-h / 2 - 0.05, h / 2 + 0.05)]))); // round line ends stay inside the ring
    if (!spec.decor.ringSwap) return T(trimmed.add(flat(borders)));
    return T(flat([band(borders[0][0][0] - 0.8, borders[1][1][0] + 0.8)]).subtract(T(trimmed.add(flat(borders)))));
  }
  /** Put the decoration on a part: { main, ink }; ink is the second colour, or null. */
  function decorate(design, part, solid) {
    let main = solid;
    const inks = [];
    const R = design.head.bodyOD / 2;
    for (const item of design.decor || []) {
      if (item.part !== part.id) continue;
      const cs = decorShape(design, item, R);
      const depth = decorDepth(item.finish);
      const place = (r0, r1) => {
        const m = wrap(cs, R, r0, r1, item.z);
        return item.type === 'mark' ? T(m.rotate([0, 0, 180])) : m;
      };
      if (item.finish === 'raised') main = T(main.add(place(R - 0.4, R + depth)));
      else {
        const tool = place(R - depth, R + 1);
        if (item.finish === 'two') inks.push(T(main.intersect(tool)));
        main = sub(main, tool);
      }
    }
    return { main, ink: inks.length ? uni(inks) : null };
  }

  // ---------------------------------------------------------------- public
  function build(design, part) {
    switch (part.kind) {
      case 'body':
        return body(design, part);
      case 'fipple-head': {
        // Kaval style: turn the head half a turn so the window sits opposite the finger holes.
        const head = fippleHead(design);
        return ductParams(design.spec).windowBack ? T(head.rotate([0, 0, 180])) : head;
      }
      case 'naf-head':
        return nafHead(design);
      case 'naf-block':
        return nafBlock(design);
      case 'mouthpiece-ghost':
        return mouthpieceGhost(design);
      default:
        throw new Error(`Unknown part kind ${part.kind}`);
    }
  }

  // Body pieces print upside down (foot or socket on the bed) unless the socket is at the top.
  const flipped = (part) => part.kind === 'body' && part.topEnd !== 'socket' && part.topEnd !== 'barrel';

  /** Re-orient a part for printing: standing on the bed, socket end down. */
  // `ref`: centre on this solid instead, so the colours of one part stay aligned.
  function printable(solid, part, ref = solid) {
    const turn = (m) => (part.kind === 'naf-block' ? T(m.rotate([90, 0, 0])) : flipped(part) ? T(m.rotate([180, 0, 0])) : m);
    const s = turn(solid);
    const b = turn(ref).boundingBox();
    return T(s.translate([-(b.min[0] + b.max[0]) / 2, -(b.min[1] + b.max[1]) / 2, -b.min[2]]));
  }

  // Heights (instrument z) where a tie must not touch a part: finger holes, the window,
  // glued surfaces of the joints.
  function tieKeepOut(design, part) {
    const { spec, head } = design;
    const out = [];
    if (part.kind === 'body') {
      for (const h of part.holes) out.push([h.z - h.dPrint / 2 - (spec.holeChamfer || 0) - 3, h.z + h.dPrint / 2 + (spec.holeChamfer || 0) + 3]);
      const jl = spec.joint.length;
      if (part.topEnd === 'tenon') out.push([part.z0 - 1, part.z0 + jl + 2]);
      if (part.botEnd === 'tenon') out.push([part.z1 - jl - 2, part.z1 + 1]);
      out.push([part.z0 - 1, part.z0 + 3], [part.z1 - 3, part.z1 + 1]);
      for (const i of design.decor || []) if (i.part === part.id) out.push([i.z - i.half - 1.5, i.z + i.half + 1.5]);
    } else if (part.kind === 'fipple-head') {
      out.push([-1, 4], [head.zPlug - 3, head.zRampEnd + 3], [head.headLength - 3, head.headLength + 1]);
    } else if (part.kind === 'naf-head') {
      out.push([-1, head.zRampEnd + 3], [head.headLength - 3, head.headLength + 1]);
    }
    // to print heights
    const toPrint = (z) => (flipped(part) ? part.z1 - z : z - (part.z0 ?? 0));
    return out.map(([a, b]) => [Math.min(toPrint(a), toPrint(b)), Math.max(toPrint(a), toPrint(b))]);
  }

  // Smallest outer radius of a centred print solid between two heights.
  function outerRadius(solid, zA, zB) {
    let r = Infinity;
    for (const z of [zA, zA + (zB - zA) / 2, zB]) {
      const cs = T(solid.slice(z));
      const b = cs.bounds();
      r = Math.min(r, b.max[0], -b.min[0], b.max[1], -b.min[1]);
    }
    return r;
  }

  /**
   * All printed parts side by side in a zigzag, each linked to its neighbours with thin
   * ties every `spacing` mm of height. The ties narrow to a neck where they meet a part,
   * so they snap off cleanly.
   * @returns { print, stats, members: [part ids], ties } or null when there is nothing to tie
   */
  function buildTiedGroup(design, parts) {
    const opt = design.spec.ties || {};
    const spacing = Math.max(10, opt.spacing || 35);
    const gap = Math.max(3, opt.gap || 8);
    const th = 1.2; // tie height (6 layers of 0.2 mm)
    const neck = 0.8;
    const wide = 2.2;
    try {
      const items = parts
        .filter((p) => !p.ghost && p.kind !== 'naf-block' && p.kind !== 'mouthpiece-ghost')
        .map((part) => {
          const plain = build(design, part);
          const { main, ink } = decorate(design, part, plain);
          const solid = printable(main, part, plain);
          const b = solid.boundingBox();
          return { part, solid, ink: ink && printable(ink, part, plain), height: b.max[2], width: Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1]), keep: tieKeepOut(design, part) };
        });
      if (items.length < 2) return null;
      // Tallest piece second, so it gets three neighbours; the rest by falling height.
      const byHeight = [...items].sort((a, b) => b.height - a.height);
      const order = [byHeight[1], byHeight[0], ...byHeight.slice(2)];
      const s = Math.max(...items.map((i) => i.width)) + gap;
      order.forEach((it, i) => {
        it.x = (i * s) / 2;
        it.y = i % 2 ? (s * Math.sqrt(3)) / 2 : 0;
      });
      const free = (it, z) => !it.keep.some(([a, b]) => z + th > a - 0.5 && z < b + 0.5);
      const ties = [];
      for (let i = 0; i < order.length; i++) {
        for (const j of [i + 1, i + 2]) {
          if (j >= order.length) continue;
          const A = order[i];
          const B = order[j];
          const top = Math.min(A.height, B.height) - 4 - th;
          for (let z0 = Math.min(12, top); z0 <= top + 1e-6; z0 += spacing) {
            // nearest height around z0 that is clear of holes and joints on both parts
            let z = null;
            for (let d = 0; d <= spacing / 2 && z == null; d += 0.5) {
              for (const c of [z0 + d, z0 - d]) if (z == null && c >= 2 && c <= top && free(A, c) && free(B, c)) z = c;
            }
            if (z == null) continue;
            const rA = outerRadius(A.solid, z, z + th) - 0.5;
            const rB = outerRadius(B.solid, z, z + th) - 0.5;
            const dx = B.x - A.x;
            const dy = B.y - A.y;
            const L = Math.hypot(dx, dy);
            const a1 = rA + 1.5; // neck at A, then wide, then neck at B
            const b1 = L - rB - 1.5;
            const poly =
              b1 - a1 > 2.5
                ? [
                    [0, -neck / 2], [a1, -neck / 2], [a1 + 1, -wide / 2], [b1 - 1, -wide / 2], [b1, -neck / 2], [L, -neck / 2],
                    [L, neck / 2], [b1, neck / 2], [b1 - 1, wide / 2], [a1 + 1, wide / 2], [a1, neck / 2], [0, neck / 2],
                  ]
                : [[0, -neck / 2], [L, -neck / 2], [L, neck / 2], [0, neck / 2]];
            let tie = T(Manifold.extrude([poly], th));
            tie = sub(tie, uni([cyl(rA, -1, th + 1), T(cyl(rB, -1, th + 1).translate([L, 0, 0]))]));
            tie = T(T(tie.rotate([0, 0, (Math.atan2(dy, dx) * 180) / Math.PI])).translate([A.x, A.y, z]));
            ties.push(tie);
          }
        }
      }
      const placed = order.map((it) => T(it.solid.translate([it.x, it.y, 0])));
      let group = uni([...placed, ...ties]);
      const b = group.boundingBox();
      const centre = [-(b.min[0] + b.max[0]) / 2, -(b.min[1] + b.max[1]) / 2, 0];
      group = T(group.translate(centre));
      const inks = order.filter((it) => it.ink).map((it) => T(T(it.ink.translate([it.x, it.y, 0])).translate(centre)));
      const bb = group.boundingBox();
      return {
        print: meshData(group),
        inkPrint: inks.length ? meshData(uni(inks)) : null, // second colour, same position
        members: order.map((it) => it.part.id),
        ties: ties.length,
        stats: {
          volume: group.volume(),
          status: String(group.status()),
          pieces: group.decompose().length,
          size: [bb.max[0] - bb.min[0], bb.max[1] - bb.min[1], bb.max[2] - bb.min[2]],
        },
      };
    } finally {
      for (const m of trash) {
        try {
          m.delete();
        } catch {
          /* already freed */
        }
      }
      trash = [];
    }
  }

  function meshData(solid) {
    const mesh = solid.getMesh();
    const np = mesh.numProp;
    const nv = mesh.vertProperties.length / np;
    const positions = new Float32Array(nv * 3);
    for (let i = 0; i < nv; i++) {
      positions[i * 3] = mesh.vertProperties[i * np];
      positions[i * 3 + 1] = mesh.vertProperties[i * np + 1];
      positions[i * 3 + 2] = mesh.vertProperties[i * np + 2];
    }
    return { positions, indices: new Uint32Array(mesh.triVerts) };
  }

  /**
   * Build one part.
   * @returns { assembled, print, stats } — mesh data in instrument and in print orientation;
   * with a two-colour decoration also { ink, inkPrint }, the second colour in the same places
   */
  function buildPart(design, part) {
    try {
      const plain = build(design, part);
      const { main: solid, ink } = decorate(design, part, plain);
      const assembled = meshData(solid);
      const standing = printable(solid, part, plain);
      const print = meshData(standing);
      const b = standing.boundingBox();
      const stats = {
        volume: solid.volume(),
        genus: solid.genus(),
        status: String(solid.status()),
        pieces: solid.decompose().length,
        size: [b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]],
        triangles: assembled.indices.length / 3,
      };
      const second = ink && { ink: meshData(ink), inkPrint: meshData(printable(ink, part, plain)) };
      if (ink) Object.assign(stats, { inkVolume: ink.volume(), plainVolume: plain.volume(), inkStatus: String(ink.status()) });
      return { assembled, print, stats, ...second };
    } finally {
      for (const m of trash) {
        try {
          m.delete();
        } catch {
          /* already freed */
        }
      }
      trash = [];
    }
  }

  return { buildPart, buildTiedGroup };
}

/** Binary STL from mesh data ({positions, indices}). */
export function toSTL({ positions, indices }, name = 'flute') {
  const n = indices.length / 3;
  const buf = new ArrayBuffer(84 + n * 50);
  const dv = new DataView(buf);
  const header = `flute-generator ${name}`.slice(0, 79);
  for (let i = 0; i < header.length; i++) dv.setUint8(i, header.charCodeAt(i) & 0x7f);
  dv.setUint32(80, n, true);
  let o = 84;
  for (let t = 0; t < n; t++) {
    const a = indices[t * 3] * 3;
    const b = indices[t * 3 + 1] * 3;
    const c = indices[t * 3 + 2] * 3;
    const ux = positions[b] - positions[a];
    const uy = positions[b + 1] - positions[a + 1];
    const uz = positions[b + 2] - positions[a + 2];
    const vx = positions[c] - positions[a];
    const vy = positions[c + 1] - positions[a + 1];
    const vz = positions[c + 2] - positions[a + 2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;
    dv.setFloat32(o, nx, true);
    dv.setFloat32(o + 4, ny, true);
    dv.setFloat32(o + 8, nz, true);
    o += 12;
    for (const idx of [a, b, c]) {
      dv.setFloat32(o, positions[idx], true);
      dv.setFloat32(o + 4, positions[idx + 1], true);
      dv.setFloat32(o + 8, positions[idx + 2], true);
      o += 12;
    }
    dv.setUint16(o, 0, true);
    o += 2;
  }
  return new Uint8Array(buf);
}

/**
 * 3MF file (a ZIP) with one object made of several aligned parts: [{ name, mesh, color }].
 * Slicers open it as one object, each part ready to get its own filament.
 */
export function to3MF(name, parts) {
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const n = (v) => String(Math.round(v * 1e4) / 1e4);
  const xml = ['<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">\n<resources>\n<basematerials id="1">'];
  for (const p of parts) xml.push(`<base name="${esc(p.name)}" displaycolor="${p.color.toUpperCase()}FF"/>`);
  xml.push('</basematerials>\n');
  parts.forEach((p, i) => {
    xml.push(`<object id="${i + 2}" type="model" name="${esc(p.name)}" pid="1" pindex="${i}"><mesh><vertices>\n`);
    const v = p.mesh.positions;
    for (let k = 0; k < v.length; k += 3) xml.push(`<vertex x="${n(v[k])}" y="${n(v[k + 1])}" z="${n(v[k + 2])}"/>`);
    xml.push('\n</vertices><triangles>\n');
    const t = p.mesh.indices;
    for (let k = 0; k < t.length; k += 3) xml.push(`<triangle v1="${t[k]}" v2="${t[k + 1]}" v3="${t[k + 2]}"/>`);
    xml.push('\n</triangles></mesh></object>\n');
  });
  const id = parts.length + 2;
  xml.push(`<object id="${id}" type="model" name="${esc(name)}"><components>${parts.map((_, i) => `<component objectid="${i + 2}"/>`).join('')}</components></object>\n</resources>\n<build><item objectid="${id}"/></build>\n</model>\n`);
  return toZip([
    { name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>' },
    { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>' },
    { name: '3D/3dmodel.model', data: xml.join('') },
  ]);
}

/**
 * Print files of one built part (or the tied group). One colour: a single STL. Two colours:
 * a 3MF with both colours, and the same as two STL files that line up.
 */
export function partFiles(stem, item, decor, name = 'flute') {
  const files = [{ name: `${stem}.stl`, data: toSTL(item.print, name) }];
  if (!item.inkPrint) return files;
  return [
    { name: `${stem}-2colours.3mf`, data: to3MF(name, [{ name: 'Flute', mesh: item.print, color: decor.baseColor || '#D9A56C' }, { name: 'Decoration', mesh: item.inkPrint, color: decor.color }]) },
    ...files,
    { name: `${stem}-colour2.stl`, data: toSTL(item.inkPrint, `${name} colour 2`) },
  ];
}

/** Minimal ZIP archive (stored, no compression) from [{name, data: Uint8Array}]. */
export function toZip(files) {
  const crcTable = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crcTable[i] = c >>> 0;
  }
  const crc32 = (d) => {
    let c = 0xffffffff;
    for (let i = 0; i < d.length; i++) c = crcTable[(c ^ d[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const enc = new TextEncoder();
  const chunks = [];
  const central = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const data = typeof f.data === 'string' ? enc.encode(f.data) : f.data;
    const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true);
    local.setUint16(8, 0, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, name.length, true);
    chunks.push(new Uint8Array(local.buffer), name, data);
    const cd = new DataView(new ArrayBuffer(46));
    cd.setUint32(0, 0x02014b50, true);
    cd.setUint16(4, 20, true);
    cd.setUint16(6, 20, true);
    cd.setUint16(8, 0x0800, true);
    cd.setUint32(16, crc, true);
    cd.setUint32(20, data.length, true);
    cd.setUint32(24, data.length, true);
    cd.setUint16(28, name.length, true);
    cd.setUint32(42, offset, true);
    central.push(new Uint8Array(cd.buffer), name);
    offset += 30 + name.length + data.length;
  }
  const cdSize = central.reduce((a, c) => a + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true);
  end.setUint32(16, offset, true);
  const all = [...chunks, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((a, c) => a + c.length, 0));
  let p = 0;
  for (const c of all) {
    out.set(c, p);
    p += c.length;
  }
  return out;
}
