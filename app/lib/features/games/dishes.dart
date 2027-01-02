import 'dart:math';

import 'package:material_ui/material_ui.dart';

import '../../core/widgets.dart';

String dishName(BuildContext c, String id) => switch (id) {
  'samosa' => c.t.dishSamosa, 'karahi' => c.t.dishKarahi, 'jalebi' => c.t.dishJalebi, 'kebab' => c.t.dishKebab, 'chai' => c.t.dishChai, 'biryani' => c.t.dishBiryani, 'gulab' => c.t.dishGulab, 'mango' => c.t.dishMango,
  'pakora' => c.t.dishPakora, 'barfi' => c.t.dishBarfi, 'naan' => c.t.dishNaan, 'kheer' => c.t.dishKheer, 'sajji' => c.t.dishSajji, 'banana' => c.t.fruitBanana, 'apple' => c.t.fruitApple, 'grapes' => c.t.fruitGrapes, 'orange' => c.t.fruitOrange, 'watermelon' => c.t.fruitWatermelon, 'guava' => c.t.fruitGuava, 'pomegranate' => c.t.fruitPomegranate, 'sweet' => c.t.dishSweet, 'savoury' => c.t.dishSavoury, _ => id,
};

/// Our own drawings of the dishes of Greedy Dawat and the fruits of Phal Chakkar.
class DishArt extends StatelessWidget {
  const DishArt(this.id, {super.key, this.size = 44});
  final String id;
  final double size;
  @override
  Widget build(BuildContext context) => Semantics(label: dishName(context, id), child: CustomPaint(size: Size.square(size), painter: _Dish(id)));
}

class _Dish extends CustomPainter {
  _Dish(this.id);
  final String id;
  @override
  bool shouldRepaint(_Dish old) => old.id != id;

  @override
  void paint(Canvas c, Size s) {
    c.scale(s.width / 100);
    Paint fill(int v) => Paint()..color = Color(0xFF000000 | v);
    Paint line(int v, double w) => fill(v)..style = PaintingStyle.stroke..strokeWidth = w..strokeCap = StrokeCap.round..strokeJoin = StrokeJoin.round;
    void oval(double x, double y, double w, double h, Paint p) => c.drawOval(Rect.fromCenter(center: Offset(x, y), width: w, height: h), p);
    void box(double x, double y, double w, double h, double r, Paint p) => c.drawRRect(RRect.fromRectAndRadius(Rect.fromLTWH(x, y, w, h), Radius.circular(r)), p);
    void plate() {
      oval(50, 78, 88, 26, fill(0xC9D3E6));
      oval(50, 75, 88, 24, fill(0xF7FAFF));
      oval(50, 75, 64, 15, fill(0xDCE4F2));
    }

    void steam(double y) {
      for (final x in [36.0, 50.0, 64.0]) {
        c.drawPath(Path()..moveTo(x, y)..cubicTo(x - 7, y - 6, x + 7, y - 12, x, y - 18), line(0xFFFFFF, 3)..color = Colors.white60);
      }
    }

    void bowl(int outside, int inside) {
      c.drawPath(Path()..moveTo(12, 48)..quadraticBezierTo(16, 90, 50, 90)..quadraticBezierTo(84, 90, 88, 48)..close(), fill(outside));
      oval(50, 48, 76, 24, fill(outside));
      oval(50, 48, 66, 18, fill(inside));
    }

    switch (id) {
      case 'samosa':
        plate();
        final p = Path()..moveTo(50, 14)..quadraticBezierTo(84, 56, 86, 70)..quadraticBezierTo(50, 84, 14, 70)..quadraticBezierTo(16, 56, 50, 14)..close();
        c..drawPath(p, fill(0xD9902F))..drawPath(Path()..moveTo(50, 14)..quadraticBezierTo(40, 50, 44, 77), line(0xA9651A, 3))..drawPath(p, line(0xA9651A, 3));
        for (final (x, y) in [(60.0, 42.0), (68.0, 60.0), (30.0, 58.0), (54.0, 64.0)]) {
          oval(x, y, 7, 4, fill(0xF1BC5F));
        }
      case 'jalebi':
        plate();
        final p = Path();
        for (var a = 0.0; a < 6.6 * pi; a += .15) {
          final r = 5 + a * 1.55, o = Offset(50 + r * cos(a), 45 + r * .86 * sin(a));
          a == 0 ? p.moveTo(o.dx, o.dy) : p.lineTo(o.dx, o.dy);
        }
        c..drawPath(p, line(0xC4560B, 8))..drawPath(p, line(0xFF9A1F, 5))..drawPath(p, line(0xFFD98A, 1.4));
      case 'chai':
        oval(48, 84, 76, 16, fill(0x8E5A34));
        c.drawArc(const Rect.fromLTWH(64, 44, 26, 26), -pi / 2, pi, false, line(0xF4EBDD, 7));
        c.drawPath(Path()..moveTo(18, 38)..quadraticBezierTo(22, 82, 48, 82)..quadraticBezierTo(74, 82, 78, 38)..close(), fill(0xF4EBDD));
        oval(48, 38, 60, 17, fill(0xFFFFFF));
        oval(48, 39, 51, 12, fill(0xB9783F));
        c.drawPath(Path()..moveTo(24, 58)..quadraticBezierTo(48, 70, 72, 58), line(0xC23B4B, 4));
        steam(26);
      case 'gulab':
        bowl(0x3E7CB1, 0xE8A04A);
        for (final (x, y) in [(34.0, 42.0), (64.0, 42.0), (49.0, 33.0)]) {
          oval(x, y, 29, 27, fill(0x7A2E12));
          oval(x - 5, y - 6, 9, 6, fill(0xC97346));
        }
      case 'kebab':
        plate();
        for (final y in [30.0, 47.0, 64.0]) {
          c.drawLine(Offset(6, y + 6), Offset(94, y - 6), line(0xB8BFCC, 3));
          for (final x in [27.0, 50.0, 73.0]) {
            oval(x, y - (x - 50) * .13, 22, 15, fill(x == 50 ? 0x4F9A4A : 0x8A3F1C));
            oval(x - 3, y - 3 - (x - 50) * .13, 8, 3, fill(x == 50 ? 0x8CCB79 : 0xC07A48));
          }
        }
      case 'karahi':
        c..drawArc(const Rect.fromLTWH(2, 36, 22, 20), pi / 2, pi, false, line(0x2B2F3A, 6))..drawArc(const Rect.fromLTWH(76, 36, 22, 20), -pi / 2, pi, false, line(0x2B2F3A, 6));
        bowl(0x3A404F, 0xC63B1E);
        for (final (x, y) in [(35.0, 46.0), (60.0, 44.0), (48.0, 52.0)]) {
          oval(x, y, 18, 9, fill(0x8E3B16));
        }
        c..drawLine(const Offset(66, 52), const Offset(74, 46), line(0x4FAE4A, 4))..drawLine(const Offset(24, 50), const Offset(30, 53), line(0x4FAE4A, 4));
        steam(30);
      case 'biryani':
        plate();
        c.drawPath(Path()..moveTo(14, 72)..quadraticBezierTo(22, 24, 50, 22)..quadraticBezierTo(78, 24, 86, 72)..quadraticBezierTo(50, 84, 14, 72)..close(), fill(0xF6D27A));
        for (var i = 0; i < 46; i++) {
          final x = 24 + (i * 37 % 53), y = 34 + (i * 23 % 38);
          if (pow((x - 50) / 34, 2) + pow((y - 72) / 46, 2) < .95) c.drawLine(Offset(x.toDouble(), y.toDouble()), Offset(x + 5.0, y + (i.isEven ? 2.0 : -2.0)), line(i % 4 == 0 ? 0xEE8A1D : 0xFFF6DC, 2.2));
        }
        oval(40, 46, 22, 14, fill(0x9A4A1C));
        oval(62, 56, 20, 13, fill(0x7F3914));
        oval(56, 32, 12, 7, fill(0x57A84C));
      case 'mango':
        c..drawPath(Path()..moveTo(56, 20)..cubicTo(90, 18, 96, 66, 66, 84)..cubicTo(38, 98, 6, 78, 16, 52)..cubicTo(22, 34, 40, 36, 56, 20)..close(), fill(0xF7A71B))
          ..drawPath(Path()..moveTo(56, 20)..cubicTo(90, 18, 96, 66, 66, 84)..cubicTo(86, 58, 76, 34, 56, 20)..close(), fill(0xE4572B))
          ..drawLine(const Offset(56, 22), const Offset(60, 9), line(0x6A4423, 5))
          ..drawPath(Path()..moveTo(60, 12)..quadraticBezierTo(78, -2, 92, 12)..quadraticBezierTo(76, 24, 60, 12)..close(), fill(0x4FA348));
        oval(34, 54, 10, 20, fill(0xFFD36B));
      case 'pakora':
        plate();
        for (final (x, y, r) in [(30.0, 60.0, 15.0), (68.0, 60.0, 15.0), (50.0, 62.0, 15.0), (40.0, 41.0, 14.0), (60.0, 40.0, 14.0)]) {
          for (var k = 0; k < 7; k++) {
            c.drawCircle(Offset(x + r * .55 * cos(k * .9), y + r * .5 * sin(k * .9)), r * .56, fill(k.isEven ? 0xCF8427 : 0xE09B3B));
          }
          c.drawCircle(Offset(x + 3, y - 2), 2.6, fill(0x4F8F3A));
        }
      case 'barfi':
        plate();
        for (final (x, y) in [(18.0, 48.0), (52.0, 48.0), (35.0, 26.0)]) {
          box(x, y + 6, 30, 20, 3, fill(0xD9BC8C));
          box(x, y, 30, 18, 3, fill(0xFFF2D6));
          c.drawLine(Offset(x + 9, y + 6), Offset(x + 14, y + 9), line(0x6FAE4B, 3));
          c.drawLine(Offset(x + 19, y + 11), Offset(x + 23, y + 8), line(0x6FAE4B, 3));
        }
      case 'naan':
        final p = Path()..moveTo(50, 8)..cubicTo(86, 26, 94, 82, 50, 92)..cubicTo(6, 82, 14, 26, 50, 8)..close();
        c..drawPath(p, fill(0xF0CF94))..drawPath(p, line(0xC58D45, 4));
        for (final (x, y, w) in [(40.0, 34.0, 12.0), (60.0, 46.0, 14.0), (38.0, 58.0, 13.0), (58.0, 70.0, 12.0), (50.0, 24.0, 8.0)]) {
          oval(x, y, w, w * .6, fill(0xB97834));
        }
      case 'kheer':
        bowl(0xB5532E, 0xFFF7E6);
        for (final (x, y) in [(36.0, 47.0), (52.0, 44.0), (64.0, 50.0), (46.0, 52.0)]) {
          oval(x, y, 9, 5, fill(0x7DB554));
        }
        oval(58, 45, 6, 4, fill(0xC23B4B));
      case 'sajji':
        plate();
        c..drawPath(Path()..moveTo(16, 62)..cubicTo(12, 28, 44, 20, 62, 30)..cubicTo(86, 38, 88, 70, 60, 74)..cubicTo(40, 78, 20, 76, 16, 62)..close(), fill(0xC46A22))
          ..drawPath(Path()..moveTo(34, 58)..quadraticBezierTo(48, 42, 66, 54), line(0x8E4212, 4))
          ..drawLine(const Offset(74, 44), const Offset(90, 26), line(0xF5E7D0, 7));
        c..drawCircle(const Offset(88, 23), 5, fill(0xF5E7D0))..drawCircle(const Offset(94, 29), 5, fill(0xF5E7D0));
        oval(36, 40, 18, 8, fill(0xE79A4C));
        oval(20, 74, 12, 6, fill(0x57A84C));
      case 'banana':
        c..drawPath(Path()..moveTo(78, 12)..cubicTo(82, 52, 60, 84, 14, 80)..quadraticBezierTo(8, 74, 14, 70)..cubicTo(44, 66, 62, 46, 66, 14)..close(), fill(0xF7CF3A))
          ..drawPath(Path()..moveTo(72, 16)..cubicTo(74, 50, 54, 74, 16, 76), line(0xC99A1B, 3))
          ..drawLine(const Offset(72, 14), const Offset(74, 5), line(0x6A4423, 8));
        oval(13, 75, 8, 9, fill(0x4A3218));
      case 'apple':
        c..drawPath(Path()..moveTo(50, 30)..cubicTo(26, 14, 4, 40, 16, 66)..cubicTo(26, 92, 42, 92, 50, 86)..cubicTo(58, 92, 74, 92, 84, 66)..cubicTo(96, 40, 74, 14, 50, 30)..close(), fill(0xD6303C))
          ..drawPath(Path()..moveTo(50, 30)..quadraticBezierTo(48, 18, 54, 8), line(0x6A4423, 5))
          ..drawPath(Path()..moveTo(54, 20)..quadraticBezierTo(66, 4, 82, 12)..quadraticBezierTo(72, 26, 54, 20)..close(), fill(0x4FA348));
        oval(29, 48, 10, 20, fill(0xF58A8A));
      case 'grapes':
        c..drawLine(const Offset(50, 24), const Offset(54, 6), line(0x6A4423, 5))..drawPath(Path()..moveTo(54, 16)..quadraticBezierTo(74, 0, 90, 16)..quadraticBezierTo(72, 32, 54, 16)..close(), fill(0x4FA348));
        for (final (row, n) in [4, 3, 3, 2, 1].indexed) {
          for (var i = 0; i < n; i++) {
            final x = 50 + (i - (n - 1) / 2) * 18 + (row == 2 ? 4 : 0), y = 32.0 + row * 13;
            c..drawCircle(Offset(x, y), 10.5, fill(0x6B2C8F))..drawCircle(Offset(x - 3, y - 3), 3, fill(0xB98AD6));
          }
        }
      case 'orange':
        c..drawCircle(const Offset(50, 54), 36, fill(0xF08A1D))..drawCircle(const Offset(46, 50), 29, fill(0xF9A23A))..drawPath(Path()..moveTo(50, 20)..quadraticBezierTo(64, 2, 84, 10)..quadraticBezierTo(74, 28, 50, 20)..close(), fill(0x4FA348));
        for (final (x, y) in [(36.0, 44.0), (58.0, 40.0), (48.0, 62.0), (66.0, 58.0), (34.0, 64.0)]) {
          oval(x, y, 3.5, 3.5, fill(0xDE7A12));
        }
      case 'watermelon':
        c..drawArc(const Rect.fromLTWH(4, -22, 92, 104), 0, pi, true, fill(0x2F8F46))..drawArc(const Rect.fromLTWH(10, -16, 80, 91), 0, pi, true, fill(0xE9F6CF))..drawArc(const Rect.fromLTWH(14, -12, 72, 83), 0, pi, true, fill(0xE8394A));
        for (final (x, y) in [(32.0, 40.0), (50.0, 44.0), (68.0, 40.0), (41.0, 54.0), (59.0, 54.0)]) {
          oval(x, y, 4, 7, fill(0x2A1418));
        }
      case 'guava':
        c..drawPath(Path()..moveTo(50, 14)..cubicTo(70, 14, 66, 34, 80, 48)..cubicTo(98, 72, 74, 92, 50, 92)..cubicTo(26, 92, 2, 72, 20, 48)..cubicTo(34, 34, 30, 14, 50, 14)..close(), fill(0x9CC94A))..drawLine(const Offset(50, 16), const Offset(52, 5), line(0x6A4423, 5));
        oval(50, 62, 48, 46, fill(0xFFF1E4));
        oval(50, 62, 34, 32, fill(0xF4788C));
        for (var k = 0; k < 8; k++) {
          oval(50 + 11 * cos(k * pi / 4), 62 + 10 * sin(k * pi / 4), 4, 4, fill(0xFFE9B8));
        }
      case 'pomegranate':
        c..drawPath(Path()..moveTo(38, 22)..lineTo(34, 6)..lineTo(44, 13)..lineTo(50, 4)..lineTo(56, 13)..lineTo(66, 6)..lineTo(62, 22)..close(), fill(0xA31E30))..drawCircle(const Offset(50, 54), 36, fill(0xC4283C));
        oval(52, 58, 46, 44, fill(0xF6DCC0));
        for (final (x, y) in [(40.0, 48.0), (52.0, 44.0), (64.0, 50.0), (36.0, 60.0), (48.0, 58.0), (60.0, 62.0), (44.0, 70.0), (56.0, 74.0), (69.0, 62.0)]) {
          c..drawCircle(Offset(x, y), 6, fill(0x96122A))..drawCircle(Offset(x - 1.5, y - 2), 2, fill(0xF07A8C));
        }
      default:
        // A group of dishes.
        final (a, b) = id == 'sweet' ? ('barfi', 'jalebi') : ('kebab', 'samosa');
        c..save()..translate(-2, 18);
        _Dish(a).paint(c, const Size.square(58));
        c..restore()..save()..translate(42, 18);
        _Dish(b).paint(c, const Size.square(58));
        c.restore();
    }
  }
}
