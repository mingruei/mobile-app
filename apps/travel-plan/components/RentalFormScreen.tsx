import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { CarRental, ItineraryTravelMode } from '../types/trip';
import { colors, fonts } from '../theme';
import { ITINERARY_TRAVEL_MODES } from '../utils/legTravelMode';
import { DateTimeField } from './DateTimeField';
import { PlaceSearchField } from './PlaceSearchField';
import { Text } from './typography';
import { Card, FieldInput, FieldLabel, Hint, PrimaryButton, Screen } from './ui';

type RentalFormScreenProps = {
  initial: CarRental;
  onBack: () => void;
  onSave: (value: CarRental) => void;
};

export function RentalFormScreen({ initial, onBack, onSave }: RentalFormScreenProps) {
  const [draft, setDraft] = useState(initial);
  const isDrive = draft.itineraryTravelMode === 'drive';

  const setMode = (itineraryTravelMode: ItineraryTravelMode) => {
    setDraft((prev) => {
      if (itineraryTravelMode === 'transit') {
        return {
          ...prev,
          itineraryTravelMode,
          // Transit = whole-trip public transport; no rental pickup as day-1 origin.
          pickupAt: null,
          pickupPlace: null,
          returnAt: null,
          returnBranch: '',
        };
      }
      return { ...prev, itineraryTravelMode };
    });
  };

  const handleSave = () => {
    if (draft.itineraryTravelMode === 'transit') {
      onSave({
        ...draft,
        itineraryTravelMode: 'transit',
        pickupAt: null,
        pickupPlace: null,
        returnAt: null,
        returnBranch: '',
      });
      return;
    }
    onSave(draft);
  };

  return (
    <Screen title="租車／大眾交通" onBack={onBack}>
      <Card>
        <Text style={styles.blockTitle}>當地移動方式</Text>
        <Hint>此選擇會成為每日行程路段的預設交通方式（仍可在當日個別調整）。</Hint>
        <View style={styles.modeGrid}>
          {ITINERARY_TRAVEL_MODES.map((item) => {
            const selected = draft.itineraryTravelMode === item.id;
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

      {isDrive ? (
        <>
          <Card>
            <FieldLabel>租車公司</FieldLabel>
            <FieldInput
              value={draft.company}
              onChangeText={(company) => setDraft((prev) => ({ ...prev, company }))}
              placeholder="例如：Times / Toyota Rent a Car"
            />
            <FieldLabel>取車分店</FieldLabel>
            <FieldInput
              value={draft.branch}
              onChangeText={(branch) => setDraft((prev) => ({ ...prev, branch }))}
              placeholder="分店名稱"
            />
            <FieldLabel>網址</FieldLabel>
            <FieldInput
              value={draft.url}
              onChangeText={(url) => setDraft((prev) => ({ ...prev, url }))}
              placeholder="https://"
              autoCapitalize="none"
            />
            <FieldLabel>訂單號碼</FieldLabel>
            <FieldInput
              value={draft.orderNumber}
              onChangeText={(orderNumber) => setDraft((prev) => ({ ...prev, orderNumber }))}
            />
            <FieldLabel>訂單姓名</FieldLabel>
            <FieldInput
              value={draft.orderName}
              onChangeText={(orderName) => setDraft((prev) => ({ ...prev, orderName }))}
            />
            <FieldLabel>訂單電話</FieldLabel>
            <FieldInput
              value={draft.orderPhone}
              onChangeText={(orderPhone) => setDraft((prev) => ({ ...prev, orderPhone }))}
              keyboardType="phone-pad"
            />
          </Card>

          <Card>
            <DateTimeField
              label="取車時間"
              mode="datetime"
              value={draft.pickupAt}
              onChange={(pickupAt) => setDraft((prev) => ({ ...prev, pickupAt }))}
            />
            <PlaceSearchField
              label="取車地點"
              placeholder="搜尋取車地點"
              value={draft.pickupPlace}
              onChange={(pickupPlace) => setDraft((prev) => ({ ...prev, pickupPlace }))}
            />
            <Hint>Day 1 行程起點會預設使用此取車地點與時間。</Hint>
            <FieldLabel>還車分店</FieldLabel>
            <FieldInput
              value={draft.returnBranch}
              onChangeText={(returnBranch) =>
                setDraft((prev) => ({ ...prev, returnBranch }))
              }
            />
            <DateTimeField
              label="還車時間"
              mode="datetime"
              value={draft.returnAt}
              onChange={(returnAt) => setDraft((prev) => ({ ...prev, returnAt }))}
            />
            <FieldLabel>備註／連絡方式</FieldLabel>
            <FieldInput
              value={draft.notes}
              onChangeText={(notes) => setDraft((prev) => ({ ...prev, notes }))}
              multiline
              placeholder="門市電話、取車櫃檯等"
            />
          </Card>
        </>
      ) : (
        <Card>
          <Hint>
            已選大眾交通：每日行程預設以大眾交通規劃路段，不需填寫出發時間／地點。Day 1
            起點改由當日開始時間、景點或住宿決定。
          </Hint>
          <FieldLabel>備註（選填）</FieldLabel>
          <FieldInput
            value={draft.notes}
            onChangeText={(notes) => setDraft((prev) => ({ ...prev, notes }))}
            multiline
            placeholder="交通卡、JR Pass、預約編號等"
          />
        </Card>
      )}

      <PrimaryButton label="儲存" onPress={handleSave} />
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
    marginTop: 8,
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
