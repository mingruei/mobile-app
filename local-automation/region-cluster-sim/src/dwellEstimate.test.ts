import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { estimateDwellsHeuristic, heuristicDwellMinutes } from './dwellEstimate.ts';

describe('heuristicDwellMinutes', () => {
  it('gives castles longer dwell than gates', () => {
    assert.equal(heuristicDwellMinutes('府内城跡'), 90);
    assert.equal(heuristicDwellMinutes('崇福寺 山門（旧福岡城門）'), 30);
  });

  it('recognizes museums, shrines, food', () => {
    assert.equal(heuristicDwellMinutes('豊後森藩資料館'), 90);
    assert.equal(heuristicDwellMinutes('櫛田神社'), 45);
    assert.equal(heuristicDwellMinutes('中津炸雞森山'), 45);
  });
});

describe('estimateDwellsHeuristic', () => {
  it('maps every place', () => {
    const map = estimateDwellsHeuristic([
      {
        placeIndex: 0,
        label: '熊本城',
        latitude: 1,
        longitude: 1,
        hasCoords: true,
      },
    ]);
    assert.equal(map.get(0)?.dwellMinutes, 90);
    assert.equal(map.get(0)?.source, 'heuristic');
  });
});
