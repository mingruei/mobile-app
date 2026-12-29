import * as Clipboard from 'expo-clipboard';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, Share, StyleSheet, View } from 'react-native';

import type { PlaceRef } from '../types/place';
import type { FlightInfo, Trip } from '../types/trip';
import { colors, fonts } from '../theme';
import { isAeroDataBoxConfigured } from '../utils/aeroDataBoxConfig';
import { countChecklistProgress } from '../utils/preTripChecklistStorage';
import {
  AeroDataBoxError,
  lookupFlightByNumber,
  normalizeFlightNumber,
} from '../utils/aeroDataBoxFlights';
import { applyFlightLookupToInfo } from '../utils/flightInfoFromLookup';
import { formatDisplayDate, formatDisplayDateTime, parseIsoDate } from '../utils/formatTime';
import {
  extractShareCandidateUrls,
  isMapsListImport,
  resolveGoogleMapsShareToPlaces,
} from '../utils/googleMapsSharePlace';
import { itineraryTravelModeLabel } from '../utils/legTravelMode';
import { DEFAULT_TRIP_TITLE } from '../utils/tripFactory';
import { isTransferFilled, transferSummary } from '../utils/transferMode';
import { colorForDayAssignment } from '../utils/mapDayColors';
import { DateRangeCalendarField } from './DateRangeCalendarField';
import { PendingPlacesSection } from './PendingPlacesSection';
import { TripPlacesOverviewMap } from './TripPlacesOverviewMap';
import { Text } from './typography';
import {
  Card,
  FieldInput,
  FieldLabel,
  Hint,
  PrimaryButton,
  Screen,
  SecondaryButton,
} from './ui';

type TripDetailScreenProps = {
  trip: Trip;
  onBack: () => void;
  onRename: (title: string) => void;
  onSetDates: (startDate: string, endDate: string) => void;
  onApplySetupFlights: (flight: FlightInfo, returnFlight: FlightInfo) => void;
  onOpenTransfer: () => void;
  onOpenFlight: () => void;
  onOpenRental: () => void;
  onOpenDay: (dayId: string) => void;
  onAddDay: () => void;
  onRemovePendingPlace: (pendingId: string) => void;
  onMovePendingPlaceToDay: (
    pendingId: string,
    dayId: string,
    insertIndex?: number,
  ) => void;
  /** Open day-assignment UI for a Google Maps shared list. */
  onOpenImportPlaces: (
    places: PlaceRef[],
    listName?: string | null,
  ) => void;
  onAddPendingPlace: (place: PlaceRef, options?: { notes?: string }) => Promise<void>;
  onOpenReturnFlight: () => void;
  onOpenTransferFromAirport: () => void;
  onOpenChecklist: () => void;
  onOpenShoppingList: () => void;
  onDelete: () => void;
  onUploadShare?: () => Promise<{ checksum: string; expiredDt?: string }>;
  /** Manual sync for this trip only (requires prior upload / remoteId). */
  onSyncShareNow?: () => Promise<'ok' | 'needs_resolve'>;
};

function summaryLine(ok: boolean, filled: string, empty: string) {
  return ok ? filled : empty;
}

function isFlightFilled(flight: FlightInfo): boolean {
  return Boolean(flight.flightNumber || flight.departureAt);
}

function flightSummary(flight: FlightInfo, empty: string): string {
  if (!isFlightFilled(flight)) return empty;
  return (
    [
      flight.flightNumber,
      flight.departureAirportCode && flight.arrivalAirportCode
        ? `${flight.departureAirportCode}→${flight.arrivalAirportCode}`
        : null,
      flight.remindDepartAt
        ? `提醒 ${formatDisplayDateTime(flight.remindDepartAt)}`
        : null,
    ]
      .filter(Boolean)
      .join(' · ') || '已填寫'
  );
}

export function TripDetailScreen({
  trip,
  onBack,
  onRename,
  onSetDates,
  onApplySetupFlights,
  onOpenTransfer,
  onOpenFlight,
  onOpenRental,
  onOpenDay,
  onAddDay,
  onRemovePendingPlace,
  onMovePendingPlaceToDay,
  onOpenImportPlaces,
  onAddPendingPlace,
  onOpenReturnFlight,
  onOpenTransferFromAirport,
  onOpenChecklist,
  onOpenShoppingList,
  onDelete,
  onUploadShare,
  onSyncShareNow,
}: TripDetailScreenProps) {
  const [shareBusy, setShareBusy] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);
  const hasCloudShare = Boolean(trip.syncMeta?.remoteId?.trim());
  const [outboundNumber, setOutboundNumber] = useState(trip.flight.flightNumber);
  const [returnNumber, setReturnNumber] = useState(trip.returnFlight.flightNumber);
  const [setupBusy, setSetupBusy] = useState(false);
  const [mapsLink, setMapsLink] = useState('');
  const [mapsImportBusy, setMapsImportBusy] = useState(false);
  const configured = isAeroDataBoxConfigured();

  const handlePasteMapsLinkFromClipboard = () => {
    void (async () => {
      try {
        const text = (await Clipboard.getStringAsync()).trim();
        if (!text) {
          Alert.alert('剪貼簿是空的', '請先在 Google Maps 複製清單連結。');
          return;
        }
        setMapsLink(text);
      } catch {
        Alert.alert('無法讀取剪貼簿', '請手動貼上 Google Maps 連結。');
      }
    })();
  };

  const handleImportMapsLink = () => {
    if (mapsImportBusy) return;
    const urls = extractShareCandidateUrls({ text: mapsLink });
    if (urls.length === 0) {
      Alert.alert(
        '不是 Google Maps 連結',
        '請貼上 maps.app.goo.gl 或 google.com/maps 的清單／地點連結。',
      );
      return;
    }
    void (async () => {
      setMapsImportBusy(true);
      try {
        const resolved = await resolveGoogleMapsShareToPlaces({
          text: mapsLink.trim(),
          webUrl: urls[0] ?? null,
        });
        if (isMapsListImport(resolved)) {
          onOpenImportPlaces(resolved.places, resolved.listName ?? null);
          setMapsLink('');
          return;
        }
        const place = resolved.places[0];
        if (!place) {
          throw new Error('無法從連結解析地點');
        }
        await onAddPendingPlace(place);
        setMapsLink('');
        Alert.alert('已加入備用地點', `「${place.label}」已存入備用地點。`);
      } catch (error) {
        const message =
          error instanceof Error ? error.message : '無法解析 Google Maps 連結';
        Alert.alert('無法匯入', message);
      } finally {
        setMapsImportBusy(false);
      }
    })();
  };

  useEffect(() => {
    setOutboundNumber(trip.flight.flightNumber);
    setReturnNumber(trip.returnFlight.flightNumber);
  }, [trip.flight.flightNumber, trip.returnFlight.flightNumber, trip.id]);

  const transferOk = isTransferFilled(trip.transferToAirport);
  const flightOk = isFlightFilled(trip.flight);
  const rentalIsTransit = trip.carRental.itineraryTravelMode === 'transit';
  const returnFlightOk = isFlightFilled(trip.returnFlight);
  const transferFromOk = isTransferFilled(trip.transferFromAirport);
  const checklistProgress = countChecklistProgress(trip.preTripChecklist);

  const handleCompleteSetup = async () => {
    if (setupBusy) return;

    const title = trip.title.trim();
    if (!title || title === DEFAULT_TRIP_TITLE) {
      Alert.alert('請先設定行程名稱', '例如：北海道旅遊一週');
      return;
    }
    if (!trip.startDate || !trip.endDate) {
      Alert.alert('請先設定旅程起迄', '用日曆選擇開始日與結束日');
      return;
    }

    const outbound = normalizeFlightNumber(outboundNumber);
    const inbound = normalizeFlightNumber(returnNumber);
    if (!outbound && !inbound) {
      Alert.alert('請輸入航班編號', '至少填去程或回程其中一個，例如 CI106');
      return;
    }
    if (!configured) {
      Alert.alert(
        '尚未設定 API Key',
        '請到設定頁貼上 AeroDataBox（RapidAPI）Key，或不想申請可之後改用月費內建 Key。',
      );
      return;
    }

    setSetupBusy(true);
    const notes: string[] = [];
    let nextOutbound = {
      ...trip.flight,
      flightNumber: outbound || trip.flight.flightNumber,
    };
    let nextReturn = {
      ...trip.returnFlight,
      flightNumber: inbound || trip.returnFlight.flightNumber,
    };

    try {
      if (outbound) {
        try {
          const result = await lookupFlightByNumber(outbound, trip.startDate);
          nextOutbound = applyFlightLookupToInfo(nextOutbound, result);
          notes.push(
            `去程 ${result.flightNumber}：${result.departureAirportLabel} → ${result.arrivalAirportLabel}`,
          );
        } catch (error) {
          const message =
            error instanceof AeroDataBoxError ? error.message : '去程查詢失敗';
          notes.push(`去程 ${outbound}：${message}`);
        }
      }

      if (inbound) {
        try {
          const result = await lookupFlightByNumber(inbound, trip.endDate);
          nextReturn = applyFlightLookupToInfo(nextReturn, result);
          notes.push(
            `回程 ${result.flightNumber}：${result.departureAirportLabel} → ${result.arrivalAirportLabel}`,
          );
        } catch (error) {
          const message =
            error instanceof AeroDataBoxError ? error.message : '回程查詢失敗';
          notes.push(`回程 ${inbound}：${message}`);
        }
      }

      onApplySetupFlights(nextOutbound, nextReturn);
      Alert.alert('設定完成', notes.join('\n') || '已更新航班資料');
    } finally {
      setSetupBusy(false);
    }
  };

  return (
    <Screen title="編輯行程" onBack={onBack}>
      <Card>
        <Text style={styles.setupTitle}>行程設定</Text>
        <FieldLabel>1. 行程名稱</FieldLabel>
        <FieldInput
          value={trip.title}
          onChangeText={onRename}
          placeholder="例如：北海道旅遊一週"
          onFocus={() => {
            if (trip.title === DEFAULT_TRIP_TITLE) {
              onRename('');
            }
          }}
          onBlur={() => {
            if (!trip.title.trim()) {
              onRename(DEFAULT_TRIP_TITLE);
            } else if (trip.title !== trip.title.trim()) {
              onRename(trip.title.trim());
            }
          }}
        />

        <DateRangeCalendarField
          label="2. 旅程起迄"
          startDate={trip.startDate}
          endDate={trip.endDate}
          onChange={onSetDates}
        />

        <FieldLabel>3. 去程航班編號</FieldLabel>
        <FieldInput
          value={outboundNumber}
          onChangeText={setOutboundNumber}
          placeholder="例如：CI106"
          autoCapitalize="characters"
        />
        <Hint>以旅程開始日查詢去程時刻。</Hint>

        <FieldLabel>4. 回程航班編號</FieldLabel>
        <FieldInput
          value={returnNumber}
          onChangeText={setReturnNumber}
          placeholder="例如：CI105"
          autoCapitalize="characters"
        />
        <Hint>以旅程結束日查詢回程時刻。</Hint>

        <PrimaryButton
          label={setupBusy ? '查詢航班中…' : '完成設定並帶入航班'}
          onPress={() => void handleCompleteSetup()}
          disabled={setupBusy}
        />
        {setupBusy ? (
          <View style={styles.busyRow}>
            <ActivityIndicator color={colors.blue} />
            <Text style={styles.busyLabel}>正在查詢 AeroDataBox…</Text>
          </View>
        ) : (
          <Hint>
            完成後會自動填入下方「2. 去程航班」與「5. 回航航班」細項；之後仍可點進去修改。
          </Hint>
        )}
        {!configured ? (
          <Hint>尚未設定 AeroDataBox Key，無法自動帶入航班（請到設定自填或啟用內建 Key）。</Hint>
        ) : null}
      </Card>

      <Pressable accessibilityRole="button" onPress={onOpenChecklist} style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>行前待辦事項檢查表</Text>
        <Text style={styles.sectionBody}>
          {checklistProgress.total === 0
            ? '尚未加入項目（可從設定範本套用）'
            : `${checklistProgress.total} 項 · 瀏覽頁已勾選 ${checklistProgress.done} 項 · 點此編輯內容`}
        </Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        onPress={onOpenShoppingList}
        style={styles.sectionCard}
      >
        <Text style={styles.sectionTitle}>購物清單</Text>
        <Text style={styles.sectionBody}>
          {(trip.shoppingList ?? []).length === 0
            ? '尚未加入項目 · 點此編輯'
            : `${(trip.shoppingList ?? []).length} 項 · 點此編輯`}
        </Text>
      </Pressable>

      <Pressable accessibilityRole="button" onPress={onOpenTransfer} style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>1. 前往機場</Text>
        <Text style={styles.sectionBody}>
          {summaryLine(
            transferOk,
            transferSummary(trip.transferToAirport) || '已填寫',
            '選擇叫車／自駕／親朋／大眾交通',
          )}
        </Text>
      </Pressable>

      <Pressable accessibilityRole="button" onPress={onOpenFlight} style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>2. 去程航班</Text>
        <Text style={styles.sectionBody}>
          {flightSummary(trip.flight, '尚未填寫航班與出發提醒')}
        </Text>
      </Pressable>

      <Pressable accessibilityRole="button" onPress={onOpenRental} style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>3. 租車／大眾交通</Text>
        <Text style={styles.sectionBody}>
          {rentalIsTransit
            ? [
                itineraryTravelModeLabel('transit'),
                trip.carRental.pickupPlace?.label,
              ]
                .filter(Boolean)
                .join(' · ')
            : [
                itineraryTravelModeLabel('drive'),
                trip.carRental.company,
                trip.carRental.branch,
                trip.carRental.pickupPlace?.label,
              ]
                .filter(Boolean)
                .join(' · ')}
        </Text>
      </Pressable>

      <Card>
        <Text style={styles.sectionTitle}>4. 每日行程</Text>
        <TripPlacesOverviewMap trip={trip} />
        <PendingPlacesSection
          pendingPlaces={trip.pendingPlaces ?? []}
          days={trip.days}
          onRemove={onRemovePendingPlace}
          onMoveToDay={onMovePendingPlaceToDay}
        />
        {trip.days.map((day, index) => (
          <Pressable
            key={day.id}
            accessibilityRole="button"
            onPress={() => onOpenDay(day.id)}
            style={styles.dayRow}
          >
            <View>
              <Text style={[styles.dayTitle, { color: colorForDayAssignment(index) }]}>
                Day {index + 1} [{formatDisplayDate(day.date)}]
              </Text>
              <Text style={styles.sectionBody}>
                {(() => {
                  const isLast = index === trip.days.length - 1;
                  const hasReturn = Boolean(
                    trip.returnFlight.flightNumber.trim() ||
                      trip.returnFlight.departureAt ||
                      trip.returnFlight.departureAirportCode.trim(),
                  );
                  if (isLast && hasReturn) {
                    const airport =
                      trip.returnFlight.departureAirportLabel ||
                      trip.returnFlight.departureAirportCode ||
                      '航站';
                    return [
                      day.stops.length > 0 ? `${day.stops.length} 站` : null,
                      `終點：${airport}`,
                    ]
                      .filter(Boolean)
                      .join(' · ');
                  }
                  if (day.stops.length === 0 && !day.lodgingPlace) {
                    return '尚未加入景點／住宿';
                  }
                  return [
                    day.stops.length > 0 ? `${day.stops.length} 站` : null,
                    day.lodgingPlace ? `住宿：${day.lodgingPlace.label}` : '未設住宿',
                  ]
                    .filter(Boolean)
                    .join(' · ');
                })()}
              </Text>
            </View>
            <Text style={styles.chevron}>›</Text>
          </Pressable>
        ))}
        <FieldLabel>匯入 Google Maps 清單</FieldLabel>
        <Hint>
          iPhone／iPad 可從 Google Maps「分享」到本 App。Mac
          沒有分享到 App 時，請複製清單連結後貼上（也可貼單一地點）。
        </Hint>
        <FieldInput
          value={mapsLink}
          onChangeText={setMapsLink}
          placeholder="貼上 maps.app.goo.gl / Google Maps 連結"
          autoCapitalize="none"
          autoCorrect={false}
          textContentType="URL"
          keyboardType="url"
          returnKeyType="done"
          onSubmitEditing={handleImportMapsLink}
        />
        <View style={styles.mapsLinkActions}>
          <SecondaryButton
            label="從剪貼簿貼上"
            onPress={handlePasteMapsLinkFromClipboard}
            disabled={mapsImportBusy}
          />
          <SecondaryButton
            label={mapsImportBusy ? '解析中…' : '匯入連結'}
            onPress={handleImportMapsLink}
            disabled={mapsImportBusy || mapsLink.trim().length === 0}
          />
        </View>
        <SecondaryButton label="新增一天" onPress={onAddDay} />
      </Card>

      <Pressable accessibilityRole="button" onPress={onOpenReturnFlight} style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>5. 回航航班</Text>
        <Text style={styles.sectionBody}>
          {flightSummary(trip.returnFlight, '尚未填寫回航航班與出發提醒')}
        </Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        onPress={onOpenTransferFromAirport}
        style={styles.sectionCard}
      >
        <Text style={styles.sectionTitle}>6. 離開機場</Text>
        <Text style={styles.sectionBody}>
          {summaryLine(
            transferFromOk,
            transferSummary(trip.transferFromAirport) || '已填寫',
            '落地後回家：叫車／自駕／親朋／大眾交通',
          )}
        </Text>
      </Pressable>

      {onUploadShare ? (
        <Card>
          <Text style={styles.setupTitle}>分享／雲端同步（此行程）</Text>
          <Hint>
            上傳後得到分享連結，並以本行程為單位同步（不會同步其他行程）。預設約 72 小時有效；若設定頁開啟「分享雲端同步」，有效至行程結束日。僅在點「立即同步此行程」時與雲端合併／回寫同一組
            Checksum；不會自動同步。只含行程計劃，不含行前待辦檢查表。
          </Hint>
          {hasCloudShare ? (
            <Text style={styles.shareMeta}>已上傳雲端 · 可即刻同步或重新取得連結</Text>
          ) : (
            <Text style={styles.shareMeta}>尚未上傳 · 同步僅適用已上傳的行程</Text>
          )}
          {hasCloudShare && onSyncShareNow ? (
            <SecondaryButton
              label={syncBusy ? '同步中…' : '立即同步此行程'}
              disabled={shareBusy || syncBusy}
              onPress={() => {
                void (async () => {
                  setSyncBusy(true);
                  try {
                    const outcome = await onSyncShareNow();
                    if (outcome === 'ok') {
                      Alert.alert('已同步', '已與此行程的雲端版本核對／上傳。');
                    }
                  } catch (error) {
                    const message = error instanceof Error ? error.message : '同步失敗';
                    Alert.alert('無法同步', message);
                  } finally {
                    setSyncBusy(false);
                  }
                })();
              }}
            />
          ) : null}
          <PrimaryButton
            label={
              shareBusy
                ? '上傳中…'
                : hasCloudShare
                  ? '重新上傳並取得連結'
                  : '上傳並取得分享連結'
            }
            disabled={shareBusy || syncBusy}
            onPress={() => {
              void (async () => {
                setShareBusy(true);
                try {
                  const result = await onUploadShare();
                  const { checksum, expiredDt } = result;
                  const { formatShareChecksumForDisplay } = await import(
                    '../utils/tripShareChecksum'
                  );
                  const { buildTripShareDeepLink, buildTripShareMailtoUrl } = await import(
                    '../utils/tripShareLink'
                  );
                  const display = formatShareChecksumForDisplay(checksum);
                  const deepLink = buildTripShareDeepLink(checksum);
                  const expiryLabel = expiredDt
                    ? new Date(expiredDt).toLocaleString()
                    : '約 72 小時後';
                  const mailUrl = buildTripShareMailtoUrl({
                    deepLink,
                    tripTitle: trip.title,
                    expiredDt,
                  });
                  await Clipboard.setStringAsync(deepLink);
                  Alert.alert(
                    '已上傳',
                    `分享連結已複製：\n${deepLink}\n\nChecksum：\n${display}\n\n有效至：${expiryLabel}`,
                    [
                      { text: '關閉', style: 'cancel' },
                      {
                        text: '用郵件傳送',
                        onPress: () => {
                          void Linking.openURL(mailUrl).catch(() => {
                            Alert.alert('無法開啟郵件', '請確認裝置已設定郵件 App。');
                          });
                        },
                      },
                      {
                        text: '其他分享…',
                        onPress: () => {
                          void Share.share({
                            message: `旅伴分享（有效至 ${expiryLabel}，已安裝 App 可直接開啟）：\n${deepLink}`,
                          });
                        },
                      },
                    ],
                  );
                } catch (error) {
                  const message = error instanceof Error ? error.message : '上傳失敗';
                  Alert.alert('無法上傳', message);
                } finally {
                  setShareBusy(false);
                }
              })();
            }}
          />
        </Card>
      ) : null}

      <PrimaryButton
        label="刪除行程"
        danger
        onPress={() => {
          Alert.alert('刪除行程', '確定刪除這筆行程？', [
            { text: '取消', style: 'cancel' },
            { text: '刪除', style: 'destructive', onPress: onDelete },
          ]);
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  shareMeta: {
    fontSize: fonts.caption,
    fontWeight: '600',
    color: colors.muted,
  },
  setupTitle: {
    fontSize: fonts.section,
    fontWeight: '700',
    color: colors.ink,
  },
  mapsLinkActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  busyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  busyLabel: {
    fontSize: fonts.caption,
    color: colors.textMuted,
  },
  sectionCard: {
    backgroundColor: colors.card,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 6,
  },
  sectionTitle: {
    fontSize: fonts.section,
    fontWeight: '700',
    color: colors.ink,
  },
  sectionBody: {
    fontSize: fonts.caption,
    color: colors.textMuted,
    lineHeight: 18,
  },
  dayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  dayTitle: {
    fontSize: fonts.body,
    fontWeight: '700',
    color: colors.ink,
  },
  chevron: {
    fontSize: fonts.title,
    color: colors.textMuted,
    lineHeight: 28,
  },
});
