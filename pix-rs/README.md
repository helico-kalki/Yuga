# pix-rs

Pixel kernels for the Pix editor (blur, convolution, unsharp, edges), compiled
to WebAssembly. The JavaScript version in `src/pics/ops.ts` is the reference and
the fallback.

Build and copy the module into the app:

```
npm run wasm
```

The command needs Rust with the `wasm32-unknown-unknown` target
(`rustup target add wasm32-unknown-unknown`). It writes `src/pics/pix.wasm`,
which Vite ships as an asset. `src/pics/wasm.ts` loads it.

There are no dependencies and no wasm-bindgen: the module exports plain C
functions and the TypeScript code copies the pixel buffer in and out.
