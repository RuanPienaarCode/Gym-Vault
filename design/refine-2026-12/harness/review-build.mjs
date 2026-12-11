import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import * as esbuild from 'esbuild';
const here = dirname(fileURLToPath(import.meta.url));
writeFileSync(join(here, 'gym.css'), readFileSync(join(here, '..', 'styles.css'), 'utf8'));
await esbuild.build({
  entryPoints: [join(here, 'review-entry.js')], outfile: join(here, 'review-bundle.js'),
  bundle: true, format: 'iife', platform: 'browser', target: 'safari15',
  alias: { obsidian: join(here, 'review-stub.js') }, logLevel: 'info',
});
