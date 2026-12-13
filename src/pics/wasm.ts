import wasmUrl from './pix.wasm?url';

/**
 * The pixel kernels from `pix-rs`, built to WebAssembly with
 * `npm run wasm`. When the module is not loaded (or fails), the JavaScript
 * code in `ops.ts` does the work instead, so the editor always runs.
 */
export interface PixWasmExports {
  memory: WebAssembly.Memory;
  alloc: (len: number) => number;
  dealloc: (ptr: number, len: number) => void;
  box_blur: (ptr: number, len: number, width: number, height: number, radius: number) => void;
  convolve: (
    ptr: number,
    len: number,
    width: number,
    height: number,
    kernel: number,
    side: number,
    divisor: number,
    offset: number,
    amount: number,
  ) => void;
  unsharp: (
    ptr: number,
    len: number,
    width: number,
    height: number,
    radius: number,
    amount: number,
  ) => void;
  edges: (
    ptr: number,
    len: number,
    width: number,
    height: number,
    mode: number,
    threshold: number,
  ) => void;
}

let kernels: PixWasmExports | null = null;
let loading: Promise<PixWasmExports | null> | null = null;

/** The loaded kernels, or null while the module is still loading. */
export function pixWasm(): PixWasmExports | null {
  return kernels;
}

function loadPixWasm(): Promise<PixWasmExports | null> {
  if (!loading) {
    loading = (async () => {
      try {
        const response = await fetch(wasmUrl);
        if (!response.ok) return null;
        const bytes = await response.arrayBuffer();
        const { instance } = await WebAssembly.instantiate(bytes, {});
        kernels = instance.exports as unknown as PixWasmExports;
        return kernels;
      } catch {
        return null;
      }
    })();
  }
  return loading;
}

/** Copies the image into the wasm memory, runs `run`, copies it back. */
function run(
  image: ImageData,
  fn: (wasm: PixWasmExports, ptr: number, len: number) => void,
): boolean {
  const wasm = pixWasm();
  if (!wasm) return false;
  const len = image.data.length;
  const ptr = wasm.alloc(len);
  if (!ptr) return false;
  try {
    new Uint8Array(wasm.memory.buffer, ptr, len).set(image.data);
    fn(wasm, ptr, len);
    image.data.set(new Uint8Array(wasm.memory.buffer, ptr, len));
    return true;
  } finally {
    wasm.dealloc(ptr, len);
  }
}

export function wasmBoxBlur(image: ImageData, radius: number): boolean {
  return run(image, (wasm, ptr, len) =>
    wasm.box_blur(ptr, len, image.width, image.height, radius),
  );
}

export function wasmConvolve(
  image: ImageData,
  kernel: number[],
  divisor: number,
  offset: number,
  amount: number,
): boolean {
  const wasm = pixWasm();
  if (!wasm) return false;
  const side = Math.round(Math.sqrt(kernel.length));
  const bytes = Float32Array.from(kernel);
  const kernelPtr = wasm.alloc(bytes.byteLength);
  if (!kernelPtr) return false;
  try {
    new Float32Array(wasm.memory.buffer, kernelPtr, bytes.length).set(bytes);
    return run(image, (mod, ptr, len) =>
      mod.convolve(
        ptr,
        len,
        image.width,
        image.height,
        kernelPtr,
        side,
        divisor,
        offset,
        amount,
      ),
    );
  } finally {
    wasm.dealloc(kernelPtr, bytes.byteLength);
  }
}

export function wasmUnsharp(image: ImageData, radius: number, amount: number): boolean {
  return run(image, (wasm, ptr, len) =>
    wasm.unsharp(ptr, len, image.width, image.height, radius, amount),
  );
}

export function wasmEdges(image: ImageData, mode: 0 | 1, threshold: number): boolean {
  return run(image, (wasm, ptr, len) =>
    wasm.edges(ptr, len, image.width, image.height, mode, threshold),
  );
}

/* The module loads once per page, in the background. */
void loadPixWasm();
