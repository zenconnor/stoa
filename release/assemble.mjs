// Assembles the publishable npm package into ./dist-npm — the ONLY thing ever
// published. Local development never touches this; run it deliberately when you
// want to cut a release:
//
//   node release/assemble.mjs            # build + stage dist-npm/
//   npm publish ./dist-npm               # then publish (or --dry-run first)
//
// The repo's own package.json stays `private` so the repo can never be
// published directly. The publish manifest is generated here from
// release/package.tpl.json + the version in the root package.json.

import { spawnSync } from "node:child_process";
import { cp, mkdir, readFile, rm, writeFile, access, chmod } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const release = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(release, "..");
const web = path.join(root, "web");
const standalone = path.join(web, ".next", "standalone");
const dist = path.join(root, "dist-npm");

const exists = (p) => access(p).then(() => true).catch(() => false);
const log = (m) => console.log(`[assemble] ${m}`);

function run(cmd, args, cwd) {
  const r = spawnSync(cmd, args, { cwd, stdio: "inherit" });
  if (r.status !== 0) {
    console.error(`[assemble] "${cmd} ${args.join(" ")}" failed`);
    process.exit(1);
  }
}

// 1. Build the standalone server.
log("building web (next build, standalone)…");
run("npm", ["run", "build"], web);

// 2. Copy static assets into the standalone bundle (Next doesn't do this).
log("copying static assets into the standalone bundle…");
await cp(path.join(web, ".next", "static"), path.join(standalone, ".next", "static"), {
  recursive: true,
});
if (await exists(path.join(web, "public"))) {
  await cp(path.join(web, "public"), path.join(standalone, "public"), { recursive: true });
}

// 3. Stage dist-npm/ from scratch.
log("staging dist-npm/…");
await rm(dist, { recursive: true, force: true });
await mkdir(path.join(dist, "web", ".next"), { recursive: true });

await cp(standalone, path.join(dist, "web", ".next", "standalone"), { recursive: true });

// Ship the whole bin/ — stoa.js plus its skills.js + postinstall.js helpers.
await cp(path.join(release, "bin"), path.join(dist, "bin"), { recursive: true });
await chmod(path.join(dist, "bin", "stoa.js"), 0o755);

// Bundle the Claude Code skill so the CLI can install it on first run.
await cp(path.join(root, "skills"), path.join(dist, "skills"), { recursive: true });

// Bundle the starter templates for `stoa init`.
await cp(path.join(root, "templates"), path.join(dist, "templates"), { recursive: true });

for (const f of ["README.md", "LICENSE", "CHANGELOG.md"]) {
  if (await exists(path.join(root, f))) await cp(path.join(root, f), path.join(dist, f));
}

// 4. Generate the publish manifest (template + version from the root manifest).
const tpl = JSON.parse(await readFile(path.join(release, "package.tpl.json"), "utf-8"));
const rootPkg = JSON.parse(await readFile(path.join(root, "package.json"), "utf-8"));
const manifest = { name: tpl.name, version: rootPkg.version, ...tpl };
await writeFile(path.join(dist, "package.json"), JSON.stringify(manifest, null, 2) + "\n");

log(`done — dist-npm/ ready (${manifest.name}@${manifest.version}).`);
console.log("\n  Inspect:  npm pack --dry-run ./dist-npm");
console.log("  Publish:  npm publish ./dist-npm\n");
