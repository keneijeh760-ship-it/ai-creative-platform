/* global fetch */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, readFileSync } from 'node:fs';
import { mkdir, rename, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const desktop = resolve(fileURLToPath(import.meta.url), '../..');
export const ffmpegBuild = JSON.parse(readFileSync(join(desktop, 'scripts/ffmpeg-build.json'), 'utf8'));

async function sha256(path) {
  const hash = createHash('sha256');
  await pipeline(createReadStream(path), hash);
  return hash.digest('hex');
}

/**
 * Puts the pinned FFmpeg into `target`. The zip is kept in `cache`, or comes from ACP_FFMPEG_ZIP.
 * A file with another checksum stops the build.
 */
export async function prepareFfmpeg(target, cache) {
  let zip = process.env.ACP_FFMPEG_ZIP;
  if (!zip) {
    zip = join(cache, ffmpegBuild.name);
    if (!existsSync(zip)) {
      console.log(`Downloading ${ffmpegBuild.url}`);
      await mkdir(cache, { recursive: true });
      const response = await fetch(ffmpegBuild.url);
      if (!response.ok || !response.body) throw new Error(`FFmpeg download failed with ${response.status}`);
      await pipeline(Readable.fromWeb(response.body), createWriteStream(`${zip}.part`));
      await rename(`${zip}.part`, zip);
    }
  }
  const found = await sha256(zip);
  if (found !== ffmpegBuild.sha256) throw new Error(`${zip} has SHA-256 ${found}, expected ${ffmpegBuild.sha256}. Delete it and try again.`);

  await rm(target, { recursive: true, force: true });
  await mkdir(target, { recursive: true });
  const tar = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe');
  // ffplay, the headers and the import libraries are not needed to run the app.
  const parts = ['*/bin/ffmpeg.exe', '*/bin/ffprobe.exe', '*/bin/*.dll', '*/LICENSE.txt'];
  execFileSync(tar, ['-xf', zip, '-C', target, '--strip-components', '1', ...parts], { stdio: 'inherit' });

  const ffmpeg = join(target, 'bin', 'ffmpeg.exe');
  const version = execFileSync(ffmpeg, ['-hide_banner', '-version'], { encoding: 'utf8' });
  if (/--enable-(gpl|nonfree)\b/.test(version)) throw new Error('This FFmpeg was built with GPL or non-free parts and may not be shipped.');
  const encoders = execFileSync(ffmpeg, ['-hide_banner', '-encoders'], { encoding: 'utf8' });
  for (const name of ['h264_mf', 'aac']) if (!new RegExp(`\\s${name}\\s`).test(encoders)) throw new Error(`This FFmpeg has no ${name} encoder.`);
  return version;
}
