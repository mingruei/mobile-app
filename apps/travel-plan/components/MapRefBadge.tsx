import { StyleSheet, View } from 'react-native';

import { colors, fonts } from '../theme';
import { Text } from './typography';

/** Compact map↔timeline cross-ref chip (e.g. 1 / 出 / 宿). */
export function MapRefBadge({
  label,
  color = colors.ink,
}: {
  label: string;
  color?: string;
}) {
  return (
    <View style={[styles.badge, { backgroundColor: color }]}>
      <Text style={styles.badgeText}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    minWidth: 22,
    height: 22,
    paddingHorizontal: 5,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    color: colors.card,
    fontSize: fonts.caption,
    fontWeight: '800',
    lineHeight: 16,
  },
});
