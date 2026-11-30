import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { dedupeConsecutive, simplifyPolyline } from '../simplify-polyline.mjs';

describe('simplifyPolyline', () => {
  it('dedupes consecutive duplicates', () => {
    assert.deepEqual(
      dedupeConsecutive([
        [1, 1],
        [1, 1],
        [2, 2],
      ]),
      [
        [1, 1],
        [2, 2],
      ],
    );
  });

  it('keeps endpoints and drops nearly colinear midpoints', () => {
    const points = [
      [0, 0],
      [0.00001, 0.0005],
      [0, 1],
    ];
    const simplified = simplifyPolyline(points, 0.0002);
    assert.equal(simplified.length, 2);
    assert.deepEqual(simplified[0], [0, 0]);
    assert.deepEqual(simplified[simplified.length - 1], [0, 1]);
  });
});
