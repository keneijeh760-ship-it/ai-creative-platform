import { describe, expect, it } from 'vitest';
import { EDIT_RECIPES, EDITING_TASTE, editRecipe } from './editing-taste';
import { TEXT_FONTS } from './frame-layout';
import { SOUND_EFFECTS } from './sound-effects';
import { FILTERS, MOTIONS, TRANSITIONS } from './visual-effects';

const LISTS = { filters: FILTERS, transitions: TRANSITIONS, motions: MOTIONS, sounds: SOUND_EFFECTS, fonts: TEXT_FONTS };

describe('editing taste', () => {
  it('names only filters, transitions, movements, sounds and fonts that the app has', () => {
    for (const recipe of EDIT_RECIPES) {
      for (const [kind, list] of Object.entries(LISTS)) {
        const known = list.map((item) => item.id as string);
        for (const id of recipe.uses[kind as keyof typeof LISTS]) expect(known, `${recipe.id} ${kind}`).toContain(id);
      }
    }
  });

  it('stays short, because it is paid for with every request', () => {
    expect(EDITING_TASTE.length).toBeLessThan(3_200);
    for (const recipe of EDIT_RECIPES) expect(editRecipe(recipe.id)!.length, recipe.id).toBeLessThan(1_200);
  });

  it('has one recipe for each kind, and none for a kind it does not know', () => {
    expect(new Set(EDIT_RECIPES.map((recipe) => recipe.id)).size).toBe(EDIT_RECIPES.length);
    expect(editRecipe('talking')).toContain('Good choices here: filters portrait, fresh');
    expect(editRecipe('opera')).toBeUndefined();
  });
});
