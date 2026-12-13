//! Pixel kernels for the Pix image editor, built to WebAssembly.
//!
//! The JavaScript code in `src/pics/ops.ts` is the reference: every function
//! here repeats its arithmetic in the same order, so the picture does not
//! change when the wasm module takes over.
//!
//! There are no dependencies and no wasm-bindgen: the module exports plain C
//! functions, and `src/pics/wasm.ts` copies the pixel buffer in and out.

use std::alloc::{alloc as sys_alloc, dealloc as sys_dealloc, Layout};

/// Reserves `len` bytes inside the wasm memory and returns the pointer.
#[no_mangle]
pub extern "C" fn alloc(len: usize) -> *mut u8 {
    if len == 0 {
        return std::ptr::null_mut();
    }
    unsafe { sys_alloc(Layout::from_size_align_unchecked(len, 1)) }
}

/// Gives the bytes from [`alloc`] back.
#[no_mangle]
pub extern "C" fn dealloc(ptr: *mut u8, len: usize) {
    if ptr.is_null() || len == 0 {
        return;
    }
    unsafe { sys_dealloc(ptr, Layout::from_size_align_unchecked(len, 1)) }
}

/// Same result as a write into a `Uint8ClampedArray`: clamp, then round half
/// to even.
#[inline]
fn to_u8(value: f64) -> u8 {
    if value.is_nan() {
        return 0;
    }
    let rounded = value.round_ties_even();
    if rounded <= 0.0 {
        0
    } else if rounded >= 255.0 {
        255
    } else {
        rounded as u8
    }
}

#[inline]
fn clamped(value: f64) -> f64 {
    if value < 0.0 {
        0.0
    } else if value > 255.0 {
        255.0
    } else {
        value
    }
}

/// Blurs every row in place. The window sum moves by one pixel per step, so the
/// cost does not grow with the radius. Integer sums keep the result identical to
/// adding the whole window pixel by pixel, like the JavaScript version does.
fn blur_rows(
    data: &mut [u8],
    width: usize,
    height: usize,
    radius: usize,
    row: &mut [u8],
    table: &[u8],
) {
    let last_x = width - 1;
    let line = width * 4;
    for y in 0..height {
        let base = y * line;
        row[..line].copy_from_slice(&data[base..base + line]);
        let mut sum = [0u32; 4];
        for d in 0..=radius * 2 {
            let px = (d.saturating_sub(radius)).min(last_x);
            for c in 0..4 {
                sum[c] += row[px * 4 + c] as u32;
            }
        }
        for x in 0..width {
            let o = base + x * 4;
            for c in 0..4 {
                data[o + c] = table[sum[c] as usize];
            }
            if x < last_x {
                let add = (x + 1 + radius).min(last_x);
                let sub = x.saturating_sub(radius);
                for c in 0..4 {
                    sum[c] = sum[c] + row[add * 4 + c] as u32 - row[sub * 4 + c] as u32;
                }
            }
        }
    }
}

/// Copies the pixels with width and height swapped, in small tiles so both
/// buffers stay in the cache. This turns a vertical pass into a row pass.
fn transpose(src: &[u8], dst: &mut [u8], width: usize, height: usize) {
    const TILE: usize = 32;
    let mut by = 0;
    while by < height {
        let y_end = (by + TILE).min(height);
        let mut bx = 0;
        while bx < width {
            let x_end = (bx + TILE).min(width);
            for y in by..y_end {
                for x in bx..x_end {
                    let s = (y * width + x) * 4;
                    let d = (x * height + y) * 4;
                    dst[d..d + 4].copy_from_slice(&src[s..s + 4]);
                }
            }
            bx += TILE;
        }
        by += TILE;
    }
}

/// Three box passes (horizontal, vertical) that approximate a Gaussian.
fn box_blur_core(data: &mut [u8], width: usize, height: usize, radius: usize) {
    if radius == 0 || width == 0 || height == 0 {
        return;
    }
    let longest = width.max(height);
    let mut row = vec![0u8; longest * 4];
    let mut turned = vec![0u8; data.len()];
    // One division per possible window sum instead of one per pixel.
    let n = (radius * 2 + 1) as f64;
    let mut table = vec![0u8; 255 * (radius * 2 + 1) + 1];
    for (sum, slot) in table.iter_mut().enumerate() {
        *slot = to_u8(sum as f64 / n);
    }

    for _pass in 0..3 {
        blur_rows(data, width, height, radius, &mut row, &table);
        transpose(data, &mut turned, width, height);
        blur_rows(&mut turned, height, width, radius, &mut row, &table);
        transpose(&turned, data, height, width);
    }
}

/// Box blur of the whole RGBA buffer.
#[no_mangle]
pub extern "C" fn box_blur(ptr: *mut u8, len: usize, width: usize, height: usize, radius: usize) {
    let need = width * height * 4;
    if ptr.is_null() || len < need {
        return;
    }
    let data = unsafe { std::slice::from_raw_parts_mut(ptr, need) };
    box_blur_core(data, width, height, radius);
}

/// Kernel convolution with clamped edges, then a blend back to the original
/// by `amount` (1 keeps the convolved picture).
#[no_mangle]
pub extern "C" fn convolve(
    ptr: *mut u8,
    len: usize,
    width: usize,
    height: usize,
    kernel: *const f32,
    side: usize,
    divisor: f64,
    offset: f64,
    amount: f64,
) {
    let need = width * height * 4;
    if ptr.is_null() || kernel.is_null() || len < need || side == 0 || width == 0 || height == 0 {
        return;
    }
    let data = unsafe { std::slice::from_raw_parts_mut(ptr, need) };
    let src: Vec<u8> = data.to_vec();
    let kernel = unsafe { std::slice::from_raw_parts(kernel, side * side) };
    let half = side / 2;

    for y in 0..height {
        for x in 0..width {
            let mut r = 0.0f64;
            let mut g = 0.0f64;
            let mut b = 0.0f64;
            for ky in 0..side {
                let py = (y + ky).saturating_sub(half).min(height - 1);
                for kx in 0..side {
                    let px = (x + kx).saturating_sub(half).min(width - 1);
                    let i = (py * width + px) * 4;
                    let weight = kernel[ky * side + kx] as f64;
                    r += src[i] as f64 * weight;
                    g += src[i + 1] as f64 * weight;
                    b += src[i + 2] as f64 * weight;
                }
            }
            // The offset is added after the rounding, like the two steps in
            // the JavaScript version (convolve, then each pixel plus offset).
            let mut out = [to_u8(r / divisor), to_u8(g / divisor), to_u8(b / divisor)];
            if offset != 0.0 {
                out = out.map(|v| to_u8(v as f64 + offset));
            }
            let o = (y * width + x) * 4;
            data[o] = out[0];
            data[o + 1] = out[1];
            data[o + 2] = out[2];
            data[o + 3] = src[o + 3];
        }
    }

    if amount != 1.0 {
        for i in 0..need {
            data[i] = to_u8(src[i] as f64 + (data[i] as f64 - src[i] as f64) * amount);
        }
    }
}

/// Unsharp mask: blurred copy, then the difference added back.
#[no_mangle]
pub extern "C" fn unsharp(ptr: *mut u8, len: usize, width: usize, height: usize, radius: usize, amount: f64) {
    let need = width * height * 4;
    if ptr.is_null() || len < need || width == 0 || height == 0 {
        return;
    }
    let data = unsafe { std::slice::from_raw_parts_mut(ptr, need) };
    let mut blurred: Vec<u8> = data.to_vec();
    box_blur_core(&mut blurred, width, height, radius);
    // Alpha stays as it is, like the JavaScript version.
    for i in (0..need).step_by(4) {
        for c in 0..3 {
            let base = data[i + c] as f64;
            data[i + c] = to_u8(base + amount * (base - blurred[i + c] as f64));
        }
    }
}

/// Sobel edges. `mode` 0 keeps the gradient as grey, `mode` 1 turns it into a
/// black-and-white outline against `threshold`.
#[no_mangle]
pub extern "C" fn edges(
    ptr: *mut u8,
    len: usize,
    width: usize,
    height: usize,
    mode: u32,
    threshold: f64,
) {
    let need = width * height * 4;
    if ptr.is_null() || len < need || width == 0 || height == 0 {
        return;
    }
    let data = unsafe { std::slice::from_raw_parts_mut(ptr, need) };
    let pixels = width * height;
    // Every luma value is read before the first pixel is written, so no copy
    // of the image is needed.
    let mut luma = vec![0.0f32; pixels];
    for p in 0..pixels {
        let i = p * 4;
        luma[p] = (0.299 * data[i] as f64 + 0.587 * data[i + 1] as f64 + 0.114 * data[i + 2] as f64) as f32;
    }
    let gx: [f64; 9] = [-1.0, 0.0, 1.0, -2.0, 0.0, 2.0, -1.0, 0.0, 1.0];
    let gy: [f64; 9] = [-1.0, -2.0, -1.0, 0.0, 0.0, 0.0, 1.0, 2.0, 1.0];

    for y in 0..height {
        for x in 0..width {
            let mut sx = 0.0f64;
            let mut sy = 0.0f64;
            for ky in 0..3 {
                let py = (y + ky).saturating_sub(1).min(height - 1);
                for kx in 0..3 {
                    let px = (x + kx).saturating_sub(1).min(width - 1);
                    let v = luma[py * width + px] as f64;
                    sx += v * gx[ky * 3 + kx];
                    sy += v * gy[ky * 3 + kx];
                }
            }
            let value = sx.hypot(sy) as f32 as f64;
            let i = (y * width + x) * 4;
            if mode == 0 {
                let v = to_u8(value);
                data[i] = v;
                data[i + 1] = v;
                data[i + 2] = v;
            } else {
                let v = if clamped(value) > threshold { 0 } else { 255 };
                data[i] = v;
                data[i + 1] = v;
                data[i + 2] = v;
            }
        }
    }
}
