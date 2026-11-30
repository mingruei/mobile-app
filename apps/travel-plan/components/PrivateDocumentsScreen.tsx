import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';

import type { PrivateDocument, PrivateDocumentsState } from '../types/privateDocuments';
import { colors, fonts } from '../theme';
import { openLocalFile, shareLocalFile } from '../utils/openLocalFile';
import { pickPrivateDocumentFile } from '../utils/pickMediaFile';
import {
  addCustomPrivateDocument,
  attachFileToPrivateDocument,
  clearPrivateDocumentFile,
  deletePrivateStoredFile,
  loadPrivateDocumentsState,
  privateDocumentFileSummary,
  removePrivateDocument,
  resolvePrivateDocumentUri,
  stagePickedPrivateFile,
  updatePrivateDocumentLabel,
} from '../utils/privateDocumentsStorage';
import { AttachmentCaptionModal } from './AttachmentCaptionModal';
import { LocalFilePreviewModal } from './LocalFilePreviewModal';
import { Text } from './typography';
import { Card, FieldInput, FieldLabel, Hint, Screen, SecondaryButton } from './ui';

type PrivateDocumentsScreenProps = {
  onBack: () => void;
};

type PreviewMap = Record<string, string | null>;

export function PrivateDocumentsScreen({ onBack }: PrivateDocumentsScreenProps) {
  const [state, setState] = useState<PrivateDocumentsState | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [previews, setPreviews] = useState<PreviewMap>({});
  const [viewerUri, setViewerUri] = useState<string | null>(null);
  const [viewerTitle, setViewerTitle] = useState('檔案預覽');
  const [captionPrompt, setCaptionPrompt] = useState<{
    documentId: string;
    asset: { uri: string; mimeType?: string | null; name?: string | null };
    initialCaption: string;
    stagedFileName: string;
  } | null>(null);
  const stateRef = useRef<PrivateDocumentsState | null>(null);
  stateRef.current = state;

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const loaded = await loadPrivateDocumentsState();
      if (cancelled) return;
      setState(loaded);
      const nextPreviews: PreviewMap = {};
      await Promise.all(
        loaded.documents.map(async (doc) => {
          nextPreviews[doc.id] = await resolvePrivateDocumentUri(doc.storedFileName);
        }),
      );
      if (!cancelled) {
        setPreviews(nextPreviews);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const refreshPreview = async (doc: PrivateDocument) => {
    const uri = await resolvePrivateDocumentUri(doc.storedFileName);
    setPreviews((current) => ({ ...current, [doc.id]: uri }));
  };

  const handlePickFile = (documentId: string) => {
    void (async () => {
      const current = stateRef.current;
      if (!current || busyId) return;
      setBusyId(documentId);
      try {
        const picked = await pickPrivateDocumentFile();
        if (!picked) {
          return;
        }
        const staged = await stagePickedPrivateFile(picked);
        const doc = current.documents.find((item) => item.id === documentId);
        setCaptionPrompt({
          documentId,
          asset: staged,
          initialCaption: doc?.label?.trim() || '',
          stagedFileName: staged.stagedFileName,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : '無法附加檔案';
        Alert.alert('無法上傳', message);
      } finally {
        setBusyId(null);
      }
    })();
  };

  const discardStaging = (stagedFileName: string | null | undefined) => {
    if (!stagedFileName) return;
    void deletePrivateStoredFile(stagedFileName);
  };

  const handleConfirmCaption = (caption: string) => {
    const pending = captionPrompt;
    setCaptionPrompt(null);
    if (!pending) return;
    void (async () => {
      const current = stateRef.current;
      if (!current) return;
      setBusyId(pending.documentId);
      try {
        const attached = await attachFileToPrivateDocument(
          current,
          pending.documentId,
          pending.asset,
        );
        const labeled = await updatePrivateDocumentLabel(
          attached.state,
          pending.documentId,
          caption,
        );
        setState(labeled);
        const doc = labeled.documents.find((item) => item.id === pending.documentId);
        if (doc) await refreshPreview(doc);
      } catch (error) {
        const message = error instanceof Error ? error.message : '無法附加檔案';
        Alert.alert('無法上傳', message);
      } finally {
        discardStaging(pending.stagedFileName);
        setBusyId(null);
      }
    })();
  };

  const handleOpenFile = (documentId: string) => {
    void (async () => {
      const current = stateRef.current;
      const doc = current?.documents.find((item) => item.id === documentId);
      const uri = previews[documentId];
      if (!uri || !doc) {
        Alert.alert('尚未上傳檔案', '請先從照片、檔案或掃描匯入');
        return;
      }
      try {
        await openLocalFile(uri, {
          mimeType: doc.mimeType,
          fileName: doc.storedFileName ?? doc.originalName ?? doc.label,
          onBrowseImage: (imageUri) => {
            setViewerTitle(doc.label || '檔案預覽');
            setViewerUri(imageUri);
          },
        });
      } catch {
        Alert.alert('無法開啟檔案', '請確認裝置可預覽此類型檔案');
      }
    })();
  };

  const handleShareFile = (documentId: string) => {
    void (async () => {
      const current = stateRef.current;
      const doc = current?.documents.find((item) => item.id === documentId);
      const uri = previews[documentId];
      if (!uri || !doc) {
        Alert.alert('尚未上傳檔案', '請先從照片、檔案或掃描匯入');
        return;
      }
      try {
        await shareLocalFile(uri, `分享${doc.label || '證件'}`);
      } catch {
        Alert.alert('無法分享', '請稍後再試');
      }
    })();
  };

  const handleLabelChange = (documentId: string, label: string) => {
    const current = stateRef.current;
    if (!current) return;
    setState({
      documents: current.documents.map((doc) =>
        doc.id === documentId ? { ...doc, label } : doc,
      ),
    });
  };

  const handleLabelBlur = (documentId: string) => {
    void (async () => {
      const current = stateRef.current;
      if (!current) return;
      const doc = current.documents.find((item) => item.id === documentId);
      if (!doc) return;
      try {
        const next = await updatePrivateDocumentLabel(current, documentId, doc.label);
        setState(next);
      } catch {
        Alert.alert('無法儲存名稱', '請稍後再試');
      }
    })();
  };

  const handleAdd = () => {
    void (async () => {
      const current = stateRef.current;
      if (!current) return;
      try {
        const next = await addCustomPrivateDocument(current, '');
        setState(next);
      } catch {
        Alert.alert('無法新增', '請稍後再試');
      }
    })();
  };

  const handleClearFile = (documentId: string) => {
    Alert.alert('清除檔案', '只移除已上傳的電子檔，證件項目會保留。', [
      { text: '取消', style: 'cancel' },
      {
        text: '清除',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            const current = stateRef.current;
            if (!current) return;
            try {
              const next = await clearPrivateDocumentFile(current, documentId);
              setState(next);
              setPreviews((map) => ({ ...map, [documentId]: null }));
            } catch {
              Alert.alert('無法清除', '請稍後再試');
            }
          })();
        },
      },
    ]);
  };

  const handleRemove = (documentId: string) => {
    Alert.alert('刪除證件項目', '會一併刪除已上傳的電子檔。', [
      { text: '取消', style: 'cancel' },
      {
        text: '刪除',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            const current = stateRef.current;
            if (!current) return;
            try {
              const next = await removePrivateDocument(current, documentId);
              setState(next);
              setPreviews((map) => {
                const copy = { ...map };
                delete copy[documentId];
                return copy;
              });
            } catch (error) {
              const message = error instanceof Error ? error.message : '無法刪除';
              Alert.alert('無法刪除', message);
            }
          })();
        },
      },
    ]);
  };

  return (
    <Screen title="個人證件電子檔" onBack={onBack}>
      <Hint>
        此區為個人隱私資料，僅存在本機，之後行程分享／備份會排除。可從照片匯入、上傳檔案或掃描。
      </Hint>

      <LocalFilePreviewModal
        uri={viewerUri}
        title={viewerTitle}
        onClose={() => setViewerUri(null)}
        onShare={() => {
          if (!viewerUri) return;
          void shareLocalFile(viewerUri, `分享${viewerTitle}`).catch(() => {
            Alert.alert('無法分享', '請稍後再試');
          });
        }}
      />
      <AttachmentCaptionModal
        visible={captionPrompt != null}
        initialCaption={captionPrompt?.initialCaption ?? ''}
        fileHint={captionPrompt?.asset.name ?? null}
        onCancel={() => {
          const staged = captionPrompt?.stagedFileName;
          setCaptionPrompt(null);
          discardStaging(staged);
        }}
        onConfirm={handleConfirmCaption}
      />

      {!state ? (
        <Card>
          <View style={styles.loadingRow}>
            <ActivityIndicator color={colors.blue} />
            <Text style={styles.muted}>讀取中…</Text>
          </View>
        </Card>
      ) : (
        <>
          {state.documents.map((doc) => {
            const previewUri = previews[doc.id];
            const isImage = Boolean(doc.mimeType?.startsWith('image/') && previewUri);
            const busy = busyId === doc.id;
            return (
              <Card key={doc.id}>
                <FieldLabel>{doc.kind === 'passport' ? '護照（預設）' : '說明'}</FieldLabel>
                {doc.kind === 'passport' ? (
                  <Text style={styles.passportLabel}>{doc.label || '護照'}</Text>
                ) : (
                  <FieldInput
                    value={doc.label}
                    onChangeText={(label) => handleLabelChange(doc.id, label)}
                    onEndEditing={() => handleLabelBlur(doc.id)}
                    onBlur={() => handleLabelBlur(doc.id)}
                    placeholder="例如：健保卡、駕照、簽證頁"
                  />
                )}
                <Text style={styles.fileSummary}>{privateDocumentFileSummary(doc)}</Text>

                {isImage && previewUri ? (
                  <Image source={{ uri: previewUri }} style={styles.preview} resizeMode="contain" />
                ) : null}

                <View style={styles.buttonColumn}>
                  <SecondaryButton
                    label={
                      busy
                        ? '處理中…'
                        : doc.storedFileName
                          ? '更換（照片／檔案／掃描）'
                          : '匯入（照片／檔案／掃描）'
                    }
                    onPress={() => handlePickFile(doc.id)}
                  />
                  {doc.storedFileName ? (
                    <>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="開啟檔案，長按分享"
                        onPress={() => handleOpenFile(doc.id)}
                        onLongPress={() => handleShareFile(doc.id)}
                        delayLongPress={350}
                        style={styles.openButton}
                      >
                        <Text style={styles.openButtonLabel}>開啟</Text>
                        <Text style={styles.openButtonHint}>輕按瀏覽 · 長按分享</Text>
                      </Pressable>
                      <SecondaryButton label="清除檔案" onPress={() => handleClearFile(doc.id)} />
                    </>
                  ) : null}
                  {doc.kind === 'custom' ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => handleRemove(doc.id)}
                      style={styles.deleteButton}
                    >
                      <Text style={styles.deleteLabel}>刪除此證件項目</Text>
                    </Pressable>
                  ) : null}
                </View>
              </Card>
            );
          })}
          <SecondaryButton label="新增其它證件" onPress={handleAdd} />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
  },
  muted: {
    fontSize: fonts.caption,
    color: colors.textMuted,
  },
  passportLabel: {
    fontSize: fonts.body,
    color: colors.ink,
    fontWeight: '600',
  },
  fileSummary: {
    fontSize: fonts.caption,
    color: colors.textMuted,
  },
  preview: {
    width: '100%',
    height: 180,
    borderRadius: 10,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  buttonColumn: {
    gap: 8,
  },
  openButton: {
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    gap: 2,
  },
  openButtonLabel: {
    color: colors.blue,
    fontSize: fonts.body,
    fontWeight: '700',
  },
  openButtonHint: {
    color: colors.textMuted,
    fontSize: fonts.caption,
  },
  deleteButton: {
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteLabel: {
    color: colors.red,
    fontSize: fonts.caption,
    fontWeight: '600',
  },
});
