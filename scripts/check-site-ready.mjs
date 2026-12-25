// Says what is still missing before the website may go to its public address. Settings: apps/site/src/config.ts
import { site } from '../apps/site/src/config.ts';

const missing = [
  !site.url && 'site.url: the final address. Browsers tie projects to it, so choose it before inviting people',
  !site.contactEmail && 'site.contactEmail: shown on the privacy page',
  site.privacyIsDraft && 'site.privacyIsDraft: read and approve the privacy page, then set it to false',
].filter(Boolean);

if (missing.length) {
  console.log(`Not ready for the public address. Missing in apps/site/src/config.ts:\n${missing.map((item) => `- ${item}`).join('\n')}`);
  process.exitCode = 1;
} else console.log('Ready for the public address.');
