/*
Takes one video apart, to see how it was edited. For private study: nothing it makes may be put in this repository.

  node scripts/edit-study/study.mjs <TikTok address or video file> [--out <new folder>] [--yt-dlp <path>]
  node scripts/edit-study/study.mjs <folder of an earlier study> --look 3.2-4.4     every frame between two times
  node scripts/edit-study/study.mjs <folder of an earlier study> --frame 3.2        one frame at full size, for fonts

Needs Node 22, and ffmpeg and ffprobe on the PATH. A TikTok address also needs yt-dlp: name it with --yt-dlp or the
EDIT_STUDY_YTDLP variable. It is used without cookies, an account or a browser profile, so a private, region-locked or
login-only video fails. Then save the video by hand and give the file. EDIT_STUDY_HOME is where new folders go.

It makes, in the folder:
  summary.txt        read this first
  report.json        every number
  overview-*.jpg     the whole video, a frame every half second or so, with the time on each
  changes-*.jpg      one row for each cut or transition: the frames before, on and after it
  slow-*.jpg         the same for slow changes. Most are people or a camera that moves, some are long transitions
  timeline.png       from the top: change of the picture, loudness, starts of sounds, beats, zoom. Lines are the changes:
                     red cut, orange busy, blue soft, yellow flash, purple dip to black or white
  spectrogram.png    low sounds at the bottom, high at the top. A whoosh is a smear, a hit is a thin line
  audio.wav          the sound

The numbers are hints. Soft transitions are missed and flashes or quick movements are taken for cuts, so look at the
sheets before writing anything down.
*/
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { analysePicture, analyseSound, compareTimes } from './analyse.mjs';
import { Canvas, kindColor, timelinePicture } from './draw.mjs';

const MAX_SECONDS = 600;
const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

class StudyError extends Error {}

function run(command, args) {
  const done = spawnSync(command, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, windowsHide: true });
  if (done.error) throw new StudyError(`${command} did not start: ${done.error.message}`);
  if (done.status !== 0) throw new StudyError(`${basename(command)} failed:\n${done.stderr.trim().split('\n').slice(-6).join('\n')}`);
  return done.stdout;
}

/** Runs FFmpeg and gives its output in pieces of one size. */
async function pieces(args, size, onPiece) {
  const child = spawn('ffmpeg', ['-v', 'error', '-nostdin', ...args, 'pipe:1'], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let errors = '';
  child.stderr.on('data', (data) => (errors += data));
  const closed = new Promise((done, fail) => child.on('error', fail).on('close', done));
  const piece = Buffer.alloc(size);
  let filled = 0;
  let index = 0;
  for await (const data of child.stdout) {
    for (let at = 0; at < data.length; ) {
      const take = Math.min(size - filled, data.length - at);
      data.copy(piece, filled, at, at + take);
      filled += take;
      at += take;
      if (filled === size) {
        onPiece(piece, index++);
        filled = 0;
      }
    }
  }
  if ((await closed) !== 0) throw new StudyError(`FFmpeg failed:\n${errors.trim()}`);
  return index;
}

function saveCanvas(canvas, file) {
  const done = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${canvas.width}x${canvas.height}`, '-i', 'pipe:0', '-frames:v', '1', '-q:v', '3', file], { input: canvas.data, windowsHide: true });
  if (done.status !== 0) throw new StudyError(`Could not write ${file}: ${done.stderr}`);
}

function tikTokAddress(text) {
  let address;
  try {
    address = new URL(text);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(address.protocol)) return null;
  if (address.protocol !== 'https:' || !/(^|\.)tiktok\.com$/.test(address.hostname)) throw new StudyError('Only https addresses of tiktok.com are fetched. For another video, save it and give the file.');
  if (address.pathname.includes('/photo/')) throw new StudyError('This is a photo post, not a video. Save a screen recording of it and give the file.');
  return address.href;
}

function fetchVideo(address, folder, tool) {
  if (!tool || !existsSync(tool)) throw new StudyError('yt-dlp was not found. Name it with --yt-dlp or EDIT_STUDY_YTDLP, or save the video by hand and give the file.');
  // No settings file, cookies or account of this computer is read.
  const args = ['--ignore-config', '--no-cookies', '--no-cookies-from-browser', '--no-cache-dir', '--no-playlist', '--no-progress', '--max-filesize', '400M', '--match-filters', `duration<=?${MAX_SECONDS}`, '-f', 'b[vcodec^=h264]/bv*+ba/b', '-o', join(folder, 'video.%(ext)s'), '--write-info-json', '--', address];
  try {
    run(tool, args);
  } catch (error) {
    throw new StudyError(`The video could not be fetched, so it counts as unavailable. Nothing was done to get around that.\n${error.message}\nTo go on, save the video by hand and give the file.`);
  }
  const file = readdirSync(folder).find((name) => name.startsWith('video.') && !name.endsWith('.json'));
  if (!file) throw new StudyError(`Nothing was fetched. The post has no video, is longer than ${MAX_SECONDS / 60} minutes, or is too large.`);
  const infoFile = join(folder, 'video.info.json');
  const info = existsSync(infoFile) ? JSON.parse(readFileSync(infoFile, 'utf8')) : {};
  return { file: join(folder, file), post: { address: info.webpage_url ?? address, by: info.uploader, words: info.description, sound: info.track, soundBy: info.artist ?? info.artists?.join(', ') } };
}

function probe(file) {
  const found = JSON.parse(run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file]));
  const video = found.streams.find((stream) => stream.codec_type === 'video' && !stream.disposition?.attached_pic);
  if (!video) throw new StudyError('This file has no video.');
  const rate = (text) => {
    const [top, bottom] = String(text ?? '0/1').split('/').map(Number);
    return bottom ? top / bottom : 0;
  };
  const turned = Math.abs(Number(video.side_data_list?.find((item) => item.rotation !== undefined)?.rotation ?? 0)) % 180 === 90;
  const [width, height] = turned ? [video.height, video.width] : [video.width, video.height];
  const seconds = Number(video.duration ?? found.format.duration);
  const fps = rate(video.avg_frame_rate) || rate(video.r_frame_rate);
  if (!(seconds > 0) || !(fps > 0)) throw new StudyError('The length or the frame rate of this file cannot be read.');
  if (seconds > MAX_SECONDS) throw new StudyError(`This video is longer than ${MAX_SECONDS / 60} minutes. Cut out the part to study.`);
  return { width, height, seconds: Number(seconds.toFixed(3)), fps, unevenFrames: Math.abs(rate(video.r_frame_rate) - fps) > 0.5, codec: video.codec_name, sound: found.streams.some((stream) => stream.codec_type === 'audio') };
}

/** Every pass uses the same steady frame rate, so frame numbers mean the same time everywhere. */
const steady = (fps) => `fps=${fps}:start_time=0`;

async function readFrames(file, source, fps) {
  const longest = source.seconds > 180 ? 112 : 168;
  const share = longest / Math.max(source.width, source.height);
  // Multiples of four, because the movement search halves the picture twice.
  const [width, height] = [source.width, source.height].map((side) => Math.max(32, Math.round((side * share) / 4) * 4));
  const frames = [];
  const stats = [];
  await pieces(['-i', file, '-map', '0:v:0', '-an', '-vf', `${steady(fps)},scale=${width}:${height}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24'], width * height * 3, (rgb) => {
    const grey = new Uint8Array(width * height);
    let [sum, squares, saturation, warmth] = [0, 0, 0, 0];
    for (let i = 0; i < grey.length; i++) {
      const [r, g, b] = [rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]];
      const value = 0.299 * r + 0.587 * g + 0.114 * b;
      grey[i] = value;
      sum += value;
      squares += value * value;
      saturation += Math.max(r, g, b) - Math.min(r, g, b);
      warmth += r - b;
    }
    const mean = sum / grey.length;
    frames.push(grey);
    stats.push({ light: mean / 255, spread: Math.sqrt(Math.max(0, squares / grey.length - mean * mean)) / 255, saturation: saturation / grey.length / 255, warmth: warmth / grey.length / 255 });
  });
  if (frames.length < 2) throw new StudyError('Fewer than two frames could be read.');
  return { frames, stats, width, height, fps };
}

/** Draws rows of frames. Each row has a title and a list of frame numbers. */
async function sheets({ file, source, fps, folder, name, rows, columns, rowsPerSheet, seek = 0 }) {
  if (!rows.length) return [];
  const gap = 4;
  const tileWidth = Math.floor((1560 - gap) / columns / 2) * 2 - gap;
  const tileHeight = Math.round((tileWidth * source.height) / source.width / 2) * 2;
  const top = rows.some((row) => row.title) ? 22 : 0;
  const wanted = new Map();
  rows.forEach((row, r) => row.frames.forEach((frame, c) => wanted.set(frame, [...(wanted.get(frame) ?? []), { r, c, mark: row.marks?.includes(frame), color: row.color }])));
  const pages = Array.from({ length: Math.ceil(rows.length / rowsPerSheet) }, (_, page) => ({
    file: join(folder, `${name}-${String(page + 1).padStart(2, '0')}.jpg`),
    left: rows.slice(page * rowsPerSheet, (page + 1) * rowsPerSheet).reduce((sum, row) => sum + row.frames.length, 0),
    rows: Math.min(rowsPerSheet, rows.length - page * rowsPerSheet),
    canvas: null,
  }));
  const save = (page) => {
    saveCanvas(page.canvas, page.file);
    page.canvas = null;
    page.saved = true;
  };
  await pieces([...(seek ? ['-ss', String(seek)] : []), '-i', file, '-map', '0:v:0', '-an', '-vf', `${steady(fps)},scale=${tileWidth}:${tileHeight}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24'], tileWidth * tileHeight * 3, (rgb, frame) => {
    for (const place of wanted.get(frame) ?? []) {
      const page = pages[Math.floor(place.r / rowsPerSheet)];
      page.canvas ??= new Canvas(1560, page.rows * (tileHeight + gap + top) + gap);
      const [x, y] = [gap + place.c * (tileWidth + gap), gap + (place.r % rowsPerSheet) * (tileHeight + gap + top) + top];
      if (place.c === 0 && top) page.canvas.text(rows[place.r].title, x + 2, y - 18, 3, place.color ?? [255, 255, 255]);
      if (place.mark) page.canvas.fill(x - gap, y - gap, tileWidth + 2 * gap, tileHeight + 2 * gap, place.color ?? [255, 255, 255]);
      page.canvas.picture(rgb, tileWidth, tileHeight, x, y);
      page.canvas.text((frame / fps + seek).toFixed(2), x + 4, y + 4, 3, [255, 255, 255], [0, 0, 0]);
      if (--page.left === 0) save(page);
    }
  });
  for (const page of pages) if (page.canvas) save(page);
  return pages.filter((page) => page.saved).map((page) => basename(page.file));
}

const inRows = (list, columns) => Array.from({ length: Math.ceil(list.length / columns) }, (_, i) => ({ frames: list.slice(i * columns, (i + 1) * columns) }));

function changeRow(event, number, fps, count) {
  const wide = event.end - event.start;
  const pace = Math.max(1, Math.round(fps / 30));
  const offsets = [-6, -3, -2, -1, 0, 1, 2, 3, 5, 8].map((offset) => Math.round(event.start * fps) + offset * pace);
  // A long change gets ten frames spread over it, starting a little before and ending a little after.
  const spread = Array.from({ length: 10 }, (_, i) => Math.round((event.start - 0.1 + (i * (wide + 0.2)) / 9) * fps));
  const frames = [...new Set((wide > 0.15 ? spread : offsets).map((frame) => Math.min(count - 1, Math.max(0, frame))))];
  const marks = frames.filter((frame) => frame >= Math.round(event.start * fps) && frame <= Math.round(event.end * fps));
  return { title: `${number} ${event.kind} ${event.start.toFixed(2)}${wide > 0 ? ` - ${event.end.toFixed(2)}` : ''}${event.sure ? '' : ' CHECK'}`, frames, marks, color: kindColor(event.kind) };
}

function summary({ source, fps, picture, sound, sync, post, files }) {
  const lengths = picture.shots.map((shot) => shot.seconds).sort((a, b) => a - b);
  const lines = [
    `${source.width}x${source.height}, ${source.seconds} s, ${Number(source.fps.toFixed(3))} frames a second${source.unevenFrames ? ' (uneven)' : ''}, studied at ${fps}`,
    ...(post ? [`Post: ${post.address}`, `Sound named on the post: ${[post.sound, post.soundBy].filter(Boolean).join(', ') || 'none'}`] : []),
    `${picture.shots.length} shots. Length: shortest ${lengths[0]} s, middle ${lengths[lengths.length >> 1]} s, longest ${lengths.at(-1)} s`,
    `${Math.round(picture.repeatedFrames * 100)}% of frames repeat the one before (many can mean slow motion, a still picture or a lower original frame rate)`,
    '',
    'CHANGES OF THE PICTURE (check = look at it before believing it)',
    ...picture.events.map((event, i) => `${String(i + 1).padStart(3)}  ${event.start.toFixed(2)}${event.end > event.start ? `-${event.end.toFixed(2)}` : ''}  ${event.kind}${event.sure ? '' : ' (check)'}  ${event.note ?? ''}`),
    '',
    'SHOTS (light, contrast, saturation from 0 to 1, warmth from -1 to 1)',
    ...picture.shots.map((shot, i) => `${String(i + 1).padStart(3)}  ${shot.start.toFixed(2)}-${shot.end.toFixed(2)}  ${shot.seconds} s  light ${shot.light} contrast ${shot.contrast} saturation ${shot.saturation} warmth ${shot.warmth}`),
    '',
    'ZOOM AND MOVEMENT INSIDE SHOTS (added in the edit, or made by the camera: look)',
    ...(picture.moves.length ? picture.moves.map((move) => `     ${move.start.toFixed(2)}-${move.end.toFixed(2)}  ${move.kind}  ${move.times ? `${move.times} times, ${Math.round(Math.abs(move.perSecond) * 100)}% a second` : `${Math.round(move.share * 1000) / 10}% of the frame`}`) : ['     none found']),
    '',
    'STILL PICTURE',
    ...(picture.still.length ? picture.still.map((item) => `     ${item.start.toFixed(2)}-${item.end.toFixed(2)}`) : ['     none found']),
    '',
    'SOUND (measured, not heard)',
    ...(sound
      ? [
          `     ${sound.onsets.length} starts of sounds. ${sound.tempo ? `Tempo about ${sound.tempo.bpm}, or half or double that, certainty ${sound.tempo.certainty} of 1` : 'No steady beat found'}`,
          `     Changes of the picture within 0.06 s of a sound: ${sync.sounds.hits} of ${sync.sounds.of}. By chance it would be about ${Math.round(sync.sounds.byChance * sync.sounds.of * 10) / 10}`,
          ...(sync.beats ? [`     On the beat: ${sync.beats.hits} of ${sync.beats.of}. By chance about ${Math.round(sync.beats.byChance * sync.beats.of * 10) / 10}`] : []),
          '     Strongest: time, rise in loudness, middle pitch, share below 200 Hz, length',
          ...[...sound.onsets].sort((a, b) => b.strength - a.strength).slice(0, 25).sort((a, b) => a.time - b.time).map((item) => `     ${item.time.toFixed(2)}  +${item.jumpDb} dB  ${item.toneHz} Hz  ${Math.round(item.lowShare * 100)}%  ${item.seconds} s`),
        ]
      : ['     This video has no sound']),
    '',
    `Files: ${files.join(', ')}`,
  ];
  return `${lines.join('\n')}\n`;
}

const insideRepo = (folder) => {
  const path = relative(REPO, folder);
  return !path.startsWith('..') && !isAbsolute(path);
};

function newFolder(wanted) {
  const folder = resolve(wanted ?? join(process.env.EDIT_STUDY_HOME ?? join(tmpdir(), 'edit-study'), new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')));
  if (insideRepo(folder)) throw new StudyError('Videos, frames and sound of other people must stay out of the repository. Choose another folder.');
  if (existsSync(folder) && readdirSync(folder).length) throw new StudyError(`${folder} is not empty. Each study needs a new folder.`);
  mkdirSync(folder, { recursive: true });
  return folder;
}

export async function study(input, { out, ytDlp } = {}) {
  const address = tikTokAddress(input);
  if (!address && !(existsSync(input) && statSync(input).isFile())) throw new StudyError(`${input} is not a TikTok address or a file.`);
  const folder = newFolder(out);
  const { file, post } = address ? fetchVideo(address, folder, ytDlp) : { file: resolve(input), post: null };
  const source = probe(file);
  const nearest = [24, 25, 30, 50, 60].find((rate) => Math.abs(rate - source.fps) < 0.1);
  const fps = nearest ?? Math.min(60, Math.max(10, Math.round(source.fps)));

  const picture = analysePicture(await readFrames(file, source, fps));
  const count = picture.change.length;
  const files = [];
  let sound = null;
  if (source.sound) {
    const wav = join(folder, 'audio.wav');
    run('ffmpeg', ['-v', 'error', '-nostdin', '-i', file, '-map', '0:a:0', '-vn', '-af', 'aresample=44100:async=1:first_pts=0', wav]);
    const chunks = [];
    await pieces(['-i', wav, '-ac', '1', '-ar', '22050', '-f', 's16le'], 2, (data) => chunks.push(data.readInt16LE(0)));
    sound = chunks.length > 2205 ? analyseSound(Int16Array.from(chunks), 22050) : null;
    run('ffmpeg', ['-v', 'error', '-nostdin', '-i', wav, '-lavfi', 'showspectrumpic=s=1400x500:legend=1:scale=log:fscale=log', '-frames:v', '1', join(folder, 'spectrogram.png')]);
    files.push('audio.wav', 'spectrogram.png');
  }
  const times = picture.events.filter((event) => ['cut', 'busy', 'flash'].includes(event.kind)).map((event) => event.time);
  const beats = sound?.tempo ? Array.from({ length: Math.ceil((source.seconds - sound.tempo.firstBeat) / (60 / sound.tempo.bpm)) }, (_, i) => sound.tempo.firstBeat + (i * 60) / sound.tempo.bpm) : null;
  const sync = sound ? { sounds: compareTimes(times, sound.onsets.map((item) => item.time), source.seconds), beats: beats && compareTimes(times, beats, source.seconds) } : null;

  saveCanvas(timelinePicture({ seconds: source.seconds, fps, picture, sound }), join(folder, 'timeline.png'));
  const gap = Math.max(0.5, source.seconds / 120);
  const overview = Array.from({ length: Math.ceil(source.seconds / gap) }, (_, i) => Math.min(count - 1, Math.round(i * gap * fps)));
  const wide = source.width > source.height;
  const rowsOf = (wanted) => picture.events.flatMap((event, i) => (wanted(event) ? [changeRow(event, i + 1, fps, count)] : []));
  const shared = { file, source, fps, folder };
  files.push('timeline.png');
  files.push(...(await sheets({ ...shared, name: 'overview', columns: wide ? 4 : 8, rowsPerSheet: wide ? 6 : 4, rows: inRows([...new Set(overview)], wide ? 4 : 8) })));
  files.push(...(await sheets({ ...shared, name: 'changes', columns: 10, rowsPerSheet: wide ? 8 : 5, rows: rowsOf((event) => event.kind !== 'slow') })));
  files.push(...(await sheets({ ...shared, name: 'slow', columns: 10, rowsPerSheet: wide ? 8 : 5, rows: rowsOf((event) => event.kind === 'slow') })));

  const report = { file, post, source, fps, picture, sound, sync, files };
  writeFileSync(join(folder, 'report.json'), JSON.stringify(report));
  const text = summary(report);
  writeFileSync(join(folder, 'summary.txt'), text);
  return { folder, report, text };
}

async function look(folder, { range, frame }) {
  const { file, source, fps } = JSON.parse(readFileSync(join(folder, 'report.json'), 'utf8'));
  if (frame !== undefined) {
    const target = join(folder, `frame-${frame}.png`);
    run('ffmpeg', ['-v', 'error', '-y', '-nostdin', '-ss', String(frame), '-i', file, '-frames:v', '1', target]);
    return [target];
  }
  const [from, to] = range.split('-').map(Number);
  if (!(from >= 0 && to > from)) throw new StudyError('Give two times, such as --look 3.2-4.4');
  const all = Array.from({ length: Math.floor((to - from) * fps) + 1 }, (_, i) => Math.round(from * fps) + i).filter((at) => at < source.seconds * fps);
  const every = Math.ceil(all.length / 128);
  const names = await sheets({ file, source, fps, folder, name: `look-${range}`, columns: 8, rowsPerSheet: 4, rows: inRows(all.filter((_, i) => i % every === 0), 8) });
  return names.map((name) => join(folder, name));
}

function options(argv) {
  const found = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) {
      if (found.input) throw new StudyError('Give one address or file at a time.');
      found.input = argv[i];
    } else if (['--out', '--yt-dlp', '--look', '--frame'].includes(argv[i]) && argv[i + 1]) found[argv[i]] = argv[++i];
    else throw new StudyError(`${argv[i]} is not an option, or has no value.`);
  }
  if (!found.input) throw new StudyError('Give a TikTok address, a video file or the folder of an earlier study. The top of this script says more.');
  return found;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const found = options(process.argv.slice(2));
    if (found['--look'] || found['--frame']) {
      if (found['--frame'] && !(Number(found['--frame']) >= 0)) throw new StudyError('Give a time in seconds, such as --frame 3.2');
      console.log((await look(resolve(found.input), { range: found['--look'], frame: found['--frame'] && Number(found['--frame']) })).join('\n'));
    } else {
      const { folder, text } = await study(found.input, { out: found['--out'], ytDlp: found['--yt-dlp'] ?? process.env.EDIT_STUDY_YTDLP });
      console.log(`${text}\nFolder: ${folder}`);
    }
  } catch (error) {
    if (!(error instanceof StudyError)) throw error;
    console.error(error.message);
    process.exitCode = 1;
  }
}
