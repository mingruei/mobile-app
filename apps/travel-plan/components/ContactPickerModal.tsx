import { ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, View } from 'react-native';

import { colors, fonts } from '../theme';
import type { DeviceContactOption } from '../utils/pickContact';
import { Text } from './typography';

type ContactPickerModalProps = {
  visible: boolean;
  loading: boolean;
  permissionDenied?: boolean;
  contacts: readonly DeviceContactOption[];
  onClose: () => void;
  onSelect: (contact: DeviceContactOption) => void;
  onOpenSettings?: () => void;
};

export function ContactPickerModal({
  visible,
  loading,
  permissionDenied = false,
  contacts,
  onClose,
  onSelect,
  onOpenSettings,
}: ContactPickerModalProps) {
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable accessibilityRole="button" style={styles.backdropTap} onPress={onClose} />
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>選擇連絡人</Text>
            <Pressable accessibilityRole="button" onPress={onClose}>
              <Text style={styles.close}>關閉</Text>
            </Pressable>
          </View>

          {loading ? (
            <View style={styles.loading}>
              <ActivityIndicator color={colors.blue} />
              <Text style={styles.hint}>讀取連絡人…</Text>
            </View>
          ) : permissionDenied ? (
            <View style={styles.messageBlock}>
              <Text style={styles.hint}>
                尚未允許連絡人存取。可在系統設定開啟，或關閉後手動輸入姓名與電話。
              </Text>
              {onOpenSettings ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={onOpenSettings}
                  style={styles.settingsButton}
                >
                  <Text style={styles.settingsLabel}>開啟設定</Text>
                </Pressable>
              ) : null}
            </View>
          ) : contacts.length === 0 ? (
            <Text style={styles.hint}>沒有含電話的連絡人，請手動輸入姓名與電話。</Text>
          ) : (
            <FlatList
              data={contacts}
              keyExtractor={(item) => item.id}
              keyboardShouldPersistTaps="handled"
              renderItem={({ item }) => (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => onSelect(item)}
                  style={styles.row}
                >
                  <Text style={styles.name}>{item.name}</Text>
                  <Text style={styles.phone}>{item.phone}</Text>
                </Pressable>
              )}
            />
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(16, 42, 67, 0.35)',
  },
  backdropTap: {
    flex: 1,
  },
  sheet: {
    maxHeight: '70%',
    backgroundColor: colors.card,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingBottom: 24,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  title: {
    fontSize: fonts.section,
    fontWeight: '700',
    color: colors.ink,
  },
  close: {
    fontSize: fonts.body,
    fontWeight: '700',
    color: colors.blue,
  },
  loading: {
    padding: 24,
    alignItems: 'center',
    gap: 12,
  },
  messageBlock: {
    gap: 12,
    paddingBottom: 8,
  },
  hint: {
    padding: 20,
    fontSize: fonts.caption,
    color: colors.textMuted,
    lineHeight: 20,
  },
  settingsButton: {
    marginHorizontal: 20,
    marginBottom: 8,
    borderRadius: 12,
    backgroundColor: colors.blue,
    paddingVertical: 12,
    alignItems: 'center',
  },
  settingsLabel: {
    fontSize: fonts.body,
    fontWeight: '700',
    color: '#fff',
  },
  row: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    gap: 4,
  },
  name: {
    fontSize: fonts.body,
    fontWeight: '700',
    color: colors.ink,
  },
  phone: {
    fontSize: fonts.caption,
    color: colors.textMuted,
  },
});
