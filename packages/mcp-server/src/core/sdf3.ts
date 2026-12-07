// Signed distance vocabulary for the `render` icon finish (ADR-019). A solid is a function giving, for any point, its
// distance to the surface (negative inside), plus axis-aligned bounds that contain it and the material id of the
// nearest surface. Written for RGblox from the textbook geometry of each shape; y is up, z points at the viewer.
//
// Distances are exact for the primitives and transforms, and a lower bound after `blend`, `cut`, `inter`, `around` and
// for the ellipsoid: safe for sphere tracing, which only needs never to overshoot the surface.

export type Vec3 = readonly [number, number, number];
export type Vec2 = readonly [number, number];

export interface Solid {
  /** Signed distance to the surface: negative inside. */
  d(x: number, y: number, z: number): number;
  /** Material id of the surface nearest the point (0 unless painted). */
  m(x: number, y: number, z: number): number;
  /** Bounds that contain every inside point. */
  lo: Vec3;
  hi: Vec3;
}

export interface Shape2 {
  /** Signed distance to the outline: negative inside. */
  d(x: number, y: number): number;
  lo: Vec2;
  hi: Vec2;
}

const NONE = (): number => 0;

function solid(d: Solid["d"], lo: Vec3, hi: Vec3, m: Solid["m"] = NONE): Solid {
  return { d, m, lo, hi };
}

function shape(d: Shape2["d"], lo: Vec2, hi: Vec2): Shape2 {
  return { d, lo, hi };
}

/** Squared distance from a point to a solid's bounds (0 inside them). */
function gap2(s: Solid, x: number, y: number, z: number): number {
  const dx = Math.max(s.lo[0] - x, 0, x - s.hi[0]);
  const dy = Math.max(s.lo[1] - y, 0, y - s.hi[1]);
  const dz = Math.max(s.lo[2] - z, 0, z - s.hi[2]);
  return dx * dx + dy * dy + dz * dz;
}

function gap2d(s: Shape2, x: number, y: number): number {
  const dx = Math.max(s.lo[0] - x, 0, x - s.hi[0]);
  const dy = Math.max(s.lo[1] - y, 0, y - s.hi[1]);
  return dx * dx + dy * dy;
}

/** True when a part whose bounds are `g2` (squared) away cannot reach below `limit`. */
const beyond = (g2: number, limit: number): boolean => g2 > 0 && (limit <= 0 || g2 >= limit * limit);

const box3 = (lo: Vec3, hi: Vec3, grow = 0): [Vec3, Vec3] => [
  [lo[0] - grow, lo[1] - grow, lo[2] - grow],
  [hi[0] + grow, hi[1] + grow, hi[2] + grow],
];

// ---- 2D shapes (for lathes and extrusions) ----

export function circle2(r: number, cx = 0, cy = 0): Shape2 {
  return shape((x, y) => Math.hypot(x - cx, y - cy) - r, [cx - r, cy - r], [cx + r, cy + r]);
}

/** Rectangle of half sizes hw x hh centred on (cx, cy), corners rounded by r. */
export function rect2(hw: number, hh: number, r = 0, cx = 0, cy = 0): Shape2 {
  const rr = Math.min(r, hw, hh);
  return shape(
    (x, y) => {
      const qx = Math.abs(x - cx) - hw + rr;
      const qy = Math.abs(y - cy) - hh + rr;
      return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - rr;
    },
    [cx - hw, cy - hh],
    [cx + hw, cy + hh],
  );
}

function segDist2(x: number, y: number, ax: number, ay: number, bx: number, by: number): number {
  const ux = bx - ax;
  const uy = by - ay;
  const len2 = ux * ux + uy * uy;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * ux + (y - ay) * uy) / len2)) : 0;
  const dx = x - ax - t * ux;
  const dy = y - ay - t * uy;
  return dx * dx + dy * dy;
}

/** A stroke from a to b, w wide, with round caps. */
export function seg2(a: Vec2, b: Vec2, w: number): Shape2 {
  const r = w / 2;
  return shape(
    (x, y) => Math.sqrt(segDist2(x, y, a[0], a[1], b[0], b[1])) - r,
    [Math.min(a[0], b[0]) - r, Math.min(a[1], b[1]) - r],
    [Math.max(a[0], b[0]) + r, Math.max(a[1], b[1]) + r],
  );
}

/** A closed polygon; inside by the nonzero winding rule. */
export function poly2(pts: readonly Vec2[]): Shape2 {
  const n = pts.length;
  const xs = new Float64Array(n);
  const ys = new Float64Array(n);
  pts.forEach((p, i) => {
    xs[i] = p[0];
    ys[i] = p[1];
  });
  return shape(
    (x, y) => {
      let d2 = Infinity;
      let winding = 0;
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const ax = xs[j]!;
        const ay = ys[j]!;
        const bx = xs[i]!;
        const by = ys[i]!;
        const e = segDist2(x, y, ax, ay, bx, by);
        if (e < d2) d2 = e;
        if (ay <= y === by <= y) continue;
        if (ax + ((y - ay) / (by - ay)) * (bx - ax) > x) winding += by > ay ? 1 : -1;
      }
      const dist = Math.sqrt(d2);
      return winding !== 0 ? -dist : dist;
    },
    [Math.min(...xs), Math.min(...ys)],
    [Math.max(...xs), Math.max(...ys)],
  );
}

export function union2(...parts: Shape2[]): Shape2 {
  if (parts.length === 1) return parts[0]!;
  const n = parts.length;
  return shape(
    (x, y) => {
      let best = Infinity;
      for (let i = 0; i < n; i++) {
        const p = parts[i]!;
        if (beyond(gap2d(p, x, y), best)) continue;
        const v = p.d(x, y);
        if (v < best) best = v;
      }
      return best;
    },
    [Math.min(...parts.map((p) => p.lo[0])), Math.min(...parts.map((p) => p.lo[1]))],
    [Math.max(...parts.map((p) => p.hi[0])), Math.max(...parts.map((p) => p.hi[1]))],
  );
}

/** `a` with `b` taken away. */
export function cut2(a: Shape2, b: Shape2): Shape2 {
  return shape((x, y) => Math.max(a.d(x, y), -b.d(x, y)), a.lo, a.hi);
}

export function inter2(a: Shape2, b: Shape2): Shape2 {
  return shape(
    (x, y) => Math.max(a.d(x, y), b.d(x, y)),
    [Math.max(a.lo[0], b.lo[0]), Math.max(a.lo[1], b.lo[1])],
    [Math.min(a.hi[0], b.hi[0]), Math.min(a.hi[1], b.hi[1])],
  );
}

/** Grows (r > 0) or shrinks a shape; growing rounds its corners. */
export function offset2(s: Shape2, r: number): Shape2 {
  const g = Math.max(r, 0);
  return shape((x, y) => s.d(x, y) - r, [s.lo[0] - g, s.lo[1] - g], [s.hi[0] + g, s.hi[1] + g]);
}

/** Smooth minimum: the union with its creases filled over a width of k. */
function smin(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - (h * h * k) / 4;
}

export function move2(s: Shape2, t: Vec2): Shape2 {
  return shape((x, y) => s.d(x - t[0], y - t[1]), [s.lo[0] + t[0], s.lo[1] + t[1]], [s.hi[0] + t[0], s.hi[1] + t[1]]);
}

/** Turned counterclockwise by `deg` about the origin. */
export function turn2(s: Shape2, deg: number): Shape2 {
  const t = (deg * Math.PI) / 180;
  const c = Math.cos(t);
  const sn = Math.sin(t);
  const xs: number[] = [];
  const ys: number[] = [];
  for (const [x, y] of [[s.lo[0], s.lo[1]], [s.hi[0], s.lo[1]], [s.lo[0], s.hi[1]], [s.hi[0], s.hi[1]]] as const) {
    xs.push(x * c - y * sn);
    ys.push(x * sn + y * c);
  }
  return shape((x, y) => s.d(x * c + y * sn, -x * sn + y * c), [Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]);
}

// ---- 3D primitives ----

export function sphere(r: number): Solid {
  return solid((x, y, z) => Math.sqrt(x * x + y * y + z * z) - r, [-r, -r, -r], [r, r, r]);
}

/** Box of half sizes hx, hy, hz, edges rounded by r. */
export function box(hx: number, hy: number, hz: number, r = 0): Solid {
  const rr = Math.min(r, hx, hy, hz);
  return solid(
    (x, y, z) => {
      const qx = Math.abs(x) - hx + rr;
      const qy = Math.abs(y) - hy + rr;
      const qz = Math.abs(z) - hz + rr;
      const ox = Math.max(qx, 0);
      const oy = Math.max(qy, 0);
      const oz = Math.max(qz, 0);
      return Math.sqrt(ox * ox + oy * oy + oz * oz) + Math.min(Math.max(qx, qy, qz), 0) - rr;
    },
    [-hx, -hy, -hz],
    [hx, hy, hz],
  );
}

/** Ellipsoid with radii rx, ry, rz (a bound, close to exact near the surface). */
export function ellipsoid(rx: number, ry: number, rz: number): Solid {
  const m = Math.min(rx, ry, rz);
  return solid(
    (x, y, z) => {
      const ax = x / rx;
      const ay = y / ry;
      const az = z / rz;
      const k0 = Math.sqrt(ax * ax + ay * ay + az * az);
      const bx = ax / rx;
      const by = ay / ry;
      const bz = az / rz;
      const k1 = Math.sqrt(bx * bx + by * by + bz * bz);
      return k1 > 0 ? (k0 * (k0 - 1)) / k1 : -m;
    },
    [-rx, -ry, -rz],
    [rx, ry, rz],
  );
}

/** Cylinder of radius r along y, from -h to h, edges rounded by `round`. */
export function cylinder(r: number, h: number, round = 0): Solid {
  const rr = Math.min(round, r, h);
  return solid(
    (x, y, z) => {
      const dx = Math.sqrt(x * x + z * z) - r + rr;
      const dy = Math.abs(y) - h + rr;
      return Math.min(Math.max(dx, dy), 0) + Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) - rr;
    },
    [-r, -h, -r],
    [r, h, r],
  );
}

/** Ring of radius R around the y axis, tube radius r. */
export function torus(R: number, r: number): Solid {
  const o = R + r;
  return solid(
    (x, y, z) => {
      const q = Math.sqrt(x * x + z * z) - R;
      return Math.sqrt(q * q + y * y) - r;
    },
    [-o, -r, -o],
    [o, r, o],
  );
}

/** Rod from a to b with round ends, radius r. */
export function capsule(a: Vec3, b: Vec3, r: number): Solid {
  const ux = b[0] - a[0];
  const uy = b[1] - a[1];
  const uz = b[2] - a[2];
  const len2 = ux * ux + uy * uy + uz * uz;
  return solid(
    (x, y, z) => {
      const px = x - a[0];
      const py = y - a[1];
      const pz = z - a[2];
      const t = len2 > 0 ? Math.max(0, Math.min(1, (px * ux + py * uy + pz * uz) / len2)) : 0;
      const dx = px - t * ux;
      const dy = py - t * uy;
      const dz = pz - t * uz;
      return Math.sqrt(dx * dx + dy * dy + dz * dz) - r;
    },
    [Math.min(a[0], b[0]) - r, Math.min(a[1], b[1]) - r, Math.min(a[2], b[2]) - r],
    [Math.max(a[0], b[0]) + r, Math.max(a[1], b[1]) + r, Math.max(a[2], b[2]) + r],
  );
}

/** A profile drawn in the (radius, y) plane, spun around the y axis. Only its part at radius >= 0 counts. */
export function lathe(profile: Shape2): Solid {
  const R = Math.max(profile.hi[0], 0);
  return solid((x, y, z) => profile.d(Math.sqrt(x * x + z * z), y), [-R, profile.lo[1], -R], [R, profile.hi[1], R]);
}

/** A 2D shape in the xy plane pushed out to z = -h..h, its edges rounded by `round`. */
export function extrude(s: Shape2, h: number, round = 0): Solid {
  const rr = Math.min(round, h);
  return solid(
    (x, y, z) => {
      const u = s.d(x, y) + rr;
      const w = Math.abs(z) - h + rr;
      return Math.min(Math.max(u, w), 0) + Math.hypot(Math.max(u, 0), Math.max(w, 0)) - rr;
    },
    [s.lo[0], s.lo[1], -h],
    [s.hi[0], s.hi[1], h],
  );
}

/**
 * A 2D cross-section swept along a 2D outline: the section is drawn in (s, z), where s is the signed distance to the
 * outline (negative inside) and z the depth. A rectangle reaching far inside gives a plain slab; a sloped section
 * gives bevels and ridges; a rounded one, pillows.
 */
export function sweep(outline: Shape2, section: Shape2): Solid {
  const g = Math.max(section.hi[0], 0);
  return solid(
    (x, y, z) => section.d(outline.d(x, y), z),
    [outline.lo[0] - g, outline.lo[1] - g, section.lo[1]],
    [outline.hi[0] + g, outline.hi[1] + g, section.hi[1]],
  );
}

/**
 * Convex solid bounded by planes [nx, ny, nz, offset] (inside where n.p <= offset; normals need not be unit).
 * The distance is exact inside and a lower bound outside. Bounds come from the plane triples' corners.
 */
export function hull(planes: ReadonlyArray<readonly [number, number, number, number]>): Solid {
  const P = planes.map(([a, b, c, o]) => {
    const l = Math.hypot(a, b, c);
    return [a / l, b / l, c / l, o / l] as const;
  });
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  // Every vertex is where three planes meet and no plane cuts it off.
  for (let i = 0; i < P.length; i++) {
    for (let j = i + 1; j < P.length; j++) {
      for (let k = j + 1; k < P.length; k++) {
        const [a, b, c] = [P[i]!, P[j]!, P[k]!];
        const det = a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
        if (Math.abs(det) < 1e-9) continue;
        const x = (a[3] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[3] * c[2] - b[2] * c[3]) + a[2] * (b[3] * c[1] - b[1] * c[3])) / det;
        const y = (a[0] * (b[3] * c[2] - b[2] * c[3]) - a[3] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[3] - b[3] * c[0])) / det;
        const z = (a[0] * (b[1] * c[3] - b[3] * c[1]) - a[1] * (b[0] * c[3] - b[3] * c[0]) + a[3] * (b[0] * c[1] - b[1] * c[0])) / det;
        if (P.some((q) => q[0] * x + q[1] * y + q[2] * z > q[3] + 1e-7)) continue;
        lo[0] = Math.min(lo[0]!, x);
        lo[1] = Math.min(lo[1]!, y);
        lo[2] = Math.min(lo[2]!, z);
        hi[0] = Math.max(hi[0]!, x);
        hi[1] = Math.max(hi[1]!, y);
        hi[2] = Math.max(hi[2]!, z);
      }
    }
  }
  if (!(lo[0]! <= hi[0]!)) throw new Error("the planes enclose nothing");
  const n = P.length;
  const flat = Float64Array.from(P.flat());
  return solid(
    (x, y, z) => {
      let d = -Infinity;
      for (let i = 0; i < n; i++) {
        const v = flat[i * 4]! * x + flat[i * 4 + 1]! * y + flat[i * 4 + 2]! * z - flat[i * 4 + 3]!;
        if (v > d) d = v;
      }
      return d;
    },
    [lo[0]!, lo[1]!, lo[2]!],
    [hi[0]!, hi[1]!, hi[2]!],
  );
}

/** Any solid from a distance function and bounds (for shapes the vocabulary lacks, such as a waving cloth). */
export function custom(d: Solid["d"], lo: Vec3, hi: Vec3): Solid {
  return solid(d, lo, hi);
}

// ---- combining ----

export function union(...parts: Solid[]): Solid {
  if (parts.length === 1) return parts[0]!;
  const n = parts.length;
  const nearest = (x: number, y: number, z: number): number => {
    let best = Infinity;
    let k = 0;
    for (let i = 0; i < n; i++) {
      const p = parts[i]!;
      if (beyond(gap2(p, x, y, z), best)) continue;
      const v = p.d(x, y, z);
      if (v < best) {
        best = v;
        k = i;
      }
    }
    return k;
  };
  return solid(
    (x, y, z) => {
      let best = Infinity;
      for (let i = 0; i < n; i++) {
        const p = parts[i]!;
        if (beyond(gap2(p, x, y, z), best)) continue;
        const v = p.d(x, y, z);
        if (v < best) best = v;
      }
      return best;
    },
    [Math.min(...parts.map((p) => p.lo[0])), Math.min(...parts.map((p) => p.lo[1])), Math.min(...parts.map((p) => p.lo[2]))],
    [Math.max(...parts.map((p) => p.hi[0])), Math.max(...parts.map((p) => p.hi[1])), Math.max(...parts.map((p) => p.hi[2]))],
    (x, y, z) => parts[nearest(x, y, z)]!.m(x, y, z),
  );
}

/** Union with the creases between parts filled over a width of k (each part keeps its material). */
export function blend(k: number, ...parts: Solid[]): Solid {
  const n = parts.length;
  const [lo, hi] = box3(
    [Math.min(...parts.map((p) => p.lo[0])), Math.min(...parts.map((p) => p.lo[1])), Math.min(...parts.map((p) => p.lo[2]))],
    [Math.max(...parts.map((p) => p.hi[0])), Math.max(...parts.map((p) => p.hi[1])), Math.max(...parts.map((p) => p.hi[2]))],
    k / 4,
  );
  return solid(
    (x, y, z) => {
      let best = Infinity;
      for (let i = 0; i < n; i++) {
        const p = parts[i]!;
        if (beyond(gap2(p, x, y, z), best + k)) continue;
        const v = p.d(x, y, z);
        best = best === Infinity ? v : smin(best, v, k);
      }
      return best;
    },
    lo,
    hi,
    (x, y, z) => {
      let best = Infinity;
      let k2 = 0;
      for (let i = 0; i < n; i++) {
        const p = parts[i]!;
        if (beyond(gap2(p, x, y, z), best)) continue;
        const v = p.d(x, y, z);
        if (v < best) {
          best = v;
          k2 = i;
        }
      }
      return parts[k2]!.m(x, y, z);
    },
  );
}

/** `a` with `b` taken away; the faces the cut opens take material `mat` (default: a's own). */
export function cut(a: Solid, b: Solid, mat?: number): Solid {
  return solid(
    (x, y, z) => {
      const av = a.d(x, y, z);
      const g2 = gap2(b, x, y, z);
      // Outside b's bounds by g, b's distance is at least g: the cut cannot raise av past -g.
      if (g2 > 0 && av * Math.abs(av) >= -g2) return av;
      return Math.max(av, -b.d(x, y, z));
    },
    a.lo,
    a.hi,
    (x, y, z) => (mat !== undefined && -b.d(x, y, z) >= a.d(x, y, z) ? mat : a.m(x, y, z)),
  );
}

/** Only what lies inside both; the material is a's. */
export function inter(a: Solid, b: Solid): Solid {
  return solid(
    (x, y, z) => Math.max(a.d(x, y, z), b.d(x, y, z)),
    [Math.max(a.lo[0], b.lo[0]), Math.max(a.lo[1], b.lo[1]), Math.max(a.lo[2], b.lo[2])],
    [Math.min(a.hi[0], b.hi[0]), Math.min(a.hi[1], b.hi[1]), Math.min(a.hi[2], b.hi[2])],
    (x, y, z) => a.m(x, y, z),
  );
}

/** Grown by r (rounds every edge), or shrunk when r < 0. */
export function inflate(s: Solid, r: number): Solid {
  const [lo, hi] = box3(s.lo, s.hi, Math.max(r, 0));
  return solid((x, y, z) => s.d(x, y, z) - r, lo, hi, s.m);
}

/** A hollow skin of thickness 2t around the surface. */
export function shell(s: Solid, t: number): Solid {
  const [lo, hi] = box3(s.lo, s.hi, t);
  return solid((x, y, z) => Math.abs(s.d(x, y, z)) - t, lo, hi, s.m);
}

export function paint(s: Solid, mat: number): Solid {
  return solid(s.d, s.lo, s.hi, () => mat);
}

/** One solid, its surface painted by position: stripes, sectors, a liquid level, printed marks. */
export function zones(s: Solid, mat: (x: number, y: number, z: number) => number): Solid {
  return solid(s.d, s.lo, s.hi, mat);
}

// ---- placing ----

export function move(s: Solid, t: Vec3): Solid {
  const [tx, ty, tz] = t;
  return solid(
    (x, y, z) => s.d(x - tx, y - ty, z - tz),
    [s.lo[0] + tx, s.lo[1] + ty, s.lo[2] + tz],
    [s.hi[0] + tx, s.hi[1] + ty, s.hi[2] + tz],
    (x, y, z) => s.m(x - tx, y - ty, z - tz),
  );
}

/** Turned by `deg` about an axis through the origin (counterclockwise seen from the axis' positive end). */
export function turn(s: Solid, axis: "x" | "y" | "z", deg: number): Solid {
  const t = (deg * Math.PI) / 180;
  const c = Math.abs(Math.cos(t)) < 1e-15 ? 0 : Math.cos(t);
  const sn = Math.abs(Math.sin(t)) < 1e-15 ? 0 : Math.sin(t);
  // Rows of the rotation; the distance is read at the point turned back (the transpose).
  const R =
    axis === "x" ? [1, 0, 0, 0, c, -sn, 0, sn, c] : axis === "y" ? [c, 0, sn, 0, 1, 0, -sn, 0, c] : [c, -sn, 0, sn, c, 0, 0, 0, 1];
  const [r0, r1, r2, r3, r4, r5, r6, r7, r8] = R as [number, number, number, number, number, number, number, number, number];
  const back = (f: (x: number, y: number, z: number) => number) => (x: number, y: number, z: number) =>
    f(r0 * x + r3 * y + r6 * z, r1 * x + r4 * y + r7 * z, r2 * x + r5 * y + r8 * z);
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const x of [s.lo[0], s.hi[0]]) {
    for (const y of [s.lo[1], s.hi[1]]) {
      for (const z of [s.lo[2], s.hi[2]]) {
        const p = [r0 * x + r1 * y + r2 * z, r3 * x + r4 * y + r5 * z, r6 * x + r7 * y + r8 * z];
        for (let i = 0; i < 3; i++) {
          lo[i] = Math.min(lo[i]!, p[i]!);
          hi[i] = Math.max(hi[i]!, p[i]!);
        }
      }
    }
  }
  return solid(back(s.d), [lo[0]!, lo[1]!, lo[2]!], [hi[0]!, hi[1]!, hi[2]!], back(s.m));
}

export function scale(s: Solid, k: number): Solid {
  return solid(
    (x, y, z) => k * s.d(x / k, y / k, z / k),
    [s.lo[0] * k, s.lo[1] * k, s.lo[2] * k],
    [s.hi[0] * k, s.hi[1] * k, s.hi[2] * k],
    (x, y, z) => s.m(x / k, y / k, z / k),
  );
}

/** The part at x >= 0 copied onto the left: symmetric models are drawn once. */
export function mirrorX(s: Solid): Solid {
  const h = Math.max(Math.abs(s.lo[0]), Math.abs(s.hi[0]));
  return solid(
    (x, y, z) => s.d(Math.abs(x), y, z),
    [-h, s.lo[1], s.lo[2]],
    [h, s.hi[1], s.hi[2]],
    (x, y, z) => s.m(Math.abs(x), y, z),
  );
}

/** The part at z >= 0 copied to the back. */
export function mirrorZ(s: Solid): Solid {
  const h = Math.max(Math.abs(s.lo[2]), Math.abs(s.hi[2]));
  return solid(
    (x, y, z) => s.d(x, y, Math.abs(z)),
    [s.lo[0], s.lo[1], -h],
    [s.hi[0], s.hi[1], h],
    (x, y, z) => s.m(x, y, Math.abs(z)),
  );
}

/** n copies of a solid drawn on the +x side, spaced evenly around the y axis. */
export function around(s: Solid, n: number): Solid {
  const sector = (2 * Math.PI) / n;
  let R = 0;
  for (const x of [s.lo[0], s.hi[0]]) for (const z of [s.lo[2], s.hi[2]]) R = Math.max(R, Math.hypot(x, z));
  const fold = (f: (x: number, y: number, z: number) => number) => (x: number, y: number, z: number) => {
    const r = Math.sqrt(x * x + z * z);
    let a = Math.atan2(z, x) + sector / 2;
    a -= sector * Math.floor(a / sector);
    a -= sector / 2;
    return f(r * Math.cos(a), y, r * Math.sin(a));
  };
  return solid(fold(s.d), [-R, s.lo[1], -R], [R, s.hi[1], R], fold(s.m));
}
