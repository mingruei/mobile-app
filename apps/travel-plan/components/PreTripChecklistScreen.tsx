import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, View } from 'react-native';

import { colors, fonts } from '../theme';
import {
  addChecklistItem,
  loadPreTripChecklist,
  removeChecklistItem,
  savePreTripChecklist,
  updateChecklistItemLabel,
  type PreTripChecklist,
  type PreTripChecklistSectionId,
} from '../utils/preTripChecklistStorage';
import { PreTripChecklistEditor } from './PreTripChecklistEditor';
import { Text } from './typography';
import { Card, Hint, Screen } from './ui';

type PreTripChecklistScreenProps = {
  onBack: () => void;
};

/** Settings: edit the shared template only (not per-trip check-off). */
export function PreTripChecklistScreen({ onBack }: PreTripChecklistScreenProps) {
  const [checklist, setChecklist] = useState<PreTripChecklist | null>(null);
  const [saving, setSaving] = useState(false);
  const checklistRef = useRef<PreTripChecklist | null>(null);
  checklistRef.current = checklist;

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const loaded = await loadPreTripChecklist();
      if (!cancelled) {
        setChecklist(loaded);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const persist = async (next: PreTripChecklist) => {
    setChecklist(next);
    setSaving(true);
    try {
      await savePreTripChecklist(next);
    } catch {
      Alert.alert('無法儲存範本', '請稍後再試');
    } finally {
      setSaving(false);
    }
  };

  const handleLabelChange = (
    sectionId: PreTripChecklistSectionId,
    itemId: string,
    label: string,
  ) => {
    const current = checklistRef.current;
    if (!current) return;
    setChecklist(updateChecklistItemLabel(current, sectionId, itemId, label));
  };

  const handleLabelBlur = () => {
    const current = checklistRef.current;
    if (!current) return;
    void persist(current);
  };

  const handleAdd = (sectionId: PreTripChecklistSectionId) => {
    const current = checklistRef.current;
    if (!current) return;
    void persist(addChecklistItem(current, sectionId, ''));
  };

  const handleRemove = (sectionId: PreTripChecklistSectionId, itemId: string) => {
    const current = checklistRef.current;
    if (!current) return;
    void persist(removeChecklistItem(current, sectionId, itemId));
  };

  return (
    <Screen title="行前待辦範本" onBack={onBack}>
      <Hint>
        這裡只編輯共用範本。護照、簽證為必要項目不可刪除。新建行程時會複製到該行程；勾選與開啟／附加檔請到行程瀏覽頁。
      </Hint>
      {saving ? (
        <View style={styles.savingRow}>
          <ActivityIndicator color={colors.blue} />
          <Text style={styles.savingLabel}>儲存中…</Text>
        </View>
      ) : null}

      {!checklist ? (
        <Card>
          <View style={styles.loadingRow}>
            <ActivityIndicator color={colors.blue} />
            <Text style={styles.savingLabel}>讀取範本…</Text>
          </View>
        </Card>
      ) : (
        <PreTripChecklistEditor
          checklist={checklist}
          onChangeLabel={handleLabelChange}
          onBlurLabel={handleLabelBlur}
          onAddItem={handleAdd}
          onRemoveItem={handleRemove}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  savingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
  },
  savingLabel: {
    fontSize: fonts.caption,
    color: colors.textMuted,
  },
});
