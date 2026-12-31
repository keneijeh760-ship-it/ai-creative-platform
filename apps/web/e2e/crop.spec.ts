import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { BT709, compareEngines } from './engines';
import { addToTimeline, createProject, ffmpeg, importFiles, media, openEditor, seek, timeline, workFolder } from './support';

const moving = (size: string, seconds: number) => ['-f', 'lavfi', '-i', `testsrc2=size=${size}:rate=30:duration=${seconds}`, '-vf', 'gblur=sigma=4,scale=out_color_matrix=bt709', ...BT709];
const still = (filter: string) => ['-f', 'lavfi', '-i', filter, '-frames:v', '1'];

test('crops and backgrounds look the same in all three places', async ({ page }) => {
  await compareEngines(page, 'Cropped', {
    files: {
      'wide.mp4': moving('1280x720', 2),
      'tall.mp4': moving('720x1280', 2),
      'sky.png': still('gradients=size=900x700:c0=0x2050c0:c1=0xf0a040:x0=0:y0=0:x1=900:y1=700'),
      // See-through at the sides, where the background has to show.
      'logo.png': still('color=c=0xe03060:size=600x600,format=rgba,geq=r=r(X\\,Y):g=g(X\\,Y):b=b(X\\,Y):a=if(between(X\\,150\\,450)\\,255\\,0)'),
    },
    clips: [
      { file: 'wide.mp4', startSeconds: 0, seconds: 2, effects: { crop: { left: 0.5, top: 0, right: 0.1, bottom: 0.2 }, background: { color: '#20a080' } } },
      { file: 'tall.mp4', startSeconds: 2, seconds: 2, effects: { crop: { left: 0, top: 0.3, right: 0.25, bottom: 0.1 }, transform: { scale: 1.2, x: 0.2, y: 0.7 }, background: { assetId: 'clip:2' }, look: { id: 'warm', strength: 1 } } },
      { file: 'sky.png', startSeconds: 4, seconds: 3, effects: { crop: { left: 0.2, top: 0.2, right: 0.3, bottom: 0.1 }, videoEffects: [{ id: 'backdrop', amount: 0.5 }] } },
      { file: 'logo.png', startSeconds: 7, seconds: 3, effects: { background: { color: '#f0e040' } } },
      { file: 'wide.mp4', onTop: true, startSeconds: 4, seconds: 2, effects: { crop: { left: 0.1, top: 0.4, right: 0.5, bottom: 0 }, layout: { x: 0.3, y: 0.4, scale: 0.4, rotation: 12, flipX: true }, frame: { corners: 0.4, border: { color: '#ffffff', width: 0.03 }, shadow: 0.6 } } },
      { file: 'tall.mp4', onTop: true, startSeconds: 6, seconds: 2, effects: { crop: { left: 0.2, top: 0, right: 0, bottom: 0.6 }, layout: { x: 0.7, y: 0.6, scale: 0.6 }, mask: { id: 'circle', x: 0.5, y: 0.5, size: 0.9 } } },
    ],
    frames: [15, 75, 150, 195, 225, 270],
    whole: true,
  });
});

test('the crop box, the background and undo work by hand', async ({ page }) => {
  const dir = await workFolder();
  await ffmpeg(...moving('1280x720', 2), join(dir, 'talk.mp4'));
  await ffmpeg(...still('color=c=0x2050c0:size=900x700'), join(dir, 'sky.png'));
  await openEditor(page);
  await createProject(page, 'Crop by hand');
  await importFiles(page, [join(dir, 'talk.mp4'), join(dir, 'sky.png')]);
  await addToTimeline(page, 'talk.mp4');
  await timeline(page).getByRole('button', { name: /^talk\.mp4, starts at/ }).first().click();
  await page.getByRole('button', { name: 'Crop the picture' }).click();
  const box = page.getByTestId('crop-box');
  await box.scrollIntoViewIfNeeded();
  const before = (await box.boundingBox())!;
  const drag = async (handle: string, x: number, y: number) => {
    const at = (await box.locator(`[data-handle="${handle}"]`).boundingBox())!;
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
    await page.mouse.down();
    await page.mouse.move(at.x + at.width / 2 + x, at.y + at.height / 2 + y, { steps: 5 });
    await page.mouse.up();
  };
  await drag('left', before.width / 2, 0);
  const left = page.getByRole('textbox', { name: 'Cut from the left value in percent' });
  await expect(left).toHaveValue(/^(49|50|51)/);
  await drag('right-bottom', -before.width / 4, -before.height / 4);
  const right = page.getByRole('textbox', { name: 'Cut from the right value in percent' });
  await expect(right).toHaveValue(/^(24|25|26)/);
  await page.getByRole('combobox', { name: 'Around the picture' }).selectOption('picture');
  await seek(page, 10);
  await page.waitForTimeout(800);
  if (process.env.PT_OUT) await page.screenshot({ path: join(process.env.PT_OUT, 'crop-panel.png') });

  const undo = page.getByRole('button', { name: 'Undo', exact: true });
  await undo.click();
  await expect(page.getByRole('combobox', { name: 'Around the picture' })).toHaveValue('black');
  await undo.click();
  await expect(right).toHaveValue(/^0/);
  await expect(left).toHaveValue(/^(49|50|51)/);
  await expect(page.getByText(/Saved in this browser/)).toBeVisible();
  await page.reload();
  await page.getByText('Crop by hand', { exact: true }).first().click();
  await timeline(page).getByRole('button', { name: /^talk\.mp4, starts at/ }).first().click();
  await expect(page.getByRole('textbox', { name: 'Cut from the left value in percent' })).toHaveValue(/^(49|50|51)/);
  await expect(media(page)).toBeVisible();
});
