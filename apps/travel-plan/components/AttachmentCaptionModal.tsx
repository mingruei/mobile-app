import { useEffect, useState } from 'react';
import { Modal, StyleSheet, View } from 'react-native';

import { colors, fonts } from '../theme';
import { AdaptiveModalFrame } from './AdaptiveModalFrame';
import { Text } from './typography';
import { FieldInput, FieldLabel, PrimaryButton, SecondaryButton } from './ui';

type AttachmentCaptionModalProps = {
  visible: boolean;
  initialCaption?: string;
  fileHint?: string | null;
  onCancel: () => void;
  onConfirm: (caption: string) => void;
};

/** Ask for a user-facing description when attaching a file. */
export function AttachmentCaptionModal({
  visible,
  initialCaption = '',
  fileHint,
  onCancel,
  onConfirm,
}: AttachmentCaptionModalProps) {
  const [caption, setCaption] = useState(initialCaption);

  useEffect(() => {
    if (visible) setCaption(initialCaption);
  }, [visible, initialCaption]);

  const submit = () => {
    const trimmed = caption.trim();
    onConfirm(trimmed.length > 0 ? trimmed : '附件');
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onCancel}
    >
      <AdaptiveModalFrame>
        <Text style={styles.title}>附件說明</Text>
        <Text style={styles.hint}>畫面上會顯示這段說明，不會用檔名。</Text>
        {fileHint ? <Text style={styles.fileHint}>{fileHint}</Text> : null}
        <FieldLabel>說明</FieldLabel>
        <FieldInput
          value={caption}
          onChangeText={setCaption}
          placeholder="例如：去程電子機票、飯店確認信…"
          autoFocus
          returnKeyType="done"
          onSubmitEditing={submit}
        />
        <View style={styles.actions}>
          <SecondaryButton label="取消" onPress={onCancel} />
          <PrimaryButton label="完成" onPress={submit} />
        </View>
      </AdaptiveModalFrame>
    </Modal>
  );
}

const styles = StyleSheet.create({
  title: {
    fontSize: fonts.title,
    fontWeight: '700',
    color: colors.ink,
  },
  hint: {
    fontSize: fonts.caption,
    color: colors.muted,
    lineHeight: 18,
  },
  fileHint: {
    fontSize: fonts.caption,
    color: colors.textMuted,
  },
  actions: {
    marginTop: 16,
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
  },
});
