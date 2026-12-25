import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import {
  GenerateImageActivityInput,
  GenerateImageActivityOutput,
  InterpretBriefActivityInput,
  InterpretBriefActivityOutput,
  ProposeTimelineEditsActivityInput,
  ProposeTimelineEditsActivityOutput,
} from '../src/worker';

const outDir = join(__dirname, '..', 'generated');
mkdirSync(outDir, { recursive: true });

const schemas = {
  InterpretBriefActivityInput,
  InterpretBriefActivityOutput,
  GenerateImageActivityInput,
  GenerateImageActivityOutput,
  ProposeTimelineEditsActivityInput,
  ProposeTimelineEditsActivityOutput,
};

for (const [name, schema] of Object.entries(schemas)) {
  const json = z.toJSONSchema(schema, { target: 'draft-2020-12', io: 'output' });
  writeFileSync(join(outDir, `${name}.schema.json`), JSON.stringify(json, null, 2) + '\n');
  console.log(`generated ${name}.schema.json`);
}
