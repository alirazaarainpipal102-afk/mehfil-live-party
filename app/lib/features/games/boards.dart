import 'dart:math';

import 'package:material_ui/material_ui.dart';

import '../../core/models.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import 'prompts.dart';

typedef Move = Future<void> Function(Json);
const ludoColors = [Color(0xFFE5484D), Color(0xFF30A46C), Color(0xFFF5B83D), Color(0xFF3E8BFF)];

/// The 52 shared squares, clockwise from red's start, on a 15x15 grid.
const ludoPath = <(int, int)>[
  (1, 6), (2, 6), (3, 6), (4, 6), (5, 6), (6, 5), (6, 4), (6, 3), (6, 2), (6, 1), (6, 0), (7, 0), (8, 0),
  (8, 1), (8, 2), (8, 3), (8, 4), (8, 5), (9, 6), (10, 6), (11, 6), (12, 6), (13, 6), (14, 6), (14, 7), (14, 8),
  (13, 8), (12, 8), (11, 8), (10, 8), (9, 8), (8, 9), (8, 10), (8, 11), (8, 12), (8, 13), (8, 14), (7, 14), (6, 14),
  (6, 13), (6, 12), (6, 11), (6, 10), (6, 9), (5, 8), (4, 8), (3, 8), (2, 8), (1, 8), (0, 8), (0, 7), (0, 6),
];
const _homes = [(0, 0), (9, 0), (9, 9), (0, 9)];
const _safe = {0, 8, 13, 21, 26, 34, 39, 47};

/// Grid position of a token: -1 = yard, 0-50 = track, 51-55 = home column, 56 = finished.
Offset ludoSpot(int color, int pos, int index) {
  if (pos == -1) {
    final (x, y) = _homes[color];
    return Offset(x + 1.5 + (index % 2) * 2, y + 1.5 + (index ~/ 2) * 2);
  }
  if (pos <= 50) {
    final (x, y) = ludoPath[(color * 13 + pos) % 52];
    return Offset(x.toDouble(), y.toDouble());
  }
  final k = pos - 50.0;
  return switch (color) { 0 => Offset(k, 7), 1 => Offset(7, k), 2 => Offset(14 - k, 7), _ => Offset(7, 14 - k) };
}

class LudoTable extends StatelessWidget {
  const LudoTable(this.st, {super.key, required this.myTurn, required this.me, required this.move});
  final Doc st;
  final bool myTurn;
  final String me;
  final Move move;
  @override
  Widget build(BuildContext context) {
    final t = context.t, players = st.l('players'), colors = st.l('colors').map(int.parse).toList(), tokens = st.m('tokens'), rolled = st.data['dice'] is num, last = st.s('last').split(':');
    final face = rolled ? st.i('dice') : int.tryParse(last.last) ?? 6;
    return Column(mainAxisAlignment: MainAxisAlignment.spaceEvenly, children: [
      Padding(
        padding: const EdgeInsets.symmetric(horizontal: 12),
        // The board keeps its orientation in right-to-left languages.
        child: Directionality(
          textDirection: TextDirection.ltr,
          child: AspectRatio(
            aspectRatio: 1,
            child: LayoutBuilder(builder: (_, box) {
              final cell = box.maxWidth / 15;
              final here = <Offset, int>{};
              return Stack(children: [
                Positioned.fill(child: CustomPaint(painter: _LudoPainter())),
                for (var p = 0; p < players.length; p++)
                  for (final (i, raw) in ((tokens['$p'] as List?) ?? const []).indexed)
                    Builder(builder: (_) {
                      final pos = (raw as num).toInt(), at = ludoSpot(colors[p], pos, i), n = here.update(at, (v) => v + 1, ifAbsent: () => 0);
                      final mine = myTurn && players[p] == me && rolled, can = mine && (pos == -1 ? face == 6 : pos + face <= 56);
                      return AnimatedPositioned(
                        key: ValueKey('$p-$i'), duration: const Duration(milliseconds: 350), left: at.dx * cell + n * 4, top: at.dy * cell - n * 3, width: cell, height: cell,
                        child: GestureDetector(
                          onTap: can ? () => move({'t': 'token', 'i': i}) : null,
                          child: Container(
                            margin: const EdgeInsets.all(1.5),
                            decoration: BoxDecoration(shape: BoxShape.circle, gradient: RadialGradient(colors: [Color.lerp(ludoColors[colors[p]], Colors.white, .55)!, ludoColors[colors[p]]]), border: Border.all(color: can ? Colors.white : Colors.black54, width: can ? 2.5 : 1), boxShadow: can ? const [BoxShadow(color: Colors.white70, blurRadius: 8)] : null),
                          ),
                        ),
                      );
                    }),
              ]);
            }),
          ),
        ),
      ),
      Row(mainAxisAlignment: MainAxisAlignment.center, children: [
        CustomPaint(size: const Size.square(54), painter: _Die(face)), const SizedBox(width: 18),
        BusyButton(label: rolled && myTurn ? t.pickToken : t.roll, onPressed: myTurn && !rolled ? () => move({'t': 'roll'}) : null),
      ]),
    ]);
  }
}

class _LudoPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final c = size.width / 15;
    Rect cell(num x, num y, [num w = 1, num h = 1]) => Rect.fromLTWH(x * c, y * c, w * c, h * c);
    final line = Paint()..style = PaintingStyle.stroke..color = const Color(0xFF8D7BB5)..strokeWidth = .7;
    canvas..save()..clipRRect(RRect.fromRectAndRadius(Offset.zero & size, const Radius.circular(14)))..drawRect(Offset.zero & size, Paint()..color = const Color(0xFFF7F0FF));
    for (var i = 0; i < 4; i++) {
      final (x, y) = _homes[i];
      canvas..drawRect(cell(x, y, 6, 6), Paint()..color = ludoColors[i])..drawRRect(RRect.fromRectAndRadius(cell(x + .9, y + .9, 4.2, 4.2), Radius.circular(c * .8)), Paint()..color = const Color(0xFFF7F0FF));
      for (var k = 0; k < 4; k++) {
        canvas.drawCircle(cell(x + 1.5 + (k % 2) * 2, y + 1.5 + (k ~/ 2) * 2).center, c * .58, Paint()..color = ludoColors[i].withValues(alpha: .35));
      }
      for (var p = 51; p <= 55; p++) {
        final o = ludoSpot(i, p, 0);
        canvas.drawRect(cell(o.dx, o.dy), Paint()..color = ludoColors[i]);
      }
    }
    for (final (i, (x, y)) in ludoPath.indexed) {
      if (i % 13 == 0) canvas.drawRect(cell(x, y), Paint()..color = ludoColors[i ~/ 13]);
      canvas.drawRect(cell(x, y), line);
      if (_safe.contains(i)) _star(canvas, cell(x, y).center, c * .32, i % 13 == 0 ? Colors.white : const Color(0xFF8D7BB5));
    }
    final m = cell(6, 6, 3, 3), o = m.center, corners = [m.topLeft, m.topRight, m.bottomRight, m.bottomLeft];
    for (var i = 0; i < 4; i++) {
      final a = corners[(i + 3) % 4], b = corners[i];
      canvas.drawPath(Path()..moveTo(o.dx, o.dy)..lineTo(a.dx, a.dy)..lineTo(b.dx, b.dy)..close(), Paint()..color = ludoColors[i]);
    }
    canvas.restore();
  }

  static void _star(Canvas c, Offset o, double r, Color color) {
    final p = Path();
    for (var i = 0; i < 10; i++) {
      final a = -pi / 2 + i * pi / 5, k = i.isEven ? r : r * .45, q = o + Offset(cos(a) * k, sin(a) * k);
      i == 0 ? p.moveTo(q.dx, q.dy) : p.lineTo(q.dx, q.dy);
    }
    c.drawPath(p..close(), Paint()..color = color);
  }

  @override
  bool shouldRepaint(_LudoPainter old) => false;
}

/// Pips for dice and domino halves.
void drawPips(Canvas c, Rect r, int n, Color color) {
  const spots = [[], [(1, 1)], [(0, 0), (2, 2)], [(0, 0), (1, 1), (2, 2)], [(0, 0), (2, 0), (0, 2), (2, 2)], [(0, 0), (2, 0), (1, 1), (0, 2), (2, 2)], [(0, 0), (2, 0), (0, 1), (2, 1), (0, 2), (2, 2)]];
  for (final p in spots[n.clamp(0, 6)]) {
    final (int x, int y) = p as (int, int);
    c.drawCircle(Offset(r.left + r.width * (.25 + x * .25), r.top + r.height * (.25 + y * .25)), r.shortestSide * .085, Paint()..color = color);
  }
}

/// One of our dice.
class DieFace extends StatelessWidget {
  const DieFace(this.n, {super.key, this.size = 54});
  final int n;
  final double size;
  @override
  Widget build(BuildContext context) => Semantics(label: '$n', child: CustomPaint(size: Size.square(size), painter: _Die(n)));
}

class _Die extends CustomPainter {
  _Die(this.n);
  final int n;
  @override
  void paint(Canvas canvas, Size size) {
    canvas.drawRRect(RRect.fromRectAndRadius(Offset.zero & size, const Radius.circular(13)), Paint()..shader = C.goldGradient.createShader(Offset.zero & size));
    drawPips(canvas, Offset.zero & size, n, C.ink);
  }

  @override
  bool shouldRepaint(_Die old) => old.n != n;
}

class _Tile extends CustomPainter {
  _Tile(this.a, this.b, this.on);
  final int a, b;
  final bool on;
  @override
  void paint(Canvas canvas, Size s) {
    final wide = s.width > s.height, h1 = wide ? Rect.fromLTWH(0, 0, s.width / 2, s.height) : Rect.fromLTWH(0, 0, s.width, s.height / 2), h2 = h1.shift(wide ? Offset(s.width / 2, 0) : Offset(0, s.height / 2));
    canvas..drawRRect(RRect.fromRectAndRadius(Offset.zero & s, const Radius.circular(7)), Paint()..color = on ? const Color(0xFFFFF6DC) : const Color(0xFFB9ACCF))
      ..drawLine(wide ? h1.topRight + const Offset(0, 5) : h1.bottomLeft + const Offset(5, 0), wide ? h1.bottomRight - const Offset(0, 5) : h1.bottomRight - const Offset(5, 0), Paint()..color = C.purple..strokeWidth = 1.5);
    drawPips(canvas, h1, a, C.ink);
    drawPips(canvas, h2, b, C.ink);
  }

  @override
  bool shouldRepaint(_Tile o) => o.a != a || o.b != b || o.on != on;
}

List<int> _pair(String s) => s.split('-').map(int.parse).toList();

class DominoTable extends StatelessWidget {
  const DominoTable(this.st, {super.key, required this.hand, required this.myTurn, required this.move});
  final Doc st;

  /// My own tiles.
  final List<String> hand;
  final bool myTurn;
  final Move move;
  @override
  Widget build(BuildContext context) {
    final t = context.t, line = st.l('line');
    final ends = line.isEmpty ? null : (_pair(line.first)[0], _pair(line.last)[1]);
    bool l(String x) => ends == null || _pair(x).contains(ends.$1);
    bool r(String x) => ends != null && _pair(x).contains(ends.$2);
    final can = hand.any((x) => l(x) || r(x)), stock = st.i('stock');
    return Column(children: [
      Text('${t.stock}: $stock · ${st.l('counts').join(' / ')}', style: const TextStyle(color: C.muted, fontSize: 12)),
      Expanded(child: Center(child: SingleChildScrollView(padding: const EdgeInsets.all(14), child: Directionality(textDirection: TextDirection.ltr, child: Wrap(spacing: 3, runSpacing: 6, alignment: WrapAlignment.center, children: [for (final x in line) CustomPaint(size: const Size(52, 27), painter: _Tile(_pair(x)[0], _pair(x)[1], true))]))))),
      if (myTurn && !can) BusyButton(small: true, label: stock > 0 ? t.drawTile : t.pass, onPressed: () => move({'t': stock > 0 ? 'draw' : 'pass'})),
      Padding(
        padding: const EdgeInsets.all(12),
        child: Wrap(spacing: 8, runSpacing: 8, alignment: WrapAlignment.center, children: [
          for (final (i, x) in hand.indexed)
            GestureDetector(
              onTap: !myTurn || !(l(x) || r(x)) ? null : () async {
                var end = l(x) ? 'l' : 'r';
                if (l(x) && r(x) && ends!.$1 != ends.$2) {
                  final v = await showDialog<String>(context: context, builder: (d) => SimpleDialog(title: Text(t.whichEnd), children: [for (final (e, n) in [('l', ends.$1), ('r', ends.$2)]) SimpleDialogOption(onPressed: () => Navigator.pop(d, e), child: Text('${e == 'l' ? t.firstEnd : t.lastEnd} ($n)'))]));
                  if (v == null) return;
                  end = v;
                }
                await move({'t': 'play', 'i': i, 'end': end});
              },
              child: CustomPaint(size: const Size(36, 70), painter: _Tile(_pair(x)[0], _pair(x)[1], myTurn && (l(x) || r(x)))),
            ),
        ]),
      ),
    ]);
  }
}

const _rang = {'r': Color(0xFFD6455D), 'g': Color(0xFF2F9E6B), 'b': Color(0xFF3B73E0), 'y': Color(0xFFDD9A1F), 'w': Color(0xFF1B1030)};

class RangCard extends StatelessWidget {
  const RangCard(this.code, {super.key, this.dim = false, this.size = 58});
  final String code;
  final bool dim;
  final double size;
  @override
  Widget build(BuildContext context) {
    final v = code[1];
    final Widget face = switch (v) {
      'S' => Icon(Icons.block, size: size * .5), 'R' => Icon(Icons.sync, size: size * .5), 'D' => Text('+2', style: TextStyle(fontSize: size * .36, fontWeight: FontWeight.w700)), 'F' => Text('+4', style: TextStyle(fontSize: size * .36, fontWeight: FontWeight.w700)),
      'W' => Icon(Icons.auto_awesome, size: size * .5, color: C.gold), _ => Text(v, style: TextStyle(fontSize: size * .5, height: 1.2, fontWeight: FontWeight.w700)),
    };
    return Opacity(
      opacity: dim ? .45 : 1,
      child: Container(
        width: size, height: size * 1.45, padding: const EdgeInsets.all(5), decoration: BoxDecoration(color: _rang[code[0]], borderRadius: BorderRadius.circular(12), border: Border.all(color: Colors.white70, width: 1.5)),
        child: Container(alignment: Alignment.center, decoration: BoxDecoration(border: Border.all(color: Colors.white30), borderRadius: const BorderRadius.vertical(top: Radius.circular(30), bottom: Radius.circular(8))), child: face),
      ),
    );
  }
}

class CardsTable extends StatelessWidget {
  const CardsTable(this.st, {super.key, required this.hand, required this.myTurn, required this.move});
  final Doc st;

  /// My own cards.
  final List<String> hand;
  final bool myTurn;
  final Move move;
  @override
  Widget build(BuildContext context) {
    final t = context.t, top = st.s('top'), color = st.s('color');
    if (top.length < 2) return const SizedBox.shrink();
    bool ok(String c) => c[0] == 'w' || c[0] == color || c[1] == top[1];
    return Column(children: [
      Text(st.l('counts').join(' / '), style: const TextStyle(color: C.muted)),
      Expanded(child: Center(child: Container(padding: const EdgeInsets.all(14), decoration: BoxDecoration(borderRadius: BorderRadius.circular(24), border: Border.all(color: _rang[color] ?? C.line, width: 5)), child: RangCard(top, size: 96)))),
      if (myTurn) BusyButton(small: true, outlined: true, label: st.b('drew') ? t.pass : t.drawCard, onPressed: () => move({'t': st.b('drew') ? 'pass' : 'draw'})),
      SizedBox(
        height: 108,
        child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.all(10), children: [
          for (final (i, c) in hand.indexed)
            Padding(
              padding: const EdgeInsetsDirectional.only(end: 6),
              child: GestureDetector(
                onTap: !myTurn || !ok(c) ? null : () async {
                  String? pick;
                  if (c[0] == 'w') {
                    pick = await showDialog<String>(context: context, builder: (d) => AlertDialog(title: Text(t.chooseColor), content: Row(mainAxisAlignment: MainAxisAlignment.spaceEvenly, children: [for (final k in const ['r', 'g', 'b', 'y']) GestureDetector(onTap: () => Navigator.pop(d, k), child: CircleAvatar(radius: 24, backgroundColor: _rang[k]))])));
                    if (pick == null) return;
                  }
                  await move({'t': 'play', 'i': i, 'color': ?pick});
                },
                child: RangCard(c, dim: !myTurn || !ok(c)),
              ),
            ),
        ]),
      ),
    ]);
  }
}

class TruthTable extends StatelessWidget {
  const TruthTable(this.st, {super.key, required this.myTurn, required this.name, required this.move});
  final Doc st;
  final bool myTurn;
  final String name;
  final Move move;
  @override
  Widget build(BuildContext context) {
    final t = context.t, kind = st.s('kind');
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Text(name, style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w700, color: C.gold)), const SizedBox(height: 18),
          if (kind.isEmpty) ...[
            Text(t.chooseTruthDare, style: const TextStyle(color: C.muted)), const SizedBox(height: 18),
            Row(children: [Expanded(child: BusyButton(label: t.truth, onPressed: myTurn ? () => move({'t': 'choose', 'kind': 'truth'}) : null)), const SizedBox(width: 12), Expanded(child: BusyButton(label: t.dare, outlined: true, onPressed: myTurn ? () => move({'t': 'choose', 'kind': 'dare'}) : null))]),
          ] else ...[
            Panel(gradient: C.royal, padding: const EdgeInsets.all(24), child: Column(children: [Pill(kind == 'truth' ? t.truth : t.dare, gold: true), const SizedBox(height: 14), Text(prompt(kind, st.i('prompt'), context.urdu), textAlign: TextAlign.center, style: const TextStyle(fontSize: 18))])),
            const SizedBox(height: 18), if (myTurn) BusyButton(label: t.done, onPressed: () => move({'t': 'done'})),
          ],
        ]),
      ),
    );
  }
}
