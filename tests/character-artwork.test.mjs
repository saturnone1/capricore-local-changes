// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { requireCapriAvatar } from '../apps/desktop/avatar-catalog.mjs';
import { applyCharacterArtwork, loadCharacterPacks } from '../apps/desktop/character-artwork.mjs';
import {
  COMPANION_DEFAULTS,
  validateCompanionSettings,
} from '../apps/desktop/companion-settings.mjs';
import { Preferences } from '../apps/desktop/preferences.mjs';
import { sourceFiles } from '../packages/installer/src/payload.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));

test('release payload includes character artwork, attribution and setup instructions', () => {
  const files = sourceFiles(root);
  for (const file of [
    'CHARACTERS.md',
    'assets/characters/ATTRIBUTION.txt',
    ...[
      'anoko',
      'chiikawa',
      'dekatsuyo',
      'furuhonya',
      'hachiware',
      'kurimanju',
      'momonga',
      'rakko',
      'shisa',
      'siren',
      'usagi',
    ].map((id) => `assets/characters/${id}/idle-0.png`),
  ])
    assert.ok(files.includes(file), file);
});

test('local character artwork keeps the built-in frame and action contract', () => {
  const catalog = requireCapriAvatar(root);
  const packs = loadCharacterPacks(path.join(root, 'assets/characters'), catalog.canvas);
  assert.deepEqual([...packs.keys()].sort(), [
    'anoko',
    'chiikawa',
    'dekatsuyo',
    'furuhonya',
    'hachiware',
    'kurimanju',
    'momonga',
    'rakko',
    'shisa',
    'siren',
    'usagi',
  ]);
  const pack = packs.get('chiikawa');
  const selected = applyCharacterArtwork(catalog, pack);
  assert.deepEqual(selected.publicSprites(), catalog.publicSprites());
  assert.deepEqual(selected.publicAnimation(), catalog.publicAnimation());
  assert.equal(
    selected.frames.find((frame) => frame.id === catalog.defaultId).file,
    pack.frames.idle[0],
  );
  assert.notEqual(
    selected.frames.find((frame) => frame.id === catalog.defaultId).file,
    catalog.frames.find((frame) => frame.id === catalog.defaultId).file,
  );
  assert.equal(applyCharacterArtwork(catalog, packs.get('missing')), catalog);
});

test('missing artwork is skipped and the appearance preference persists independently', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'capri-character-'));
  try {
    const directory = path.join(root, 'broken');
    mkdirSync(directory);
    writeFileSync(
      path.join(directory, 'pet.json'),
      JSON.stringify({ id: 'broken', displayName: 'Broken' }),
    );
    assert.equal(loadCharacterPacks(root, { width: 1254, height: 1254 }).size, 0);
    const config = path.join(root, 'companion.json');
    const prefs = new Preferences(config, COMPANION_DEFAULTS, validateCompanionSettings);
    prefs.set({ ...prefs.value, characterPackId: 'usagi' });
    const next = new Preferences(config, COMPANION_DEFAULTS, validateCompanionSettings);
    assert.equal(next.value.characterPackId, 'usagi');
    assert.equal(next.value.detachedStyle, prefs.value.detachedStyle);
    assert.throws(
      () => prefs.set({ ...prefs.value, characterPackId: '../other' }),
      /Invalid companion settings/,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
