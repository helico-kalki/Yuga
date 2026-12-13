# form-rs

3D scene raster for the Form viewport, compiled to WebAssembly. It keeps a
depth buffer, so fills and edge lines are hidden behind whatever stands in
front of them. Bodies shade themselves but do not cast shadows.

Build and copy the module into the app:

```
npm run wasm
```

The command needs Rust with the `wasm32-unknown-unknown` target
(`rustup target add wasm32-unknown-unknown`). It writes `src/form/scene.wasm`,
which Vite ships as an asset. `src/form/scene.ts` loads it and `render.ts` calls
it; while the module loads, the canvas renderer in `render.ts` draws the same
scene.

One frame is: `scene_begin` → `scene_setup` → `scene_tris` → `scene_fill` →
`scene_edges`, then `pixels_ptr` for the finished RGBA image.
