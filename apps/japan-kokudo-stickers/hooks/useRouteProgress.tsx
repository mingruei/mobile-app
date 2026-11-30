import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import {
  EMPTY_ROUTE_PROGRESS_ENTRY,
  withFieldUpdate,
  type RouteProgressEntry,
  type RouteProgressField,
  type RouteProgressMap,
} from '../types/routeProgress';
import { loadProgressMap, saveProgressMap } from '../utils/routeProgressStorage';

type RouteProgressContextValue = {
  loaded: boolean;
  progressMap: RouteProgressMap;
  getProgress: (routeId: number) => RouteProgressEntry;
  toggleProgress: (routeId: number, field: RouteProgressField) => void;
  markProgressCollected: (routeId: number, field: RouteProgressField) => void;
  reloadProgressMap: () => Promise<void>;
};

const RouteProgressContext = createContext<RouteProgressContextValue | null>(null);

export function RouteProgressProvider({ children }: { children: ReactNode }) {
  const [loaded, setLoaded] = useState(false);
  const [progressMap, setProgressMap] = useState<RouteProgressMap>({});

  useEffect(() => {
    let active = true;
    loadProgressMap()
      .then((map) => {
        if (active) {
          setProgressMap(map);
        }
      })
      .catch(() => {
        if (active) {
          setProgressMap({});
        }
      })
      .finally(() => {
        if (active) {
          setLoaded(true);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const persist = useCallback((nextMap: RouteProgressMap) => {
    void saveProgressMap(nextMap).catch(() => undefined);
  }, []);

  const getProgress = useCallback(
    (routeId: number) => progressMap[routeId] ?? EMPTY_ROUTE_PROGRESS_ENTRY,
    [progressMap],
  );

  const toggleProgress = useCallback(
    (routeId: number, field: RouteProgressField) => {
      setProgressMap((current) => {
        const previous = current[routeId] ?? EMPTY_ROUTE_PROGRESS_ENTRY;
        const next = {
          ...current,
          [routeId]: withFieldUpdate(previous, field, !previous[field]),
        };
        persist(next);
        return next;
      });
    },
    [persist],
  );

  const markProgressCollected = useCallback(
    (routeId: number, field: RouteProgressField) => {
      setProgressMap((current) => {
        const previous = current[routeId] ?? EMPTY_ROUTE_PROGRESS_ENTRY;
        if (previous[field]) {
          return current;
        }
        const next = {
          ...current,
          [routeId]: withFieldUpdate(previous, field, true),
        };
        persist(next);
        return next;
      });
    },
    [persist],
  );

  const reloadProgressMap = useCallback(async () => {
    const map = await loadProgressMap();
    setProgressMap(map);
  }, []);

  const value = useMemo(
    () => ({
      loaded,
      progressMap,
      getProgress,
      toggleProgress,
      markProgressCollected,
      reloadProgressMap,
    }),
    [loaded, progressMap, getProgress, toggleProgress, markProgressCollected, reloadProgressMap],
  );

  return <RouteProgressContext.Provider value={value}>{children}</RouteProgressContext.Provider>;
}

export function useRouteProgress(): RouteProgressContextValue {
  const value = useContext(RouteProgressContext);
  if (!value) {
    throw new Error('useRouteProgress must be used within RouteProgressProvider');
  }
  return value;
}
