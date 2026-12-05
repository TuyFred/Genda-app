import { Text, TextInput, Platform } from 'react-native';

/** Cap system font scaling so huge Android accessibility sizes do not break layouts. */
const MAX_FONT_SCALE = Platform.OS === 'android' ? 1.35 : 1.5;

function allowSystemTextScale(Component) {
  try {
    const prev = Component.defaultProps || {};
    Component.defaultProps = {
      ...prev,
      allowFontScaling: true,
      maxFontSizeMultiplier: prev.maxFontSizeMultiplier ?? MAX_FONT_SCALE,
    };
  } catch {
    /* React 19 / RN hosts may reject defaultProps mutation */
  }
}

export function applyTextScaling() {
  allowSystemTextScale(Text);
  allowSystemTextScale(TextInput);
}
