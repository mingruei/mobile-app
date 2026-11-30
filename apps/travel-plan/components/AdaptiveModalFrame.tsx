import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAdaptiveLayout } from '../hooks/useAdaptiveLayout';
import { colors } from '../theme';

/** Centers modal content with a readable max width on iPad / Duo. */
export function AdaptiveModalFrame({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { isLargeScreen, modalMaxWidth, contentPadding } = useAdaptiveLayout();

  return (
    <View
      style={[
        styles.backdrop,
        {
          paddingTop: Math.max(insets.top, 16),
          paddingBottom: Math.max(insets.bottom, 16),
          paddingHorizontal: isLargeScreen ? 24 : 0,
        },
      ]}
    >
      <View
        style={[
          styles.sheet,
          isLargeScreen
            ? {
                maxWidth: modalMaxWidth,
                width: '100%',
                borderRadius: 16,
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: colors.line,
                overflow: 'hidden',
              }
            : styles.sheetPhone,
          { paddingHorizontal: isLargeScreen ? contentPadding : 20 },
        ]}
      >
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.bg,
    alignItems: 'center',
  },
  sheet: {
    flex: 1,
    width: '100%',
    backgroundColor: colors.bg,
    paddingTop: 24,
    paddingBottom: 28,
    gap: 12,
  },
  sheetPhone: {
    maxWidth: '100%',
  },
});
