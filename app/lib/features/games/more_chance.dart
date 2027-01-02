import 'dart:math';

import 'package:material_ui/material_ui.dart';

import '../../core/theme.dart';
import '../../core/widgets.dart';
import 'boards.dart' show DieFace;
import 'chance.dart' show SpotPlace;
import 'patti.dart';
import 'play_api.dart';

const raceColors = [Color(0xFFE0455C), Color(0xFF3B73E0), Color(0xFF2FA56D), Color(0xFFF3C04B), Color(0xFF9B5CF6), Color(0xFFF07F2E), Color(0xFF35B9C9), Color(0xFFE86FB4)];

/// The number in "c3" or "h7", counted from 0.
int laneOf(String id) => int.parse(id.substring(1)) - 1;

typedef PlaceTap = void Function(String);

/// A table of felt or wood with a frame.
class _Tray extends StatelessWidget {
  const _Tray({required this.colors, required this.child, this.height});
  final List<Color> colors;
  final Widget child;
  final double? height;
  @override
  Widget build(BuildContext context) => Container(
    height: height, padding: const EdgeInsets.all(10),
    decoration: BoxDecoration(borderRadius: BorderRadius.circular(26), border: Border.all(color: const Color(0xFF8A5A2B), width: 6), gradient: RadialGradient(colors: colors, radius: 1.2)),
    child: Directionality(textDirection: TextDirection.ltr, child: child),
  );
}

/// The places to choose from, in rows of [row].
class _Places extends StatelessWidget {
  const _Places(this.r, {required this.settled, required this.onTap, this.row = 3, this.color});
  final Round r;
  final bool settled;
  final PlaceTap onTap;
  final int row;
  final Color? Function(String)? color;
  @override
  Widget build(BuildContext context) => Directionality(textDirection: TextDirection.ltr, child: Column(children: [
    for (var i = 0; i < r.spots.length; i += row)
      Row(children: [for (final s in r.spots.skip(i).take(row)) SpotPlace(r, s, color: color?.call(s.id), won: settled && r.winners.contains(s.id), onTap: () => onTap(s.id))]),
  ]));
}

/// Sher ya Baaz: one card for each side, the higher one wins.
class SherBaaz extends StatelessWidget {
  const SherBaaz(this.r, {super.key, required this.turn, required this.settled, required this.onTap});
  final Round r;
  final double turn;
  final bool settled;
  final PlaceTap onTap;
  @override
  Widget build(BuildContext context) {
    final cards = r.show.l('cards');
    Widget side(int i, String who) => Expanded(child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
      CustomPaint(size: const Size.square(84), painter: who == 'sher' ? _Sher() : _Baaz()), const SizedBox(height: 8),
      PattiCard(cards.length > i && (settled || turn > .4 + i * .4) ? cards[i] : '', width: 48),
    ]));
    return Column(children: [
      _Tray(height: 200, colors: const [Color(0xFF7A3A12), Color(0xFF1E0D1A)], child: Row(children: [side(0, 'sher'), const Text('VS', style: TextStyle(fontSize: 24, fontWeight: FontWeight.w700, color: C.gold)), side(1, 'baaz')])),
      const SizedBox(height: 8), _Places(r, settled: settled, onTap: onTap),
    ]);
  }
}

/// Andar Bahar: cards go to the two sides in turn until one has the rank of the first card.
class AndarBahar extends StatelessWidget {
  const AndarBahar(this.r, {super.key, required this.turn, required this.settled, required this.onTap});
  final Round r;
  final double turn;
  final bool settled;
  final PlaceTap onTap;
  @override
  Widget build(BuildContext context) {
    final t = context.t, joker = r.show.s('joker'), all = r.show.l('cards'), shown = settled ? all.length : (turn * all.length).floor();
    // The first card goes to Andar.
    Widget side(int odd, String name) {
      final cards = [for (var i = odd; i < shown; i += 2) all[i]], first = max(0, cards.length - 7);
      return SizedBox(height: 58, child: Row(children: [
        SizedBox(width: 58, child: FittedBox(fit: BoxFit.scaleDown, child: Text(name, style: const TextStyle(fontWeight: FontWeight.w700, color: C.gold)))), const SizedBox(width: 6),
        Expanded(child: FittedBox(fit: BoxFit.scaleDown, alignment: Alignment.centerLeft, child: Row(children: [
          if (first > 0) Padding(padding: const EdgeInsets.only(right: 4), child: Text('+$first', style: const TextStyle(fontSize: 12, color: C.cream))),
          for (final c in cards.skip(first)) Padding(padding: const EdgeInsets.only(right: 3), child: PattiCard(c, width: 34, dim: settled && c[0] != joker[0])),
        ]))),
      ]));
    }

    return Column(children: [
      _Tray(height: 230, colors: const [Color(0xFF1F6A7A), Color(0xFF0A2230)], child: Column(mainAxisAlignment: MainAxisAlignment.spaceEvenly, children: [side(0, t.andar), PattiCard(joker, width: 46), side(1, t.bahar)])),
      const SizedBox(height: 8), _Places(r, settled: settled, onTap: onTap, row: 2),
    ]);
  }
}

/// Saat Upar Neeche: the sum of two dice.
class SaatDice extends StatelessWidget {
  const SaatDice(this.r, {super.key, required this.turn, required this.settled, required this.onTap});
  final Round r;
  final double turn;
  final bool settled;
  final PlaceTap onTap;
  @override
  Widget build(BuildContext context) {
    final dice = [for (final x in r.show.data['dice'] as List? ?? const []) x as int];
    return Column(children: [
      _Tray(height: 170, colors: const [Color(0xFF274B8F), Color(0xFF0B1433)], child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
        Row(mainAxisAlignment: MainAxisAlignment.center, children: [
          for (var i = 0; i < 2; i++) Padding(padding: const EdgeInsets.symmetric(horizontal: 14), child: Transform.rotate(
            angle: dice.isEmpty || settled ? 0 : max(0, .7 + i * .25 - turn) * (i == 0 ? 14 : -14),
            child: DieFace(dice.isEmpty ? const [3, 4][i] : settled || turn >= .7 + i * .25 ? dice[i] : ((turn * 30).floor() + i * 3) % 6 + 1, size: 72),
          )),
        ]),
        const SizedBox(height: 8), SizedBox(height: 30, child: Text(settled ? '${dice.fold(0, (a, b) => a + b)}' : r.open ? '' : '…', style: const TextStyle(fontSize: 22, height: 1.2, fontWeight: FontWeight.w700, color: C.gold))),
      ])),
      const SizedBox(height: 8), _Places(r, settled: settled, onTap: onTap),
    ]);
  }
}

/// Six cars or eight horses. The faster one is likelier to win and pays less.
class RaceTrack extends StatelessWidget {
  const RaceTrack(this.r, {super.key, required this.cars, required this.turn, required this.settled, required this.onTap});
  final Round r;
  final bool cars, settled;
  final double turn;
  final PlaceTap onTap;

  /// How far lane [lane] is, from 0 to 1. The order at the end is the order the server drew.
  static double at(int lane, int place, double turn) => (turn * turn * (3 - 2 * turn) * (1 - place * .075) + .05 * sin(turn * 11 + lane * 1.9) * sin(pi * turn)).clamp(0, 1);
  @override
  Widget build(BuildContext context) {
    final n = r.spots.length, order = [for (final x in r.show.data['order'] as List? ?? const []) x as int], now = r.open || order.isEmpty ? 0.0 : settled ? 1.0 : turn, tall = cars ? 38.0 : 34.0, wide = cars ? 62.0 : 54.0;
    return Column(children: [
      _Tray(colors: cars ? const [Color(0xFF4A4E5C), Color(0xFF1C1E27)] : const [Color(0xFF4E8A3C), Color(0xFF1D3F1A)], child: LayoutBuilder(builder: (_, box) => SizedBox(height: tall * n, child: Stack(clipBehavior: Clip.none, children: [
        Positioned.fill(child: CustomPaint(painter: _Lanes(n, cars))),
        for (var i = 0; i < n; i++)
          Positioned(left: (box.maxWidth - wide - 12) * (order.isEmpty ? 0 : at(i, order.indexOf(i), now)), top: tall * i + 2, child: Semantics(label: '${i + 1}', child: CustomPaint(size: Size(wide, tall - 4), painter: cars ? _Car(raceColors[i], i + 1) : _Horse(raceColors[i], i + 1, r.open || settled ? 0 : turn * 60 + i)))),
      ])))),
      const SizedBox(height: 8), _Places(r, settled: settled, onTap: onTap, row: cars ? 3 : 4, color: (id) => raceColors[laneOf(id)]),
    ]);
  }
}

class _Lanes extends CustomPainter {
  _Lanes(this.n, this.cars);
  final int n;
  final bool cars;
  @override
  bool shouldRepaint(_Lanes old) => false;
  @override
  void paint(Canvas c, Size s) {
    final h = s.height / n, p = Paint()..color = Colors.white30..strokeWidth = 1.5;
    for (var i = 1; i < n; i++) {
      if (cars) {
        for (var x = 0.0; x < s.width; x += 22) {
          c.drawLine(Offset(x, h * i), Offset(x + 12, h * i), p);
        }
      } else {
        c.drawLine(Offset(0, h * i), Offset(s.width, h * i), p);
      }
    }
    // The finish line.
    for (var y = 0; y * 6 < s.height; y++) {
      for (var x = 0; x < 2; x++) {
        c.drawRect(Rect.fromLTWH(s.width - 12 + x * 6, y * 6.0, 6, min(6, s.height - y * 6)), Paint()..color = (x + y).isEven ? Colors.white : Colors.black);
      }
    }
  }
}

void _number(Canvas c, int n, Offset at, double size, Color color) {
  final t = TextPainter(text: TextSpan(text: '$n', style: TextStyle(fontSize: size, height: 1, fontWeight: FontWeight.w700, color: color, fontFamily: 'Poppins')), textDirection: TextDirection.ltr)..layout();
  t.paint(c, at - Offset(t.width / 2, t.height / 2));
}

/// Our own racing car, seen from the side. 62 by 34.
class _Car extends CustomPainter {
  _Car(this.color, this.n);
  final Color color;
  final int n;
  @override
  bool shouldRepaint(_Car old) => old.color != color;
  @override
  void paint(Canvas c, Size s) {
    c.scale(s.width / 62, s.height / 34);
    final dark = Color.lerp(color, Colors.black, .45)!;
    c..drawRRect(RRect.fromRectAndRadius(const Rect.fromLTWH(0, 4, 10, 4), const Radius.circular(2)), Paint()..color = dark)
      ..drawRect(const Rect.fromLTWH(3, 7, 3, 9), Paint()..color = dark)
      ..drawPath(Path()..moveTo(2, 25)..lineTo(2, 15)..quadraticBezierTo(14, 13, 19, 6)..lineTo(34, 6)..quadraticBezierTo(40, 13, 52, 15)..quadraticBezierTo(61, 17, 61, 25)..close(), Paint()..shader = LinearGradient(colors: [Color.lerp(color, Colors.white, .35)!, color, dark], begin: Alignment.topCenter, end: Alignment.bottomCenter).createShader(const Rect.fromLTWH(0, 4, 62, 22)))
      ..drawPath(Path()..moveTo(18, 14)..lineTo(22, 8)..lineTo(33, 8)..lineTo(38, 14)..close(), Paint()..color = const Color(0xFFBFE8FF))
      ..drawCircle(const Offset(57, 19), 2.2, Paint()..color = const Color(0xFFFFF3B0));
    for (final x in [14.0, 48.0]) {
      c..drawCircle(Offset(x, 26), 7, Paint()..color = const Color(0xFF14151B))..drawCircle(Offset(x, 26), 3.4, Paint()..color = const Color(0xFFC9CED8));
    }
    c.drawCircle(const Offset(31, 20), 6, Paint()..color = Colors.white);
    _number(c, n, const Offset(31, 20.4), 9, Colors.black);
  }
}

/// Our own horse with its rider. 54 by 30.
class _Horse extends CustomPainter {
  _Horse(this.color, this.n, this.step);
  final Color color;
  final int n;
  final double step;
  @override
  bool shouldRepaint(_Horse old) => old.step != step || old.color != color;
  @override
  void paint(Canvas c, Size s) {
    c.scale(s.width / 54, s.height / 30);
    const coats = [Color(0xFF7A4526), Color(0xFF3A2A22), Color(0xFFB98550), Color(0xFFD9D3C7)];
    final coat = coats[n % 4], mane = Color.lerp(coat, Colors.black, .5)!, leg = Paint()..color = coat..strokeWidth = 3..strokeCap = StrokeCap.round, hair = Paint()..color = mane..style = PaintingStyle.stroke..strokeWidth = 3.4..strokeCap = StrokeCap.round;
    for (final (i, x) in [15.0, 18.0, 33.0, 36.0].indexed) {
      final swing = step == 0 ? 0.0 : sin(step + i * 1.7) * 5;
      c.drawLine(Offset(x, 19), Offset(x + swing, 28.5), leg);
    }
    c..drawPath(Path()..moveTo(12, 14)..quadraticBezierTo(3, 14, 3, 23), hair)
      ..drawOval(const Rect.fromLTWH(10, 10, 30, 12), Paint()..color = coat)
      ..drawPath(Path()..moveTo(33, 13)..lineTo(42, 3)..lineTo(45, 1)..lineTo(46, 4)..lineTo(53, 9)..lineTo(51, 12)..lineTo(44, 10.5)..lineTo(39, 18)..close(), Paint()..color = coat)
      ..drawLine(const Offset(34, 11), const Offset(42, 3.5), hair)
      ..drawCircle(const Offset(46.5, 6), .9, Paint()..color = Colors.black)
      ..drawRRect(RRect.fromRectAndRadius(const Rect.fromLTWH(18, 10, 12, 10), const Radius.circular(2)), Paint()..color = color)
      ..drawPath(Path()..moveTo(22, 11)..lineTo(25, 3)..lineTo(30, 4.5)..lineTo(28, 11)..close(), Paint()..color = Color.lerp(color, Colors.white, .35)!)
      ..drawCircle(const Offset(29, 2), 3, Paint()..color = Colors.white);
    _number(c, n, const Offset(24, 15.5), 8.5, Colors.white);
  }
}

/// Our own lion.
class _Sher extends CustomPainter {
  @override
  bool shouldRepaint(_Sher old) => false;
  @override
  void paint(Canvas c, Size s) {
    c.scale(s.width / 100);
    Paint fill(int v) => Paint()..color = Color(0xFF000000 | v);
    for (final (r, v) in [(36.0, 0x8A3E10), (31.0, 0xB9601A)]) {
      for (var i = 0; i < 14; i++) {
        c.drawCircle(const Offset(50, 50) + Offset.fromDirection(i * 2 * pi / 14 + (r == 31 ? .22 : 0), r), 12, fill(v));
      }
    }
    for (final x in [28.0, 72.0]) {
      c..drawCircle(Offset(x, 27), 9, fill(0xE9A83C))..drawCircle(Offset(x, 28), 5, fill(0x8A3E10));
    }
    c..drawOval(const Rect.fromLTWH(23, 23, 54, 56), fill(0xF2B84B))..drawOval(const Rect.fromLTWH(34, 54, 32, 24), fill(0xFFE6B0));
    for (final x in [38.0, 62.0]) {
      c..drawOval(Rect.fromCenter(center: Offset(x, 45), width: 11, height: 9), fill(0xFFFFFF))..drawCircle(Offset(x, 45.5), 3.8, fill(0x2A1408));
      c.drawLine(Offset(x < 50 ? 30 : 70, 35), Offset(x < 50 ? 44 : 56, 40), fill(0x8A3E10)..strokeWidth = 4..strokeCap = StrokeCap.round);
    }
    final line = fill(0x5A250A)..style = PaintingStyle.stroke..strokeWidth = 3..strokeCap = StrokeCap.round;
    c..drawPath(Path()..moveTo(42, 55)..lineTo(58, 55)..lineTo(50, 63)..close(), fill(0x5A250A))..drawPath(Path()..moveTo(50, 62)..quadraticBezierTo(49, 72, 40, 70)..moveTo(50, 62)..quadraticBezierTo(51, 72, 60, 70), line);
  }
}

/// Our own falcon, with open wings.
class _Baaz extends CustomPainter {
  @override
  bool shouldRepaint(_Baaz old) => false;
  @override
  void paint(Canvas c, Size s) {
    c.scale(s.width / 100);
    Paint fill(int v) => Paint()..color = Color(0xFF000000 | v);
    for (final side in [1.0, -1.0]) {
      c..save()..translate(50, 0)..scale(side, 1);
      for (final (i, v) in [0x33506E, 0x45688C, 0x5B83AC].indexed) {
        c.drawPath(Path()..moveTo(8, 46 + i * 6)..quadraticBezierTo(30, 14 + i * 13, 48, 12 + i * 15)..quadraticBezierTo(44, 40 + i * 12, 10, 70 + i * 3)..close(), fill(v));
      }
      c.restore();
    }
    c..drawPath(Path()..moveTo(40, 72)..lineTo(34, 95)..lineTo(50, 88)..lineTo(66, 95)..lineTo(60, 72)..close(), fill(0x33506E))
      ..drawOval(const Rect.fromLTWH(34, 34, 32, 48), fill(0xE9EEF4));
    for (final (x, y) in [(44.0, 56.0), (56.0, 56.0), (50.0, 62.0), (44.0, 68.0), (56.0, 68.0)]) {
      c.drawOval(Rect.fromCenter(center: Offset(x, y), width: 4, height: 6), fill(0x5B83AC));
    }
    c..drawCircle(const Offset(50, 30), 17, fill(0x33506E))..drawOval(const Rect.fromLTWH(38, 28, 24, 18), fill(0xE9EEF4));
    for (final x in [42.5, 57.5]) {
      c..drawCircle(Offset(x, 29), 5, fill(0xF3C04B))..drawCircle(Offset(x, 29), 2.6, fill(0x101820));
    }
    c.drawPath(Path()..moveTo(44, 34)..quadraticBezierTo(50, 30, 56, 34)..quadraticBezierTo(55, 42, 50, 47)..quadraticBezierTo(45, 42, 44, 34)..close(), fill(0xF0A32B));
  }
}

/// Stone, paper and scissors: 0, 1, 2.
class PawPainter extends CustomPainter {
  PawPainter(this.kind);
  final int kind;
  @override
  bool shouldRepaint(PawPainter old) => old.kind != kind;
  @override
  void paint(Canvas c, Size s) {
    c.scale(s.width / 100);
    Paint fill(int v) => Paint()..color = Color(0xFF000000 | v);
    Paint line(int v, double w) => fill(v)..style = PaintingStyle.stroke..strokeWidth = w..strokeCap = StrokeCap.round;
    switch (kind) {
      case 0:
        c..drawPath(Path()..moveTo(12, 70)..lineTo(20, 38)..lineTo(44, 18)..lineTo(72, 24)..lineTo(90, 52)..lineTo(82, 80)..lineTo(46, 88)..close(), fill(0x7C8497))
          ..drawPath(Path()..moveTo(20, 38)..lineTo(44, 18)..lineTo(72, 24)..lineTo(56, 44)..lineTo(34, 50)..close(), fill(0xB3BBCB))
          ..drawPath(Path()..moveTo(56, 44)..lineTo(72, 24)..lineTo(90, 52)..lineTo(66, 66)..close(), fill(0x969EB0))
          ..drawLine(const Offset(38, 62), const Offset(48, 74), line(0x5B6273, 3));
      case 1:
        c..drawPath(Path()..moveTo(22, 10)..lineTo(64, 10)..lineTo(80, 26)..lineTo(80, 90)..lineTo(22, 90)..close(), fill(0xFFFDF4))..drawPath(Path()..moveTo(64, 10)..lineTo(64, 26)..lineTo(80, 26)..close(), fill(0xCFC7B0));
        for (final y in [40.0, 52.0, 64.0, 76.0]) {
          c.drawLine(Offset(32, y), Offset(y == 76 ? 54 : 70, y), line(0x7FA8E8, 3.5));
        }
      default:
        for (final k in [1.0, -1.0]) {
          c..save()..translate(50, 0)..scale(k, 1)
            ..drawPath(Path()..moveTo(-3, 52)..lineTo(17, 6)..quadraticBezierTo(24, 12, 20, 24)..lineTo(5, 58)..close(), fill(k > 0 ? 0xD5DCE8 : 0xB4BECE))
            ..drawOval(const Rect.fromLTWH(6, 62, 26, 30), line(0xE0455C, 8))..drawLine(const Offset(2, 54), const Offset(12, 66), line(0xE0455C, 8))..restore();
        }
        c.drawCircle(const Offset(50, 52), 5, fill(0xF3C04B));
    }
  }
}
