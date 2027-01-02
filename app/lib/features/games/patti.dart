import 'dart:math';

import 'package:material_ui/material_ui.dart';

import '../../core/theme.dart';
import '../../core/widgets.dart';

String handName(BuildContext c, String name) => switch (name) { 'trail' => c.t.handTrail, 'pure' => c.t.handPure, 'sequence' => c.t.handSequence, 'color' => c.t.handColor, 'pair' => c.t.handPair, _ => c.t.handHigh };

/// A playing card such as "As" or "Td"; empty: its back.
class PattiCard extends StatelessWidget {
  const PattiCard(this.code, {super.key, this.width = 44, this.dim = false});
  final String code;
  final double width;
  final bool dim;
  @override
  Widget build(BuildContext context) {
    final back = code.isEmpty, red = !back && 'hd'.contains(code[1]), ink = red ? const Color(0xFFC8283C) : const Color(0xFF1B1030), rank = back ? '' : code[0] == 'T' ? '10' : code[0];
    return Opacity(
      opacity: dim ? .5 : 1,
      child: Container(
        width: width, height: width * 1.42, padding: EdgeInsets.all(width * .08),
        decoration: BoxDecoration(color: back ? null : const Color(0xFFFFFDF6), gradient: back ? C.royal : null, borderRadius: BorderRadius.circular(width * .15), border: Border.all(color: back ? C.gold : const Color(0xFFD9CFB8), width: back ? 1.5 : 1)),
        child: back
            ? Center(child: Icon(Icons.auto_awesome, color: C.gold, size: width * .5))
            : Semantics(label: '$rank ${code[1]}', child: ExcludeSemantics(child: Directionality(textDirection: TextDirection.ltr, child: Stack(children: [
                Text(rank, textScaler: TextScaler.noScaling, style: TextStyle(fontSize: width * .42, height: 1.05, letterSpacing: rank == '10' ? -1.5 : 0, fontWeight: FontWeight.w700, color: ink)),
                Align(alignment: Alignment.bottomRight, child: CustomPaint(size: Size.square(width * .5), painter: _Suit(code[1], ink))),
              ])))),
      ),
    );
  }
}

class _Suit extends CustomPainter {
  _Suit(this.suit, this.color);
  final String suit;
  final Color color;
  @override
  bool shouldRepaint(_Suit old) => old.suit != suit || old.color != color;
  @override
  void paint(Canvas c, Size s) {
    c.scale(s.width / 20);
    final p = Paint()..color = color;
    Path heart() => Path()..moveTo(10, 18)..cubicTo(-4, 8, 2, 0, 10, 6)..cubicTo(18, 0, 24, 8, 10, 18)..close();
    final stem = Path()..moveTo(10, 10)..lineTo(13.5, 19)..lineTo(6.5, 19)..close();
    switch (suit) {
      case 'h': c.drawPath(heart(), p);
      case 'd': c.drawPath(Path()..moveTo(10, 1)..lineTo(17, 10)..lineTo(10, 19)..lineTo(3, 10)..close(), p);
      case 's':
        c..save()..translate(20, 18)..rotate(pi)..drawPath(heart(), p)..restore()..drawPath(stem, p);
      default:
        c..drawCircle(const Offset(10, 5.5), 4.2, p)..drawCircle(const Offset(5.2, 11.5), 4.2, p)..drawCircle(const Offset(14.8, 11.5), 4.2, p)..drawPath(stem, p);
    }
  }
}

/// Play points, as a round chip and a number.
class Chips extends StatelessWidget {
  const Chips(this.n, {super.key, this.size = 13, this.color = C.cream});
  final int n;
  final double size;
  final Color color;
  @override
  Widget build(BuildContext context) => FittedBox(fit: BoxFit.scaleDown, child: Row(mainAxisSize: MainAxisSize.min, children: [
    Icon(Icons.trip_origin, size: size + 2, color: C.violet), const SizedBox(width: 3),
    Text(full(n), style: TextStyle(fontSize: size, height: 1.3, fontWeight: FontWeight.w600, color: color)),
  ]));
}
