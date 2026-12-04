import { SymbolView } from 'expo-symbols';
import type { ComponentProps } from 'react';
import { type StyleProp, View, type ViewStyle } from 'react-native';

import { colors } from '../theme';

type SymbolName = ComponentProps<typeof SymbolView>['name'];

/**
 * Semantic icon set. iOS renders SF Symbols natively; Android renders Material
 * Symbols from a font bundled inside expo-symbols (no network). Both names are
 * type-checked against the symbol catalogues at compile time.
 */
const ICONS = {
  home: { ios: 'house.fill', android: 'home' },
  quotes: { ios: 'doc.text.fill', android: 'request_quote' },
  shipments: { ios: 'shippingbox.fill', android: 'local_shipping' },
  profile: { ios: 'person.crop.circle.fill', android: 'account_circle' },
  add: { ios: 'plus', android: 'add' },
  search: { ios: 'magnifyingglass', android: 'search' },
  air: { ios: 'airplane', android: 'flight' },
  sea: { ios: 'ferry.fill', android: 'directions_boat' },
  land: { ios: 'truck.box.fill', android: 'local_shipping' },
  local: { ios: 'mappin.and.ellipse', android: 'pin_drop' },
  customs: { ios: 'building.columns.fill', android: 'account_balance' },
  sync: { ios: 'arrow.triangle.2.circlepath', android: 'sync' },
  offline: { ios: 'wifi.slash', android: 'wifi_off' },
  serverOff: { ios: 'icloud.slash', android: 'cloud_off' },
  warning: { ios: 'exclamationmark.triangle.fill', android: 'warning' },
  check: { ios: 'checkmark.circle.fill', android: 'check_circle' },
  camera: { ios: 'camera.fill', android: 'photo_camera' },
  share: { ios: 'square.and.arrow.up', android: 'share' },
  pdf: { ios: 'doc.richtext', android: 'picture_as_pdf' },
  chart: { ios: 'chart.bar.fill', android: 'bar_chart' },
  shield: { ios: 'lock.shield.fill', android: 'encrypted' },
  chevronRight: { ios: 'chevron.right', android: 'chevron_right' },
  back: { ios: 'chevron.left', android: 'arrow_back' },
  close: { ios: 'xmark', android: 'close' },
  clock: { ios: 'clock', android: 'schedule' },
  edit: { ios: 'pencil', android: 'edit' },
  trash: { ios: 'trash', android: 'delete' },
  company: { ios: 'building.2.fill', android: 'business' },
  person: { ios: 'person.fill', android: 'person' },
  calendar: { ios: 'calendar', android: 'calendar_today' },
  cargo: { ios: 'cube.box.fill', android: 'inventory_2' },
  bolt: { ios: 'bolt.fill', android: 'bolt' },
  server: { ios: 'server.rack', android: 'dns' },
  eye: { ios: 'eye', android: 'visibility' },
  key: { ios: 'key.fill', android: 'key' },
} as const satisfies Record<string, Extract<SymbolName, object>>;

export type IconName = keyof typeof ICONS;

interface IconProps {
  readonly name: IconName;
  readonly size?: number;
  readonly color?: string;
  readonly style?: StyleProp<ViewStyle>;
}

/** Decorative by default: icons never carry meaning that is not also in text. */
export function Icon({ name, size = 20, color = colors.text, style }: IconProps) {
  return (
    <View style={[{ width: size, height: size }, style]} accessible={false} importantForAccessibility="no-hide-descendants">
      <SymbolView
        name={ICONS[name]}
        size={size}
        tintColor={color}
        weight="semibold"
        fallback={<View style={{ width: size, height: size }} />}
      />
    </View>
  );
}
