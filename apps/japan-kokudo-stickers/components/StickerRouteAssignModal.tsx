import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors } from '../constants/theme';
import { useAdaptiveLayout } from '../hooks/useAdaptiveLayout';
import { useI18n } from '../i18n';
import type { HighwayRoute } from '../types/route';

type StickerRouteAssignModalProps = {
  visible: boolean;
  imageUri: string | null;
  suggestedRef: number | null;
  routes: readonly HighwayRoute[];
  saving?: boolean;
  ocrUnsupported?: boolean;
  onClose: () => void;
  onConfirm: (route: HighwayRoute) => void;
};

export function StickerRouteAssignModal({
  visible,
  imageUri,
  suggestedRef,
  routes,
  saving = false,
  ocrUnsupported = false,
  onClose,
  onConfirm,
}: StickerRouteAssignModalProps) {
  const { t } = useI18n();
  const { modalMaxWidth } = useAdaptiveLayout();
  const insets = useSafeAreaInsets();
  const [refText, setRefText] = useState('');

  useEffect(() => {
    if (!visible) {
      return;
    }
    setRefText(suggestedRef != null ? String(suggestedRef) : '');
  }, [visible, suggestedRef]);

  const parsedRef = Number(refText.trim());
  const matchedRoute = useMemo(() => {
    if (!Number.isFinite(parsedRef)) {
      return null;
    }
    return routes.find((route) => route.ref === parsedRef) ?? null;
  }, [parsedRef, routes]);

  const canSave = matchedRoute != null && !saving;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={[styles.backdrop, { paddingBottom: 16 + insets.bottom }]} onPress={onClose}>
        <Pressable
          style={[styles.sheet, { maxWidth: modalMaxWidth, width: '100%' }]}
          onPress={(event) => event.stopPropagation()}
        >
          <Text style={styles.title}>{t('ocr.assignTitle')}</Text>
          <Text style={styles.hint}>
            {ocrUnsupported ? t('ocr.unsupported') : t('ocr.assignHint')}
          </Text>

          {imageUri ? (
            <Image source={{ uri: imageUri }} style={styles.preview} resizeMode="contain" />
          ) : null}

          <Text style={styles.label}>{t('ocr.routeNumber')}</Text>
          <TextInput
            value={refText}
            onChangeText={setRefText}
            keyboardType="number-pad"
            placeholder="1"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
            editable={!saving}
          />

          {refText.trim().length > 0 && matchedRoute == null ? (
            <Text style={styles.error}>{t('ocr.routeNotFound')}</Text>
          ) : null}
          {matchedRoute ? (
            <Text style={styles.match}>
              {matchedRoute.nameZh ?? matchedRoute.nameJa}（{matchedRoute.nameJa}）
            </Text>
          ) : null}

          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              onPress={onClose}
              disabled={saving}
              style={styles.cancelButton}
            >
              <Text style={styles.cancelLabel}>{t('common.close')}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={!canSave}
              onPress={() => {
                if (matchedRoute) {
                  onConfirm(matchedRoute);
                }
              }}
              style={[styles.saveButton, !canSave && styles.buttonDisabled]}
            >
              {saving ? (
                <ActivityIndicator color={colors.surface} />
              ) : (
                <Text style={styles.saveLabel}>{t('ocr.saveSticker')}</Text>
              )}
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  sheet: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 20,
    gap: 12,
  },
  title: { fontSize: 18, fontWeight: '800', color: colors.text },
  hint: { fontSize: 13, color: colors.textMuted, lineHeight: 18 },
  preview: {
    width: '100%',
    height: 160,
    borderRadius: 12,
    backgroundColor: colors.background,
  },
  label: { fontSize: 13, fontWeight: '700', color: colors.textMuted },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 18,
    fontWeight: '700',
    color: colors.text,
    backgroundColor: colors.background,
  },
  match: { fontSize: 14, fontWeight: '600', color: colors.original, lineHeight: 20 },
  error: { fontSize: 13, color: colors.continued },
  actions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  cancelButton: {
    flex: 1,
    minHeight: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  cancelLabel: { fontSize: 15, fontWeight: '700', color: colors.text },
  saveButton: {
    flex: 1,
    minHeight: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.original,
  },
  saveLabel: { fontSize: 15, fontWeight: '700', color: colors.surface },
  buttonDisabled: { opacity: 0.5 },
});
