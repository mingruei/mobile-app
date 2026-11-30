import { useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import type { PlaceRef } from '../types/place';
import type { ShoppingListItem, Trip } from '../types/trip';
import { colors, fonts } from '../theme';
import {
  createShoppingListItem,
  formatEstimatedAmount,
  formatEstimatedAmountDisplay,
  parseEstimatedAmountInput,
  removeShoppingListItem,
  sumShoppingListEstimated,
  tripPlacesForShoppingQuickFill,
  upsertShoppingListItem,
} from '../utils/shoppingList';
import { TripItineraryPlaceField } from './TripItineraryPlaceField';
import { Text } from './typography';
import {
  Card,
  FieldInput,
  FieldLabel,
  Hint,
  NUMBER_PAD_ACCESSORY_ID,
  NumberPadDoneAccessory,
  PrimaryButton,
  Screen,
  SecondaryButton,
} from './ui';

type ShoppingListScreenProps = {
  trip: Trip;
  onBack: () => void;
  onSave: (list: ShoppingListItem[]) => void;
};

type DraftState = {
  name: string;
  amountText: string;
  notes: string;
  place: PlaceRef | null;
};

const emptyDraft = (): DraftState => ({
  name: '',
  amountText: '',
  notes: '',
  place: null,
});

export function ShoppingListScreen({ trip, onBack, onSave }: ShoppingListScreenProps) {
  const [list, setList] = useState<ShoppingListItem[]>(() => trip.shoppingList ?? []);
  const [draft, setDraft] = useState<DraftState>(emptyDraft);
  const [editingId, setEditingId] = useState<string | null>(null);

  const quickFills = useMemo(() => tripPlacesForShoppingQuickFill(trip), [trip]);
  const total = sumShoppingListEstimated(list);

  const beginEdit = (item: ShoppingListItem) => {
    setEditingId(item.id);
    setDraft({
      name: item.name,
      amountText: formatEstimatedAmount(item.estimatedAmount),
      notes: item.notes,
      place: item.place,
    });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setDraft(emptyDraft());
  };

  const commitDraft = () => {
    const name = draft.name.trim();
    if (!name) {
      Alert.alert('請填名稱', '購物項目名稱不能空白。');
      return;
    }
    const estimatedAmount = parseEstimatedAmountInput(draft.amountText);
    if (draft.amountText.trim() && estimatedAmount == null) {
      Alert.alert('金額格式錯誤', '請輸入有效的非負數字，或留空。');
      return;
    }
    const existing = editingId ? list.find((entry) => entry.id === editingId) : null;
    const item = createShoppingListItem(
      {
        name,
        estimatedAmount,
        notes: draft.notes,
        place: draft.place,
      },
      editingId
        ? {
            id: editingId,
            done: existing?.done ?? false,
            actualAmount: existing?.actualAmount ?? null,
          }
        : undefined,
    );
    const next = upsertShoppingListItem(list, item);
    setList(next);
    onSave(next);
    cancelEdit();
  };

  const handleDelete = (item: ShoppingListItem) => {
    Alert.alert('刪除項目', `確定刪除「${item.name}」？`, [
      { text: '取消', style: 'cancel' },
      {
        text: '刪除',
        style: 'destructive',
        onPress: () => {
          const next = removeShoppingListItem(list, item.id);
          setList(next);
          onSave(next);
          if (editingId === item.id) {
            cancelEdit();
          }
        },
      },
    ]);
  };

  return (
    <Screen title="購物清單" onBack={onBack}>
      <NumberPadDoneAccessory />
      <Card>
        <Hint>
          填名稱與預估金額；備註可寫規格或用途。地點可選，僅能從本行程已設定的景點或區域時段中搜尋選取。
        </Hint>
        <FieldLabel>名稱</FieldLabel>
        <FieldInput
          value={draft.name}
          onChangeText={(name) => setDraft((prev) => ({ ...prev, name }))}
          placeholder="例如：伴手禮、藥妝"
        />
        <FieldLabel>預估金額</FieldLabel>
        <FieldInput
          value={draft.amountText}
          onChangeText={(amountText) => setDraft((prev) => ({ ...prev, amountText }))}
          placeholder="選填，例如 1200"
          keyboardType="decimal-pad"
          inputAccessoryViewID={NUMBER_PAD_ACCESSORY_ID}
        />
        <FieldLabel>備註</FieldLabel>
        <FieldInput
          value={draft.notes}
          onChangeText={(notes) => setDraft((prev) => ({ ...prev, notes }))}
          placeholder="選填"
          multiline
        />
        <TripItineraryPlaceField
          label="地點（選填）"
          placeholder="搜尋行程中的景點或區域"
          value={draft.place}
          onChange={(place) => setDraft((prev) => ({ ...prev, place }))}
          options={quickFills}
        />
        <View style={styles.formActions}>
          <PrimaryButton
            label={editingId ? '更新項目' : '加入清單'}
            onPress={commitDraft}
          />
          {editingId ? (
            <SecondaryButton label="取消編輯" onPress={cancelEdit} />
          ) : null}
        </View>
      </Card>

      <Card>
        <Text style={styles.listTitle}>
          清單（{list.length}）
          {total != null ? ` · 預估合計 ${formatEstimatedAmount(total)}` : ''}
        </Text>
        {list.length === 0 ? (
          <Hint>尚未加入項目。</Hint>
        ) : (
          list.map((item) => (
            <View key={item.id} style={styles.row}>
              <View style={styles.rowText}>
                <Text style={styles.itemName}>{item.name}</Text>
                <Text
                  style={[
                    styles.itemMeta,
                    item.done ? styles.itemMetaDone : null,
                  ]}
                >
                  {item.done ? '已完成 · ' : ''}
                  {formatEstimatedAmountDisplay(item.estimatedAmount)}
                  {item.actualAmount != null
                    ? ` · 實付 ${formatEstimatedAmount(item.actualAmount)}`
                    : ''}
                  {item.place ? ` · ${item.place.label}` : ''}
                </Text>
                {item.notes ? <Text style={styles.itemNotes}>{item.notes}</Text> : null}
              </View>
              <View style={styles.rowActions}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => beginEdit(item)}
                  style={styles.action}
                >
                  <Text style={styles.actionLabel}>編輯</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => handleDelete(item)}
                  style={styles.action}
                >
                  <Text style={styles.actionDanger}>刪除</Text>
                </Pressable>
              </View>
            </View>
          ))
        )}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  formActions: {
    gap: 8,
    marginTop: 8,
  },
  listTitle: {
    fontSize: fonts.section,
    fontWeight: '700',
    color: colors.ink,
    marginBottom: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  itemName: {
    fontSize: fonts.body,
    fontWeight: '700',
    color: colors.ink,
  },
  itemMeta: {
    fontSize: fonts.caption,
    color: colors.muted,
  },
  itemMetaDone: {
    textDecorationLine: 'line-through',
  },
  itemNotes: {
    fontSize: fonts.caption,
    color: colors.ink,
    marginTop: 2,
  },
  rowActions: {
    gap: 4,
  },
  action: {
    paddingVertical: 4,
    paddingHorizontal: 4,
  },
  actionLabel: {
    fontSize: fonts.caption,
    fontWeight: '700',
    color: colors.blue,
  },
  actionDanger: {
    fontSize: fonts.caption,
    fontWeight: '700',
    color: colors.red,
  },
});
