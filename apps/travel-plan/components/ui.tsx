import type { ComponentRef, ReactNode, Ref } from 'react';
import {
  InputAccessoryView,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type TextInputProps,
} from 'react-native';

type ScreenScrollViewRef = ComponentRef<typeof ScrollView>;

import { useAdaptiveLayout } from '../hooks/useAdaptiveLayout';
import { colors, fonts } from '../theme';
import { Text, TextInput } from './typography';

/** Shared by NumberPadField — mount NumberPadDoneAccessory once on the screen. */
export const NUMBER_PAD_ACCESSORY_ID = 'travel-plan-number-pad-done';

/** iOS number-pad toolbar with a dismiss/confirm button. */
export function NumberPadDoneAccessory() {
  if (Platform.OS !== 'ios') {
    return null;
  }
  return (
    <InputAccessoryView nativeID={NUMBER_PAD_ACCESSORY_ID}>
      <View style={styles.numberPadAccessory}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="確認並關閉鍵盤"
          onPress={() => Keyboard.dismiss()}
          style={styles.numberPadAccessoryButton}
        >
          <Text style={styles.numberPadAccessoryLabel}>確認</Text>
        </Pressable>
      </View>
    </InputAccessoryView>
  );
}

/** Number entry with a confirm control (iOS accessory; Android done key). */
export function NumberPadField(props: TextInputProps) {
  return (
    <FieldInput
      {...props}
      keyboardType={Platform.OS === 'ios' ? 'number-pad' : 'numeric'}
      inputAccessoryViewID={Platform.OS === 'ios' ? NUMBER_PAD_ACCESSORY_ID : undefined}
      returnKeyType="done"
      blurOnSubmit
      onSubmitEditing={(event) => {
        Keyboard.dismiss();
        props.onSubmitEditing?.(event);
      }}
    />
  );
}

export function Screen({
  title,
  onBack,
  right,
  children,
  fillPane = false,
  scrollEnabled = true,
  scrollRef,
  onScroll,
  onContentSizeChange,
  onScrollLayout,
}: {
  title: string;
  onBack?: () => void;
  right?: ReactNode;
  children: ReactNode;
  /** Master list pane: skip readable max-width centering. */
  fillPane?: boolean;
  /** Disable while dragging sortable rows. */
  scrollEnabled?: boolean;
  scrollRef?: Ref<ScreenScrollViewRef>;
  onScroll?: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  onContentSizeChange?: (width: number, height: number) => void;
  onScrollLayout?: (event: LayoutChangeEvent) => void;
}) {
  const { isWideLayout, readableContentMaxWidth, contentPadding } = useAdaptiveLayout();

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}
    >
      <View style={styles.header}>
        {onBack ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              Keyboard.dismiss();
              onBack();
            }}
            style={styles.headerButton}
          >
            <Text style={styles.headerButtonLabel}>返回</Text>
          </Pressable>
        ) : (
          <View style={styles.headerSpacer} />
        )}
        <Text style={styles.headerTitle} numberOfLines={1}>
          {title}
        </Text>
        <View style={styles.headerRight}>{right ?? <View style={styles.headerSpacer} />}</View>
      </View>
      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        scrollEnabled={scrollEnabled}
        onScroll={onScroll}
        onContentSizeChange={onContentSizeChange}
        onLayout={onScrollLayout}
        scrollEventThrottle={16}
        contentContainerStyle={[
          styles.content,
          { padding: contentPadding, paddingBottom: Math.max(40, contentPadding * 2) },
          !fillPane && isWideLayout
            ? {
                maxWidth: readableContentMaxWidth,
                width: '100%',
                alignSelf: 'center',
              }
            : null,
        ]}
        keyboardShouldPersistTaps="always"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
      >
        {children}
      </ScrollView>
      {/* Must sit outside ScrollView or InputAccessoryView fails for nested fields. */}
      <NumberPadDoneAccessory />
    </KeyboardAvoidingView>
  );
}

export function Card({
  children,
  onLayout,
}: {
  children: ReactNode;
  onLayout?: (event: LayoutChangeEvent) => void;
}) {
  return (
    <View style={styles.card} onLayout={onLayout}>
      {children}
    </View>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <Text style={styles.sectionTitle}>{children}</Text>;
}

export function FieldLabel({ children }: { children: ReactNode }) {
  return <Text style={styles.fieldLabel}>{children}</Text>;
}

export function FieldInput(props: TextInputProps) {
  return (
    <TextInput
      placeholderTextColor={colors.textMuted}
      {...props}
      style={[styles.input, props.style]}
    />
  );
}

export function PrimaryButton({
  label,
  onPress,
  danger,
  disabled,
}: {
  label: string;
  onPress: () => void;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.primaryButton,
        danger ? styles.dangerButton : null,
        disabled ? styles.disabledButton : null,
      ]}
    >
      <Text style={styles.primaryButtonLabel}>{label}</Text>
    </Pressable>
  );
}

export function SecondaryButton({
  label,
  onPress,
  disabled,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[styles.secondaryButton, disabled ? styles.disabledButton : null]}
    >
      <Text style={styles.secondaryButtonLabel}>{label}</Text>
    </Pressable>
  );
}

export function LabeledSwitch({
  label,
  value,
  onValueChange,
}: {
  label: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
}) {
  return (
    <View style={styles.switchRow}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <Switch value={value} onValueChange={onValueChange} />
    </View>
  );
}

export function Hint({ children }: { children: ReactNode }) {
  return <Text style={styles.hint}>{children}</Text>;
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  header: {
    zIndex: 20,
    elevation: 4,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
    backgroundColor: colors.card,
    gap: 8,
  },
  scroll: {
    flex: 1,
    zIndex: 1,
  },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: fonts.section,
    fontWeight: '700',
    color: colors.ink,
  },
  headerButton: {
    minWidth: 56,
    paddingVertical: 8,
    paddingHorizontal: 8,
  },
  headerButtonLabel: {
    color: colors.blue,
    fontSize: fonts.body,
    fontWeight: '600',
  },
  headerRight: {
    minWidth: 56,
    alignItems: 'flex-end',
  },
  headerSpacer: {
    minWidth: 56,
  },
  content: {
    gap: 14,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 10,
  },
  sectionTitle: {
    fontSize: fonts.section,
    fontWeight: '700',
    color: colors.ink,
  },
  fieldLabel: {
    fontSize: fonts.caption,
    fontWeight: '700',
    color: colors.muted,
  },
  input: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: colors.surface,
    color: colors.text,
    fontSize: fonts.body,
  },
  primaryButton: {
    backgroundColor: colors.blue,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  dangerButton: {
    backgroundColor: colors.red,
  },
  disabledButton: {
    opacity: 0.5,
  },
  primaryButtonLabel: {
    color: '#fff',
    fontSize: fonts.button,
    fontWeight: '700',
  },
  secondaryButton: {
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  secondaryButtonLabel: {
    color: colors.blue,
    fontSize: fonts.button,
    fontWeight: '700',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  hint: {
    fontSize: fonts.caption,
    color: colors.textMuted,
    lineHeight: 18,
  },
  numberPadAccessory: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
    backgroundColor: colors.card,
  },
  numberPadAccessoryButton: {
    minHeight: 36,
    paddingHorizontal: 12,
    justifyContent: 'center',
  },
  numberPadAccessoryLabel: {
    color: colors.blue,
    fontSize: fonts.body,
    fontWeight: '700',
  },
});
