import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { colors } from '../constants/theme';
import { useAdaptiveLayout } from '../hooks/useAdaptiveLayout';
import { useRouteProgress } from '../hooks/useRouteProgress';
import { useI18n } from '../i18n';
import type { CollectibleImportMode } from '../types/collectibleBackup';
import { getAppVersionInfo } from '../utils/appVersion';

type SettingsScreenProps = {
  onBack: () => void;
};

type CollectibleImportPhase = 'preparing' | 'choosing-mode' | 'processing';

function waitForProcessingOverlay(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setTimeout(resolve, Platform.OS === 'android' ? 100 : 50);
      });
    });
  });
}

export function SettingsScreen({ onBack }: SettingsScreenProps) {
  const { t } = useI18n();
  const { isWideLayout, readableContentMaxWidth, modalMaxWidth } = useAdaptiveLayout();
  const { reloadProgressMap } = useRouteProgress();
  const [exportingCollectibles, setExportingCollectibles] = useState(false);
  const [importPhase, setImportPhase] = useState<CollectibleImportPhase | null>(null);
  const [pendingImportUri, setPendingImportUri] = useState<string | null>(null);
  const [selectedImportMode, setSelectedImportMode] = useState<CollectibleImportMode>('merge-newer');
  const [collectibleMessage, setCollectibleMessage] = useState<string | null>(null);
  const [collectibleError, setCollectibleError] = useState<string | null>(null);

  useEffect(() => {
    void import('../utils/collectibleBackup');
  }, []);

  const isImportBusy = importPhase !== null;

  const resolveCollectibleError = useCallback(
    (error: unknown, mode: 'export' | 'import'): string => {
      const code = error instanceof Error ? error.message : '';

      switch (code) {
        case 'collectible-backup-nothing-to-export':
          return t('settings.collectibleBackupNothingToExport');
        case 'collectible-backup-import-nothing-new':
          return t('settings.collectibleBackupImportNothingNew');
        case 'collectible-backup-invalid-manifest':
        case 'collectible-backup-invalid-progress':
        case 'collectible-backup-unsupported-version':
        case 'collectible-backup-empty-archive':
        case 'collectible-backup-invalid-archive':
          return t('settings.collectibleBackupInvalidArchive');
        case 'collectible-backup-share-unavailable':
          return t('settings.collectibleBackupShareUnavailable');
        case 'collectible-backup-export-failed':
          return t('settings.collectibleBackupExportFailed');
        case 'collectible-backup-read-failed':
        case 'Failed to read selected file':
        case 'Failed to write selected file':
          return t('settings.collectibleBackupReadFailed');
        default:
          return mode === 'export'
            ? t('settings.collectibleBackupExportFailed')
            : t('settings.collectibleBackupImportFailed');
      }
    },
    [t],
  );

  const handleExportCollectibles = async () => {
    setCollectibleMessage(null);
    setCollectibleError(null);
    setExportingCollectibles(true);
    await waitForProcessingOverlay();

    try {
      const { exportCollectibleArchive } = await import('../utils/collectibleBackup');
      const result = await exportCollectibleArchive();
      setCollectibleMessage(
        t('settings.collectibleExportSuccess', {
          files: result.fileCount,
          progress: result.progressRoutes,
        }),
      );
    } catch (error) {
      setCollectibleError(resolveCollectibleError(error, 'export'));
    } finally {
      setExportingCollectibles(false);
    }
  };

  const handleImportCollectibles = async () => {
    setCollectibleMessage(null);
    setCollectibleError(null);
    setImportPhase('preparing');
    await waitForProcessingOverlay();

    try {
      const { pickCollectibleArchive } = await import('../utils/collectibleBackup');
      const sourceUri = await pickCollectibleArchive();
      if (!sourceUri) {
        setImportPhase(null);
        return;
      }

      setPendingImportUri(sourceUri);
      setSelectedImportMode('merge-newer');
      setImportPhase('choosing-mode');
    } catch (error) {
      setCollectibleError(resolveCollectibleError(error, 'import'));
      setImportPhase(null);
    }
  };

  const handleCancelImportMode = () => {
    setPendingImportUri(null);
    setImportPhase(null);
  };

  const handleConfirmImport = async () => {
    if (!pendingImportUri) {
      return;
    }

    setImportPhase('processing');
    await waitForProcessingOverlay();

    try {
      const { processCollectibleImport } = await import('../utils/collectibleBackup');
      const result = await processCollectibleImport(pendingImportUri, selectedImportMode);
      await reloadProgressMap();
      setCollectibleMessage(
        t('settings.collectibleImportSuccess', {
          imported: result.imported,
          skipped: result.skipped,
          progress: result.progressMerged,
        }),
      );
    } catch (error) {
      setCollectibleError(resolveCollectibleError(error, 'import'));
    } finally {
      setPendingImportUri(null);
      setImportPhase(null);
    }
  };

  const importModeOptions: {
    id: CollectibleImportMode;
    titleKey: 'settings.collectibleImportModeReplace' | 'settings.collectibleImportModeMergeNewer';
    hintKey:
      | 'settings.collectibleImportModeReplaceHint'
      | 'settings.collectibleImportModeMergeNewerHint';
  }[] = [
    {
      id: 'replace',
      titleKey: 'settings.collectibleImportModeReplace',
      hintKey: 'settings.collectibleImportModeReplaceHint',
    },
    {
      id: 'merge-newer',
      titleKey: 'settings.collectibleImportModeMergeNewer',
      hintKey: 'settings.collectibleImportModeMergeNewerHint',
    },
  ];

  const appVersion = getAppVersionInfo();

  return (
    <View style={styles.container}>
      <Modal
        visible={exportingCollectibles || importPhase === 'preparing' || importPhase === 'processing'}
        transparent
        animationType="fade"
        onRequestClose={() => undefined}
      >
        <View style={styles.processingOverlay}>
          <View style={[styles.processingCard, { maxWidth: modalMaxWidth }]}>
            <ActivityIndicator size="large" color={colors.original} />
            <Text style={styles.processingTitle}>
              {importPhase === 'preparing'
                ? t('settings.collectibleSelectingArchive')
                : importPhase === 'processing'
                  ? t('settings.collectibleImporting')
                  : t('settings.collectibleExporting')}
            </Text>
            <Text style={styles.processingHint}>
              {importPhase === 'preparing'
                ? t('settings.collectibleSelectingArchiveHint')
                : importPhase === 'processing'
                  ? t('settings.collectibleProcessingImportHint')
                  : t('settings.collectibleProcessingExportHint')}
            </Text>
          </View>
        </View>
      </Modal>

      <Modal
        visible={importPhase === 'choosing-mode'}
        transparent
        animationType="fade"
        onRequestClose={handleCancelImportMode}
      >
        <View style={styles.processingOverlay}>
          <View style={[styles.importModeCard, { maxWidth: modalMaxWidth }]}>
            <Text style={styles.processingTitle}>{t('settings.collectibleImportModeTitle')}</Text>
            <Text style={styles.processingHint}>{t('settings.collectibleImportModeHint')}</Text>

            <View style={styles.importModeOptionGroup}>
              {importModeOptions.map((option) => {
                const selected = selectedImportMode === option.id;
                return (
                  <Pressable
                    key={option.id}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    onPress={() => setSelectedImportMode(option.id)}
                    style={[styles.importModeOption, selected && styles.importModeOptionSelected]}
                  >
                    <View style={styles.importModeOptionHeader}>
                      <View
                        style={[
                          styles.optionIndicator,
                          selected && styles.optionIndicatorSelected,
                        ]}
                      />
                      <Text style={styles.importModeOptionTitle}>{t(option.titleKey)}</Text>
                    </View>
                    <Text style={styles.importModeOptionHint}>{t(option.hintKey)}</Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.importModeActions}>
              <Pressable
                accessibilityRole="button"
                onPress={handleCancelImportMode}
                style={styles.importModeCancelButton}
              >
                <Text style={styles.importModeCancelLabel}>
                  {t('settings.collectibleImportModeCancel')}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => void handleConfirmImport()}
                style={[styles.primaryButton, styles.importModeConfirmButton]}
              >
                <Text style={styles.primaryButtonLabel}>
                  {t('settings.collectibleImportModeConfirm')}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <View style={styles.topBar}>
        <Pressable accessibilityRole="button" onPress={onBack} style={styles.backButton}>
          <Text style={styles.backLabel}>{t('common.back')}</Text>
        </Pressable>
        <Text style={styles.topBarTitle}>{t('settings.title')}</Text>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.content,
          isWideLayout && {
            maxWidth: readableContentMaxWidth,
            alignSelf: 'center',
            width: '100%',
          },
        ]}
      >
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>{t('settings.collectibleBackup')}</Text>
          <Text style={styles.rowHint}>{t('settings.collectibleBackupHint')}</Text>

          <View style={styles.backupButtonRow}>
            <Pressable
              accessibilityRole="button"
              disabled={exportingCollectibles || isImportBusy}
              onPress={() => void handleExportCollectibles()}
              style={[
                styles.primaryButton,
                styles.backupButton,
                (exportingCollectibles || isImportBusy) && styles.buttonDisabled,
              ]}
            >
              {exportingCollectibles ? (
                <ActivityIndicator size="small" color={colors.surface} />
              ) : (
                <Text style={styles.primaryButtonLabel}>{t('settings.collectibleExport')}</Text>
              )}
            </Pressable>

            <Pressable
              accessibilityRole="button"
              disabled={exportingCollectibles || isImportBusy}
              onPress={() => void handleImportCollectibles()}
              style={[
                styles.secondaryActionButton,
                (exportingCollectibles || isImportBusy) && styles.buttonDisabled,
              ]}
            >
              {isImportBusy ? (
                <ActivityIndicator size="small" color={colors.original} />
              ) : (
                <Text style={styles.secondaryActionButtonLabel}>{t('settings.collectibleImport')}</Text>
              )}
            </Pressable>
          </View>

          {collectibleMessage ? <Text style={styles.successText}>{collectibleMessage}</Text> : null}
          {collectibleError ? <Text style={styles.errorText}>{collectibleError}</Text> : null}
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>{t('settings.about')}</Text>
          <Text style={styles.body}>{t('settings.aboutBody')}</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>{t('settings.version')}</Text>
          <Text style={styles.versionValue}>
            {t('settings.versionValue', {
              version: appVersion.version,
              build: appVersion.build,
            })}
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
    gap: 8,
  },
  backButton: { paddingHorizontal: 8, paddingVertical: 6 },
  backLabel: { color: colors.original, fontSize: 16, fontWeight: '600' },
  topBarTitle: { flex: 1, fontSize: 16, fontWeight: '700', color: colors.text },
  content: { padding: 16, gap: 16, paddingBottom: 40 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    gap: 12,
  },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  body: { fontSize: 14, lineHeight: 22, color: colors.textMuted },
  versionValue: { fontSize: 15, fontWeight: '600', color: colors.text },
  rowHint: { fontSize: 13, color: colors.textMuted, lineHeight: 18 },
  backupButtonRow: { flexDirection: 'row', gap: 12 },
  backupButton: { flex: 1 },
  primaryButton: {
    minHeight: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.original,
    paddingHorizontal: 16,
  },
  primaryButtonLabel: { fontSize: 15, fontWeight: '700', color: colors.surface },
  secondaryActionButton: {
    flex: 1,
    minHeight: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.originalLight,
    paddingHorizontal: 16,
  },
  secondaryActionButtonLabel: { fontSize: 15, fontWeight: '700', color: colors.original },
  buttonDisabled: { opacity: 0.55 },
  successText: { fontSize: 13, color: colors.original, lineHeight: 18 },
  errorText: { fontSize: 13, color: colors.continued, lineHeight: 18 },
  processingOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  processingCard: {
    width: '100%',
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 24,
    gap: 12,
    alignItems: 'center',
  },
  processingTitle: { fontSize: 16, fontWeight: '700', color: colors.text, textAlign: 'center' },
  processingHint: { fontSize: 13, color: colors.textMuted, textAlign: 'center', lineHeight: 18 },
  importModeCard: {
    width: '100%',
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 20,
    gap: 14,
  },
  importModeOptionGroup: { gap: 10 },
  importModeOption: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: 12,
    gap: 6,
    backgroundColor: colors.background,
  },
  importModeOptionSelected: {
    borderColor: colors.original,
    backgroundColor: colors.originalLight,
  },
  importModeOptionHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  importModeOptionTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
  importModeOptionHint: { fontSize: 13, color: colors.textMuted, lineHeight: 18 },
  optionIndicator: {
    width: 18,
    height: 18,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  optionIndicatorSelected: {
    borderColor: colors.original,
    backgroundColor: colors.original,
  },
  importModeActions: { flexDirection: 'row', gap: 12, marginTop: 4 },
  importModeCancelButton: {
    flex: 1,
    minHeight: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  importModeCancelLabel: { fontSize: 15, fontWeight: '700', color: colors.text },
  importModeConfirmButton: { flex: 1 },
});
