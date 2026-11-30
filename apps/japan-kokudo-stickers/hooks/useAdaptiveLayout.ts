import { useMemo } from 'react';
import { useWindowDimensions } from 'react-native';

import { getAdaptiveLayoutMetrics } from '../utils/adaptiveLayout';

export function useAdaptiveLayout() {
  const { width, height } = useWindowDimensions();
  return useMemo(() => getAdaptiveLayoutMetrics(width, height), [width, height]);
}
