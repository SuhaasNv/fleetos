import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildOpenApiYaml } from '../scripts/openapi-doc';

it('openapi.yaml is up to date with the Zod schemas (run `pnpm --filter @fleetos/identity-service openapi`)', async () => {
  const committed = readFileSync(join(__dirname, '..', 'openapi.yaml'), 'utf8');
  expect(await buildOpenApiYaml()).toBe(committed);
});
