// The scanner's mark: a barcode inside a frame (line icon, like the magnifier).
import Svg, { Path } from 'react-native-svg';

export function BarcodeIcon({ size = 24, color }: { size?: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M3 7.5V6a2 2 0 0 1 2-2h2.5M16.5 4H19a2 2 0 0 1 2 2v1.5M21 16.5V18a2 2 0 0 1-2 2h-2.5M7.5 20H5a2 2 0 0 1-2-2v-1.5" />
      <Path d="M7 8.5v7M10.3 8.5v7M13.7 8.5v7M17 8.5v7" />
    </Svg>
  );
}
