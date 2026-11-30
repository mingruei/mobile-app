/**
 * Douglas–Peucker polyline simplification.
 * Points are [lat, lng].
 */

function squareDistance(a, b) {
  const dLat = a[0] - b[0];
  const dLng = a[1] - b[1];
  return dLat * dLat + dLng * dLng;
}

function squareSegmentDistance(point, start, end) {
  let x = start[0];
  let y = start[1];
  let dx = end[0] - x;
  let dy = end[1] - y;

  if (dx !== 0 || dy !== 0) {
    const t = ((point[0] - x) * dx + (point[1] - y) * dy) / (dx * dx + dy * dy);
    if (t > 1) {
      x = end[0];
      y = end[1];
    } else if (t > 0) {
      x += dx * t;
      y += dy * t;
    }
  }

  dx = point[0] - x;
  dy = point[1] - y;
  return dx * dx + dy * dy;
}

function simplifyDouglasPeucker(points, sqTolerance) {
  const length = points.length;
  const markers = new Uint8Array(length);
  markers[0] = 1;
  markers[length - 1] = 1;

  const stack = [[0, length - 1]];
  while (stack.length > 0) {
    const [first, last] = stack.pop();
    let maxSqDist = 0;
    let index = -1;

    for (let i = first + 1; i < last; i += 1) {
      const sqDist = squareSegmentDistance(points[i], points[first], points[last]);
      if (sqDist > maxSqDist) {
        index = i;
        maxSqDist = sqDist;
      }
    }

    if (maxSqDist > sqTolerance && index >= 0) {
      markers[index] = 1;
      stack.push([first, index], [index, last]);
    }
  }

  const simplified = [];
  for (let i = 0; i < length; i += 1) {
    if (markers[i]) {
      simplified.push(points[i]);
    }
  }
  return simplified;
}

/** Drop consecutive duplicates. */
export function dedupeConsecutive(points) {
  if (points.length === 0) {
    return [];
  }
  const result = [points[0]];
  for (let i = 1; i < points.length; i += 1) {
    const prev = result[result.length - 1];
    const curr = points[i];
    if (prev[0] !== curr[0] || prev[1] !== curr[1]) {
      result.push(curr);
    }
  }
  return result;
}

/**
 * @param {Array<[number, number]>} points
 * @param {number} toleranceDegrees ~0.00015 ≈ 15–20 m near Japan
 */
export function simplifyPolyline(points, toleranceDegrees = 0.00015) {
  const cleaned = dedupeConsecutive(points);
  if (cleaned.length <= 2) {
    return cleaned;
  }
  return simplifyDouglasPeucker(cleaned, toleranceDegrees * toleranceDegrees);
}

export function pointDistance(a, b) {
  return Math.sqrt(squareDistance(a, b));
}
