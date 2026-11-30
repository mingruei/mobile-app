import { useCallback, useEffect, useRef, useState } from 'react';

import {
  COLLECTIBLE_PROGRESS_FIELD,
  type RouteCollectible,
  type CollectibleKind,
} from '../types/routeCollectible';
import {
  deleteRouteCollectible,
  listRouteCollectibles,
  saveRouteCollectibleFromUri,
} from '../utils/routeCollectibleStorage';
import { persistUploadImage } from '../utils/persistUploadImage';
import {
  pickCollectibleBySource,
  type CollectibleUploadSource,
} from '../utils/routeCollectibleUpload';
import { useRouteProgress } from './useRouteProgress';

type UseRouteCollectiblesResult = {
  items: RouteCollectible[];
  loading: boolean;
  uploading: boolean;
  error: string | null;
  refresh: () => void;
  uploadFromSource: (source: CollectibleUploadSource) => Promise<void>;
  removeItem: (item: RouteCollectible) => void;
};

export function useRouteCollectibles(
  routeId: number,
  kind: CollectibleKind,
): UseRouteCollectiblesResult {
  const { getProgress, markProgressCollected } = useRouteProgress();
  const [items, setItems] = useState<RouteCollectible[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const progressField = COLLECTIBLE_PROGRESS_FIELD[kind];
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refresh = useCallback(() => {
    setLoading(true);
    try {
      const nextItems = listRouteCollectibles(routeId, kind);
      if (!mountedRef.current) {
        return;
      }
      setItems(nextItems);
      setError(null);
    } catch (err) {
      if (!mountedRef.current) {
        return;
      }
      setError(err instanceof Error ? err.message : 'collectible-load-failed');
    } finally {
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  }, [routeId, kind]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    if (items.length === 0) {
      return;
    }

    const progress = getProgress(routeId);
    if (!progress[progressField]) {
      markProgressCollected(routeId, progressField);
    }
  }, [routeId, getProgress, items.length, markProgressCollected, progressField]);

  const uploadFromSource = useCallback(
    async (source: CollectibleUploadSource) => {
      setError(null);

      try {
        const selections = await pickCollectibleBySource(source);
        if (selections.length === 0) {
          return;
        }

        setUploading(true);
        const existingCount = listRouteCollectibles(routeId, kind).length;

        for (const selection of selections) {
          if (!mountedRef.current) {
            return;
          }
          const persistedUri = await persistUploadImage(
            selection.uri,
            selection.mimeType ?? 'image/jpeg',
            { base64Data: selection.base64 },
          );
          await saveRouteCollectibleFromUri(
            routeId,
            kind,
            persistedUri,
            selection.mimeType,
            { base64Data: selection.base64 },
          );
        }

        const savedItems = listRouteCollectibles(routeId, kind);
        const uploadSucceeded = savedItems.length > existingCount;
        if (!uploadSucceeded) {
          throw new Error('collectible-upload-failed');
        }

        if (!mountedRef.current) {
          return;
        }

        markProgressCollected(routeId, progressField);
        refresh();
      } catch (err) {
        if (!mountedRef.current) {
          return;
        }
        if (err instanceof Error) {
          setError(err.message);
        } else {
          setError('collectible-upload-failed');
        }
      } finally {
        if (mountedRef.current) {
          setUploading(false);
        }
      }
    },
    [routeId, kind, markProgressCollected, progressField, refresh],
  );

  const removeItem = useCallback(
    (item: RouteCollectible) => {
      deleteRouteCollectible(item);
      refresh();
    },
    [refresh],
  );

  return {
    items,
    loading,
    uploading,
    error,
    refresh,
    uploadFromSource,
    removeItem,
  };
}
