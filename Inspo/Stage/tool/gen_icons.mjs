// Generates lib/data/material_icons.dart from the installed Flutter SDK.
// Run: node tool/gen_icons.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { dirname, join } from 'node:path';

const flutterRoot = JSON.parse(
  execSync('flutter --version --machine', { encoding: 'utf8' }),
).flutterRoot;

const source = readFileSync(
  join(flutterRoot, 'packages/flutter/lib/src/material/icons.dart'),
  'utf8',
);

const re = /static const IconData (\w+) = IconData\((0x[0-9a-fA-F]+), fontFamily: 'MaterialIcons'\);/g;
const entries = [];
const seen = new Set();
let m;
while ((m = re.exec(source)) !== null) {
  let [, name, code] = m;
  // Keep the base glyphs only; outlined/rounded/sharp are near-duplicates.
  if (/(_outlined|_rounded|_sharp)$/.test(name)) continue;
  if (seen.has(name)) continue;
  seen.add(name);
  entries.push([name, code]);
}

entries.sort((a, b) => a[0].localeCompare(b[0]));

let out = `// GENERATED FILE - do not edit by hand.
// Every base Material icon shipped with Flutter, generated from
// packages/flutter/lib/src/material/icons.dart by tool/gen_icons.mjs.
// ${entries.length} icons.
//
// ignore_for_file: constant_identifier_names

import 'package:flutter/widgets.dart';

/// All base Material icons, keyed by their Flutter identifier.
const Map<String, IconData> kMaterialIcons = <String, IconData>{
`;

let currentLetter = '';
for (const [name, code] of entries) {
  const letter = name[0].toUpperCase();
  if (letter !== currentLetter) {
    currentLetter = letter;
    out += `  // ${letter}\n`;
  }
  out += `  '${name}': IconData(${code}, fontFamily: 'MaterialIcons'),\n`;
}
out += '};\n';

const dest = 'lib/data/material_icons.dart';
mkdirSync(dirname(dest), { recursive: true });
writeFileSync(dest, out);
console.log(`Wrote ${dest} with ${entries.length} icons`);
