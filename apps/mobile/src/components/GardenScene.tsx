import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Path, RadialGradient, Stop } from 'react-native-svg';

// Illustration décorative du jardin (ciel, soleil, collines, plants), reprise de la maquette.
export function GardenScene({ height }: { height: number }) {
  return (
    <View style={[StyleSheet.absoluteFill, { height }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width="100%" height={height} viewBox="0 0 390 270" preserveAspectRatio="xMidYMax slice">
        <Defs>
          <LinearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#A9D6EA" />
            <Stop offset="1" stopColor="#F5F2E8" />
          </LinearGradient>
          <RadialGradient id="sun">
            <Stop offset="0" stopColor="#FFE3A0" />
            <Stop offset="1" stopColor="#FFE3A0" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Path d="M0 0H390V270H0Z" fill="url(#sky)" />
        <Circle cx="330" cy="90" r="44" fill="url(#sun)" />
        <Circle cx="330" cy="90" r="17" fill="#FFD27A" />
        <Path d="M190 118a14 14 0 0 1 26-6 11 11 0 0 1 18 9h-52a9 9 0 0 1 8-3z" fill="#FBFAF5" opacity={0.95} />
        <Path d="M60 80a11 11 0 0 1 21-5 9 9 0 0 1 15 8H53a7 7 0 0 1 7-3z" fill="#FBFAF5" opacity={0.85} />
        <Path d="M0 182 C80 146 150 160 220 172 S340 152 390 162 V270 H0Z" fill="#A9CDB0" />
        <Path d="M0 214 C90 186 170 200 250 210 S360 196 390 200 V270 H0Z" fill="#6FA383" />
        <G transform="translate(40 206)">
          <Path d="M0 0V-34" stroke="#2D5A40" strokeWidth={3} strokeLinecap="round" />
          <Path d="M0-18C-14-22-18-33-16-38-5-36 0-28 0-18Z" fill="#3F7A5A" />
          <Path d="M0-26C12-30 17-41 15-46 5-44 0-37 0-26Z" fill="#4E8C68" />
        </G>
        <G transform="translate(118 212)">
          <Path d="M0 0V-46" stroke="#2D5A40" strokeWidth={3} strokeLinecap="round" />
          <Path d="M0-22C-15-26-19-38-17-43-6-41 0-33 0-22Z" fill="#3F7A5A" />
          <Circle cx="9" cy="-36" r="6" fill="#C8643B" />
          <Circle cx="-7" cy="-45" r="5" fill="#B4532C" />
        </G>
        <G transform="translate(352 202)">
          <Path d="M0 0V-30" stroke="#2D5A40" strokeWidth={3} strokeLinecap="round" />
          <Path d="M0-15C-12-19-16-28-14-33-4-31 0-24 0-15Z" fill="#4E8C68" />
        </G>
      </Svg>
    </View>
  );
}

/** Dégradé doux en haut des écrans, couleur propre à chaque onglet (maquette). */
export function TopGlow({ color }: { color: string }) {
  return (
    <View style={[StyleSheet.absoluteFill, { height: 300 }]} pointerEvents="none" importantForAccessibility="no-hide-descendants">
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id="glow" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={color} />
            <Stop offset="1" stopColor="#F5F2E8" />
          </LinearGradient>
        </Defs>
        <Path d="M0 0H2000V300H0Z" fill="url(#glow)" />
      </Svg>
    </View>
  );
}
