import { forwardRef } from 'react';
import {
  Text as RNText,
  TextInput as RNTextInput,
  type TextInputProps,
  type TextProps,
} from 'react-native';

import { MAX_FONT_SIZE_MULTIPLIER } from '../theme';

/** App text locked to designed sizes (ignores iOS/Android display text size). */
export function Text({
  allowFontScaling = false,
  maxFontSizeMultiplier = MAX_FONT_SIZE_MULTIPLIER,
  ...props
}: TextProps) {
  return (
    <RNText
      allowFontScaling={allowFontScaling}
      maxFontSizeMultiplier={maxFontSizeMultiplier}
      {...props}
    />
  );
}

type AppTextInput = React.ElementRef<typeof RNTextInput>;

export const TextInput = forwardRef<AppTextInput, TextInputProps>(function TextInput(
  {
    allowFontScaling = false,
    maxFontSizeMultiplier = MAX_FONT_SIZE_MULTIPLIER,
    ...props
  },
  ref,
) {
  return (
    <RNTextInput
      ref={ref}
      allowFontScaling={allowFontScaling}
      maxFontSizeMultiplier={maxFontSizeMultiplier}
      {...props}
    />
  );
});
