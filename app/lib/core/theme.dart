import 'package:material_ui/material_ui.dart';

abstract final class C {
  static const ink = Color(0xFF0A0612);
  static const night = Color(0xFF150B26);
  static const card = Color(0xFF1E1233);
  static const line = Color(0xFF35235A);
  static const purple = Color(0xFF7B3FF2);
  static const violet = Color(0xFFB48CFF);
  static const gold = Color(0xFFF3C04B);
  static const cream = Color(0xFFFFE9B0);
  static const muted = Color(0xFFA99BC4);
  static const danger = Color(0xFFFF6B81);
  static const ok = Color(0xFF55D6A0);

  static const goldGradient = LinearGradient(colors: [Color(0xFFFFE9B0), Color(0xFFF3C04B), Color(0xFFC98A1B)]);
  static const royal = LinearGradient(colors: [Color(0xFF4A1D9E), Color(0xFF7B3FF2)], begin: Alignment.topLeft, end: Alignment.bottomRight);
  static const vip = LinearGradient(colors: [Color(0xFF3A2708), Color(0xFF120A05)], begin: Alignment.topLeft, end: Alignment.bottomRight);
  static const svip = LinearGradient(colors: [Color(0xFF4B0F2E), Color(0xFF14061F)], begin: Alignment.topLeft, end: Alignment.bottomRight);
  static const page = LinearGradient(colors: [Color(0xFF24104A), Color(0xFF120921), ink], stops: [0, .35, 1], begin: Alignment.topCenter, end: Alignment.bottomCenter);
}

ThemeData buildTheme(Locale locale) {
  final urdu = locale.languageCode == 'ur';
  final scheme = ColorScheme.fromSeed(seedColor: C.purple, brightness: Brightness.dark).copyWith(
    primary: C.gold, onPrimary: C.ink, secondary: C.purple, onSecondary: Colors.white, surface: C.night, onSurface: Colors.white, error: C.danger, outline: C.line,
  );
  final base = ThemeData(
    colorScheme: scheme,
    scaffoldBackgroundColor: C.ink,
    // Poppins draws Latin letters and digits; Urdu glyphs come from Naskh.
    fontFamily: 'Poppins',
    fontFamilyFallback: const ['Naskh'],
  );
  final shape = RoundedRectangleBorder(borderRadius: BorderRadius.circular(16));
  return base.copyWith(
    textTheme: base.textTheme.apply(bodyColor: Colors.white, displayColor: Colors.white, heightFactor: urdu ? 1.15 : 1),
    appBarTheme: AppBarTheme(
      backgroundColor: Colors.transparent, elevation: 0, scrolledUnderElevation: 0,
      titleTextStyle: base.textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w600, fontSize: 19, color: Colors.white),
    ),
    filledButtonTheme: FilledButtonThemeData(style: FilledButton.styleFrom(minimumSize: const Size(48, 50), shape: shape, textStyle: base.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w600))),
    outlinedButtonTheme: OutlinedButtonThemeData(style: OutlinedButton.styleFrom(minimumSize: const Size(48, 48), shape: shape, foregroundColor: C.cream, side: const BorderSide(color: C.line))),
    textButtonTheme: TextButtonThemeData(style: TextButton.styleFrom(foregroundColor: C.gold)),
    inputDecorationTheme: InputDecorationTheme(
      filled: true, fillColor: C.card, hintStyle: const TextStyle(color: C.muted), labelStyle: const TextStyle(color: C.muted),
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: BorderSide.none),
      focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: const BorderSide(color: C.gold)),
    ),
    bottomSheetTheme: const BottomSheetThemeData(backgroundColor: C.night, showDragHandle: true, shape: RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24)))),
    dialogTheme: DialogThemeData(backgroundColor: C.night, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(22))),
    snackBarTheme: SnackBarThemeData(behavior: SnackBarBehavior.floating, backgroundColor: C.card, contentTextStyle: base.textTheme.bodyMedium?.copyWith(color: Colors.white), shape: shape),
    chipTheme: base.chipTheme.copyWith(backgroundColor: C.card, selectedColor: C.gold, side: BorderSide.none, showCheckmark: false, shape: const StadiumBorder()),
    tabBarTheme: const TabBarThemeData(dividerColor: Colors.transparent, indicatorColor: C.gold, labelColor: C.gold, unselectedLabelColor: C.muted),
    listTileTheme: const ListTileThemeData(iconColor: C.violet, subtitleTextStyle: TextStyle(color: C.muted, fontSize: 12.5, fontFamily: 'Poppins', fontFamilyFallback: ['Naskh'])),
    dividerTheme: const DividerThemeData(color: C.line, space: 1),
  );
}
