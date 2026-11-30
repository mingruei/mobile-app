import { Pressable, StyleSheet, View } from 'react-native';

import {
  isRequiredChecklistItemKey,
  type PreTripChecklist,
  type PreTripChecklistSectionId,
} from '../types/preTripChecklist';
import { colors, fonts } from '../theme';
import { Text } from './typography';
import { Card, FieldInput, SecondaryButton } from './ui';

type PreTripChecklistEditorProps = {
  checklist: PreTripChecklist;
  onChangeLabel: (sectionId: PreTripChecklistSectionId, itemId: string, label: string) => void;
  onBlurLabel: () => void;
  onAddItem: (sectionId: PreTripChecklistSectionId) => void;
  onRemoveItem: (sectionId: PreTripChecklistSectionId, itemId: string) => void;
};

/** Content editor only — no check-off (that belongs on the trip browse page). */
export function PreTripChecklistEditor({
  checklist,
  onChangeLabel,
  onBlurLabel,
  onAddItem,
  onRemoveItem,
}: PreTripChecklistEditorProps) {
  return (
    <>
      {checklist.sections.map((section) => (
        <Card key={section.id}>
          <Text style={styles.sectionTitle}>{section.title}</Text>
          <View style={styles.itemList}>
            {section.items.map((item) => {
              const required = isRequiredChecklistItemKey(item.key);
              return (
                <View key={item.id} style={styles.itemRow}>
                  {required ? (
                    <View style={styles.requiredBlock}>
                      <Text style={styles.requiredBadge}>必要</Text>
                      <Text style={styles.requiredLabel}>{item.label}</Text>
                    </View>
                  ) : (
                    <FieldInput
                      value={item.label}
                      onChangeText={(label) => onChangeLabel(section.id, item.id, label)}
                      onEndEditing={onBlurLabel}
                      onBlur={onBlurLabel}
                      placeholder="輸入待辦項目"
                      style={styles.itemInput}
                    />
                  )}
                  {required ? (
                    <Text style={styles.lockedHint}>不可刪</Text>
                  ) : (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`刪除 ${item.label || '項目'}`}
                      onPress={() => onRemoveItem(section.id, item.id)}
                      style={styles.removeButton}
                    >
                      <Text style={styles.removeLabel}>刪</Text>
                    </Pressable>
                  )}
                </View>
              );
            })}
          </View>
          <SecondaryButton label="新增項目" onPress={() => onAddItem(section.id)} />
        </Card>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  sectionTitle: {
    fontSize: fonts.section,
    fontWeight: '700',
    color: colors.ink,
  },
  itemList: {
    gap: 8,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  itemInput: {
    flex: 1,
  },
  requiredBlock: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    backgroundColor: colors.surface,
  },
  requiredBadge: {
    fontSize: fonts.caption,
    fontWeight: '700',
    color: colors.blue,
  },
  requiredLabel: {
    flex: 1,
    fontSize: fonts.body,
    color: colors.ink,
    fontWeight: '600',
  },
  lockedHint: {
    fontSize: fonts.caption,
    color: colors.textMuted,
    minWidth: 40,
    textAlign: 'center',
  },
  removeButton: {
    minWidth: 36,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  removeLabel: {
    color: colors.red,
    fontSize: fonts.caption,
    fontWeight: '600',
  },
});
