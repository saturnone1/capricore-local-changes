// SPDX-License-Identifier: GPL-3.0-only
// Reads local pet.json and preconverted PNG frames without changing Capri avatar commands.
import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const idPattern = /^[a-z0-9][a-z0-9_-]{0,47}$/;
const pngMagic = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const states = ['idle', 'happy', 'failed', 'waiting', 'working', 'review'];

function readPack(directory, id, canvas) {
  try {
    const manifest = path.join(directory, 'pet.json');
    const metadata = lstatSync(manifest);
    if (!metadata.isFile() || metadata.size > 16384) return null;
    const { id: declaredId, displayName } = JSON.parse(
      readFileSync(manifest, 'utf8').replace(/^\uFEFF/, ''),
    );
    if (
      declaredId !== id ||
      typeof displayName !== 'string' ||
      !displayName.trim() ||
      displayName.length > 80 ||
      /\p{Cc}/u.test(displayName)
    )
      return null;
    const frames = {};
    for (const state of states) {
      frames[state] = [];
      for (let i = 0; i < 8; i++) {
        const file = path.join(directory, `${state}-${i}.png`);
        const stat = lstatSync(file, { throwIfNoEntry: false });
        if (!stat?.isFile() || stat.size < 33 || stat.size > 2_000_000) break;
        const png = readFileSync(file);
        if (
          !png.subarray(0, 8).equals(pngMagic) ||
          png.readUInt32BE(16) !== canvas.width ||
          png.readUInt32BE(20) !== canvas.height
        )
          break;
        frames[state].push(file);
      }
    }
    return frames.idle.length ? { id, name: displayName.trim(), frames } : null;
  } catch {
    return null;
  }
}

export function loadCharacterPacks(root, canvas) {
  const packs = new Map();
  try {
    if (!lstatSync(root).isDirectory()) return packs;
    for (const entry of readdirSync(root, { withFileTypes: true })) {
      if (!entry.isDirectory() || !idPattern.test(entry.name)) continue;
      const pack = readPack(path.join(root, entry.name), entry.name, canvas);
      if (pack) packs.set(pack.id, pack);
    }
  } catch {
    // A missing artwork directory leaves the original Capri catalog available.
  }
  return packs;
}

function artworkState(frame) {
  if (frame.kind === 'reviewed_music') return 'idle';
  if (['happy', 'smirk', 'surprised'].includes(frame.expression)) return 'happy';
  if (frame.expression === 'concerned') return 'failed';
  if (frame.expression === 'attentive') return 'waiting';
  if (frame.expression === 'thinking') return 'review';
  if (frame.expression === 'focused') return 'working';
  return 'idle';
}

// Project the artwork onto existing frame IDs and clips. The public avatar commands and
// model-facing descriptions still come from the original catalog.
export function applyCharacterArtwork(catalog, pack) {
  if (!pack) return catalog;
  const clipIndexes = new Map();
  for (const clip of catalog.publicAnimation()?.clips ?? [])
    clip.frames.forEach(({ id }, index) => {
      if (!clipIndexes.has(id)) clipIndexes.set(id, index);
    });
  const project = (frame) => {
    if (frame.kind === 'effect') return frame;
    const state = artworkState(frame);
    const files = pack.frames[state].length ? pack.frames[state] : pack.frames.idle;
    const index = clipIndexes.get(frame.id) ?? 0;
    return { ...frame, file: files[index % files.length], visibleBounds: undefined };
  };
  return {
    ...catalog,
    frames: catalog.frames.map(project),
    sprites: catalog.sprites.map(project),
    portraitFrames: catalog.portraitFrames.map(project),
    desktopPoseFrames: catalog.desktopPoseFrames.map(project),
    musicFrames: catalog.musicFrames.map(project),
  };
}
