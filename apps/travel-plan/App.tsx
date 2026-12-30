import * as Linking from 'expo-linking';
import { StatusBar } from 'expo-status-bar';
import { ShareIntentProvider } from 'expo-share-intent';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView, initialWindowMetrics } from 'react-native-safe-area-context';

import { DayScreen } from './components/DayScreen';
import { FlightFormScreen } from './components/FlightFormScreen';
import { ImportPlacesScreen } from './components/ImportPlacesScreen';
import { RentalFormScreen } from './components/RentalFormScreen';
import { PreTripChecklistScreen } from './components/PreTripChecklistScreen';
import { PrivateDocumentsScreen } from './components/PrivateDocumentsScreen';
import { SettingsScreen } from './components/SettingsScreen';
import { ShareIntentHost } from './components/ShareIntentHost';
import { ShoppingListScreen } from './components/ShoppingListScreen';
import { TransferFormScreen } from './components/TransferFormScreen';
import { TripBrowseScreen } from './components/TripBrowseScreen';
import { TripChecklistEditScreen } from './components/TripChecklistEditScreen';
import { TripDetailScreen } from './components/TripDetailScreen';
import { TripListScreen } from './components/TripListScreen';
import { TripMergeResolveScreen } from './components/TripMergeResolveScreen';
import { Text } from './components/typography';
import { useAdaptiveLayout } from './hooks/useAdaptiveLayout';
import { useConditionalPortraitLock } from './hooks/useConditionalPortraitLock';
import { useTravelPlan } from './hooks/useTravelPlan';
import { colors, fonts } from './theme';
import { hydrateApiAccess } from './utils/apiAccess';
import {
  setShoppingListItemActualAmount,
  toggleShoppingListItemDone,
} from './utils/shoppingList';
import { setTripApiUsageScope } from './utils/tripApiUsageScope';

function TravelPlanApp() {
  useConditionalPortraitLock();
  const { isWideLayout, masterPaneWidth } = useAdaptiveLayout();
  const app = useTravelPlan();
  const [sharedDocsRevision, setSharedDocsRevision] = useState(0);
  const [apiAccessReady, setApiAccessReady] = useState(false);
  const [apiAccessRevision, setApiAccessRevision] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      hydrateApiAccess(),
      import('./utils/shareCloudSyncSettings').then((m) => m.hydrateShareCloudSyncSettings()),
    ])
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setApiAccessReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const shareLinkInFlight = useRef(false);
  const lastHandledShareUrl = useRef<string | null>(null);
  const tripsRef = useRef(app.trips);
  const replaceTripsDataRef = useRef(app.replaceTripsData);
  const setScreenRef = useRef(app.setScreen);
  const openTripMergeResolveRef = useRef(app.openTripMergeResolve);
  tripsRef.current = app.trips;
  replaceTripsDataRef.current = app.replaceTripsData;
  setScreenRef.current = app.setScreen;
  openTripMergeResolveRef.current = app.openTripMergeResolve;

  const applyDownloadedShare = async (checksum: string) => {
    const { downloadTripShareDetails, applyDownloadedTripShare } = await import(
      './utils/tripShareSync'
    );
    const details = await downloadTripShareDetails(checksum);
    const result = applyDownloadedTripShare(tripsRef.current, details);
    if (result.status === 'needs_resolve') {
      const stamped = tripsRef.current.map((trip) =>
        trip.id === result.local.id ? result.local : trip,
      );
      await replaceTripsDataRef.current(stamped);
      openTripMergeResolveRef.current(result);
      return result.status;
    }
    await replaceTripsDataRef.current(result.trips);
    setScreenRef.current({ name: 'trip', tripId: result.trip.id });
    return result.status;
  };

  useEffect(() => {
    if (!app.ready || !apiAccessReady) return;

    const handleShareUrl = async (url: string | null) => {
      if (!url || shareLinkInFlight.current) return;
      if (lastHandledShareUrl.current === url) return;

      const { parseTripShareChecksumFromInput, isTripShareDeepLink } = await import(
        './utils/tripShareLink'
      );
      if (!isTripShareDeepLink(url)) return;
      const checksum = parseTripShareChecksumFromInput(url);
      if (!checksum) return;

      lastHandledShareUrl.current = url;
      shareLinkInFlight.current = true;
      try {
        const status = await applyDownloadedShare(checksum);
        if (status === 'added') {
          Alert.alert('已下載分享行程', '分享行程已加入本機。');
        }
      } catch (error) {
        lastHandledShareUrl.current = null;
        const message = error instanceof Error ? error.message : '下載失敗';
        Alert.alert('無法開啟分享連結', message);
      } finally {
        shareLinkInFlight.current = false;
      }
    };

    void Linking.getInitialURL().then((url) => {
      void handleShareUrl(url);
    });
    const subscription = Linking.addEventListener('url', ({ url }) => {
      void handleShareUrl(url);
    });
    return () => subscription.remove();
  }, [apiAccessReady, app.ready]);

  const selectedTripId =
    app.screen.name === 'list' ||
    app.screen.name === 'settings' ||
    app.screen.name === 'preTripChecklist' ||
    app.screen.name === 'privateDocuments'
      ? null
      : app.screen.tripId;

  useEffect(() => {
    setTripApiUsageScope(selectedTripId);
    return () => setTripApiUsageScope(null);
  }, [selectedTripId]);

  const isTripContext =
    app.selectedTrip != null &&
    app.screen.name !== 'list' &&
    app.screen.name !== 'settings' &&
    app.screen.name !== 'preTripChecklist' &&
    app.screen.name !== 'privateDocuments';

  const isSettingsOpen =
    app.screen.name === 'settings' ||
    app.screen.name === 'preTripChecklist' ||
    app.screen.name === 'privateDocuments';
  const isSubFormOpen =
    app.screen.name === 'tripEdit' ||
    app.screen.name === 'tripChecklistEdit' ||
    app.screen.name === 'tripMergeResolve' ||
    app.screen.name === 'shoppingList' ||
    app.screen.name === 'transfer' ||
    app.screen.name === 'flight' ||
    app.screen.name === 'rental' ||
    app.screen.name === 'day' ||
    app.screen.name === 'importPlaces' ||
    app.screen.name === 'returnFlight' ||
    app.screen.name === 'transferFromAirport';

  const tripList = (
    <TripListScreen
      trips={app.trips}
      selectedTripId={selectedTripId}
      permissionGranted={app.permissionGranted}
      onAdd={() => void app.createNewTrip()}
      onOpen={(tripId) => app.setScreen({ name: 'trip', tripId })}
      onOpenSettings={() => app.setScreen({ name: 'settings' })}
      onDownloadShare={async (checksum) => applyDownloadedShare(checksum)}
    />
  );

  const launchCloudCheckDoneRef = useRef(false);
  const checkCloudUpdatesRef = useRef(app.checkSharedTripsCloudUpdates);
  checkCloudUpdatesRef.current = app.checkSharedTripsCloudUpdates;
  useEffect(() => {
    if (!app.ready || !apiAccessReady || launchCloudCheckDoneRef.current) return;
    launchCloudCheckDoneRef.current = true;
    void (async () => {
      try {
        const notices = await checkCloudUpdatesRef.current();
        if (notices.length === 0) return;
        const names = notices.map((item) => `「${item.title}」`).join('、');
        const body =
          notices.length === 1
            ? `${names} 的雲端版本與本機不同（其他裝置上傳）。請開啟該行程編輯頁，點「立即同步此行程」合併。`
            : `以下行程雲端有更新：${names}。請分別開啟編輯頁，點「立即同步此行程」合併。`;
        const first = notices[0]!;
        Alert.alert('雲端有更新', body, [
          { text: '稍後', style: 'cancel' },
          {
            text: notices.length === 1 ? '開啟編輯' : '開啟第一筆',
            onPress: () => setScreenRef.current({ name: 'tripEdit', tripId: first.tripId }),
          },
        ]);
      } catch {
        // Ignore launch check failures (offline, etc.).
      }
    })();
  }, [app.ready, apiAccessReady]);

  const tripBrowse =
    isTripContext && app.selectedTrip != null ? (
      <TripBrowseScreen
        trip={app.selectedTrip}
        sharedDocsRevision={sharedDocsRevision}
        onBack={() => app.setScreen({ name: 'list' })}
        onEdit={() => app.setScreen({ name: 'tripEdit', tripId: app.selectedTrip!.id })}
        onEditDay={(dayId) =>
          app.setScreen({ name: 'day', tripId: app.selectedTrip!.id, dayId })
        }
        onToggleChecklistItem={(sectionId, itemId) =>
          void app.toggleTripChecklistItem(app.selectedTrip!.id, sectionId, itemId)
        }
        onUpdateChecklist={(checklist) =>
          void app.saveTripChecklist(app.selectedTrip!.id, checklist)
        }
        onToggleShoppingItem={(itemId) =>
          void app.patchShoppingList(app.selectedTrip!.id, (list) =>
            toggleShoppingListItemDone(list, itemId),
          )
        }
        onSetShoppingActualAmount={(itemId, actualAmount) =>
          void app.patchShoppingList(app.selectedTrip!.id, (list) =>
            setShoppingListItemActualAmount(list, itemId, actualAmount),
          )
        }
        onSetJourneyActive={(active) =>
          void app.setJourneyActive(app.selectedTrip!.id, active)
        }
      />
    ) : null;

  let overlay = null;
  if (app.ready && app.screen.name === 'preTripChecklist') {
    overlay = (
      <PreTripChecklistScreen onBack={() => app.setScreen({ name: 'settings' })} />
    );
  } else if (app.ready && app.screen.name === 'privateDocuments') {
    overlay = (
      <PrivateDocumentsScreen onBack={() => app.setScreen({ name: 'settings' })} />
    );
  } else if (app.ready && app.screen.name === 'settings') {
    overlay = (
      <SettingsScreen
        key={`settings-${apiAccessRevision}`}
        trips={app.trips}
        onBack={() => app.setScreen({ name: 'list' })}
        onReplaceTrips={(trips) => app.replaceAllTrips(trips)}
        onReplaceTripsData={(trips) => app.replaceTripsData(trips)}
        onOpenPreTripChecklist={() => app.setScreen({ name: 'preTripChecklist' })}
        onOpenPrivateDocuments={() => app.setScreen({ name: 'privateDocuments' })}
        onApiAccessChanged={() => setApiAccessRevision((n) => n + 1)}
      />
    );
  } else if (app.ready && app.screen.name === 'tripEdit' && app.selectedTrip) {
    const trip = app.selectedTrip;
    overlay = (
      <TripDetailScreen
        key={`trip-edit-${apiAccessRevision}`}
        trip={trip}
        onBack={() => app.setScreen({ name: 'trip', tripId: trip.id })}
        onRename={(title) => void app.renameTrip(trip.id, title)}
        onSetDates={(startDate, endDate) => void app.setTripDates(trip.id, startDate, endDate)}
        onApplySetupFlights={(flight, returnFlight) =>
          void app.applySetupFlights(trip.id, flight, returnFlight)
        }
        onOpenTransfer={() => app.setScreen({ name: 'transfer', tripId: trip.id })}
        onOpenFlight={() => app.setScreen({ name: 'flight', tripId: trip.id })}
        onOpenRental={() => app.setScreen({ name: 'rental', tripId: trip.id })}
        onOpenDay={(dayId) => app.setScreen({ name: 'day', tripId: trip.id, dayId })}
        onAddDay={() => void app.addDay(trip.id)}
        onRemovePendingPlace={(pendingId) =>
          void app.removePendingPlace(trip.id, pendingId)
        }
        onMovePendingPlaceToDay={(pendingId, dayId, insertIndex) =>
          void app.movePendingPlaceToDay(trip.id, pendingId, dayId, insertIndex)
        }
        onOpenImportPlaces={(places, listName) =>
          app.setScreen({
            name: 'importPlaces',
            tripId: trip.id,
            places,
            listName,
          })
        }
        onAddPendingPlace={(place, options) =>
          app.addPendingPlace(trip.id, place, options).then(() => undefined)
        }
        onOpenReturnFlight={() => app.setScreen({ name: 'returnFlight', tripId: trip.id })}
        onOpenTransferFromAirport={() =>
          app.setScreen({ name: 'transferFromAirport', tripId: trip.id })
        }
        onOpenChecklist={() =>
          app.setScreen({ name: 'tripChecklistEdit', tripId: trip.id })
        }
        onOpenShoppingList={() =>
          app.setScreen({ name: 'shoppingList', tripId: trip.id })
        }
        onDelete={() => void app.deleteTrip(trip.id)}
        onUploadShare={async () => {
          const { uploadTripShare, withShareRemoteId } = await import(
            './utils/tripShareSync'
          );
          const { isShareCloudSyncEnabled } = await import(
            './utils/shareCloudSyncSettings'
          );
          const cloudSync = isShareCloudSyncEnabled();
          const result = await uploadTripShare(trip, {
            stableChecksum: trip.syncMeta.remoteId,
            cloudSync,
          });
          await app.replaceTrip(withShareRemoteId(trip, result.checksum));
          return result;
        }}
        onSyncShareNow={() => app.syncSharedTripNow(trip.id)}
      />
    );
  } else if (app.ready && app.screen.name === 'tripChecklistEdit' && app.selectedTrip) {
    const trip = app.selectedTrip;
    overlay = (
      <TripChecklistEditScreen
        trip={trip}
        onBack={() => app.setScreen({ name: 'tripEdit', tripId: trip.id })}
        onSave={(checklist) => void app.saveTripChecklist(trip.id, checklist)}
      />
    );
  } else if (
    app.ready &&
    app.screen.name === 'tripMergeResolve' &&
    app.pendingTripMerge
  ) {
    const pending = app.pendingTripMerge;
    overlay = (
      <TripMergeResolveScreen
        local={pending.local}
        remote={pending.remote}
        diffs={pending.diffs}
        mode={pending.mode}
        remoteSource={pending.remoteSource}
        onCancel={() => app.cancelPendingTripMerge()}
        onConfirm={(merged) => void app.resolvePendingTripMerge(merged)}
      />
    );
  } else if (app.ready && app.screen.name === 'shoppingList' && app.selectedTrip) {
    const trip = app.selectedTrip;
    overlay = (
      <ShoppingListScreen
        trip={trip}
        onBack={() => app.setScreen({ name: 'tripEdit', tripId: trip.id })}
        onSave={(shoppingList) => void app.saveShoppingList(trip.id, shoppingList)}
      />
    );
  } else if (app.ready && app.screen.name === 'transfer' && app.selectedTrip) {
    const trip = app.selectedTrip;
    overlay = (
      <TransferFormScreen
        initial={trip.transferToAirport}
        direction="toAirport"
        onBack={() => app.setScreen({ name: 'tripEdit', tripId: trip.id })}
        onSave={(value) => void app.saveTransfer(trip.id, value)}
      />
    );
  } else if (app.ready && app.screen.name === 'flight' && app.selectedTrip) {
    const trip = app.selectedTrip;
    overlay = (
      <FlightFormScreen
        initial={trip.flight}
        title="去程航班"
        preferredLookupDate={trip.startDate}
        onBack={() => app.setScreen({ name: 'tripEdit', tripId: trip.id })}
        onSave={(value) => void app.saveFlight(trip.id, value)}
      />
    );
  } else if (app.ready && app.screen.name === 'rental' && app.selectedTrip) {
    const trip = app.selectedTrip;
    overlay = (
      <RentalFormScreen
        initial={trip.carRental}
        onBack={() => app.setScreen({ name: 'tripEdit', tripId: trip.id })}
        onSave={(value) => void app.saveRental(trip.id, value)}
      />
    );
  } else if (
    app.ready &&
    app.screen.name === 'importPlaces' &&
    app.selectedTrip
  ) {
    const trip = app.selectedTrip;
    const importScreen = app.screen;
    overlay = (
      <ImportPlacesScreen
        trip={trip}
        places={importScreen.places}
        listName={importScreen.listName}
        onBack={() => app.setScreen({ name: 'tripEdit', tripId: trip.id })}
        onApplyTrip={async (nextTrip) => {
          await app.replaceTrip(nextTrip);
          for (const day of nextTrip.days) {
            if (day.stops.length === 0) continue;
            await app.refreshLegsForDay(trip.id, day.id, true);
          }
        }}
      />
    );
  } else if (app.ready && app.screen.name === 'day' && app.selectedTrip && app.selectedDay) {
    const trip = app.selectedTrip;
    const day = app.selectedDay;
    const dayIndex = trip.days.findIndex((item) => item.id === day.id);
    overlay = (
      <DayScreen
        trip={trip}
        day={day}
        dayIndex={Math.max(0, dayIndex)}
        legsLoading={app.legsLoading}
        legErrors={app.legErrors}
        onBack={() => app.setScreen({ name: 'tripEdit', tripId: trip.id })}
        onSetMeta={(patch) => void app.setDayMeta(trip.id, day.id, patch)}
        onAddStop={(place, dwellMinutes, options) =>
          void app.addStop(trip.id, day.id, place, dwellMinutes, options)
        }
        onAddTimeBlock={(options) => void app.addTimeBlock(trip.id, day.id, options)}
        onRemoveStop={(stopId) => void app.removeStop(trip.id, day.id, stopId)}
        onTransferStop={(stopId, toDayId, mode) =>
          void app.transferStopToDay(trip.id, day.id, toDayId, stopId, mode)
        }
        onTransferStopToPending={(stopId, mode) =>
          void app.transferStopToPending(trip.id, day.id, stopId, mode)
        }
        onClearStops={() => void app.clearDayStops(trip.id, day.id)}
        onReorderStops={(orderedStopIds) =>
          void app.reorderStops(trip.id, day.id, orderedStopIds)
        }
        onSetDwell={(stopId, dwellMinutes) =>
          void app.setStopDwell(trip.id, day.id, stopId, dwellMinutes)
        }
        onSetNotes={(stopId, notes) => void app.setStopNotes(trip.id, day.id, stopId, notes)}
        onSetTitle={(stopId, title) => void app.setStopTitle(trip.id, day.id, stopId, title)}
        onSetAreaLabel={(stopId, areaLabel) =>
          void app.setStopAreaLabel(trip.id, day.id, stopId, areaLabel)
        }
        onSetDeparture={(stopId, timeHm) =>
          void app.setStopDeparture(trip.id, day.id, stopId, timeHm)
        }
        onSetLodging={(place) => void app.setLodgingPlace(trip.id, day.id, place)}
        onSetAvoidTolls={(avoidTolls) => void app.setAvoidTolls(trip.id, day.id, avoidTolls)}
        onSetLegTravelMode={(legIndex, travelMode) =>
          void app.setLegTravelMode(trip.id, day.id, legIndex, travelMode)
        }
        onRefreshLegs={(force) => void app.refreshLegsForDay(trip.id, day.id, force)}
        onRemovePendingPlace={(pendingId) =>
          void app.removePendingPlace(trip.id, pendingId)
        }
        onMovePendingPlaceToDay={(pendingId, dayId, insertIndex) =>
          void app.movePendingPlaceToDay(trip.id, pendingId, dayId, insertIndex)
        }
      />
    );
  } else if (app.ready && app.screen.name === 'returnFlight' && app.selectedTrip) {
    const trip = app.selectedTrip;
    overlay = (
      <FlightFormScreen
        initial={trip.returnFlight}
        title="回航航班"
        preferredLookupDate={trip.endDate}
        onBack={() => app.setScreen({ name: 'tripEdit', tripId: trip.id })}
        onSave={(value) => void app.saveReturnFlight(trip.id, value)}
      />
    );
  } else if (app.ready && app.screen.name === 'transferFromAirport' && app.selectedTrip) {
    const trip = app.selectedTrip;
    overlay = (
      <TransferFormScreen
        initial={trip.transferFromAirport}
        direction="fromAirport"
        onBack={() => app.setScreen({ name: 'tripEdit', tripId: trip.id })}
        onSave={(value) => void app.saveTransferFromAirport(trip.id, value)}
      />
    );
  }

  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <View style={styles.root}>
        <StatusBar style="dark" />
        <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
          {!app.ready || !apiAccessReady ? (
            <View style={styles.loading}>
              <ActivityIndicator size="large" color={colors.blue} />
            </View>
          ) : (
            <View style={styles.mainContent}>
              {isWideLayout ? (
                <View style={styles.split}>
                  <View style={[styles.masterPane, { width: masterPaneWidth }]}>{tripList}</View>
                  <View style={styles.detailPane}>
                    {tripBrowse ? (
                      tripBrowse
                    ) : (
                      <View style={styles.widePlaceholder}>
                        <Text style={styles.widePlaceholderTitle}>請從左側選擇行程</Text>
                        <Text style={styles.widePlaceholderHint}>
                          Duo／iPad 寬螢幕：左側選行程，右側瀏覽與編輯。
                        </Text>
                      </View>
                    )}
                    {(isSettingsOpen || isSubFormOpen) && overlay ? (
                      <View style={styles.detailOverlay}>{overlay}</View>
                    ) : null}
                  </View>
                </View>
              ) : (
                tripList
              )}

              {!isWideLayout && tripBrowse ? (
                <SafeAreaView
                  style={styles.detailLayer}
                  edges={['top', 'left', 'right', 'bottom']}
                >
                  {tripBrowse}
                </SafeAreaView>
              ) : null}

              {!isWideLayout && (isSettingsOpen || isSubFormOpen) && overlay ? (
                <SafeAreaView
                  style={styles.detailLayer}
                  edges={['top', 'left', 'right', 'bottom']}
                >
                  {overlay}
                </SafeAreaView>
              ) : null}

              <ShareIntentHost
                trips={app.trips}
                onDocumentsChanged={() => setSharedDocsRevision((n) => n + 1)}
                onOpenTrip={(tripId) => app.setScreen({ name: 'trip', tripId })}
                onOpenTripEdit={(tripId) => app.setScreen({ name: 'tripEdit', tripId })}
                onOpenImportPlaces={(tripId, places, listName) =>
                  app.setScreen({
                    name: 'importPlaces',
                    tripId,
                    places,
                    listName,
                  })
                }
                onSaveVisaChecklist={(tripId, checklist) =>
                  app.saveTripChecklist(tripId, checklist)
                }
                onSavePendingPlace={(tripId, place, options) =>
                  app.addPendingPlace(tripId, place, options).then(() => undefined)
                }
              />
            </View>
          )}
        </SafeAreaView>
      </View>
    </SafeAreaProvider>
  );
}

export default function App() {
  return (
    <ShareIntentProvider>
      <TravelPlanApp />
    </ShareIntentProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  safe: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  mainContent: {
    flex: 1,
  },
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  split: {
    flex: 1,
    flexDirection: 'row',
  },
  masterPane: {
    flexShrink: 0,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderRightColor: colors.line,
    backgroundColor: colors.bg,
  },
  detailPane: {
    flex: 1,
    minWidth: 0,
    backgroundColor: colors.bg,
  },
  detailOverlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 100,
    elevation: 12,
    backgroundColor: colors.bg,
  },
  widePlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 10,
  },
  widePlaceholderTitle: {
    fontSize: fonts.section,
    fontWeight: '700',
    color: colors.ink,
    textAlign: 'center',
    lineHeight: 24,
  },
  widePlaceholderHint: {
    fontSize: fonts.caption,
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 20,
  },
  detailLayer: {
    ...StyleSheet.absoluteFill,
    // Must sit above Screen header (zIndex 20) or settings/day overlays render under the list.
    zIndex: 100,
    elevation: 100,
    backgroundColor: colors.bg,
  },
});
