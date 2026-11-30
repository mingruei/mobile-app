import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, View } from 'react-native';

import type { PreTripChecklist, PreTripChecklistSectionId } from '../types/preTripChecklist';
import type { Trip } from '../types/trip';
import { colors, fonts } from '../theme';
import {
  addChecklistItem,
  clonePreTripChecklistForTrip,
  loadPreTripChecklist,
  removeChecklistItem,
  updateChecklistItemLabel,
} from '../utils/preTripChecklistStorage';
import { PreTripChecklistEditor } from './PreTripChecklistEditor';
import { Text } from './typography';
import { Hint, Screen, SecondaryButton } from './ui';

type TripChecklistEditScreenProps = {
  trip: Trip;
  onBack: () => void;
  onSave: (checklist: PreTripChecklist) => void;
};

/** Trip edit: change this trip's checklist content (not check-off). */
export function TripChecklistEditScreen({
  trip,
  onBack,
  onSave,
}: TripChecklistEditScreenProps) {
  const [checklist, setChecklist] = useState<PreTripChecklist>(trip.preTripChecklist);
  const [applying, setApplying] = useState(false);
  const checklistRef = useRef(checklist);
  checklistRef.current = checklist;

  useEffect(() => {
    setChecklist(trip.preTripChecklist);
  }, [trip.id]);

  const commit = (next: PreTripChecklist) => {
    setChecklist(next);
    onSave(next);
  };

  const handleLabelChange = (
    sectionId: PreTripChecklistSectionId,
    itemId: string,
    label: string,
  ) => {
    setChecklist(updateChecklistItemLabel(checklistRef.current, sectionId, itemId, label));
  };

  const handleLabelBlur = () => {
    onSave(checklistRef.current);
  };

  const handleAdd = (sectionId: PreTripChecklistSectionId) => {
    commit(addChecklistItem(checklistRef.current, sectionId, ''));
  };

  const handleRemove = (sectionId: PreTripChecklistSectionId, itemId: string) => {
    commit(removeChecklistItem(checklistRef.current, sectionId, itemId));
  };

  const handleApplyTemplate = () => {
    Alert.alert(
      '套用設定範本',
      '會用目前設定中的範本覆蓋此行程檢查表，並清除已勾選進度。確定繼續？',
      [
        { text: '取消', style: 'cancel' },
        {
          text: '覆蓋套用',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setApplying(true);
              try {
                const template = await loadPreTripChecklist();
                commit(clonePreTripChecklistForTrip(template, trip.days.length));
              } catch {
                Alert.alert('無法套用範本', '請稍後再試');
              } finally {
                setApplying(false);
              }
            })();
          },
        },
      ],
    );
  };

  return (
    <Screen title="行前待辦事項" onBack={onBack}>
      <Hint>
        此頁只編輯此行程的檢查表內容。護照、簽證為必要項目不可刪除；逐項勾選與開啟／附加檔案請到行程瀏覽頁。
      </Hint>
      <SecondaryButton
        label={applying ? '套用中…' : '從設定範本重新套用'}
        onPress={handleApplyTemplate}
      />
      {applying ? (
        <View style={styles.busyRow}>
          <ActivityIndicator color={colors.blue} />
          <Text style={styles.busyLabel}>正在套用範本…</Text>
        </View>
      ) : null}
      <PreTripChecklistEditor
        checklist={checklist}
        onChangeLabel={handleLabelChange}
        onBlurLabel={handleLabelBlur}
        onAddItem={handleAdd}
        onRemoveItem={handleRemove}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  busyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  busyLabel: {
    fontSize: fonts.caption,
    color: colors.textMuted,
  },
});
