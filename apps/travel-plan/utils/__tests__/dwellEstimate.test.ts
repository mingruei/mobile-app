import { estimateDwellsForLabels, heuristicDwellMinutes } from '../dwellEstimate';

describe('heuristicDwellMinutes', () => {
  it('gives castles longer dwell than gates', () => {
    expect(heuristicDwellMinutes('府内城跡')).toBe(90);
    expect(heuristicDwellMinutes('崇福寺 山門（旧福岡城門）')).toBe(30);
  });

  it('recognizes museums and food', () => {
    expect(heuristicDwellMinutes('豊後森藩資料館')).toBe(90);
    expect(heuristicDwellMinutes('中津炸雞森山')).toBe(45);
  });
});

describe('estimateDwellsForLabels', () => {
  it('maps by index', () => {
    const map = estimateDwellsForLabels(['熊本城', 'unknown spot']);
    expect(map.get(0)?.dwellMinutes).toBe(90);
    expect(map.get(1)?.dwellMinutes).toBe(60);
  });
});
