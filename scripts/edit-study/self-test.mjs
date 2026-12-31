/*
Makes a short video whose edits are known, studies it, and compares. Needs only ffmpeg and ffprobe on the PATH.

  node scripts/edit-study/self-test.mjs <new folder outside the repository>
*/
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { study } from './study.mjs';

const folder = resolve(process.argv[2] ?? '');
if (!process.argv[2]) throw new Error('Name a new folder.');
mkdirSync(folder, { recursive: true });
const file = join(folder, 'known.mp4');

// 0 moving picture, 2.0 cut, 3.5 same picture 1.2 times closer, 5.0 to 5.5 dissolve, 6.5 to 7.5 zoom to 1.3,
// 8.3 two white frames, 9.0 cut, 10.5 to 11.1 through black, 12.1 to 12.5 slide left, 13.5 end.
const scene = (view, hue) => `mandelbrot=s=540x960:r=30:start_scale=${view}:end_scale=${view}:start_x=-0.743643887:start_y=-0.131825904,trim=end_frame=1,loop=-1:1,setpts=N/30/TB,hue=h=${hue}`;
const BEEPS = [1.0, 2.0, 3.5, 6.5, 8.3, 9.0];
const graph = [
  'testsrc2=s=540x960:r=30:d=2,format=yuv420p,setsar=1[a]',
  `${scene(0.02, 0)},trim=duration=1.5,format=yuv420p,setsar=1[b1]`,
  `${scene(0.02, 0)},trim=duration=2,scale=648:1152,crop=540:960,format=yuv420p,setsar=1[b2]`,
  // The dissolve takes the last half second of b2 and the first of c.
  `${scene(0.3, 120)},trim=duration=4,scale=1080:1920,zoompan=z='1+0.3*clip((on-45)/30,0,1)':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=1:s=540x960:fps=30,format=yuv420p,setsar=1,drawbox=c=white:t=fill:enable='between(n,99,100)'[c]`,
  `testsrc=s=540x960:r=30:d=1.8,format=yuv420p,setsar=1,fade=t=out:st=1.5:d=0.3[d1]`,
  `${scene(0.005, 60)},trim=duration=1.8,format=yuv420p,setsar=1,fade=t=in:st=0:d=0.3[d2]`,
  `${scene(0.02, 200)},trim=duration=1.4,format=yuv420p,setsar=1,settb=1/30[g]`,
  '[a][b1][b2]concat=n=3:v=1[front]',
  '[front]settb=1/30[f0];[c]settb=1/30[c0];[f0][c0]xfade=transition=fade:duration=0.5:offset=5[mid]',
  '[mid]fps=30,settb=1/30[m0];[d1]settb=1/30[e0];[d2]settb=1/30[e1];[m0][e0][e1]concat=n=3:v=1,settb=1/30[most];[most][g]xfade=transition=slideleft:duration=0.4:offset=12.1,noise=alls=5:allf=t[v]',
  `aevalsrc='${BEEPS.map((at) => `0.5*sin(2*PI*1000*t)*between(t,${at},${at + 0.1})`).join('+')}+0.002*(random(0)-0.5)':s=48000:d=13.5[s]`,
].join(';');
const made = spawnSync('ffmpeg', ['-v', 'error', '-y', '-nostdin', '-filter_complex_threads', '2', '-filter_complex', graph, '-map', '[v]', '-map', '[s]', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26', '-c:a', 'aac', file], { encoding: 'utf8', windowsHide: true });
if (made.status !== 0) throw new Error(made.stderr);

const { report, text } = await study(file, { out: join(folder, 'study') });
console.log(text);
const { events, moves } = report.picture;
const checks = [];
const check = (name, passed, found) => checks.push({ name, passed: Boolean(passed), found });
const at = (kinds, time, room = 0.05) => events.find((event) => kinds.includes(event.kind) && Math.abs(event.start - time) <= room);
for (const time of [2, 3.5, 9]) check(`cut at ${time}`, at(['cut'], time), at(['cut'], time)?.start);
const closer = at(['cut'], 3.5)?.sameScene;
check('3.5 is the same scene 1.2 times closer', closer && Math.abs(closer.zoom - 1.2) < 0.03, closer?.zoom);
const soft = events.find((event) => event.kind === 'soft');
check('dissolve from 5.0 to 5.5', soft && Math.abs(soft.start - 5) <= 0.12 && Math.abs(soft.end - 5.5) <= 0.12, soft && `${soft.start} to ${soft.end}: ${soft.note}`);
const slide = events.find((event) => Math.abs(event.start - 12.1) <= 0.12);
check('slide from 12.1 to 12.5, not called a dissolve', slide && Math.abs(slide.end - 12.5) <= 0.12 && !slide.note.includes('dissolve'), slide && `${slide.kind} ${slide.start} to ${slide.end}: ${slide.note}`);
const zoom = moves.find((move) => move.kind === 'zoom in');
check('zoom from 6.5 to 7.5, to 1.3', zoom && Math.abs(zoom.start - 6.5) <= 0.15 && Math.abs(zoom.end - 7.5) <= 0.15 && Math.abs(zoom.times - 1.3) < 0.04, zoom && `${zoom.start} to ${zoom.end}, ${zoom.times}`);
check('flash at 8.3, not a cut', at(['flash'], 8.3), at(['flash'], 8.3)?.start);
check('black near 10.8', events.some((event) => event.kind === 'dip' && event.start < 10.85 && event.end > 10.75), events.filter((event) => event.kind === 'dip').map((event) => `${event.start} to ${event.end}`).join());
check('nothing else', events.length === 7, `${events.length} events: ${events.map((event) => `${event.kind} ${event.start}`).join(', ')}`);
check('no other zoom', moves.filter((move) => move.kind.startsWith('zoom')).length === 1, moves.map((move) => `${move.kind} ${move.start}`).join(', '));
for (const time of BEEPS) {
  const near = report.sound.onsets.find((onset) => Math.abs(onset.time - time) <= 0.03);
  check(`beep at ${time}`, near, near?.time);
}
check('no other sounds', report.sound.onsets.length === BEEPS.length, report.sound.onsets.map((onset) => onset.time).join(', '));
for (const { name, passed, found } of checks) console.log(`${passed ? 'PASS' : 'FAIL'}  ${name}  (found: ${found ?? 'nothing'})`);
if (checks.some((item) => !item.passed)) process.exitCode = 1;
