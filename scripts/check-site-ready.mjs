// Says what is still missing before the website may go to its public address. Settings: apps/site/src/config.ts
import { missingForLaunch, site } from '../apps/site/src/config.ts';

const missing = missingForLaunch(site);

if (missing.length) {
  console.log(`Not ready for the public address. Missing in apps/site/src/config.ts:\n${missing.map((item) => `- ${item}`).join('\n')}`);
  process.exitCode = 1;
} else console.log('Ready for the public address.');
