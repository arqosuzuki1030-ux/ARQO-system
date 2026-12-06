// Static hosts need the same Three.js modules served by the local Node server.
import { cp, copyFile, mkdir } from 'node:fs/promises';

const output = new URL('../dist/', import.meta.url);
await mkdir(output, { recursive: true });
await cp(new URL('../public/', import.meta.url), output, { recursive: true });
for (const name of ['three.module.js', 'three.core.js']) {
  await copyFile(new URL('../node_modules/three/build/' + name, import.meta.url), new URL(name, output));
}
