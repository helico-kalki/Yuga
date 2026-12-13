/**
 * Boolean operations on triangle soups (clip, join, cut).
 *
 * A compact BSP implementation: every body is turned into polygons, the two
 * polygon sets are clipped against each other and reassembled. Triangles keep
 * their colour so a joined body keeps the look of the part that was added.
 */

export interface Point3 {
  x: number;
  y: number;
  z: number;
}

export interface Polygon {
  verts: Point3[];
  color: string;
  objectId: string;
}

interface Plane {
  normal: Point3;
  w: number;
}

const EPS = 1e-5;

const sub = (a: Point3, b: Point3): Point3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: Point3, b: Point3) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: Point3, b: Point3): Point3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
const lerp = (a: Point3, b: Point3, t: number): Point3 => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
  z: a.z + (b.z - a.z) * t,
});

function planeOf(poly: Polygon): Plane | null {
  for (let i = 2; i < poly.verts.length; i += 1) {
    const n = cross(sub(poly.verts[1], poly.verts[0]), sub(poly.verts[i], poly.verts[0]));
    const length = Math.hypot(n.x, n.y, n.z);
    if (length > 1e-9) {
      const normal = { x: n.x / length, y: n.y / length, z: n.z / length };
      return { normal, w: dot(normal, poly.verts[0]) };
    }
  }
  return null;
}

const flip = (poly: Polygon): Polygon => ({ ...poly, verts: [...poly.verts].reverse() });

const COPLANAR = 0;
const FRONT = 1;
const BACK = 2;
const SPANNING = 3;

function splitPolygon(
  plane: Plane,
  poly: Polygon,
  coplanarFront: Polygon[],
  coplanarBack: Polygon[],
  front: Polygon[],
  back: Polygon[],
) {
  let polyType = 0;
  const types = poly.verts.map((vertex) => {
    const t = dot(plane.normal, vertex) - plane.w;
    const type = t < -EPS ? BACK : t > EPS ? FRONT : COPLANAR;
    polyType |= type;
    return type;
  });

  if (polyType === COPLANAR) {
    const own = planeOf(poly);
    const facing = own ? dot(plane.normal, own.normal) > 0 : true;
    (facing ? coplanarFront : coplanarBack).push(poly);
    return;
  }
  if (polyType === FRONT) {
    front.push(poly);
    return;
  }
  if (polyType === BACK) {
    back.push(poly);
    return;
  }

  const frontVerts: Point3[] = [];
  const backVerts: Point3[] = [];
  for (let i = 0; i < poly.verts.length; i += 1) {
    const j = (i + 1) % poly.verts.length;
    const ti = types[i];
    const tj = types[j];
    const vi = poly.verts[i];
    const vj = poly.verts[j];
    if (ti !== BACK) frontVerts.push(vi);
    if (ti !== FRONT) backVerts.push(vi);
    if ((ti | tj) === SPANNING) {
      const denominator = dot(plane.normal, sub(vj, vi));
      const t = denominator === 0 ? 0 : (plane.w - dot(plane.normal, vi)) / denominator;
      const cut = lerp(vi, vj, t);
      frontVerts.push(cut);
      backVerts.push(cut);
    }
  }
  if (frontVerts.length >= 3) front.push({ ...poly, verts: frontVerts });
  if (backVerts.length >= 3) back.push({ ...poly, verts: backVerts });
}

class BspNode {
  plane: Plane | null = null;
  front: BspNode | null = null;
  back: BspNode | null = null;
  polygons: Polygon[] = [];

  constructor(polygons?: Polygon[]) {
    if (polygons?.length) this.build(polygons);
  }

  invert() {
    this.polygons = this.polygons.map(flip);
    if (this.plane)
      this.plane = {
        normal: { x: -this.plane.normal.x, y: -this.plane.normal.y, z: -this.plane.normal.z },
        w: -this.plane.w,
      };
    this.front?.invert();
    this.back?.invert();
    const front = this.front;
    this.front = this.back;
    this.back = front;
  }

  /** Remove the parts of the polygons that sit inside this solid. */
  clipPolygons(polygons: Polygon[]): Polygon[] {
    if (!this.plane) return polygons.slice();
    let front: Polygon[] = [];
    let back: Polygon[] = [];
    for (const polygon of polygons)
      splitPolygon(this.plane, polygon, front, back, front, back);
    if (this.front) front = this.front.clipPolygons(front);
    back = this.back ? this.back.clipPolygons(back) : [];
    return front.concat(back);
  }

  clipTo(node: BspNode) {
    this.polygons = node.clipPolygons(this.polygons);
    this.front?.clipTo(node);
    this.back?.clipTo(node);
  }

  allPolygons(): Polygon[] {
    let polygons = this.polygons.slice();
    if (this.front) polygons = polygons.concat(this.front.allPolygons());
    if (this.back) polygons = polygons.concat(this.back.allPolygons());
    return polygons;
  }

  build(polygons: Polygon[]) {
    if (!polygons.length) return;
    if (!this.plane) {
      for (const polygon of polygons) {
        const plane = planeOf(polygon);
        if (plane) {
          this.plane = plane;
          break;
        }
      }
      if (!this.plane) return;
    }
    const front: Polygon[] = [];
    const back: Polygon[] = [];
    for (const polygon of polygons)
      splitPolygon(this.plane, polygon, this.polygons, this.polygons, front, back);
    if (front.length) {
      if (!this.front) this.front = new BspNode();
      this.front.build(front);
    }
    if (back.length) {
      if (!this.back) this.back = new BspNode();
      this.back.build(back);
    }
  }
}

export function unionPolygons(a: Polygon[], b: Polygon[]): Polygon[] {
  if (!a.length) return b;
  if (!b.length) return a;
  const left = new BspNode(a);
  const right = new BspNode(b);
  left.clipTo(right);
  right.clipTo(left);
  right.invert();
  right.clipTo(left);
  right.invert();
  left.build(right.allPolygons());
  return left.allPolygons();
}

export function subtractPolygons(a: Polygon[], b: Polygon[]): Polygon[] {
  if (!a.length || !b.length) return a;
  const left = new BspNode(a);
  const right = new BspNode(b);
  left.invert();
  left.clipTo(right);
  right.clipTo(left);
  right.invert();
  right.clipTo(left);
  right.invert();
  left.build(right.allPolygons());
  left.invert();
  return left.allPolygons();
}
