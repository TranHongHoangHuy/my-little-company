import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

const srcWasm = path.join(projectRoot, 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm');
const destDir = path.join(projectRoot, 'public', 'assets');
const destWasm = path.join(destDir, 'sql-wasm.wasm');

if (fs.existsSync(srcWasm)) {
  fs.mkdirSync(destDir, { recursive: true });
  fs.copyFileSync(srcWasm, destWasm);
  console.log(`Copied sql-wasm.wasm to ${destWasm}`);
} else {
  console.warn(`Warning: ${srcWasm} not found yet.`);
}
