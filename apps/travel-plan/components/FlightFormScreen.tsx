import { useMemo, useState } from 'react';
import { Alert, StyleSheet } from 'react-native';

import type { FlightInfo } from '../types/trip';
import { colors, fonts } from '../theme';
import { isAeroDataBoxConfigured } from '../utils/aeroDataBoxConfig';
import {
  AeroDataBoxError,
  lookupFlightByNumber,
  resolveFlightLookupDate,
} from '../utils/aeroDataBoxFlights';
import { applyFlightLookupToInfo } from '../utils/flightInfoFromLookup';
import { toDateOnlyString } from '../utils/formatTime';
import { DateTimeField } from './DateTimeField';
import { Text } from './typography';
import {
  Card,
  FieldInput,
  FieldLabel,
  Hint,
  LabeledSwitch,
  PrimaryButton,
  Screen,
  SecondaryButton,
} from './ui';

type FlightFormScreenProps = {
  initial: FlightInfo;
  title?: string;
  /** When the flight has no departure yet, prefer this YYYY-MM-DD for lookup. */
  preferredLookupDate?: string | null;
  onBack: () => void;
  onSave: (value: FlightInfo) => void;
};

export function FlightFormScreen({
  initial,
  title = '去程航班',
  preferredLookupDate = null,
  onBack,
  onSave,
}: FlightFormScreenProps) {
  const [draft, setDraft] = useState(initial);
  const [lookupDate, setLookupDate] = useState(() => {
    if (initial.departureAt) {
      return resolveFlightLookupDate(initial.departureAt);
    }
    if (preferredLookupDate && /^\d{4}-\d{2}-\d{2}$/.test(preferredLookupDate)) {
      return preferredLookupDate;
    }
    return resolveFlightLookupDate(null);
  });
  const [lookingUp, setLookingUp] = useState(false);
  const configured = isAeroDataBoxConfigured();

  const airportSummary = useMemo(() => {
    const dep = draft.departureAirportLabel || draft.departureAirportCode;
    const arr = draft.arrivalAirportLabel || draft.arrivalAirportCode;
    if (!dep && !arr) return null;
    return `${dep || '？'} → ${arr || '？'}`;
  }, [
    draft.arrivalAirportCode,
    draft.arrivalAirportLabel,
    draft.departureAirportCode,
    draft.departureAirportLabel,
  ]);

  const handleLookup = async () => {
    if (!configured) {
      Alert.alert(
        '尚未設定 API Key',
        '請到設定頁貼上 AeroDataBox（RapidAPI）Key，或不想申請可之後改用月費內建 Key。',
      );
      return;
    }
    if (!draft.flightNumber.trim()) {
      Alert.alert('請輸入航班編號', '例如 CI106');
      return;
    }

    setLookingUp(true);
    try {
      const result = await lookupFlightByNumber(draft.flightNumber, lookupDate);
      setDraft((prev) => applyFlightLookupToInfo(prev, result));
      setLookupDate(toDateOnlyString(new Date(result.departureAt)));
      const statusNote = result.status ? `\n狀態：${result.status}` : '';
      Alert.alert(
        '已帶入航班資訊',
        `${result.departureAirportLabel} → ${result.arrivalAirportLabel}${statusNote}`,
      );
    } catch (error) {
      const message =
        error instanceof AeroDataBoxError ? error.message : '查詢失敗，請稍後再試';
      Alert.alert('無法查詢航班', message);
    } finally {
      setLookingUp(false);
    }
  };

  return (
    <Screen title={title} onBack={onBack}>
      <Card>
        <FieldLabel>航班</FieldLabel>
        <FieldInput
          value={draft.flightNumber}
          onChangeText={(flightNumber) => setDraft((prev) => ({ ...prev, flightNumber }))}
          placeholder="例如：CI106"
          autoCapitalize="characters"
        />
        <DateTimeField
          label="航班日期（查詢用）"
          mode="date"
          value={lookupDate}
          onChange={setLookupDate}
          clearable={false}
        />
        <SecondaryButton
          label={lookingUp ? '查詢中…' : '用 AeroDataBox 帶入時刻'}
          onPress={() => {
            if (!lookingUp) void handleLookup();
          }}
        />
        {!configured ? (
          <Hint>尚未設定 AeroDataBox Key（請到設定自填，或啟用內建 Key）</Hint>
        ) : (
          <Hint>輸入航班號與日期後查詢，會自動填入出發／到達機場與當地時間。</Hint>
        )}
        {airportSummary ? <Text style={styles.route}>{airportSummary}</Text> : null}
        <FieldLabel>出發機場</FieldLabel>
        <FieldInput
          value={draft.departureAirportLabel}
          onChangeText={(departureAirportLabel) =>
            setDraft((prev) => ({ ...prev, departureAirportLabel }))
          }
          placeholder="例如：TPE 桃園國際機場"
        />
        <FieldLabel>到達機場</FieldLabel>
        <FieldInput
          value={draft.arrivalAirportLabel}
          onChangeText={(arrivalAirportLabel) =>
            setDraft((prev) => ({ ...prev, arrivalAirportLabel }))
          }
          placeholder="例如：NRT 成田國際機場"
        />
        <DateTimeField
          label="出發時間（機場當地）"
          mode="datetime"
          value={draft.departureAt}
          timeZone={draft.departureTimeZone || null}
          onChange={(departureAt) => {
            setDraft((prev) => ({ ...prev, departureAt }));
            if (departureAt) {
              setLookupDate(toDateOnlyString(new Date(departureAt)));
            }
          }}
        />
        <DateTimeField
          label="抵達時間（機場當地）"
          mode="datetime"
          value={draft.arrivalAt}
          timeZone={draft.arrivalTimeZone || null}
          onChange={(arrivalAt) => setDraft((prev) => ({ ...prev, arrivalAt }))}
        />
        <Hint>
          出發／抵達／報到以機場當地時間顯示，並標示 GMT+N（例如 GMT+9）。手動調整時選擇器仍依手機時區換算同一瞬間。
        </Hint>
        <DateTimeField
          label="預計報到時間（出發機場當地）"
          mode="datetime"
          value={draft.checkInAt}
          timeZone={draft.departureTimeZone || null}
          onChange={(checkInAt) => setDraft((prev) => ({ ...prev, checkInAt }))}
        />
      </Card>

      <Card>
        <DateTimeField
          label="提醒出發時間（系統鬧鐘・手機時區）"
          mode="datetime"
          value={draft.remindDepartAt}
          onChange={(remindDepartAt) => setDraft((prev) => ({ ...prev, remindDepartAt }))}
        />
        <LabeledSwitch
          label="啟用出發提醒"
          value={draft.reminderEnabled}
          onValueChange={(reminderEnabled) => setDraft((prev) => ({ ...prev, reminderEnabled }))}
        />
        <Hint>
          儲存後會以系統通知排程；時間需晚於現在才會生效。查詢帶入時若尚未設定，會預填出發前 3
          小時。
        </Hint>
      </Card>

      <PrimaryButton label="儲存" onPress={() => onSave(draft)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  route: {
    marginTop: 4,
    fontSize: fonts.body,
    fontWeight: '700',
    color: colors.ink,
  },
});
