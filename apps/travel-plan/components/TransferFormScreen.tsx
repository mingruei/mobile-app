import { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, View } from 'react-native';

import type { PlaceRef } from '../types/place';
import type { TransferMode, TransferToAirport } from '../types/trip';
import { colors, fonts } from '../theme';
import { loadHomePlace } from '../utils/homePlaceStorage';
import { openGoogleMapsPlace, openGoogleMapsTransitLeg } from '../utils/maps';
import {
  isIosAppOnMac,
  loadContactOptions,
  openAppSettingsDeferred,
  pickContactFromDevice,
  type DeviceContactOption,
} from '../utils/pickContact';
import { TRANSFER_MODES } from '../utils/transferMode';
import { ContactPickerModal } from './ContactPickerModal';
import { DateTimeField } from './DateTimeField';
import { PlaceSearchField } from './PlaceSearchField';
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

export type TransferDirection = 'toAirport' | 'fromAirport';

type TransferFormScreenProps = {
  initial: TransferToAirport;
  direction?: TransferDirection;
  onBack: () => void;
  onSave: (value: TransferToAirport) => void;
};

function placeLabels(direction: TransferDirection) {
  if (direction === 'fromAirport') {
    return {
      screenTitle: '離開機場',
      ridesharePickup: { label: '上車地點（機場）', placeholder: '搜尋機場航廈／會合點' },
      rideshareDropoff: { label: '下車地點', placeholder: '搜尋住家／目的地' },
      parkingPlace: { label: '取車／停車地點（Google 地點）', placeholder: '搜尋機場停車場' },
      parkingAirport: { label: '機場（可選）', placeholder: '搜尋機場航廈' },
      parkingHint: '落地後取車離開；用 Places 選定停車場後可一鍵開 Google 地圖。',
      friendPickup: { label: '會合地點（機場）', placeholder: '搜尋機場會合點' },
      friendDropoff: { label: '下車地點', placeholder: '搜尋住家／目的地' },
      transitOrigin: { label: '出發地（機場）', placeholder: '搜尋機場' },
      transitDest: { label: '目的地', placeholder: '搜尋住家／車站' },
      transitReady: '用 Google 地圖規劃大眾運輸',
      transitNeedBoth: '請先設定機場與目的地',
      transitHint: '會以 Google 地圖 transit 模式開啟離開機場的路線。',
    };
  }
  return {
    screenTitle: '前往機場',
    ridesharePickup: { label: '上車地點', placeholder: '搜尋上車地點' },
    rideshareDropoff: { label: '下車地點（機場）', placeholder: '搜尋機場' },
    parkingPlace: { label: '停車地點（Google 地點）', placeholder: '搜尋機場停車場' },
    parkingAirport: { label: '機場（可選）', placeholder: '搜尋機場航廈' },
    parkingHint: '用 Places 選定停車場後，可一鍵在 Google 地圖查看導航／位置。',
    friendPickup: { label: '上車／會合地點', placeholder: '搜尋會合地點' },
    friendDropoff: { label: '機場', placeholder: '搜尋機場' },
    transitOrigin: { label: '出發地', placeholder: '搜尋出發地（住家／車站）' },
    transitDest: { label: '目的地（機場）', placeholder: '搜尋機場' },
    transitReady: '用 Google 地圖規劃大眾運輸',
    transitNeedBoth: '請先設定出發地與機場',
    transitHint: '會以 Google 地圖 transit 模式開啟路線（公車／捷運／火車等）。',
  };
}

export function TransferFormScreen({
  initial,
  direction = 'toAirport',
  onBack,
  onSave,
}: TransferFormScreenProps) {
  const [draft, setDraft] = useState(initial);
  const [friendActionsReady, setFriendActionsReady] = useState(false);
  const [contactBusy, setContactBusy] = useState(false);
  const [contactModalVisible, setContactModalVisible] = useState(false);
  const [contactLoading, setContactLoading] = useState(false);
  const [contactPermissionDenied, setContactPermissionDenied] = useState(false);
  const [contactOptions, setContactOptions] = useState<DeviceContactOption[]>([]);
  const contactRequestId = useRef(0);
  const openedSettingsRef = useRef(false);
  const didApplyHomeDefault = useRef(false);
  const [homePlace, setHomePlace] = useState<PlaceRef | null>(null);
  const labels = placeLabels(direction);
  const homeQuickFills = useMemo(
    () => (homePlace ? ([{ label: '用住家', place: homePlace }] as const) : []),
    [homePlace],
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const saved = await loadHomePlace();
      if (!cancelled) {
        setHomePlace(saved);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Empty home-like fields: to-airport pickup / from-airport dropoff.
  useEffect(() => {
    if (!homePlace || didApplyHomeDefault.current) {
      return;
    }
    didApplyHomeDefault.current = true;
    setDraft((prev) => {
      if (direction === 'toAirport' && prev.pickup == null) {
        return { ...prev, pickup: homePlace };
      }
      if (direction === 'fromAirport' && prev.dropoff == null) {
        return { ...prev, dropoff: homePlace };
      }
      return prev;
    });
  }, [direction, homePlace]);

  const resetContactUi = () => {
    contactRequestId.current += 1;
    setContactBusy(false);
    setContactLoading(false);
    setContactModalVisible(false);
    setContactPermissionDenied(false);
    setContactOptions([]);
  };

  // Avoid the mode-tap also hitting a newly mounted "從連絡人選擇" button.
  useEffect(() => {
    if (draft.mode !== 'friend') {
      setFriendActionsReady(false);
      resetContactUi();
      return undefined;
    }
    setFriendActionsReady(false);
    const timer = setTimeout(() => setFriendActionsReady(true), 400);
    return () => clearTimeout(timer);
  }, [draft.mode]);

  // Only recover after an intentional Settings round-trip — not after permission dialogs.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next !== 'active' || !openedSettingsRef.current) {
        return;
      }
      openedSettingsRef.current = false;
      contactRequestId.current += 1;
      setContactBusy(false);
      setContactLoading(false);
      setContactModalVisible(false);
    });
    return () => sub.remove();
  }, []);

  const setMode = (mode: TransferMode) => {
    setDraft((prev) => ({ ...prev, mode }));
  };

  const applyContact = (picked: { name: string; phone: string }) => {
    setDraft((prev) => ({
      ...prev,
      friendName: picked.name || prev.friendName,
      friendPhone: picked.phone || prev.friendPhone,
    }));
  };

  const handlePickContact = async () => {
    if (!friendActionsReady || contactBusy) {
      return;
    }
    const requestId = contactRequestId.current + 1;
    contactRequestId.current = requestId;
    setContactBusy(true);
    setContactPermissionDenied(false);
    setContactOptions([]);
    try {
      // iPhone/iPad: system picker needs no Contacts permission and avoids TCC aborts
      // when Info.plist was stale. Mac Designed-for-iPad skips picker (hangs).
      if (!isIosAppOnMac()) {
        const picked = await pickContactFromDevice();
        if (requestId !== contactRequestId.current) {
          return;
        }
        if (picked && (picked.name || picked.phone)) {
          applyContact(picked);
          return;
        }
      }

      setContactModalVisible(true);
      setContactLoading(true);
      const result = await loadContactOptions();
      if (requestId !== contactRequestId.current) {
        return;
      }
      setContactOptions(result.contacts);
      setContactPermissionDenied(!result.permissionGranted);
    } finally {
      if (requestId === contactRequestId.current) {
        setContactLoading(false);
        setContactBusy(false);
      }
    }
  };

  const handleSelectListedContact = (contact: DeviceContactOption) => {
    applyContact(contact);
    setContactModalVisible(false);
    setContactPermissionDenied(false);
  };

  const handleOpenContactSettings = () => {
    openedSettingsRef.current = true;
    setContactModalVisible(false);
    setContactBusy(false);
    setContactLoading(false);
    openAppSettingsDeferred();
  };

  const canOpenTransit = Boolean(draft.pickup && draft.dropoff);
  const canOpenParking = Boolean(draft.parkingPlace);

  return (
    <Screen title={labels.screenTitle} onBack={onBack}>
      <Card>
        <Text style={styles.blockTitle}>交通方式</Text>
        <View style={styles.modeGrid}>
          {TRANSFER_MODES.map((item) => {
            const selected = draft.mode === item.id;
            return (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => setMode(item.id)}
                style={[styles.modeChip, selected ? styles.modeChipSelected : null]}
              >
                <Text style={[styles.modeLabel, selected ? styles.modeLabelSelected : null]}>
                  {item.label}
                </Text>
                <Text style={styles.modeHint}>{item.hint}</Text>
              </Pressable>
            );
          })}
        </View>
      </Card>

      <Card>
        <DateTimeField
          label="出發／會合時間"
          mode="datetime"
          value={draft.scheduledAt}
          onChange={(scheduledAt) => setDraft((prev) => ({ ...prev, scheduledAt }))}
        />
      </Card>

      {draft.mode === 'rideshare' ? (
        <Card>
          <FieldLabel>叫車公司</FieldLabel>
          <FieldInput
            value={draft.company}
            onChangeText={(company) => setDraft((prev) => ({ ...prev, company }))}
            placeholder="例如：機場接送／Uber"
          />
          <FieldLabel>電話或網址</FieldLabel>
          <FieldInput
            value={draft.phoneOrUrl}
            onChangeText={(phoneOrUrl) => setDraft((prev) => ({ ...prev, phoneOrUrl }))}
            placeholder="電話或訂車網址"
            autoCapitalize="none"
          />
          <FieldLabel>聯絡電話或訂單編號</FieldLabel>
          <FieldInput
            value={draft.contactOrOrderId}
            onChangeText={(contactOrOrderId) =>
              setDraft((prev) => ({ ...prev, contactOrOrderId }))
            }
            placeholder="訂單編號／司機電話"
          />
          <PlaceSearchField
            label={labels.ridesharePickup.label}
            placeholder={labels.ridesharePickup.placeholder}
            value={draft.pickup}
            onChange={(pickup) => setDraft((prev) => ({ ...prev, pickup }))}
            quickFills={direction === 'toAirport' ? homeQuickFills : undefined}
          />
          <PlaceSearchField
            label={labels.rideshareDropoff.label}
            placeholder={labels.rideshareDropoff.placeholder}
            value={draft.dropoff}
            onChange={(dropoff) => setDraft((prev) => ({ ...prev, dropoff }))}
            quickFills={direction === 'fromAirport' ? homeQuickFills : undefined}
          />
        </Card>
      ) : null}

      {draft.mode === 'self_drive' ? (
        <Card>
          <PlaceSearchField
            label={labels.parkingPlace.label}
            placeholder={labels.parkingPlace.placeholder}
            value={draft.parkingPlace}
            onChange={(parkingPlace) => setDraft((prev) => ({ ...prev, parkingPlace }))}
          />
          <FieldLabel>停車預約／訂單編號</FieldLabel>
          <FieldInput
            value={draft.parkingReservation}
            onChangeText={(parkingReservation) =>
              setDraft((prev) => ({ ...prev, parkingReservation }))
            }
            placeholder="預約確認碼、車位號碼等"
          />
          <PlaceSearchField
            label={labels.parkingAirport.label}
            placeholder={labels.parkingAirport.placeholder}
            value={draft.dropoff}
            onChange={(dropoff) => setDraft((prev) => ({ ...prev, dropoff }))}
          />
          <SecondaryButton
            label={canOpenParking ? '在 Google 地圖開啟停車地點' : '請先選擇停車地點'}
            onPress={() => {
              if (draft.parkingPlace) {
                void openGoogleMapsPlace(draft.parkingPlace);
              }
            }}
          />
          <Hint>{labels.parkingHint}</Hint>
        </Card>
      ) : null}

      {draft.mode === 'friend' ? (
        <Card>
          <FieldLabel>接送人姓名</FieldLabel>
          <FieldInput
            value={draft.friendName}
            onChangeText={(friendName) => setDraft((prev) => ({ ...prev, friendName }))}
            placeholder="姓名"
          />
          <FieldLabel>接送人電話</FieldLabel>
          <FieldInput
            value={draft.friendPhone}
            onChangeText={(friendPhone) => setDraft((prev) => ({ ...prev, friendPhone }))}
            placeholder="電話"
            keyboardType="phone-pad"
          />
          <Hint>可先手動輸入；或稍後按下方按鈕從連絡人帶入。</Hint>
          <SecondaryButton
            label={
              !friendActionsReady
                ? '請稍候…'
                : contactBusy
                  ? '讀取連絡人中…'
                  : '從連絡人帶入'
            }
            onPress={() => void handlePickContact()}
          />
          <PlaceSearchField
            label={labels.friendPickup.label}
            placeholder={labels.friendPickup.placeholder}
            value={draft.pickup}
            onChange={(pickup) => setDraft((prev) => ({ ...prev, pickup }))}
            quickFills={direction === 'toAirport' ? homeQuickFills : undefined}
          />
          <PlaceSearchField
            label={labels.friendDropoff.label}
            placeholder={labels.friendDropoff.placeholder}
            value={draft.dropoff}
            onChange={(dropoff) => setDraft((prev) => ({ ...prev, dropoff }))}
            quickFills={direction === 'fromAirport' ? homeQuickFills : undefined}
          />
        </Card>
      ) : null}

      {draft.mode === 'transit' ? (
        <Card>
          <PlaceSearchField
            label={labels.transitOrigin.label}
            placeholder={labels.transitOrigin.placeholder}
            value={draft.pickup}
            onChange={(pickup) => setDraft((prev) => ({ ...prev, pickup }))}
            quickFills={direction === 'toAirport' ? homeQuickFills : undefined}
          />
          <PlaceSearchField
            label={labels.transitDest.label}
            placeholder={labels.transitDest.placeholder}
            value={draft.dropoff}
            onChange={(dropoff) => setDraft((prev) => ({ ...prev, dropoff }))}
            quickFills={direction === 'fromAirport' ? homeQuickFills : undefined}
          />
          <SecondaryButton
            label={canOpenTransit ? labels.transitReady : labels.transitNeedBoth}
            onPress={() => {
              if (draft.pickup && draft.dropoff) {
                void openGoogleMapsTransitLeg(draft.pickup, draft.dropoff);
              }
            }}
          />
          <Hint>{labels.transitHint}</Hint>
        </Card>
      ) : null}

      <Card>
        <FieldLabel>備註</FieldLabel>
        <FieldInput
          value={draft.notes}
          onChangeText={(notes) => setDraft((prev) => ({ ...prev, notes }))}
          placeholder="行李、會合點、車次等"
          multiline
        />
      </Card>

      <PrimaryButton label="儲存" onPress={() => onSave(draft)} />

      <ContactPickerModal
        visible={contactModalVisible}
        loading={contactLoading}
        permissionDenied={contactPermissionDenied}
        contacts={contactOptions}
        onClose={() => {
          setContactModalVisible(false);
          setContactBusy(false);
          setContactLoading(false);
        }}
        onSelect={handleSelectListedContact}
        onOpenSettings={handleOpenContactSettings}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  blockTitle: {
    fontSize: fonts.section,
    fontWeight: '700',
    color: colors.ink,
  },
  modeGrid: {
    gap: 10,
  },
  modeChip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    backgroundColor: colors.surface,
    gap: 4,
  },
  modeChipSelected: {
    borderColor: colors.blue,
    backgroundColor: '#E3F2FD',
  },
  modeLabel: {
    fontSize: fonts.body,
    fontWeight: '700',
    color: colors.ink,
  },
  modeLabelSelected: {
    color: colors.blue,
  },
  modeHint: {
    fontSize: fonts.caption,
    color: colors.textMuted,
    lineHeight: 18,
  },
});
