// Post-build step for the static demo: Next.js writes segment files as "__next.page/__PAGE__.txt"
// (or "__next.portal/complaints/__PAGE__.txt") but the browser requests the flat names
// "__next.page.__PAGE__.txt" / "__next.portal.complaints.__PAGE__.txt". Copy them to the flat
// names so static hosting (GitHub Pages) answers every request.
import fs from "node:fs";
import path from "node:path";

const root = process.argv[2] ?? ".next-demo";
let copied = 0;

function collect(dir, prefix, outDir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collect(full, `${prefix}.${entry.name}`, outDir);
    else if (entry.name.endsWith(".txt")) {
      const flat = path.join(outDir, `${prefix}.${entry.name}`);
      if (!fs.existsSync(flat)) {
        fs.copyFileSync(full, flat);
        copied++;
      }
    }
  }
}

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name === "_next") continue;
    const full = path.join(dir, entry.name);
    if (entry.name.startsWith("__next.")) collect(full, entry.name, dir);
    else walk(full);
  }
}

walk(root);
console.log(`fix-demo-export: copied ${copied} segment file(s)`);
