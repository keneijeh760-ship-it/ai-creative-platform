import assert from 'node:assert/strict';
import { it } from 'node:test';
import { ScreenChoiceKeeper } from './screen-choice';

it('gives a chosen screen once, soon, and only when it was offered', () => {
  let now = 0;
  const screens = new ScreenChoiceKeeper(() => now);
  const source = { id: 'screen:1:0' } as Electron.DesktopCapturerSource;
  assert.throws(() => screens.choose('screen:1:0', false), /no longer there/);
  screens.offer([source]);
  assert.equal(screens.take(), null);
  screens.choose('screen:1:0', true);
  assert.equal(screens.waiting(), true);
  assert.equal(screens.take()?.source, source);
  assert.equal(screens.take(), null);
  screens.choose('screen:1:0', true);
  now = 60_000;
  assert.equal(screens.waiting(), false);
  assert.equal(screens.take(), null);
});
