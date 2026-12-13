//! 3D scene raster for the Form viewport, built to WebAssembly.
//!
//! The JavaScript renderer in `src/form/render.ts` paints triangles one after
//! another in sorted order, so an edge can show up through a body in front of
//! it. This module keeps a depth buffer instead: every pixel remembers the
//! nearest surface, so fills, edge lines and the plate shadow are all hidden
//! behind whatever is in front of them.
//!
//! Pipeline per frame:
//! `scene_begin` → `scene_setup` → `scene_tris` → `scene_fill` →
//! `scene_edges`, then read `pixels_ptr`.
//!
//! There are no dependencies and no wasm-bindgen: the module exports plain C
//! functions and `src/form/scene.ts` copies the buffers in and out.

use std::alloc::{alloc as sys_alloc, dealloc as sys_dealloc, Layout};
use std::cell::RefCell;
use std::collections::HashMap;

const NEAR: f64 = 0.6;
/** The plate shadow is stamped at half resolution and then smoothed. */
/** Width of the outline lines in pixels. */
const EDGE_WIDTH: f32 = 2.0;
/** Floats per triangle: 9 world coordinates, 3 normal, 3 colour, 1 object id. */
const TRI_STRIDE: usize = 16;

#[no_mangle]
pub extern "C" fn alloc(len: usize) -> *mut u8 {
    if len == 0 {
        return std::ptr::null_mut();
    }
    unsafe { sys_alloc(Layout::from_size_align_unchecked(len, 1)) }
}

#[no_mangle]
pub extern "C" fn dealloc(ptr: *mut u8, len: usize) {
    if ptr.is_null() || len == 0 {
        return;
    }
    unsafe { sys_dealloc(ptr, Layout::from_size_align_unchecked(len, 1)) }
}

#[inline]
fn to_u8(value: f64) -> u8 {
    if value.is_nan() || value <= 0.0 {
        0
    } else if value >= 255.0 {
        255
    } else {
        value.round_ties_even() as u8
    }
}

#[inline]
fn dot(a: [f64; 3], b: [f64; 3]) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

#[inline]
fn sub(a: [f64; 3], b: [f64; 3]) -> [f64; 3] {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

#[inline]
fn unit(a: [f64; 3]) -> [f64; 3] {
    let length = (a[0] * a[0] + a[1] * a[1] + a[2] * a[2]).sqrt();
    if length < 1e-12 {
        [0.0, 0.0, 0.0]
    } else {
        [a[0] / length, a[1] / length, a[2] / length]
    }
}

struct Cam {
    eye: [f64; 3],
    right: [f64; 3],
    up: [f64; 3],
    forward: [f64; 3],
    focal: f64,
    scale: f64,
    ortho: bool,
    cx: f64,
    cy: f64,
}

impl Default for Cam {
    fn default() -> Self {
        Cam {
            eye: [0.0, -600.0, 400.0],
            right: [1.0, 0.0, 0.0],
            up: [0.0, 0.0, 1.0],
            forward: [0.0, 1.0, 0.0],
            focal: 500.0,
            scale: 1.0,
            ortho: false,
            cx: 0.0,
            cy: 0.0,
        }
    }
}

#[derive(Clone, Copy)]
struct Vertex {
    screen: (f32, f32, f32),
    pos: [f64; 3],
    /// Sum of the normals of the triangles around this point.
    normal: [f64; 3],
    ok: bool,
}

struct Edge {
    va: u32,
    vb: u32,
    normal_a: [f64; 3],
    normal_b: Option<[f64; 3]>,
    opposite_b: Option<u32>,
    object: u32,
}

struct State {
    width: usize,
    height: usize,
    color: Vec<u8>,
    depth: Vec<f32>,
    input: Vec<u8>,
    cam: Cam,
    light: [f64; 3],
    view: [f64; 3],
    wireframe: bool,
    verts: Vec<Vertex>,
    vert_map: HashMap<(u32, i64, i64, i64), u32>,
    edges: Vec<Edge>,
    edge_map: HashMap<(u32, u32, u32), u32>,
    /// World-space triangles, 9 floats each, kept for the shadow pass.
    world: Vec<f32>,
    /// Per triangle: the three vertices and the shaded colour of each.
    draw: Vec<([u32; 3], [(u8, u8, u8); 3])>,
    /// Triangle colours, computed after all vertex normals are known.
    tints: Vec<([u32; 3], [f64; 3], [f64; 3])>,
    tri_count: usize,
    edge_colors: HashMap<u32, [f64; 4]>,
}

impl State {
    fn new() -> Self {
        State {
            width: 0,
            height: 0,
            color: Vec::new(),
            depth: Vec::new(),
            input: Vec::new(),
            cam: Cam::default(),
            light: unit([-0.38, -0.48, 0.79]),
            view: [0.0, 1.0, 0.0],
            wireframe: false,
            verts: Vec::new(),
            vert_map: HashMap::new(),
            edges: Vec::new(),
            edge_map: HashMap::new(),
            world: Vec::new(),
            draw: Vec::new(),
            tints: Vec::new(),
            tri_count: 0,
            edge_colors: HashMap::new(),
        }
    }

    fn begin(&mut self, width: usize, height: usize, wireframe: bool) {
        self.width = width;
        self.height = height;
        self.wireframe = wireframe;
        let pixels = width * height;
        self.color.resize(pixels * 4, 0);
        self.color.fill(0);
        self.depth.resize(pixels, 0.0);
        self.depth.fill(0.0);
        self.verts.clear();
        self.vert_map.clear();
        self.edges.clear();
        self.edge_map.clear();
        self.world.clear();
        self.draw.clear();
        self.tints.clear();
        self.edge_colors.clear();
        self.tri_count = 0;
    }

    fn set_camera(&mut self, values: &[f32]) {
        let f = |i: usize| values[i] as f64;
        self.cam = Cam {
            eye: [f(0), f(1), f(2)],
            right: [f(3), f(4), f(5)],
            up: [f(6), f(7), f(8)],
            forward: [f(9), f(10), f(11)],
            focal: f(12),
            scale: f(13),
            ortho: values[14] != 0.0,
            cx: f(15),
            cy: f(16),
        };
        self.light = unit([f(17), f(18), f(19)]);
        self.view = unit([f(20), f(21), f(22)]);
    }

    /// Screen position and inverse depth of a world point.
    fn project(&self, point: [f64; 3]) -> (f32, f32, f32, bool) {
        let d = sub(point, self.cam.eye);
        let z = dot(d, self.cam.forward);
        if z <= NEAR {
            return (0.0, 0.0, 0.0, false);
        }
        let sx = if self.cam.ortho {
            dot(d, self.cam.right) * self.cam.scale
        } else {
            dot(d, self.cam.right) / z * self.cam.focal
        };
        let sy = if self.cam.ortho {
            dot(d, self.cam.up) * self.cam.scale
        } else {
            dot(d, self.cam.up) / z * self.cam.focal
        };
        (
            (self.cam.cx + sx) as f32,
            (self.cam.cy - sy) as f32,
            (1.0 / z) as f32,
            true,
        )
    }

    fn vertex(&mut self, object: u32, point: [f64; 3]) -> u32 {
        let key = (
            object,
            (point[0] * 100.0).round() as i64,
            (point[1] * 100.0).round() as i64,
            (point[2] * 100.0).round() as i64,
        );
        if let Some(index) = self.vert_map.get(&key) {
            return *index;
        }
        let (x, y, invz, ok) = self.project(point);
        let index = self.verts.len() as u32;
        self.verts.push(Vertex {
            screen: (x, y, invz),
            pos: point,
            normal: [0.0, 0.0, 0.0],
            ok,
        });
        self.vert_map.insert(key, index);
        index
    }

    fn add_edge(&mut self, object: u32, va: u32, vb: u32, normal: [f64; 3], opposite: u32) {
        let (lo, hi) = if va < vb { (va, vb) } else { (vb, va) };
        if let Some(index) = self.edge_map.get(&(object, lo, hi)) {
            let edge = &mut self.edges[*index as usize];
            if edge.normal_b.is_none() {
                edge.normal_b = Some(normal);
                edge.opposite_b = Some(opposite);
            }
            return;
        }
        let index = self.edges.len() as u32;
        self.edges.push(Edge {
            va,
            vb,
            normal_a: normal,
            normal_b: None,
            opposite_b: None,
            object,
        });
        self.edge_map.insert((object, lo, hi), index);
    }

    /// One triangle record out of the upload buffer.
    fn record(&self, index: usize) -> [f32; TRI_STRIDE] {
        let base = index * TRI_STRIDE * 4;
        let mut record = [0f32; TRI_STRIDE];
        for (slot, value) in record.iter_mut().enumerate() {
            let at = base + slot * 4;
            let mut bytes = [0u8; 4];
            bytes.copy_from_slice(&self.input[at..at + 4]);
            *value = f32::from_le_bytes(bytes);
        }
        record
    }

    fn setup_triangles(&mut self, count: usize) {
        self.tri_count = count;
        self.world.clear();
        self.world.reserve(count * 9);
        for i in 0..count {
            let values = self.record(i);
            let value = |slot: usize| values[slot];
            let a = [value(0) as f64, value(1) as f64, value(2) as f64];
            let b = [value(3) as f64, value(4) as f64, value(5) as f64];
            let c = [value(6) as f64, value(7) as f64, value(8) as f64];
            let normal = [value(9) as f64, value(10) as f64, value(11) as f64];
            let object = value(15).max(0.0) as u32;
            for component in [a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]] {
                self.world.push(component as f32);
            }
            if !self.edge_colors.contains_key(&object) {
                let color = [
                    value(12) as f64 * 0.18,
                    value(13) as f64 * 0.18,
                    value(14) as f64 * 0.22,
                    0.85,
                ];
                self.edge_colors.insert(object, color);
            }
            // Skip triangles that only exist because a ring collapsed: they
            // carry no surface and produce a starburst of edges at a pole.
            let area = {
                let u = sub(b, a);
                let v = sub(c, a);
                let cx = u[1] * v[2] - u[2] * v[1];
                let cy = u[2] * v[0] - u[0] * v[2];
                let cz = u[0] * v[1] - u[1] * v[0];
                (cx * cx + cy * cy + cz * cz).sqrt()
            };
            if area < 1e-4 * 100.0 {
                continue;
            }
            let va = self.vertex(object, a);
            let vb = self.vertex(object, b);
            let vc = self.vertex(object, c);
            self.add_edge(object, va, vb, normal, vc);
            self.add_edge(object, vb, vc, normal, va);
            self.add_edge(object, vc, va, normal, vb);

            for index in [va, vb, vc] {
                let vertex = &mut self.verts[index as usize];
                vertex.normal[0] += normal[0];
                vertex.normal[1] += normal[1];
                vertex.normal[2] += normal[2];
            }
            let base = [value(12) as f64, value(13) as f64, value(14) as f64];
            self.tints.push(([va, vb, vc], base, normal));
        }

        // Smooth shading: every corner takes the average normal of its faces,
        // so a sphere shows a gradient instead of one step per triangle.
        for i in 0..self.tints.len() {
            let (indices, base, face) = self.tints[i];
            let mut colors = [(0u8, 0u8, 0u8); 3];
            for (slot, index) in indices.iter().enumerate() {
                let mut normal = unit(self.verts[*index as usize].normal);
                if normal[0] == 0.0 && normal[1] == 0.0 && normal[2] == 0.0 {
                    normal = face;
                }
                let tint = self.shade(normal);
                colors[slot] = (
                    to_u8(base[0] * tint),
                    to_u8(base[1] * tint),
                    to_u8(base[2] * tint),
                );
            }
            self.draw.push((indices, colors));
        }
    }

    fn shade(&self, normal: [f64; 3]) -> f64 {
        // Two-sided lighting: interior winding should never turn a face black.
        let facing = if dot(normal, self.view) > 0.0 {
            normal
        } else {
            [-normal[0], -normal[1], -normal[2]]
        };
        let light = dot(facing, self.light).max(0.0);
        // Soft key light: the side turned away stays readable instead of
        // falling into dark patches next to another body.
        0.60 + light * 0.40
    }

        fn fill_triangle(&mut self, p: [(f32, f32, f32); 3], colors: [(f32, f32, f32); 3]) {
        let width = self.width;
        let (p0, p1, p2) = (p[0], p[1], p[2]);
        let area = (p1.0 - p0.0) * (p2.1 - p0.1) - (p2.0 - p0.0) * (p1.1 - p0.1);
        if !area.is_finite() || area.abs() < 1e-6 {
            return;
        }
        let inv = 1.0 / area;
        let min_x = p0.0.min(p1.0).min(p2.0).floor().max(0.0);
        let max_x = p0.0.max(p1.0).max(p2.0).ceil().min(width as f32 - 1.0);
        let min_y = p0.1.min(p1.1).min(p2.1).floor().max(0.0);
        let max_y = p0.1.max(p1.1).max(p2.1).ceil().min(self.height as f32 - 1.0);
        if max_x < min_x || max_y < min_y {
            return;
        }
        let (x_end, y_end) = (max_x as usize, max_y as usize);
        let (x_start, y_start) = (min_x as usize, min_y as usize);
        let px0 = x_start as f32 + 0.5;
        let py0 = y_start as f32 + 0.5;
        // Barycentric weights of the first pixel and their steps, so the inner
        // loop only adds instead of multiplying again for every pixel.
        let mut w0 = ((p1.0 - px0) * (p2.1 - py0) - (p2.0 - px0) * (p1.1 - py0)) * inv;
        let mut w1 = ((p2.0 - px0) * (p0.1 - py0) - (p0.0 - px0) * (p2.1 - py0)) * inv;
        let step_x0 = (p1.1 - p2.1) * inv;
        let step_x1 = (p2.1 - p0.1) * inv;
        let step_y0 = (p2.0 - p1.0) * inv;
        let step_y1 = (p0.0 - p2.0) * inv;

        for y in y_start..=y_end {
            // Clip the row to the part where the triangle really is: the three
            // weights are linear in x, so each one gives a simple bound.
            let mut lo = x_start as f32;
            let mut hi = x_end as f32;
            let mut valid = true;
            for (weight, step) in [(w0, step_x0), (w1, step_x1), (1.0 - w0 - w1, -step_x0 - step_x1)] {
                if step.abs() < 1e-9 {
                    if weight < 0.0 {
                        valid = false;
                    }
                    continue;
                }
                let crossing = x_start as f32 - weight / step;
                if step > 0.0 {
                    lo = lo.max(crossing.floor());
                } else {
                    hi = hi.min(crossing.ceil());
                }
            }
            if !valid || hi < lo {
                w0 += step_y0;
                w1 += step_y1;
                continue;
            }
            let first = lo as usize;
            let last = hi as usize;
            let advance = (first - x_start) as f32;
            let mut a = w0 + advance * step_x0;
            let mut b = w1 + advance * step_x1;
            let row = y * width;
            for x in first..=last {
                let c = 1.0 - a - b;
                if a >= 0.0 && b >= 0.0 && c >= 0.0 {
                    let invz = a * p0.2 + b * p1.2 + c * p2.2;
                    let index = row + x;
                    if invz > self.depth[index] {
                        self.depth[index] = invz;
                        let o = index * 4;
                        self.color[o] = (a * colors[0].0 + b * colors[1].0 + c * colors[2].0)
                            .round() as u8;
                        self.color[o + 1] = (a * colors[0].1 + b * colors[1].1 + c * colors[2].1)
                            .round() as u8;
                        self.color[o + 2] = (a * colors[0].2 + b * colors[1].2 + c * colors[2].2)
                            .round() as u8;
                        self.color[o + 3] = 255;
                    }
                }
                a += step_x0;
                b += step_x1;
            }
            w0 += step_y0;
            w1 += step_y1;
        }
    }

    fn fill(&mut self) {
        if self.wireframe {
            return;
        }
        for i in 0..self.draw.len() {
            let (indices, color) = self.draw[i];
            let (pa, pb, pc) = (
                self.verts[indices[0] as usize],
                self.verts[indices[1] as usize],
                self.verts[indices[2] as usize],
            );
            if !pa.ok || !pb.ok || !pc.ok {
                continue;
            }
            let colors = [
                (color[0].0 as f32, color[0].1 as f32, color[0].2 as f32),
                (color[1].0 as f32, color[1].1 as f32, color[1].2 as f32),
                (color[2].0 as f32, color[2].1 as f32, color[2].2 as f32),
            ];
            self.fill_triangle([pa.screen, pb.screen, pc.screen], colors);
        }
    }

    fn blend_pixel(&mut self, index: usize, rgba: [f64; 4]) {
        let o = index * 4;
        let sa = rgba[3];
        if sa <= 0.0 {
            return;
        }
        let da = self.color[o + 3] as f64 / 255.0;
        let out = sa + da * (1.0 - sa);
        if out <= 0.0 {
            return;
        }
        for c in 0..3 {
            let value = (rgba[c] * sa + self.color[o + c] as f64 * da * (1.0 - sa)) / out;
            self.color[o + c] = to_u8(value);
        }
        self.color[o + 3] = to_u8(out * 255.0);
    }

    fn draw_line(&mut self, a: (f32, f32, f32), b: (f32, f32, f32), rgba: [f64; 4]) {
        let width = self.width as i32;
        let height = self.height as i32;
        let dx = b.0 - a.0;
        let dy = b.1 - a.1;
        let steps = dx.abs().max(dy.abs()).ceil();
        if !steps.is_finite() || steps <= 0.0 {
            return;
        }
        let length = (dx * dx + dy * dy).sqrt();
        if length < 1e-3 {
            return;
        }
        // Two passes along the line, side by side, give the wider outline.
        let normal_x = -dy / length;
        let normal_y = dx / length;
        let spread = (EDGE_WIDTH - 1.0) * 0.5;
        for pass in 0..2 {
        let offset = if pass == 0 { spread } else { -spread };
        let count = steps as i32;
        for step in 0..=count {
            let t = step as f32 / count as f32;
            let fx = a.0 + dx * t + normal_x * offset;
            let fy = a.1 + dy * t + normal_y * offset;
            let x0 = fx.floor();
            let y0 = fy.floor();
            let tx = (fx - x0) as f64;
            let ty = (fy - y0) as f64;
            let invz = a.2 + (b.2 - a.2) * t;
            // The four pixels around the point get the part of the line they
            // cover, so the outline does not step on the pixel grid.
            for (ox, oy, weight) in [
                (0, 0, (1.0 - tx) * (1.0 - ty)),
                (1, 0, tx * (1.0 - ty)),
                (0, 1, (1.0 - tx) * ty),
                (1, 1, tx * ty),
            ] {
                if weight <= 0.002 {
                    continue;
                }
                let x = x0 as i32 + ox;
                let y = y0 as i32 + oy;
                if x < 0 || y < 0 || x >= width || y >= height {
                    continue;
                }
                let index = (y * width + x) as usize;
                let surface = self.depth[index];
                // Small tolerance so a line on its own surface stays visible,
                // while a line behind another body is hidden.
                if surface != 0.0 && (invz as f64) < surface as f64 * 0.997 {
                    continue;
                }
                let alpha = rgba[3] * weight;
                self.blend_pixel(index, [rgba[0], rgba[1], rgba[2], alpha]);
            }
        }
        }
    }

    /// Border of a body that another coplanar triangle already covers: this
    /// only happens on boolean and clipped meshes, where a split leaves a
    /// boundary in the middle of a flat surface.
    fn covered_boundary(&self, a: (f32, f32, f32), b: (f32, f32, f32)) -> bool {
        let mx = (a.0 + b.0) * 0.5;
        let my = (a.1 + b.1) * 0.5;
        let invz = (a.2 + b.2) * 0.5;
        let mut nx = -(b.1 - a.1);
        let mut ny = b.0 - a.0;
        let length = (nx * nx + ny * ny).sqrt();
        if length < 1e-3 {
            return false;
        }
        nx = nx / length * 2.5;
        ny = ny / length * 2.5;
        let mut covered = 0;
        for side in [-1.0f32, 1.0f32] {
            let x = (mx + nx * side).round() as i32;
            let y = (my + ny * side).round() as i32;
            if x < 0 || y < 0 || x >= self.width as i32 || y >= self.height as i32 {
                return false;
            }
            let surface = self.depth[(y as usize) * self.width + x as usize];
            if surface == 0.0 {
                return false;
            }
            if (invz as f64) < surface as f64 * 0.99 {
                return false;
            }
            covered += 1;
        }
        covered == 2
    }

    /// Distance of the opposite corner of the neighbouring triangle from the
    /// plane of the first one; tells a coplanar seam from a real fold.
    fn plane_error(&self, index: usize) -> f64 {
        let edge = &self.edges[index];
        let corner = match edge.opposite_b {
            Some(corner) => self.verts[corner as usize].pos,
            None => return f64::INFINITY,
        };
        let a = self.verts[edge.va as usize].pos;
        let distance = dot(edge.normal_a, sub(corner, a)).abs();
        let scale = (a[0] * a[0] + a[1] * a[1] + a[2] * a[2]).sqrt().max(1.0);
        distance / scale
    }

    fn edges(&mut self) {
        let forward = self.cam.forward;
        let mut lines: Vec<((f32, f32, f32), (f32, f32, f32), [f64; 4])> = Vec::new();

        for i in 0..self.edges.len() {
            let edge = &self.edges[i];
            let va = self.verts[edge.va as usize];
            let vb = self.verts[edge.vb as usize];
            if !va.ok || !vb.ok {
                continue;
            }
            let color = self
                .edge_colors
                .get(&edge.object)
                .copied()
                .unwrap_or([0.2, 0.2, 0.22, 0.85]);
            if self.wireframe {
                lines.push((va.screen, vb.screen, color));
                continue;
            }
            let front_a = dot(edge.normal_a, forward) < 0.0;
            let front_b = match edge.normal_b {
                Some(normal) => dot(normal, forward) < 0.0,
                None => front_a,
            };
            // Hide the edges that only belong to faces turned away from the camera.
            if !front_a && !front_b {
                continue;
            }
            let boundary = edge.normal_b.is_none();
            let mut coplanar = false;
            let mut crease = false;
            if let Some(normal_b) = edge.normal_b {
                let normal_dot = dot(edge.normal_a, normal_b);
                coplanar = normal_dot.abs() > 0.9995 && self.plane_error(i) < 1e-3;
                // Align the normals first: a flipped winding is not a crease.
                let aligned = if normal_dot < 0.0 {
                    [-normal_b[0], -normal_b[1], -normal_b[2]]
                } else {
                    normal_b
                };
                crease = !coplanar && dot(edge.normal_a, aligned) < 0.88;
            }
            let silhouette = !coplanar && front_a != front_b;
            if !boundary && !silhouette && !crease {
                continue;
            }
            let dx = vb.screen.0 - va.screen.0;
            let dy = vb.screen.1 - va.screen.1;
            // Sub-pixel fragments only add noise to silhouettes on dense meshes.
            if (dx * dx + dy * dy).sqrt() < 0.6 {
                continue;
            }
            if boundary && self.covered_boundary(va.screen, vb.screen) {
                continue;
            }
            lines.push((va.screen, vb.screen, color));
        }

        for (a, b, color) in lines {
            self.draw_line(a, b, color);
        }
    }
}

thread_local! {
    static STATE: RefCell<State> = RefCell::new(State::new());
}

/// Starts a frame and clears the colour and depth buffers.
#[no_mangle]
pub extern "C" fn scene_begin(width: usize, height: usize, wireframe: u32) {
    STATE.with(|state| state.borrow_mut().begin(width, height, wireframe != 0));
}

/// Camera and light, 23 floats: eye, right, up, forward, focal, scale, ortho,
/// cx, cy, light, view.
#[no_mangle]
pub extern "C" fn scene_setup(ptr: *const f32) {
    if ptr.is_null() {
        return;
    }
    let values = unsafe { std::slice::from_raw_parts(ptr, 23) };
    STATE.with(|state| state.borrow_mut().set_camera(values));
}

/// Hands out the upload buffer for the triangle records.
#[no_mangle]
pub extern "C" fn input_ptr(bytes: usize) -> *mut u8 {
    STATE.with(|state| {
        let mut state = state.borrow_mut();
        state.input.resize(bytes, 0);
        state.input.as_mut_ptr()
    })
}

/// Reads the triangles from the upload buffer: screen setup and edge list.
#[no_mangle]
pub extern "C" fn scene_tris(count: usize) {
    STATE.with(|state| state.borrow_mut().setup_triangles(count));
}

/// Fills the triangles, nearest surface wins.
#[no_mangle]
pub extern "C" fn scene_fill() {
    STATE.with(|state| state.borrow_mut().fill());
}

/// Draws the crease and silhouette lines, hidden behind nearer surfaces.
#[no_mangle]
pub extern "C" fn scene_edges() {
    STATE.with(|state| state.borrow_mut().edges());
}

/// RGBA pixels of the finished frame.
#[no_mangle]
pub extern "C" fn pixels_ptr() -> *mut u8 {
    STATE.with(|state| state.borrow_mut().color.as_mut_ptr())
}
