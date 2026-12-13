// Builds the WebAssembly modules of the app and copies them next to the code
// that loads them. Run with `npm run wasm`.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cargo = process.env.CARGO ?? 'cargo';

/** Crate name → where the built module has to go. */
const modules = [
  { crate: 'pix-rs', name: 'pix_rs', target: join('src', 'pics', 'pix.wasm') },
  { crate: 'form-rs', name: 'form_rs', target: join('src', 'form', 'scene.wasm') },
];

for (const module of modules) {
  execFileSync(
    cargo,
    [
      'build',
      '--release',
      '--target',
      'wasm32-unknown-unknown',
      '--manifest-path',
      join(root, module.crate, 'Cargo.toml'),
    ],
    { stdio: 'inherit' },
  );
  const built = join(
    root,
    module.crate,
    'target',
    'wasm32-unknown-unknown',
    'release',
    `${module.name}.wasm`,
  );
  const target = join(root, module.target);
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(built, target);
  console.log(`${module.target} updated`);
}
