import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildOpenApiYaml } from './openapi-doc';

void buildOpenApiYaml().then((yaml) =>
  writeFileSync(join(__dirname, '..', 'openapi.yaml'), yaml),
);
