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
import type { StickerOcrKindGuess } from '../utils/routeNumberOcr';

type AssignableStickerKind = StickerOcrKindGuess;

type StickerRouteAssignModalProps = {
  visible: boolean;
  imageUri: string | null;
  suggestedRef: number | null;
  suggestedKind: AssignableStickerKind;
  routes: readonly HighwayRoute[];
  saving?: boolean;
  ocrUnsupported?: boolean;
  onClose: () => void;
  onConfirm: (route: HighwayRoute, kind: AssignableStickerKind) => void;
};

function kindHintKey(kind: AssignableStickerKind): string {
  switch (kind) {
    case 'hokkaido-kokudo-sticker':
      return 'ocr.assignHintHokkaido';
    case 'other-road-sign':
      return 'ocr.assignHintOther';
    default:
      return 'ocr.assignHint';
  }
}

export function StickerRouteAssignModal({
  visible,
  imageUri,
  suggestedRef,
  suggestedKind,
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
  const [kind, setKind] = useState<AssignableStickerKind>('kokudo-sticker');

  useEffect(() => {
    if (!visible) {
      return;
    }
    setRefText(suggestedRef != null ? String(suggestedRef) : '');
    setKind(suggestedKind);
  }, [visible, suggestedRef, suggestedKind]);

  const parsedRef = Number(refText.trim());
  const matchedRoute = useMemo(() => {
    if (!Number.isFinite(parsedRef)) {
      return null;
    }
    return routes.find((route) => route.ref === parsedRef) ?? null;
  }, [parsedRef, routes]);

  const hokkaidoAllowed = matchedRoute?.supportsHokkaidoKokudoSticker === true;
  const effectiveKind: AssignableStickerKind =
    kind === 'hokkaido-kokudo-sticker' && !hokkaidoAllowed ? 'kokudo-sticker' : kind;

  const canSave = matchedRoute != null && !saving;

  const kindOptions: { id: AssignableStickerKind; label: string; disabled?: boolean }[] = [
    { id: 'kokudo-sticker', label: t('route.kokudoSticker') },
    {
      id: 'hokkaido-kokudo-sticker',
      label: t('route.hokkaidoKokudoSticker'),
      disabled: !hokkaidoAllowed,
    },
    { id: 'other-road-sign', label: t('route.otherRoadSign') },
  ];

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={[styles.backdrop, { paddingBottom: 16 + insets.bottom }]} onPress={onClose}>
        <Pressable
          style={[styles.sheet, { maxWidth: modalMaxWidth, width: '100%' }]}
          onPress={(event) => event.stopPropagation()}
        >
          <Text style={styles.title}>{t('ocr.assignTitle')}</Text>
          <Text style={styles.hint}>
            {ocrUnsupported ? t('ocr.unsupported') : t(kindHintKey(suggestedKind))}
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

          <Text style={styles.match}>
            {matchedRoute
              ? matchedRoute.nameZh ?? matchedRoute.nameJa
              : refText.trim()
                ? t('ocr.routeNotFound')
                : t('ocr.enterRouteNumber')}
          </Text>

          <Text style={styles.label}>{t('ocr.stickerKind')}</Text>
          <View style={styles.kindRow}>
            {kindOptions.map((option) => {
              const selected = effectiveKind === option.id;
              return (
                <Pressable
                  key={option.id}
                  accessibilityRole="button"
                  disabled={saving || option.disabled}
                  onPress={() => setKind(option.id)}
                  style={[
                    styles.kindChip,
                    selected && styles.kindChipSelected,
                    option.disabled && styles.kindChipDisabled,
                  ]}
                >
                  <Text
                    style={[
                      styles.kindChipLabel,
                      selected && styles.kindChipLabelSelected,
                      option.disabled && styles.kindChipLabelDisabled,
                    ]}
                  >
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {!hokkaidoAllowed && matchedRoute && kind === 'hokkaido-kokudo-sticker' ? (
            <Text style={styles.kindHint}>{t('ocr.hokkaidoKindUnavailable')}</Text>
          ) : null}

          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              disabled={saving}
              onPress={onClose}
              style={styles.secondaryButton}
            >
              <Text style={styles.secondaryLabel}>{t('common.close')}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={!canSave}
              onPress={() => {
                if (matchedRoute) {
                  onConfirm(matchedRoute, effectiveKind);
                }
              }}
              style={[styles.primaryButton, !canSave && styles.primaryButtonDisabled]}
            >
              {saving ? (
                <ActivityIndicator color={colors.surface} />
              ) : (
                <Text style={styles.primaryLabel}>{t('ocr.saveSticker')}</Text>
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
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  sheet: {
    backgroundColor: colors.surface,
    borderRadius: 18,
    padding: 18,
    gap: 10,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.text,
  },
  hint: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.textMuted,
  },
  preview: {
    width: '100%',
    height: 180,
    borderRadius: 12,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textMuted,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 28,
    fontWeight: '800',
    color: colors.text,
    backgroundColor: colors.background,
  },
  match: {
    fontSize: 14,
    color: colors.text,
    fontWeight: '600',
  },
  kindRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  kindChip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: colors.background,
  },
  kindChipSelected: {
    borderColor: colors.original,
    backgroundColor: colors.originalLight,
  },
  kindChipDisabled: {
    opacity: 0.45,
  },
  kindChipLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textMuted,
  },
  kindChipLabelSelected: {
    color: colors.original,
  },
  kindChipLabelDisabled: {
    color: colors.textMuted,
  },
  kindHint: {
    fontSize: 12,
    color: colors.textMuted,
    lineHeight: 16,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  secondaryButton: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  secondaryLabel: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textMuted,
  },
  primaryButton: {
    flex: 1.4,
    minHeight: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.original,
  },
  primaryButtonDisabled: {
    opacity: 0.45,
  },
  primaryLabel: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.surface,
  },
});
