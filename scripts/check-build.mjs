import { statSync } from "node:fs";
import { join } from "node:path";

const web = join("apps/web", process.env.POM_NEXT_DIST_DIR || "out");
const outputs = [
  "packages/db/dist/index.js",
  "apps/api/dist/apps/api/src/server.js",
  join(web, "index.html"),
  join(web, "account/index.html"),
  join(web, "settings/index.html"),
];

for (const file of outputs) {
  const info = statSync(file, { throwIfNoEntry: false });
  if (!info?.isFile() || !info.size) {
    throw new Error(`Missing or empty build output: ${file}`);
  }
}
console.log("Verified database and API entry points and static HTML pages.");
