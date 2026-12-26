/**
 * workspace-map-migrate.cjs - Turn a path-placed system map (monorepo form) into a member-placed one.
 *
 * Nothing here writes. A component or contract with `path` and no `member` is matched to a manifest
 * member by exact path, then by the member path that contains it (the rest becomes `subpath`), then by
 * the one member whose name equals the entry's name or id. Placed entries lose `path` and `repo` and
 * the top-level `org` goes (the manifest holds it); everything else, including order, is kept.
 *
 * @module workspace-map-migrate
 */

'use strict';

const fs = require('fs');
const { validateSystemMap } = require('../../../../hooks/lib/system-map.cjs');
const { parseJson } = require('../../../../hooks/lib/workspace-manifest-validate.cjs');

const MAX_MAP_BYTES = 1024 * 1024;
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * The map file as parsed, without validation (a path-placed map is invalid against a manifest by definition).
 * @returns {{ map: object|null, error?: string }} map is null when the file is absent or not usable
 */
function readMapForInit(file) {
  let text;
  try {
    if (fs.statSync(file).size > MAX_MAP_BYTES) return { map: null, error: 'system-map.json is larger than 1 MB' };
    text = fs.readFileSync(file, 'utf8');
  } catch (err) {
    return err && err.code === 'ENOENT' ? { map: null } : { map: null, error: 'system-map.json cannot be read' };
  }
  const { value, error } = parseJson(text, 'system-map.json');
  if (error) return { map: null, error };
  return isObject(value) ? { map: value } : { map: null, error: 'system-map.json must be a JSON object' };
}

/** `{ member, subpath? }` for a path-placed entry, or null. */
function placeFor(entry, key, members) {
  const rel = entry.path;
  const exact = members.find((m) => m.path === rel);
  if (exact) return { member: exact.name };
  const inside = members.filter((m) => rel.startsWith(`${m.path}/`)).sort((a, b) => b.path.length - a.path.length)[0];
  if (inside) return { member: inside.name, subpath: rel.slice(inside.path.length + 1) };
  const named = members.filter((m) => m.name === key);
  return named.length === 1 ? { member: named[0].name } : null;
}

/** The entry with `path`/`repo` replaced by its placement, keys in their old order. */
function placed(entry, place) {
  const out = {};
  for (const [k, v] of Object.entries(entry)) {
    if (k === 'path') Object.assign(out, place);
    else if (k !== 'repo' && k !== 'member' && k !== 'subpath') out[k] = v;
  }
  return out;
}

/**
 * @param {object} map Parsed map
 * @param {{ members: { name: string, path: string }[] }} manifest
 * @returns {{ map: object, changed: boolean } | { unmatched: string[] }}
 */
function migratePathMap(map, manifest) {
  const unmatched = [];
  let changed = false;
  const convert = (items, idKey) => (Array.isArray(items) ? items : []).map((entry) => {
    if (!isObject(entry) || typeof entry.path !== 'string' || entry.member !== undefined) return entry;
    const place = placeFor(entry, entry[idKey], manifest.members);
    if (!place) {
      unmatched.push(`${entry[idKey]} (${entry.path})`);
      return entry;
    }
    changed = true;
    return placed(entry, place);
  });
  const next = { ...map };
  if (Array.isArray(map.components)) next.components = convert(map.components, 'name');
  if (Array.isArray(map.contracts)) next.contracts = convert(map.contracts, 'id');
  if (unmatched.length > 0) return { unmatched };
  if (!changed) return { map, changed: false };
  delete next.org;
  return { map: next, changed: true };
}

/** `{ map }` for a converted map, `{ fail }` when entries have no member or the result is invalid, `{}` to seed or keep as today. */
function convertedMap(mapFile, mapRel, manifest) {
  const { map, error } = readMapForInit(mapFile);
  if (!map) return error ? { note: `${mapRel}: not converted (${error})` } : {};
  const result = migratePathMap(map, manifest);
  if (result.unmatched) {
    return { fail: [`${mapRel}: path-placed entries with no member: ${result.unmatched.join(', ')}; add their members with --add-member <path>=<repo>, or remove the entries from the map, and re-run init`] };
  }
  if (!result.changed) return {};
  const { errors } = validateSystemMap(result.map, { manifest });
  return errors.length > 0 ? { fail: [`${mapRel}: the converted map is invalid, nothing written: ${errors.join('; ')}`] } : { map: result.map };
}

module.exports = { readMapForInit, migratePathMap, convertedMap };
