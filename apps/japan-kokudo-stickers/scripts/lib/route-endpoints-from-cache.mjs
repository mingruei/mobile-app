import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const PREFECTURE_NAMES = [
  '北海道',
  '青森県',
  '岩手県',
  '宮城県',
  '秋田県',
  '山形県',
  '福島県',
  '茨城県',
  '栃木県',
  '群馬県',
  '埼玉県',
  '千葉県',
  '東京都',
  '神奈川県',
  '新潟県',
  '富山県',
  '石川県',
  '福井県',
  '山梨県',
  '長野県',
  '岐阜県',
  '静岡県',
  '愛知県',
  '三重県',
  '滋賀県',
  '京都府',
  '大阪府',
  '兵庫県',
  '奈良県',
  '和歌山県',
  '鳥取県',
  '島根県',
  '岡山県',
  '広島県',
  '山口県',
  '徳島県',
  '香川県',
  '愛媛県',
  '高知県',
  '福岡県',
  '佐賀県',
  '長崎県',
  '熊本県',
  '大分県',
  '宮崎県',
  '鹿児島県',
  '沖縄県',
];

/** @param {string | null | undefined} place */
export function prefectureFromPlace(place) {
  if (!place) {
    return null;
  }
  for (const name of PREFECTURE_NAMES) {
    if (place.startsWith(name) || place.includes(name)) {
      return name;
    }
  }
  return null;
}

/**
 * Prefer mainline 国道N号 relations that carry both from and to.
 * @param {string} cacheDir
 * @returns {Record<number, { fromJa: string | null, toJa: string | null, relationName: string | null }>}
 */
export function collectEndpointsFromOverpassCache(cacheDir) {
  /** @type {Record<number, { fromJa: string | null, toJa: string | null, relationName: string | null, score: number }>} */
  const byRef = {};

  for (const file of readdirSync(cacheDir)) {
    if (!file.endsWith('.json')) {
      continue;
    }
    const payload = JSON.parse(readFileSync(join(cacheDir, file), 'utf8'));
    for (const element of payload.elements ?? []) {
      if (element.type !== 'relation') {
        continue;
      }
      const tags = element.tags ?? {};
      if (tags.network !== 'JP:national') {
        continue;
      }
      const ref = Number(tags.ref);
      if (!Number.isFinite(ref)) {
        continue;
      }

      const fromJa = typeof tags.from === 'string' && tags.from.trim() ? tags.from.trim() : null;
      const toJa = typeof tags.to === 'string' && tags.to.trim() ? tags.to.trim() : null;
      if (!fromJa && !toJa) {
        continue;
      }

      const name = typeof tags.name === 'string' ? tags.name : '';
      const score =
        (fromJa && toJa ? 4 : 0) +
        (name === `国道${ref}号` ? 2 : name.includes(`国道${ref}号`) ? 1 : 0);

      const current = byRef[ref];
      if (!current || score > current.score) {
        byRef[ref] = { fromJa, toJa, relationName: name || null, score };
      }
    }
  }

  /** @type {Record<number, { fromJa: string | null, toJa: string | null, relationName: string | null }>} */
  const result = {};
  for (const [ref, value] of Object.entries(byRef)) {
    result[Number(ref)] = {
      fromJa: value.fromJa,
      toJa: value.toJa,
      relationName: value.relationName,
    };
  }
  return result;
}

/**
 * Align prefecture list with OSM from → to when those prefectures are known.
 * @param {string[]} prefectures
 * @param {string | null | undefined} fromJa
 * @param {string | null | undefined} toJa
 */
export function orderPrefecturesByEndpoints(prefectures, fromJa, toJa) {
  if (!Array.isArray(prefectures) || prefectures.length === 0) {
    return prefectures ?? [];
  }

  const fromPref = prefectureFromPlace(fromJa);
  const toPref = prefectureFromPlace(toJa);
  if (!fromPref && !toPref) {
    return [...prefectures];
  }

  if (fromPref && toPref && fromPref === toPref) {
    const rest = prefectures.filter((name) => name !== fromPref);
    return [fromPref, ...rest];
  }

  if (fromPref && toPref) {
    const middle = prefectures.filter((name) => name !== fromPref && name !== toPref);
    const hasFrom = prefectures.includes(fromPref);
    const hasTo = prefectures.includes(toPref);
    if (hasFrom && hasTo) {
      return [fromPref, ...middle, toPref];
    }
    if (hasFrom) {
      return [fromPref, ...prefectures.filter((name) => name !== fromPref)];
    }
    if (hasTo) {
      return [...prefectures.filter((name) => name !== toPref), toPref];
    }
  }

  if (fromPref && prefectures.includes(fromPref)) {
    return [fromPref, ...prefectures.filter((name) => name !== fromPref)];
  }

  if (toPref && prefectures.includes(toPref)) {
    return [...prefectures.filter((name) => name !== toPref), toPref];
  }

  return [...prefectures];
}
