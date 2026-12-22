import { execFile } from 'node:child_process';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { expect, test } from '@playwright/test';
import { assertServicesUp, launchApp, newUserDataDir, register, uniqueEmail } from './support';

const execFileAsync = promisify(execFile);

const CORRUPT_ID = '33333333-3333-4333-8333-333333333333';

test('signed-out user can create, list, restart and reopen a local project', async () => {
  const userDataDir = await newUserDataDir();
  let { app, page } = await launchApp(userDataDir);

  await expect(page.getByRole('heading', { name: 'Local projects', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toHaveCount(0);

  await page.getByRole('button', { name: 'Create your first local project' }).click();
  await page.getByLabel('Name').fill('Offline cut');
  await page.getByRole('button', { name: 'Create local project' }).click();
  await expect(page.getByRole('heading', { name: 'Offline cut', exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Timeline' })).toBeVisible();

  await page.getByRole('button', { name: 'Back to local projects' }).click();
  await expect(page.getByRole('heading', { name: 'Local projects', exact: true })).toBeVisible();
  await expect(page.getByText('Offline cut')).toBeVisible();

  const projectDirs = (await readdir(join(userDataDir, 'Projects'))).filter((entry) => entry !== CORRUPT_ID);
  expect(projectDirs).toHaveLength(1);
  const manifest = JSON.parse(await readFile(join(userDataDir, 'Projects', projectDirs[0]!, 'project.json'), 'utf8')) as {
    schemaVersion: number;
    projectId: string;
    name: string;
  };
  expect(manifest.schemaVersion).toBe(1);
  expect(manifest.projectId).toBe(projectDirs[0]);
  expect(manifest.name).toBe('Offline cut');

  await app.close();
  ({ app, page } = await launchApp(userDataDir));
  await expect(page.getByRole('heading', { name: 'Local projects', exact: true })).toBeVisible();
  await expect(page.getByText('Offline cut')).toBeVisible();
  await page.getByText('Offline cut').click();
  await expect(page.getByRole('heading', { name: 'Offline cut', exact: true })).toBeVisible();
  await app.close();
});

test('corrupt local manifests are reported and left unchanged', async () => {
  const userDataDir = await newUserDataDir();
  const corruptDir = join(userDataDir, 'Projects', CORRUPT_ID);
  await mkdir(corruptDir, { recursive: true });
  const manifestPath = join(corruptDir, 'project.json');
  await writeFile(manifestPath, '{not-json', 'utf8');

  const { app, page } = await launchApp(userDataDir);
  await expect(page.getByRole('heading', { name: 'Local projects', exact: true })).toBeVisible();
  await expect(page.getByText('This local project manifest is corrupt and was left unchanged.')).toBeVisible();
  expect(await readFile(manifestPath, 'utf8')).toBe('{not-json');
  await app.close();
});

test('local project bridge rejects invalid ids and does not expose filesystem APIs', async () => {
  const { app, page } = await launchApp(await newUserDataDir());
  await expect(page.getByRole('heading', { name: 'Local projects', exact: true })).toBeVisible();

  const exposed = await page.evaluate(() => {
    const acp = (window as unknown as { acp: Record<string, unknown> }).acp;
    return {
      keys: Object.keys(acp).sort(),
      hasRequire: typeof (window as unknown as { require?: unknown }).require !== 'undefined',
    };
  });
  expect(exposed.keys).toContain('listLocalProjects');
  expect(exposed.keys).toContain('createLocalProject');
  expect(exposed.keys).toContain('renameLocalProject');
  expect(exposed.keys).toContain('getLocalProject');
  expect(exposed.keys).toContain('getLocalProjectContent');
  expect(exposed.keys).toContain('importLocalProjectMedia');
  expect(exposed.keys).toContain('addLocalClip');
  expect(exposed.keys).toContain('moveLocalClip');
  expect(exposed.keys).toContain('trimLocalClip');
  expect(exposed.keys).toContain('splitLocalClip');
  expect(exposed.keys).toContain('removeLocalClip');
  expect(exposed.keys).toContain('undoLocalEdit');
  expect(exposed.keys).toContain('redoLocalEdit');
  expect(exposed.keys).toContain('getLocalProjectHistory');
  expect(exposed.keys).toContain('checkpointLocalProject');
  expect(exposed.keys).toContain('relinkLocalProjectMedia');
  expect(exposed.keys).toContain('confirmLocalProjectRelink');
  expect(exposed.keys).toContain('addLocalTrack');
  expect(exposed.keys).toContain('linkLocalClips');
  expect(exposed.keys).toContain('renderLocalComposition');
  expect(exposed.keys).toContain('exportLocalRender');
  expect(exposed.keys).not.toContain('readFile');
  expect(exposed.keys).not.toContain('writeFile');
  expect(exposed.hasRequire).toBe(false);

  const invalid = await page.evaluate(async () => {
    const acp = (window as unknown as { acp: { getLocalProject(id: string): Promise<unknown> } }).acp;
    try {
      await acp.getLocalProject('../secret');
      return 'accepted';
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  });
  expect(invalid).toMatch(/Invalid local project id/);

  const invalidContent = await page.evaluate(async () => {
    const acp = (window as unknown as { acp: { getLocalProjectContent(id: string): Promise<unknown> } }).acp;
    try {
      await acp.getLocalProjectContent('../secret');
      return 'accepted';
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  });
  expect(invalidContent).toMatch(/Invalid local project id/);
  await app.close();
});

test('signed-out user can import media, add a clip, restart and restore the edit', async () => {
  test.setTimeout(180_000);
  const userDataDir = await newUserDataDir();
  const fixture = join(userDataDir, 'local-clip.mp4');
  await execFileAsync('ffmpeg', [
    '-y',
    '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=4',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4',
    '-c:v', 'libx264', '-c:a', 'aac', '-shortest', fixture,
  ]);

  let { app, page } = await launchApp(userDataDir);
  await page.getByRole('button', { name: 'Create your first local project' }).click();
  await page.getByLabel('Name').fill('Timeline cut');
  await page.getByRole('button', { name: 'Create local project' }).click();
  await expect(page.getByRole('heading', { name: 'Timeline cut', exact: true })).toBeVisible();

  await app.evaluate(({ dialog }, filePath) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [filePath] })) as typeof dialog.showOpenDialog;
  }, fixture);
  await page.getByRole('button', { name: 'Import local' }).click();
  const media = page.getByRole('region', { name: 'Media' });
  await expect(media.getByText('local-clip.mp4')).toBeVisible();
  await media.getByRole('listitem').first().hover();
  await media.locator('.add-clip').first().click();
  await expect(page.getByRole('region', { name: 'Timeline' }).getByText('1 clip', { exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Timeline' }).getByText('local-clip.mp4')).toBeVisible();

  await app.close();
  ({ app, page } = await launchApp(userDataDir));
  await page.getByText('Timeline cut').click();
  await expect(page.getByRole('heading', { name: 'Timeline cut', exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Timeline' }).getByText('1 clip', { exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Timeline' }).getByText('local-clip.mp4')).toBeVisible();
  await app.close();
});

test('signed-out user can edit, undo, redo, restart and restore local history', async () => {
  test.setTimeout(180_000);
  const userDataDir = await newUserDataDir();
  const fixture = join(userDataDir, 'local-clip.mp4');
  await execFileAsync('ffmpeg', [
    '-y',
    '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=4',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4',
    '-c:v', 'libx264', '-c:a', 'aac', '-shortest', fixture,
  ]);

  let { app, page } = await launchApp(userDataDir);
  await page.getByRole('button', { name: 'Create your first local project' }).click();
  await page.getByLabel('Name').fill('Edited cut');
  await page.getByRole('button', { name: 'Create local project' }).click();
  await expect(page.getByRole('heading', { name: 'Edited cut', exact: true })).toBeVisible();

  await app.evaluate(({ dialog }, filePath) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [filePath] })) as typeof dialog.showOpenDialog;
  }, fixture);
  await page.getByRole('button', { name: 'Import local' }).click();
  const media = page.getByRole('region', { name: 'Media' });
  await expect(media.getByText('local-clip.mp4')).toBeVisible();
  await media.getByRole('listitem').first().hover();
  await media.locator('.add-clip').first().click();
  const timeline = page.getByRole('region', { name: 'Timeline' });
  await expect(timeline.getByText('1 clip', { exact: true })).toBeVisible();

  const clip = timeline.locator('.timeline-clip').first();
  const clipBox = await clip.boundingBox();
  expect(clipBox).toBeTruthy();
  await page.mouse.move(clipBox!.x + clipBox!.width / 2, clipBox!.y + clipBox!.height / 2);
  await page.mouse.down();
  await page.mouse.move(clipBox!.x + clipBox!.width / 2 + 48, clipBox!.y + clipBox!.height / 2);
  await page.mouse.up();
  await expect(page.getByRole('button', { name: 'Undo' })).toBeEnabled();

  const movedBox = await timeline.locator('.timeline-clip').first().boundingBox();
  expect(movedBox).toBeTruthy();
  await page.mouse.move(movedBox!.x + movedBox!.width - 2, movedBox!.y + movedBox!.height / 2);
  await page.mouse.down();
  await page.mouse.move(movedBox!.x + movedBox!.width - 50, movedBox!.y + movedBox!.height / 2);
  await page.mouse.up();

  await timeline.locator('.timeline-clip').first().click();
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Shift+ArrowRight');
  await expect(page.getByRole('button', { name: 'Split' })).toBeEnabled();
  await page.getByRole('button', { name: 'Split' }).click();
  await expect(timeline.getByText('2 clips', { exact: true })).toBeVisible();

  await timeline.locator('.timeline-clip').nth(1).click();
  await page.getByRole('button', { name: 'Remove' }).click();
  await expect(timeline.getByText('1 clip', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(timeline.getByText('2 clips', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Redo' }).click();
  await expect(timeline.getByText('1 clip', { exact: true })).toBeVisible();
  await page.keyboard.press('Control+Z');
  await expect(timeline.getByText('2 clips', { exact: true })).toBeVisible();

  const projectDirs = (await readdir(join(userDataDir, 'Projects'))).filter((entry) => entry !== CORRUPT_ID);
  const content = JSON.parse(await readFile(join(userDataDir, 'Projects', projectDirs[0]!, 'content.json'), 'utf8')) as {
    revision: number;
    composition: { tracks: Array<{ clips: Array<{ id: string }> }> };
  };
  expect(content.composition.tracks.flatMap((track) => track.clips)).toHaveLength(2);
  expect(await readFile(fixture, 'utf8').catch(() => 'missing')).not.toBe('missing');

  await app.close();
  ({ app, page } = await launchApp(userDataDir));
  await page.getByText('Edited cut').click();
  await expect(page.getByRole('heading', { name: 'Edited cut', exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Timeline' }).getByText('2 clips', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Redo' })).toBeEnabled();
  await page.getByRole('button', { name: 'Redo' }).click();
  await expect(page.getByRole('region', { name: 'Timeline' }).getByText('1 clip', { exact: true })).toBeVisible();
  await app.close();
});

test('checkpoint, restart, missing media and relink preserve local clips and history', async () => {
  test.setTimeout(180_000);
  const userDataDir = await newUserDataDir();
  const fixture = join(userDataDir, 'local-clip.mp4');
  await execFileAsync('ffmpeg', [
    '-y',
    '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=4',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4',
    '-c:v', 'libx264', '-c:a', 'aac', '-shortest', fixture,
  ]);

  let { app, page } = await launchApp(userDataDir);
  await page.getByRole('button', { name: 'Create your first local project' }).click();
  await page.getByLabel('Name').fill('Reliable cut');
  await page.getByRole('button', { name: 'Create local project' }).click();
  await expect(page.getByRole('heading', { name: 'Reliable cut', exact: true })).toBeVisible();

  await app.evaluate(({ dialog }, filePath) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [filePath] })) as typeof dialog.showOpenDialog;
  }, fixture);
  await page.getByRole('button', { name: 'Import local' }).click();
  const media = page.getByRole('region', { name: 'Media' });
  await expect(media.getByText('local-clip.mp4')).toBeVisible();
  await media.getByRole('listitem').first().hover();
  await media.locator('.add-clip').first().click();
  await expect(page.getByRole('region', { name: 'Timeline' }).getByText('1 clip', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Checkpoint' }).click();
  await expect(page.getByRole('button', { name: 'Undo' })).toBeEnabled();

  await app.close();
  ({ app, page } = await launchApp(userDataDir));
  await page.getByText('Reliable cut').click();
  await expect(page.getByRole('heading', { name: 'Reliable cut', exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Timeline' }).getByText('1 clip', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Undo' })).toBeEnabled();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('region', { name: 'Timeline' }).getByText('0 clips', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Redo' }).click();
  await expect(page.getByRole('region', { name: 'Timeline' }).getByText('1 clip', { exact: true })).toBeVisible();
  await app.close();

  const moved = join(userDataDir, 'moved-clip.mp4');
  const { rename } = await import('node:fs/promises');
  await rename(fixture, moved);
  expect(await readFile(fixture).catch(() => null)).toBeNull();

  ({ app, page } = await launchApp(userDataDir));
  await page.getByText('Reliable cut').click();
  await expect(page.getByRole('heading', { name: 'Reliable cut', exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Timeline' }).getByText('1 clip', { exact: true })).toBeVisible();
  await expect(page.getByText('Missing')).toBeVisible();
  await expect(page.getByText('Media offline')).toBeVisible();
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [filePath] })) as typeof dialog.showOpenDialog;
  }, moved);
  await page.getByRole('button', { name: 'Relink local-clip.mp4' }).click();
  const confirm = page.getByRole('button', { name: 'Relink anyway' });
  if (await confirm.isVisible().catch(() => false)) await confirm.click();
  await expect(page.getByText('Missing')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Timeline' }).getByText('1 clip', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Undo' })).toBeEnabled();
  await app.close();
});

test('local timeline tracks, linking, snapping, navigation, undo and checkpoint survive restart', async () => {
  test.setTimeout(180_000);
  const userDataDir = await newUserDataDir();
  const video = join(userDataDir, 'local-clip.mp4');
  const audio = join(userDataDir, 'local-tone.wav');
  await execFileAsync('ffmpeg', [
    '-y',
    '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=4',
    '-c:v', 'libx264', video,
  ]);
  await execFileAsync('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4', audio]);

  let { app, page } = await launchApp(userDataDir);
  await page.getByRole('button', { name: 'Create your first local project' }).click();
  await page.getByLabel('Name').fill('Foundation cut');
  await page.getByRole('button', { name: 'Create local project' }).click();
  await expect(page.getByRole('heading', { name: 'Foundation cut', exact: true })).toBeVisible();

  await app.evaluate(({ dialog }, filePath) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [filePath] })) as typeof dialog.showOpenDialog;
  }, video);
  await page.getByRole('button', { name: 'Import local' }).click();
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [filePath] })) as typeof dialog.showOpenDialog;
  }, audio);
  await page.getByRole('button', { name: 'Import local' }).click();

  const media = page.getByRole('region', { name: 'Media' });
  await expect(media.getByText('local-clip.mp4')).toBeVisible();
  await expect(media.getByText('local-tone.wav')).toBeVisible();
  const items = media.getByRole('listitem');
  await items.nth(0).hover();
  await items.nth(0).locator('.add-clip').click();
  await items.nth(1).hover();
  await items.nth(1).locator('.add-clip').click();

  const timeline = page.getByRole('region', { name: 'Timeline' });
  await expect(timeline.getByText('2 clips', { exact: true })).toBeVisible();
  await timeline.getByRole('button', { name: 'Add video track' }).click();
  await expect(timeline.getByText('V3')).toBeVisible();
  await timeline.getByRole('button', { name: 'Zoom in' }).click();
  await timeline.getByRole('button', { name: 'Fit' }).click();
  await timeline.getByRole('button', { name: 'Snap' }).click();
  await timeline.getByRole('button', { name: 'Snap' }).click();

  const clips = timeline.locator('.timeline-clip');
  await clips.nth(0).click();
  await clips.nth(1).click({ modifiers: ['Control'] });
  await timeline.getByRole('button', { name: 'Link' }).click();
  await expect(timeline.getByText('Link').first()).toBeVisible();

  await page.getByRole('button', { name: 'Undo' }).click();
  await page.getByRole('button', { name: 'Redo' }).click();
  await page.getByRole('button', { name: 'Checkpoint' }).click();
  await app.close();

  ({ app, page } = await launchApp(userDataDir));
  await page.getByText('Foundation cut').click();
  await expect(page.getByRole('heading', { name: 'Foundation cut', exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Timeline' }).getByText('2 clips', { exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Timeline' }).getByText('V3')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Timeline' }).getByText('Link').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Undo' })).toBeEnabled();
  await app.close();
});

test('signed-out user can rename a local project from the list and editor', async () => {
  const userDataDir = await newUserDataDir();
  const { app, page } = await launchApp(userDataDir);

  await page.getByRole('button', { name: 'Create your first local project' }).click();
  await page.getByLabel('Name').fill('Draft name');
  await page.getByRole('button', { name: 'Create local project' }).click();
  await expect(page.getByRole('heading', { name: 'Draft name', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Rename', exact: true }).click();
  const editorRename = page.getByRole('dialog', { name: 'Rename local project' });
  await editorRename.getByRole('textbox', { name: 'Name' }).fill('Editor renamed');
  await editorRename.getByRole('button', { name: 'Save name' }).click();
  await expect(page.getByRole('heading', { name: 'Editor renamed', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Back to local projects' }).click();
  await expect(page.getByText('Editor renamed')).toBeVisible();
  await page.getByRole('button', { name: 'Rename Editor renamed' }).click();
  const listRename = page.getByRole('dialog', { name: 'Rename local project' });
  await listRename.getByRole('textbox', { name: 'Name' }).fill('List renamed');
  await listRename.getByRole('button', { name: 'Save name' }).click();
  await expect(page.getByText('List renamed')).toBeVisible();

  const projectDirs = (await readdir(join(userDataDir, 'Projects'))).filter((entry) => entry !== CORRUPT_ID);
  expect(projectDirs).toHaveLength(1);
  const manifest = JSON.parse(await readFile(join(userDataDir, 'Projects', projectDirs[0]!, 'project.json'), 'utf8')) as {
    projectId: string;
    name: string;
  };
  expect(manifest.projectId).toBe(projectDirs[0]);
  expect(manifest.name).toBe('List renamed');
  await app.close();
});

test('signed-out user can export a local timeline MP4 and keeps project state', async () => {
  test.setTimeout(180_000);
  const userDataDir = await newUserDataDir();
  const fixture = join(userDataDir, 'local-clip.mp4');
  await execFileAsync('ffmpeg', [
    '-y',
    '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=2',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
    '-c:v', 'libx264', '-c:a', 'aac', '-shortest', fixture,
  ]);

  const { app, page } = await launchApp(userDataDir);
  await page.getByRole('button', { name: 'Create your first local project' }).click();
  await page.getByLabel('Name').fill('Export cut');
  await page.getByRole('button', { name: 'Create local project' }).click();
  await expect(page.getByRole('heading', { name: 'Export cut', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Export MP4' })).toBeDisabled();

  await app.evaluate(({ dialog }, filePath) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [filePath] })) as typeof dialog.showOpenDialog;
  }, fixture);
  await page.getByRole('button', { name: 'Import local' }).click();
  const media = page.getByRole('region', { name: 'Media' });
  await expect(media.getByText('local-clip.mp4')).toBeVisible();
  await media.getByRole('listitem').first().hover();
  await media.locator('.add-clip').first().click();
  await expect(page.getByRole('region', { name: 'Timeline' }).getByText('1 clip', { exact: true })).toBeVisible();

  const projectDirs = (await readdir(join(userDataDir, 'Projects'))).filter((entry) => entry !== CORRUPT_ID);
  const contentBefore = await readFile(join(userDataDir, 'Projects', projectDirs[0]!, 'content.json'), 'utf8');
  const target = join(userDataDir, 'm3-export.mp4');
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = (async () => ({ canceled: false, filePath })) as typeof dialog.showSaveDialog;
  }, target);

  await page.getByRole('button', { name: 'Export MP4' }).click();
  await expect(page.getByRole('button', { name: 'Save MP4' })).toBeVisible({ timeout: 120_000 });
  await page.getByRole('button', { name: 'Save MP4' }).click();
  await expect(page.getByText('Export complete.')).toBeVisible();
  expect((await readFile(target)).byteLength).toBeGreaterThan(1024);
  expect(await readFile(join(userDataDir, 'Projects', projectDirs[0]!, 'content.json'), 'utf8')).toBe(contentBefore);
  expect(await readFile(fixture)).toBeTruthy();
  await app.close();
});

test('local export fails closed when required media is missing', async () => {
  test.setTimeout(180_000);
  const userDataDir = await newUserDataDir();
  const fixture = join(userDataDir, 'local-clip.mp4');
  await execFileAsync('ffmpeg', [
    '-y',
    '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=2',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
    '-c:v', 'libx264', '-c:a', 'aac', '-shortest', fixture,
  ]);

  let { app, page } = await launchApp(userDataDir);
  await page.getByRole('button', { name: 'Create your first local project' }).click();
  await page.getByLabel('Name').fill('Offline export');
  await page.getByRole('button', { name: 'Create local project' }).click();
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [filePath] })) as typeof dialog.showOpenDialog;
  }, fixture);
  await page.getByRole('button', { name: 'Import local' }).click();
  const media = page.getByRole('region', { name: 'Media' });
  await media.getByRole('listitem').first().hover();
  await media.locator('.add-clip').first().click();
  await expect(page.getByRole('region', { name: 'Timeline' }).getByText('1 clip', { exact: true })).toBeVisible();
  await app.close();

  const { rename } = await import('node:fs/promises');
  await rename(fixture, join(userDataDir, 'moved-export-clip.mp4'));

  ({ app, page } = await launchApp(userDataDir));
  await page.getByText('Offline export').click();
  await expect(page.getByRole('region', { name: 'Media' }).locator('.media-fallback', { hasText: 'Missing' })).toBeVisible();
  await page.getByRole('button', { name: 'Export MP4' }).click();
  await expect(page.getByText(/Media is offline/i)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: 'Save MP4' })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Timeline' }).getByText('1 clip', { exact: true })).toBeVisible();
  await app.close();
});

test('local export save-dialog cancellation does not claim success or write output', async () => {
  test.setTimeout(180_000);
  const userDataDir = await newUserDataDir();
  const fixture = join(userDataDir, 'local-clip.mp4');
  await execFileAsync('ffmpeg', [
    '-y',
    '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=2',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
    '-c:v', 'libx264', '-c:a', 'aac', '-shortest', fixture,
  ]);

  const { app, page } = await launchApp(userDataDir);
  await page.getByRole('button', { name: 'Create your first local project' }).click();
  await page.getByLabel('Name').fill('Cancel export');
  await page.getByRole('button', { name: 'Create local project' }).click();
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [filePath] })) as typeof dialog.showOpenDialog;
  }, fixture);
  await page.getByRole('button', { name: 'Import local' }).click();
  const media = page.getByRole('region', { name: 'Media' });
  await media.getByRole('listitem').first().hover();
  await media.locator('.add-clip').first().click();
  await expect(page.getByRole('region', { name: 'Timeline' }).getByText('1 clip', { exact: true })).toBeVisible();

  const projectDirs = (await readdir(join(userDataDir, 'Projects'))).filter((entry) => entry !== CORRUPT_ID);
  const projectDir = join(userDataDir, 'Projects', projectDirs[0]!);
  const contentBefore = await readFile(join(projectDir, 'content.json'), 'utf8');
  const journalBefore = await readFile(join(projectDir, 'journal.json'), 'utf8');
  const target = join(userDataDir, 'cancelled-export.mp4');

  await page.getByRole('button', { name: 'Export MP4' }).click();
  await expect(page.getByRole('button', { name: 'Save MP4' })).toBeVisible({ timeout: 120_000 });
  await app.evaluate(({ dialog }) => {
    dialog.showSaveDialog = (async () => ({ canceled: true })) as unknown as typeof dialog.showSaveDialog;
  });
  await page.getByRole('button', { name: 'Save MP4' }).click();
  await expect(page.getByText('Export cancelled.')).toBeVisible();
  await expect(page.getByText('Export complete.')).toHaveCount(0);
  await expect(readFile(target)).rejects.toThrow();
  expect(await readFile(join(projectDir, 'content.json'), 'utf8')).toBe(contentBefore);
  expect(await readFile(join(projectDir, 'journal.json'), 'utf8')).toBe(journalBefore);
  await app.close();
});

test('local export encode failure fails closed without mutating project state', async () => {
  test.setTimeout(180_000);
  const userDataDir = await newUserDataDir();
  const fixture = join(userDataDir, 'local-clip.mp4');
  await execFileAsync('ffmpeg', [
    '-y',
    '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=2',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
    '-c:v', 'libx264', '-c:a', 'aac', '-shortest', fixture,
  ]);

  const { app, page } = await launchApp(userDataDir);
  await page.getByRole('button', { name: 'Create your first local project' }).click();
  await page.getByLabel('Name').fill('Encode fail');
  await page.getByRole('button', { name: 'Create local project' }).click();
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [filePath] })) as typeof dialog.showOpenDialog;
  }, fixture);
  await page.getByRole('button', { name: 'Import local' }).click();
  const media = page.getByRole('region', { name: 'Media' });
  await media.getByRole('listitem').first().hover();
  await media.locator('.add-clip').first().click();
  await expect(page.getByRole('region', { name: 'Timeline' }).getByText('1 clip', { exact: true })).toBeVisible();

  const projectDirs = (await readdir(join(userDataDir, 'Projects'))).filter((entry) => entry !== CORRUPT_ID);
  const projectDir = join(userDataDir, 'Projects', projectDirs[0]!);
  const contentBefore = await readFile(join(projectDir, 'content.json'), 'utf8');
  const journalBefore = await readFile(join(projectDir, 'journal.json'), 'utf8');
  const projectId = projectDirs[0]!;

  const result = await page.evaluate(async (id) => {
    const acp = (
      window as unknown as {
        acp: {
          getLocalProjectContent(projectId: string): Promise<{
            revision: number;
            composition: {
              width: number;
              height: number;
              frameRate: { numerator: number; denominator: number };
              tracks: Array<{
                kind: string;
                role: string;
                clips: Array<{
                  id: string;
                  assetId: string;
                  start: { numerator: number; denominator: number };
                  duration: { numerator: number; denominator: number };
                  inPoint: { numerator: number; denominator: number };
                  effects: unknown;
                }>;
              }>;
            };
          }>;
          renderLocalComposition(
            projectId: string,
            revision: number,
            composition: unknown,
          ): Promise<{ id: string; status: string; error: string | null }>;
          getLocalRenderJob(jobId: string): Promise<{ id: string; status: string; error: string | null } | null>;
        };
      }
    ).acp;
    const content = await acp.getLocalProjectContent(id);
    const broken = {
      ...content.composition,
      width: 0,
      height: 0,
    };
    let job = await acp.renderLocalComposition(id, content.revision, broken);
    for (let i = 0; i < 120 && job.status === 'RUNNING'; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      job = (await acp.getLocalRenderJob(job.id)) ?? job;
    }
    return job;
  }, projectId);

  expect(result.status).toBe('FAILED');
  expect(result.error).toBeTruthy();
  await expect(page.getByRole('button', { name: 'Save MP4' })).toHaveCount(0);
  expect(await readFile(join(projectDir, 'content.json'), 'utf8')).toBe(contentBefore);
  expect(await readFile(join(projectDir, 'journal.json'), 'utf8')).toBe(journalBefore);
  expect(await readFile(fixture)).toBeTruthy();
  await app.close();
});

test('signed-in user can open local projects without using the cloud editor', async () => {
  await assertServicesUp();
  const userDataDir = await newUserDataDir();
  const { app, page } = await launchApp(userDataDir);
  await register(page, uniqueEmail());
  await page.getByRole('button', { name: 'Local projects' }).click();
  await expect(page.getByRole('heading', { name: 'Local projects', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Create your first local project' }).click();
  await page.getByLabel('Name').fill('Signed-in local');
  await page.getByRole('button', { name: 'Create local project' }).click();
  await expect(page.getByRole('heading', { name: 'Signed-in local', exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Timeline' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Editor pages' })).toHaveCount(0);
  await app.close();
});
