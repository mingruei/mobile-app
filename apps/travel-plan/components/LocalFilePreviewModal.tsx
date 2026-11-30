import { Image, Modal, Pressable, StyleSheet, View } from 'react-native';

import { colors, fonts } from '../theme';
import { Text } from './typography';

type LocalFilePreviewModalProps = {
  uri: string | null;
  title?: string;
  onClose: () => void;
  onShare?: () => void;
};

/** Full-screen image preview: tap to close, long-press to share. */
export function LocalFilePreviewModal({
  uri,
  title = '檔案預覽',
  onClose,
  onShare,
}: LocalFilePreviewModalProps) {
  return (
    <Modal
      visible={uri != null}
      animationType="fade"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <Pressable
        style={styles.root}
        onPress={onClose}
        onLongPress={onShare}
        delayLongPress={350}
        accessibilityRole="imagebutton"
        accessibilityLabel={`${title}。輕按關閉，長按分享`}
        accessibilityHint="輕按關閉，長按分享"
      >
        <View style={styles.hintBar} pointerEvents="none">
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
          <Text style={styles.hint}>輕按關閉 · 長按分享</Text>
        </View>
        {uri ? (
          <Image source={{ uri }} style={styles.image} resizeMode="contain" />
        ) : null}
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0B1C28',
    justifyContent: 'center',
  },
  hintBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 2,
    paddingTop: 56,
    paddingHorizontal: 16,
    paddingBottom: 12,
    alignItems: 'center',
    gap: 4,
  },
  title: {
    color: colors.card,
    fontSize: fonts.body,
    fontWeight: '700',
  },
  hint: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: fonts.caption,
  },
  image: {
    width: '100%',
    height: '100%',
  },
});
