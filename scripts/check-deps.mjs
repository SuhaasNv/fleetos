// ADR-0011 dependency rule: packages/* never depend on services/* or apps/*,
// and no service or app depends on another service or app.
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const groups = ['apps', 'services', 'packages'];
const depFields = [
  'dependencies',
  'devDependencies',
  'peerDependencies',
  'optionalDependencies',
];

const workspaces = [];
for (const group of groups) {
  const dir = join(root, group);
  if (!existsSync(dir)) continue;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const file = join(dir, entry.name, 'package.json');
    if (entry.isDirectory() && existsSync(file)) {
      workspaces.push({
        group,
        file: `${group}/${entry.name}/package.json`,
        pkg: JSON.parse(readFileSync(file, 'utf8')),
      });
    }
  }
}

const groupOf = new Map(workspaces.map((w) => [w.pkg.name, w.group]));
const errors = [];

for (const { group, file, pkg } of workspaces) {
  for (const field of depFields) {
    for (const dep of Object.keys(pkg[field] ?? {})) {
      const depGroup = groupOf.get(dep);
      if (!depGroup || depGroup === 'packages') continue;
      errors.push(
        `${file}: ${group} package depends on ${depGroup} "${dep}" (${field})`,
      );
    }
  }
}

if (errors.length > 0) {
  console.error(`Dependency rule violated (ADR-0011):\n${errors.join('\n')}`);
  process.exit(1);
}
console.log(`Dependency rule OK (${workspaces.length} workspaces checked).`);
