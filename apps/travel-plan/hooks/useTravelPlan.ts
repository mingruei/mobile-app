import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { PlaceRef } from '../types/place';
import type { PreTripChecklist, PreTripChecklistSectionId } from '../types/preTripChecklist';
import type {
  CarRental,
  FlightInfo,
  LegTravelMode,
  Screen,
  ShoppingListItem,
  TransferToAirport,
  Trip,
  TripDay,
} from '../types/trip';
import {
  annotateChecklistMedicineForTripDays,
  loadPreTripChecklist,
  toggleChecklistItemDone,
} from '../utils/preTripChecklistStorage';
import {
  requestDeparturePermission,
  syncDepartureNotifications,
} from '../utils/departureNotifications';
import {
  applyOutboundFlightDates,
  applyReturnFlightDates,
  applyTripDateRange,
} from '../utils/tripDates';
import {
  combineDateAndTime,
  toDateOnlyString,
  toIsoFromDate,
} from '../utils/formatTime';
import {
  dayEndPlace,
  itineraryOptionsForDay,
  type DayItineraryOptions,
} from '../utils/dayItinerary';
import { defaultLegTravelMode } from '../utils/legTravelMode';
import { rebuildDayLegsPreservingModes } from '../utils/preserveDayLegModes';
import {
  createDayStop,
  createPendingPlaceItem,
  createTimeBlockStop,
  createTrip,
  ensureDayLegs,
} from '../utils/tripFactory';
import { parseTrips, serializeTrips, TRIPS_STORAGE_KEY } from '../utils/tripStorage';
import { createSerialMutationQueue } from '../utils/serialMutationQueue';
import { refreshDayLegs } from '../utils/refreshDayLegs';
import { isReturnDepartureDay } from '../utils/returnAirport';
import { buildDayTimeline } from '../utils/timeline';
import {
  movePendingPlaceToDay as applyMovePendingPlaceToDay,
  removePendingPlace as applyRemovePendingPlace,
  transferStopToPending as applyTransferStopToPending,
} from '../utils/pendingPlaces';
import {
  transferStopBetweenDays,
  type StopTransferMode,
} from '../utils/transferStopBetweenDays';

function touch(trip: Trip): Trip {
  const updatedAt = new Date().toISOString();
  return {
    ...trip,
    updatedAt,
    syncMeta: { ...trip.syncMeta, updatedAt },
  };
}

export function useTravelPlan() {
  const [ready, setReady] = useState(false);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [screen, setScreen] = useState<Screen>({ name: 'list' });
  const [permissionGranted, setPermissionGranted] = useState(false);
  const [legErrors, setLegErrors] = useState<string[]>([]);
  const [legsLoading, setLegsLoading] = useState(false);
  /** Keep latest trips for sequential async writes (avoids stale-closure overwrites). */
  const tripsRef = useRef<Trip[]>(trips);
  tripsRef.current = trips;
  const enqueueMutation = useRef(createSerialMutationQueue()).current;
  const [pendingTripMerge, setPendingTripMerge] = useState<{
    local: Trip;
    remote: Trip;
    diffs: import('../utils/tripMergeDiff').TripMergeDiffItem[];
    mode: 'pull' | 'push';
    remoteSource: import('../utils/tripShareSync').TripShareRemoteSource;
  } | null>(null);

  const persist = useCallback(async (nextTrips: Trip[]) => {
    tripsRef.current = nextTrips;
    setTrips(nextTrips);
    await AsyncStorage.setItem(TRIPS_STORAGE_KEY, serializeTrips(nextTrips));
    await syncDepartureNotifications(nextTrips);
  }, []);

  /** Replace all local trips from a backup (used by Settings import). */
  const replaceAllTrips = useCallback(
    async (nextTrips: Trip[]) => {
      await enqueueMutation(async () => {
        await persist(nextTrips);
      });
      setScreen({ name: 'list' });
    },
    [enqueueMutation, persist],
  );

  /** Replace local trips without navigating away (used by cloud sync). */
  const replaceTripsData = useCallback(
    async (nextTrips: Trip[]) => {
      await enqueueMutation(async () => {
        await persist(nextTrips);
      });
    },
    [enqueueMutation, persist],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const granted = await requestDeparturePermission();
      const raw = await AsyncStorage.getItem(TRIPS_STORAGE_KEY);
      const loaded = parseTrips(raw);
      if (cancelled) return;
      setPermissionGranted(granted);
      tripsRef.current = loaded;
      setTrips(loaded);
      await syncDepartureNotifications(loaded);
      setReady(true);
    })().catch(() => {
      if (!cancelled) setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const selectedTrip = useMemo(() => {
    if (
      screen.name === 'list' ||
      screen.name === 'settings' ||
      screen.name === 'preTripChecklist' ||
      screen.name === 'privateDocuments'
    ) {
      return null;
    }
    return trips.find((trip) => trip.id === screen.tripId) ?? null;
  }, [screen, trips]);

  const selectedDay = useMemo(() => {
    if (screen.name !== 'day' || !selectedTrip) return null;
    return selectedTrip.days.find((day) => day.id === screen.dayId) ?? null;
  }, [screen, selectedTrip]);

  const openTripMergeResolve = useCallback(
    (pending: {
      local: Trip;
      remote: Trip;
      diffs: import('../utils/tripMergeDiff').TripMergeDiffItem[];
      mode: 'pull' | 'push';
      remoteSource: import('../utils/tripShareSync').TripShareRemoteSource;
    }) => {
      setPendingTripMerge(pending);
      setScreen({ name: 'tripMergeResolve', tripId: pending.local.id });
    },
    [],
  );

  /** Read-only launch check; never opens merge UI. */
  const checkSharedTripsCloudUpdates = useCallback(async () => {
    const { isShareCloudSyncEnabled } = await import('../utils/shareCloudSyncSettings');
    if (!isShareCloudSyncEnabled()) return [];
    const { findSharedTripsWithCloudUpdates } = await import('../utils/tripShareSync');
    return findSharedTripsWithCloudUpdates(tripsRef.current);
  }, []);

  const resolvePendingTripMerge = useCallback(
    async (merged: Trip) => {
      const pending = pendingTripMerge;
      setPendingTripMerge(null);
      if (!pending) {
        setScreen({ name: 'trip', tripId: merged.id });
        return;
      }
      try {
        const { applyResolvedSharedTrip } = await import('../utils/tripShareSync');
        const finalTrip = await applyResolvedSharedTrip(merged, pending.mode);
        await enqueueMutation(async () => {
          const next = tripsRef.current.map((trip) =>
            trip.id === finalTrip.id ? finalTrip : trip,
          );
          await persist(next);
        });
      } catch {
        await enqueueMutation(async () => {
          const next = tripsRef.current.map((trip) =>
            trip.id === merged.id ? merged : trip,
          );
          await persist(next);
        });
      }
      setScreen({ name: 'trip', tripId: merged.id });
    },
    [enqueueMutation, pendingTripMerge, persist],
  );

  const cancelPendingTripMerge = useCallback(() => {
    const tripId = pendingTripMerge?.local.id;
    setPendingTripMerge(null);
    if (tripId) {
      setScreen({ name: 'trip', tripId });
    } else {
      setScreen({ name: 'list' });
    }
  }, [pendingTripMerge]);

  /** Manual sync for one already-uploaded trip (never syncs the whole library). */
  const syncSharedTripNow = useCallback(
    async (tripId: string): Promise<'ok' | 'needs_resolve'> => {
      const { isShareCloudSyncEnabled } = await import('../utils/shareCloudSyncSettings');
      if (!isShareCloudSyncEnabled()) {
        throw new Error('請先在設定開啟「分享雲端同步」。');
      }
      const local = tripsRef.current.find((trip) => trip.id === tripId);
      if (!local?.syncMeta?.remoteId) {
        throw new Error('此行程尚未上傳雲端，請先「上傳並取得分享連結」。');
      }
      const { mergeAndPushSharedTrip } = await import('../utils/tripShareSync');
      const result = await mergeAndPushSharedTrip(local);
      if (result.status === 'needs_resolve') {
        openTripMergeResolve(result);
        return 'needs_resolve';
      }
      await enqueueMutation(async () => {
        const next = tripsRef.current.map((trip) =>
          trip.id === tripId ? result.trip : trip,
        );
        await persist(next);
      });
      return 'ok';
    },
    [enqueueMutation, openTripMergeResolve, persist],
  );

  const updateTripNow = useCallback(
    async (tripId: string, updater: (trip: Trip) => Trip) => {
      const next = tripsRef.current.map((trip) =>
        trip.id === tripId ? touch(updater(trip)) : trip,
      );
      await persist(next);
    },
    [persist],
  );

  const updateTrip = useCallback(
    async (tripId: string, updater: (trip: Trip) => Trip) => {
      await enqueueMutation(() => updateTripNow(tripId, updater));
    },
    [enqueueMutation, updateTripNow],
  );

  /** Replace one trip document (e.g. after AI itinerary apply). */
  const replaceTrip = useCallback(
    async (nextTrip: Trip) => {
      await updateTrip(nextTrip.id, () => nextTrip);
    },
    [updateTrip],
  );

  const replaceDayNow = useCallback(
    async (tripId: string, dayId: string, nextDay: TripDay) => {
      await updateTripNow(tripId, (trip) => ({
        ...trip,
        days: trip.days.map((day) => (day.id === dayId ? nextDay : day)),
      }));
    },
    [updateTripNow],
  );

  const replaceDay = useCallback(
    async (tripId: string, dayId: string, nextDay: TripDay) => {
      await enqueueMutation(() => replaceDayNow(tripId, dayId, nextDay));
    },
    [enqueueMutation, replaceDayNow],
  );

  const createNewTrip = useCallback(async () => {
    const template = await loadPreTripChecklist();
    const trip = createTrip(undefined, { preTripChecklist: template });
    await enqueueMutation(async () => {
      const next = [trip, ...tripsRef.current];
      await persist(next);
    });
    // New trips open the editor so the setup form is ready immediately.
    setScreen({ name: 'tripEdit', tripId: trip.id });
  }, [enqueueMutation, persist]);

  const saveTripChecklist = useCallback(
    async (tripId: string, checklist: PreTripChecklist) => {
      await updateTrip(tripId, (trip) => ({
        ...trip,
        preTripChecklist: annotateChecklistMedicineForTripDays(checklist, trip.days.length),
      }));
    },
    [updateTrip],
  );

  const toggleTripChecklistItem = useCallback(
    async (tripId: string, sectionId: PreTripChecklistSectionId, itemId: string) => {
      await updateTrip(tripId, (trip) => ({
        ...trip,
        preTripChecklist: toggleChecklistItemDone(trip.preTripChecklist, sectionId, itemId),
      }));
    },
    [updateTrip],
  );

  const deleteTrip = useCallback(
    async (tripId: string) => {
      await enqueueMutation(async () => {
        const next = tripsRef.current.filter((trip) => trip.id !== tripId);
        await persist(next);
      });
      setScreen({ name: 'list' });
      void import('../utils/tripSync')
        .then(({ markTripDeletedRemote }) => markTripDeletedRemote(tripId))
        .catch(() => undefined);
    },
    [enqueueMutation, persist],
  );

  const saveTransfer = useCallback(
    async (tripId: string, transfer: TransferToAirport) => {
      await updateTrip(tripId, (trip) => ({ ...trip, transferToAirport: transfer }));
      setScreen({ name: 'tripEdit', tripId });
    },
    [updateTrip],
  );

  const saveTransferFromAirport = useCallback(
    async (tripId: string, transfer: TransferToAirport) => {
      await updateTrip(tripId, (trip) => ({ ...trip, transferFromAirport: transfer }));
      setScreen({ name: 'tripEdit', tripId });
    },
    [updateTrip],
  );

  const saveFlight = useCallback(
    async (tripId: string, flight: FlightInfo) => {
      await updateTrip(tripId, (trip) => applyOutboundFlightDates(trip, flight));
      setScreen({ name: 'tripEdit', tripId });
    },
    [updateTrip],
  );

  const saveReturnFlight = useCallback(
    async (tripId: string, returnFlight: FlightInfo) => {
      await updateTrip(tripId, (trip) => {
        const withFlight = applyReturnFlightDates(trip, returnFlight);
        const lastIndex = withFlight.days.length - 1;
        return {
          ...withFlight,
          days: withFlight.days.map((day, index) => {
            if (index !== lastIndex) return day;
            // Last day ends at the airport — drop overnight lodging.
            return ensureDayLegs(
              { ...day, lodgingPlace: null, legs: [] },
              itineraryOptionsForDay({ ...withFlight, days: withFlight.days }, index),
            );
          }),
        };
      });
      setScreen({ name: 'tripEdit', tripId });
    },
    [updateTrip],
  );

  const setTripDates = useCallback(
    async (tripId: string, startDate: string, endDate: string) => {
      await updateTrip(tripId, (trip) => applyTripDateRange(trip, startDate, endDate));
    },
    [updateTrip],
  );

  /** Setup wizard: apply looked-up outbound + return flights and sync day range. */
  const applySetupFlights = useCallback(
    async (tripId: string, flight: FlightInfo, returnFlight: FlightInfo) => {
      await updateTrip(tripId, (trip) => {
        const withOutbound = applyOutboundFlightDates(trip, flight);
        const withReturn = applyReturnFlightDates(withOutbound, returnFlight);
        const lastIndex = withReturn.days.length - 1;
        return {
          ...withReturn,
          days: withReturn.days.map((day, index) => {
            if (index !== lastIndex) return day;
            return ensureDayLegs(
              { ...day, lodgingPlace: null, legs: [] },
              itineraryOptionsForDay(withReturn, index),
            );
          }),
        };
      });
    },
    [updateTrip],
  );

  const saveRental = useCallback(
    async (tripId: string, carRental: CarRental) => {
      await updateTrip(tripId, (trip) => {
        const next: Trip = { ...trip, carRental };
        const prevMode = defaultLegTravelMode(trip);
        const nextMode = defaultLegTravelMode(next);
        if (prevMode === nextMode) return next;
        return {
          ...next,
          days: next.days.map((day, index) =>
            ensureDayLegs(
              {
                ...day,
                legs: [],
                legTravelModes: [],
              },
              itineraryOptionsForDay(next, index),
              { travelMode: nextMode },
            ),
          ),
        };
      });
      setScreen({ name: 'tripEdit', tripId });
    },
    [updateTrip],
  );

  const saveShoppingList = useCallback(
    async (tripId: string, shoppingList: ShoppingListItem[]) => {
      await updateTrip(tripId, (trip) => ({ ...trip, shoppingList }));
    },
    [updateTrip],
  );

  const setJourneyActive = useCallback(
    async (tripId: string, journeyActive: boolean) => {
      await updateTrip(tripId, (trip) => ({ ...trip, journeyActive }));
    },
    [updateTrip],
  );

  const patchShoppingList = useCallback(
    async (
      tripId: string,
      updater: (list: ShoppingListItem[]) => ShoppingListItem[],
    ) => {
      await updateTrip(tripId, (trip) => ({
        ...trip,
        shoppingList: updater(trip.shoppingList ?? []),
      }));
    },
    [updateTrip],
  );

  const renameTrip = useCallback(
    async (tripId: string, title: string) => {
      // Allow empty while editing; do not restore the previous title on every keystroke
      // (that made the last character of the default "新行程" impossible to delete).
      await updateTrip(tripId, (trip) => ({ ...trip, title }));
    },
    [updateTrip],
  );

  const addDay = useCallback(
    async (tripId: string) => {
      await updateTrip(tripId, (trip) => {
        const lastDate = trip.endDate || trip.days.at(-1)?.date;
        const base = lastDate ? new Date(`${lastDate}T00:00:00`) : new Date();
        base.setDate(base.getDate() + 1);
        const date = toDateOnlyString(base);
        return applyTripDateRange(trip, trip.startDate || date, date);
      });
    },
    [updateTrip],
  );

  const updateDay = useCallback(
    async (tripId: string, dayId: string, updater: (day: TripDay) => TripDay) => {
      await updateTrip(tripId, (trip) => ({
        ...trip,
        days: trip.days.map((day) => (day.id === dayId ? updater(day) : day)),
      }));
    },
    [updateTrip],
  );

  const mutateDayWithLegsNow = useCallback(
    async (
      tripId: string,
      dayId: string,
      updater: (day: TripDay, itinerary: DayItineraryOptions) => TripDay,
      options?: {
        refreshLegs?: boolean;
        force?: boolean;
        /** Override when previous day's lodging was just changed in the same flow. */
        startPlace?: DayItineraryOptions['startPlace'];
        endPlace?: DayItineraryOptions['endPlace'];
      },
    ) => {
      const trip = tripsRef.current.find((item) => item.id === tripId);
      const dayIndex = trip?.days.findIndex((item) => item.id === dayId) ?? -1;
      const day = dayIndex >= 0 ? trip?.days[dayIndex] : undefined;
      if (!trip || !day || dayIndex < 0) return;

      const itinerary: DayItineraryOptions = {
        ...itineraryOptionsForDay(trip, dayIndex),
        ...(options?.startPlace !== undefined ? { startPlace: options.startPlace } : {}),
        ...(options?.endPlace !== undefined ? { endPlace: options.endPlace } : {}),
      };
      const travelMode = defaultLegTravelMode(trip);
      let nextDay = ensureDayLegs(updater(day, itinerary), itinerary, { travelMode });
      if (options?.refreshLegs) {
        setLegsLoading(true);
        setLegErrors([]);
        try {
          const result = await refreshDayLegs(nextDay, {
            force: options.force === true,
            defaultTravelMode: travelMode,
            ...itinerary,
          });
          setLegErrors(result.errors);
          nextDay = result.day;
        } finally {
          setLegsLoading(false);
        }
      }
      await replaceDayNow(tripId, dayId, nextDay);
    },
    [replaceDayNow],
  );

  const mutateDayWithLegs = useCallback(
    async (
      tripId: string,
      dayId: string,
      updater: (day: TripDay, itinerary: DayItineraryOptions) => TripDay,
      options?: {
        refreshLegs?: boolean;
        force?: boolean;
        startPlace?: DayItineraryOptions['startPlace'];
        endPlace?: DayItineraryOptions['endPlace'];
      },
    ) => {
      await enqueueMutation(() => mutateDayWithLegsNow(tripId, dayId, updater, options));
    },
    [enqueueMutation, mutateDayWithLegsNow],
  );

  const refreshLegsForDay = useCallback(
    async (tripId: string, dayId: string, force = false) => {
      await mutateDayWithLegs(tripId, dayId, (day) => day, {
        refreshLegs: true,
        force,
      });
    },
    [mutateDayWithLegs],
  );

  const addStop = useCallback(
    async (
      tripId: string,
      dayId: string,
      place: PlaceRef,
      dwellMinutes = 60,
      options?: { position?: 'start' | 'end' },
    ) => {
      const stop = createDayStop(place, { dwellMinutes });
      await mutateDayWithLegs(
        tripId,
        dayId,
        (day, itinerary) => {
          const trip = tripsRef.current.find((item) => item.id === tripId);
          const travelMode = trip ? defaultLegTravelMode(trip) : 'drive';
          const nextStops =
            options?.position === 'start' ? [stop, ...day.stops] : [...day.stops, stop];
          return rebuildDayLegsPreservingModes(
            day,
            itinerary,
            { ...day, stops: nextStops },
            itinerary,
            travelMode,
          );
        },
        { refreshLegs: true, force: false },
      );
    },
    [mutateDayWithLegs],
  );

  /** Soft area time slot without a map pin (用餐、購物等). */
  const addTimeBlock = useCallback(
    async (
      tripId: string,
      dayId: string,
      options: {
        title: string;
        dwellMinutes?: number;
        areaLabel?: string;
        position?: 'start' | 'end';
      },
    ) => {
      const stop = createTimeBlockStop({
        title: options.title,
        dwellMinutes: options.dwellMinutes,
        areaLabel: options.areaLabel,
      });
      await mutateDayWithLegs(
        tripId,
        dayId,
        (day, itinerary) => {
          const trip = tripsRef.current.find((item) => item.id === tripId);
          const travelMode = trip ? defaultLegTravelMode(trip) : 'drive';
          const nextStops =
            options.position === 'start' ? [stop, ...day.stops] : [...day.stops, stop];
          return rebuildDayLegsPreservingModes(
            day,
            itinerary,
            { ...day, stops: nextStops },
            itinerary,
            travelMode,
          );
        },
        { refreshLegs: true, force: false },
      );
    },
    [mutateDayWithLegs],
  );

  const removeStop = useCallback(
    async (tripId: string, dayId: string, stopId: string) => {
      await mutateDayWithLegs(
        tripId,
        dayId,
        (day, itinerary) => {
          if (day.stops.every((stop) => stop.id !== stopId)) return day;
          const trip = tripsRef.current.find((item) => item.id === tripId);
          const travelMode = trip ? defaultLegTravelMode(trip) : 'drive';
          const stops = day.stops.filter((stop) => stop.id !== stopId);
          return rebuildDayLegsPreservingModes(
            day,
            itinerary,
            { ...day, stops },
            itinerary,
            travelMode,
          );
        },
        { refreshLegs: true, force: false },
      );
    },
    [mutateDayWithLegs],
  );

  /** Clear sightseeing stops only; keep lodgingPlace. */
  const clearDayStops = useCallback(
    async (tripId: string, dayId: string) => {
      await mutateDayWithLegs(
        tripId,
        dayId,
        (day, itinerary) => {
          if (day.stops.length === 0) return day;
          const trip = tripsRef.current.find((item) => item.id === tripId);
          const travelMode = trip ? defaultLegTravelMode(trip) : 'drive';
          return rebuildDayLegsPreservingModes(
            day,
            itinerary,
            { ...day, stops: [] },
            itinerary,
            travelMode,
          );
        },
        { refreshLegs: true, force: true },
      );
    },
    [mutateDayWithLegs],
  );

  const reorderStops = useCallback(
    async (tripId: string, dayId: string, orderedStopIds: readonly string[]) => {
      await mutateDayWithLegs(
        tripId,
        dayId,
        (day, itinerary) => {
          if (orderedStopIds.length === 0) return day;
          const byId = new Map(day.stops.map((stop) => [stop.id, stop]));
          const nextStops = [];
          for (const id of orderedStopIds) {
            const stop = byId.get(id);
            if (stop) {
              nextStops.push(stop);
              byId.delete(id);
            }
          }
          for (const stop of byId.values()) {
            nextStops.push(stop);
          }
          const unchanged =
            nextStops.length === day.stops.length &&
            nextStops.every((stop, index) => stop.id === day.stops[index]?.id);
          if (unchanged) {
            return day;
          }
          const trip = tripsRef.current.find((item) => item.id === tripId);
          const travelMode = trip ? defaultLegTravelMode(trip) : 'drive';
          return rebuildDayLegsPreservingModes(
            day,
            itinerary,
            { ...day, stops: nextStops },
            itinerary,
            travelMode,
          );
        },
        { refreshLegs: true, force: false },
      );
    },
    [mutateDayWithLegs],
  );

  /** Move or copy a sightseeing stop onto another day in the same trip. */
  const transferStopToDay = useCallback(
    async (
      tripId: string,
      fromDayId: string,
      toDayId: string,
      stopId: string,
      mode: StopTransferMode,
    ) => {
      if (fromDayId === toDayId) return;
      await enqueueMutation(async () => {
        const trip = tripsRef.current.find((item) => item.id === tripId);
        if (!trip) return;
        const nextTrip = transferStopBetweenDays(trip, fromDayId, toDayId, stopId, mode);
        if (!nextTrip) return;

        await updateTripNow(tripId, () => nextTrip);

        await mutateDayWithLegsNow(tripId, fromDayId, (day) => day, {
          refreshLegs: true,
          force: false,
        });
        await mutateDayWithLegsNow(tripId, toDayId, (day) => day, {
          refreshLegs: true,
          force: false,
        });
      });
    },
    [enqueueMutation, mutateDayWithLegsNow, updateTripNow],
  );

  /** Move or copy a sightseeing stop into 備用地點 (pendingPlaces). */
  const transferStopToPending = useCallback(
    async (
      tripId: string,
      fromDayId: string,
      stopId: string,
      mode: StopTransferMode,
    ) => {
      await enqueueMutation(async () => {
        const trip = tripsRef.current.find((item) => item.id === tripId);
        if (!trip) return;
        const nextTrip = applyTransferStopToPending(trip, fromDayId, stopId, mode);
        if (!nextTrip) return;

        await updateTripNow(tripId, () => nextTrip);

        if (mode === 'move') {
          await mutateDayWithLegsNow(tripId, fromDayId, (day) => day, {
            refreshLegs: true,
            force: false,
          });
        }
      });
    },
    [enqueueMutation, mutateDayWithLegsNow, updateTripNow],
  );

  const addPendingPlace = useCallback(
    async (
      tripId: string,
      place: PlaceRef,
      options?: { dwellMinutes?: number; notes?: string },
    ) => {
      const pending = createPendingPlaceItem(place, options);
      await updateTrip(tripId, (trip) => ({
        ...trip,
        pendingPlaces: [...(trip.pendingPlaces ?? []), pending],
      }));
      return pending;
    },
    [updateTrip],
  );

  const removePendingPlace = useCallback(
    async (tripId: string, pendingId: string) => {
      await updateTrip(tripId, (trip) => applyRemovePendingPlace(trip, pendingId));
    },
    [updateTrip],
  );

  const movePendingPlaceToDay = useCallback(
    async (
      tripId: string,
      pendingId: string,
      toDayId: string,
      insertIndex?: number,
    ) => {
      await enqueueMutation(async () => {
        const trip = tripsRef.current.find((item) => item.id === tripId);
        if (!trip) return;
        const nextTrip = applyMovePendingPlaceToDay(
          trip,
          pendingId,
          toDayId,
          insertIndex,
        );
        if (!nextTrip) return;
        await updateTripNow(tripId, () => nextTrip);
        await mutateDayWithLegsNow(tripId, toDayId, (day) => day, {
          refreshLegs: true,
          force: false,
        });
      });
    },
    [enqueueMutation, mutateDayWithLegsNow, updateTripNow],
  );

  const setLegTravelMode = useCallback(
    async (tripId: string, dayId: string, legIndex: number, travelMode: LegTravelMode) => {
      const trip = tripsRef.current.find((item) => item.id === tripId);
      if (!trip) return;
      await mutateDayWithLegs(
        tripId,
        dayId,
        (day, itinerary) => {
          const ensured = ensureDayLegs(day, itinerary, {
            travelMode: defaultLegTravelMode(trip),
          });
          if (legIndex < 0 || legIndex >= ensured.legTravelModes.length) {
            return day;
          }
          if (ensured.legTravelModes[legIndex] === travelMode) {
            return day;
          }
          const legTravelModes = [...ensured.legTravelModes];
          legTravelModes[legIndex] = travelMode;
          const legs = [...ensured.legs];
          legs[legIndex] = null;
          return { ...ensured, legTravelModes, legs };
        },
        { refreshLegs: true, force: false },
      );
    },
    [mutateDayWithLegs],
  );

  const setLodgingPlace = useCallback(
    async (tripId: string, dayId: string, lodgingPlace: PlaceRef | null) => {
      await enqueueMutation(async () => {
        const trip = tripsRef.current.find((item) => item.id === tripId);
        if (!trip) return;
        const dayIndex = trip.days.findIndex((item) => item.id === dayId);
        if (dayIndex < 0) return;

        // Write lodging (+ invalidate next day's legs) in one persist so a follow-up
        // refresh cannot clobber this day with a stale trips snapshot.
        if (isReturnDepartureDay(trip, dayIndex)) {
          // Last day with return flight ends at the airport — ignore lodging edits.
          return;
        }

        await updateTripNow(tripId, (current) => ({
          ...current,
          days: current.days.map((day, index) => {
            const travelMode = defaultLegTravelMode(current);
            if (day.id === dayId) {
              const nextOptions = itineraryOptionsForDay(
                {
                  ...current,
                  days: current.days.map((item) =>
                    item.id === dayId ? { ...item, lodgingPlace } : item,
                  ),
                },
                index,
              );
              return rebuildDayLegsPreservingModes(
                day,
                itineraryOptionsForDay(current, index),
                { ...day, lodgingPlace },
                nextOptions,
                travelMode,
              );
            }
            if (index === dayIndex + 1) {
              const prevOptions = itineraryOptionsForDay(current, index);
              const nextOptions = {
                startPlace: lodgingPlace,
                endPlace: dayEndPlace(current, index),
              };
              return rebuildDayLegsPreservingModes(
                day,
                prevOptions,
                day,
                nextOptions,
                travelMode,
              );
            }
            return day;
          }),
        }));

        await mutateDayWithLegsNow(tripId, dayId, (day) => day, {
          refreshLegs: true,
          force: true,
        });

        const nextDay = tripsRef.current
          .find((item) => item.id === tripId)
          ?.days[dayIndex + 1];
        if (nextDay) {
          await mutateDayWithLegsNow(tripId, nextDay.id, (day) => day, {
            refreshLegs: true,
            force: true,
            startPlace: lodgingPlace,
          });
        }
      });
    },
    [enqueueMutation, mutateDayWithLegsNow, updateTripNow],
  );

  const setStopDwell = useCallback(
    async (tripId: string, dayId: string, stopId: string, dwellMinutes: number) => {
      await updateDay(tripId, dayId, (day) => ({
        ...day,
        stops: day.stops.map((stop) =>
          stop.id === stopId
            ? {
                ...stop,
                dwellMinutes: Math.max(0, dwellMinutes),
                // Dwell re-anchors leave time; clear any manual departure pin.
                departureOverride: null,
              }
            : stop,
        ),
      }));
    },
    [updateDay],
  );

  const setStopNotes = useCallback(
    async (tripId: string, dayId: string, stopId: string, notes: string) => {
      await updateDay(tripId, dayId, (day) => ({
        ...day,
        stops: day.stops.map((stop) =>
          stop.id === stopId ? { ...stop, notes } : stop,
        ),
      }));
    },
    [updateDay],
  );

  const setStopTitle = useCallback(
    async (tripId: string, dayId: string, stopId: string, title: string) => {
      const next = title.trim() || '時段';
      await updateDay(tripId, dayId, (day) => ({
        ...day,
        stops: day.stops.map((stop) =>
          stop.id === stopId ? { ...stop, title: next } : stop,
        ),
      }));
    },
    [updateDay],
  );

  const setStopAreaLabel = useCallback(
    async (tripId: string, dayId: string, stopId: string, areaLabel: string) => {
      await updateDay(tripId, dayId, (day) => ({
        ...day,
        stops: day.stops.map((stop) =>
          stop.id === stopId ? { ...stop, areaLabel: areaLabel.trim() } : stop,
        ),
      }));
    },
    [updateDay],
  );

  /**
   * Set leave time for a stop. Syncs dwell from arrival→departure and shifts
   * later timeline rows via departureOverride + dwell cascade.
   */
  const setStopDeparture = useCallback(
    async (tripId: string, dayId: string, stopId: string, timeHm: string | null) => {
      const trip = tripsRef.current.find((item) => item.id === tripId);
      if (!trip) return;
      const day = trip.days.find((item) => item.id === dayId);
      if (!day) return;

      if (!timeHm) {
        await updateDay(tripId, dayId, (current) => ({
          ...current,
          stops: current.stops.map((stop) =>
            stop.id === stopId ? { ...stop, departureOverride: null } : stop,
          ),
        }));
        return;
      }

      const departureDate = combineDateAndTime(day.date, timeHm);
      if (!departureDate) return;

      const timeline = buildDayTimeline(trip, dayId);
      const row = timeline.find(
        (item) => item.kind === 'stop' && item.stopId === stopId,
      );
      const arrival = row && row.kind === 'stop' ? row.arrival : null;
      let effectiveDeparture = departureDate;
      let dwellMinutes = day.stops.find((stop) => stop.id === stopId)?.dwellMinutes ?? 0;
      if (arrival) {
        if (effectiveDeparture.getTime() < arrival.getTime()) {
          effectiveDeparture = arrival;
        }
        dwellMinutes = Math.max(
          0,
          Math.round((effectiveDeparture.getTime() - arrival.getTime()) / 60_000),
        );
      }

      await updateDay(tripId, dayId, (current) => ({
        ...current,
        stops: current.stops.map((stop) =>
          stop.id === stopId
            ? {
                ...stop,
                departureOverride: toIsoFromDate(effectiveDeparture),
                dwellMinutes,
              }
            : stop,
        ),
      }));
    },
    [updateDay],
  );

  const setDayMeta = useCallback(
    async (tripId: string, dayId: string, patch: Partial<Pick<TripDay, 'date' | 'startTime'>>) => {
      await updateDay(tripId, dayId, (day) => ({ ...day, ...patch }));
    },
    [updateDay],
  );

  const setAvoidTolls = useCallback(
    async (tripId: string, dayId: string, avoidTolls: boolean) => {
      await mutateDayWithLegs(
        tripId,
        dayId,
        (day, itinerary) =>
          ensureDayLegs(
            {
              ...day,
              avoidTolls,
              legs: [],
            },
            itinerary,
          ),
        { refreshLegs: true, force: true },
      );
    },
    [mutateDayWithLegs],
  );

  return {
    ready,
    trips,
    screen,
    setScreen,
    selectedTrip,
    selectedDay,
    permissionGranted,
    legErrors,
    legsLoading,
    createNewTrip,
    saveTripChecklist,
    toggleTripChecklistItem,
    deleteTrip,
    renameTrip,
    setTripDates,
    applySetupFlights,
    saveTransfer,
    saveTransferFromAirport,
    saveFlight,
    saveReturnFlight,
    saveRental,
    saveShoppingList,
    patchShoppingList,
    setJourneyActive,
    addDay,
    addStop,
    addTimeBlock,
    removeStop,
    clearDayStops,
    reorderStops,
    transferStopToDay,
    transferStopToPending,
    addPendingPlace,
    removePendingPlace,
    movePendingPlaceToDay,
    setLegTravelMode,
    setLodgingPlace,
    setStopDwell,
    setStopNotes,
    setStopTitle,
    setStopAreaLabel,
    setStopDeparture,
    setDayMeta,
    setAvoidTolls,
    refreshLegsForDay,
    replaceTrip,
    replaceAllTrips,
    replaceTripsData,
    checkSharedTripsCloudUpdates,
    pendingTripMerge,
    resolvePendingTripMerge,
    cancelPendingTripMerge,
    syncSharedTripNow,
  };
}
