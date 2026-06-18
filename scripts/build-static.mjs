import { copyFile, mkdir, rm } from "node:fs/promises";
import { dirname, join } from "node:path";

const files = [
  "index.html",
  "styles.css",
  "script.js",
  "_headers",
  "_redirects",
  "assets/barbershop-hero.png",
];

await rm("dist", { recursive: true, force: true });

for (const file of files) {
  const target = join("dist", file);
  await mkdir(dirname(target), { recursive: true });
  await copyFile(file, target);
}

console.log(`Built ${files.length} static files into dist/`);
