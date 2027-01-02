import 'dart:math';

import 'package:flutter/scheduler.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/models.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import 'boards.dart' show DieFace, Move, ludoColors;
import 'carrom.dart';
import 'dishes.dart';
import 'games_api.dart';
import 'more_chance.dart' show PawPainter;

/// The board of one of the newer games at a table.
class BoardGame extends StatelessWidget {
  const BoardGame(this.g, {super.key, required this.me, required this.myTurn, required this.move});
  final GameTable g;
  final String me;
  final bool myTurn;
  final Move move;
  @override
  Widget build(BuildContext context) {
    final st = g.state, seat = max(0, st.l('players').indexOf(me));
    String name(int i) => g.player(st.l('players').elementAtOrNull(i) ?? '')?.person.name ?? '';
    return switch (g.mode) {
      'snakes' => _Snakes(st, seat: seat, myTurn: myTurn, move: move, name: name),
      'tictac' => _TicTac(st, seat: seat, myTurn: myTurn, move: move, name: name),
      'four' => _Four(st, seat: seat, myTurn: myTurn, move: move),
      'rps' => _Rps(st, myTurn: myTurn, move: move, name: name),
      'memory' => _Memory(st, myTurn: myTurn, move: move),
      'numbers' => _Numbers(st, myTurn: myTurn, move: move, name: name),
      'tambola' => _Tambola(st, ticket: g.hand, myTurn: myTurn, move: move, name: name),
      'carrom' => _Carrom(st, seat: seat, myTurn: myTurn, move: move),
      _ => _Squares(st, chess: g.mode == 'shatranj', seat: seat, myTurn: myTurn, move: move),
    };
  }
}

List<int> _ints(Object? v) => [for (final x in v as List? ?? const []) (x as num).toInt()];

/// The biggest square that fits, always from left to right.
class _Square extends StatelessWidget {
  const _Square({required this.builder, this.ratio = 1});
  final Widget Function(double width) builder;
  final double ratio;
  @override
  Widget build(BuildContext context) => Expanded(child: Padding(padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6), child: Center(child: Directionality(textDirection: TextDirection.ltr, child: AspectRatio(aspectRatio: ratio, child: LayoutBuilder(builder: (_, b) => builder(b.maxWidth)))))));
}

class _Spot extends StatelessWidget {
  const _Spot(this.color);
  final Color color;
  @override
  Widget build(BuildContext context) => DecoratedBox(decoration: BoxDecoration(shape: BoxShape.circle, color: color, border: Border.all(color: Colors.white, width: 2)));
}

class _Note extends StatelessWidget {
  const _Note(this.text, {this.good = false, this.lead});
  /// The person's own mark or colour.
  final Widget? lead;
  final String text;
  final bool good;
  @override
  Widget build(BuildContext context) => Padding(padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4), child: SizedBox(height: 22, child: FittedBox(fit: BoxFit.scaleDown, child: Row(children: [if (lead != null) ...[Text(context.t.youAre, style: const TextStyle(fontSize: 13.5, color: C.muted)), const SizedBox(width: 6), SizedBox(width: 20, height: 20, child: lead), const SizedBox(width: 12)], Text(text, style: TextStyle(fontSize: 13.5, fontWeight: good ? FontWeight.w600 : FontWeight.w400, color: good ? C.gold : C.cream))]))));
}

// ---- Saanp Seerhi

const snakeJumps = {4: 25, 13: 46, 33: 49, 42: 63, 50: 69, 62: 81, 74: 92, 27: 5, 40: 3, 43: 18, 54: 31, 66: 45, 76: 58, 89: 53, 99: 41};

/// The middle of a field, in fields from the top left. 1 is at the bottom left, and the rows turn.
Offset snakeSpot(int n) {
  if (n < 1) return const Offset(-.1, 9.5);
  final row = (n - 1) ~/ 10, k = (n - 1) % 10;
  return Offset((row.isEven ? k : 9 - k) + .5, 9.5 - row);
}

class _Snakes extends StatelessWidget {
  const _Snakes(this.st, {required this.seat, required this.myTurn, required this.move, required this.name});
  final Doc st;
  final int seat;
  final bool myTurn;
  final Move move;
  final String Function(int) name;
  @override
  Widget build(BuildContext context) {
    final t = context.t, pos = _ints(st.data['pos']), last = st.data['last'] is Map ? st.sub('last') : null, climbed = last != null && last.i('to') != last.i('step');
    return Column(children: [
      _Square(builder: (w) {
        final c = w / 10;
        return Stack(clipBehavior: Clip.none, children: [
          Positioned.fill(child: CustomPaint(painter: _SnakePainter())),
          for (final (i, n) in pos.indexed)
            AnimatedPositioned(
              duration: const Duration(milliseconds: 700), curve: Curves.easeInOut, left: snakeSpot(n).dx * c - c * .34 + (i % 2) * c * .22 - c * .1, top: snakeSpot(n).dy * c - c * .4 + (i ~/ 2) * c * .22 - c * .1, width: c * .68, height: c * .68,
              child: Semantics(label: '${name(i)} $n', child: DecoratedBox(decoration: BoxDecoration(shape: BoxShape.circle, gradient: RadialGradient(colors: [Color.lerp(ludoColors[i], Colors.white, .6)!, ludoColors[i]]), border: Border.all(color: Colors.white, width: 2), boxShadow: const [BoxShadow(blurRadius: 4)]))),
            ),
        ]);
      }),
      _Note(last == null ? t.howSnakes : climbed ? (last.i('to') > last.i('step') ? t.ladderUp(name(last.i('seat')), last.i('to')) : t.snakeDown(name(last.i('seat')), last.i('to'))) : t.movedTo(name(last.i('seat')), last.i('to')), good: climbed && last.i('to') > last.i('step'), lead: _Spot(ludoColors[seat])),
      Row(mainAxisAlignment: MainAxisAlignment.center, children: [DieFace(last?.i('dice') ?? 6, size: 46), const SizedBox(width: 16), BusyButton(label: t.roll, onPressed: myTurn ? () => move({'t': 'roll'}) : null)]),
      const SizedBox(height: 8),
    ]);
  }
}

class _SnakePainter extends CustomPainter {
  @override
  bool shouldRepaint(_SnakePainter old) => false;
  @override
  void paint(Canvas c, Size s) {
    final f = s.width / 10;
    c..save()..clipRRect(RRect.fromRectAndRadius(Offset.zero & s, Radius.circular(f * .4)));
    const shades = [Color(0xFFFDF0D0), Color(0xFFF6C9A8), Color(0xFFBFE3D0), Color(0xFFCBD3F5)];
    for (var n = 1; n <= 100; n++) {
      final o = snakeSpot(n) * f, r = Rect.fromCenter(center: o, width: f, height: f);
      c.drawRect(r, Paint()..color = n == 100 ? C.gold : shades[(n * 7 + n ~/ 10) % 4]);
      (TextPainter(text: TextSpan(text: '$n', style: TextStyle(fontSize: f * .27, height: 1, color: const Color(0xFF3B2A5A), fontWeight: FontWeight.w600, fontFamily: 'Poppins')), textDirection: TextDirection.ltr)..layout()).paint(c, r.topLeft + Offset(f * .07, f * .07));
    }
    for (final MapEntry(key: from, value: to) in snakeJumps.entries) {
      final a = snakeSpot(from) * f, b = snakeSpot(to) * f, d = b - a, side = Offset(-d.dy, d.dx) / d.distance;
      if (to > from) {
        final wood = Paint()..color = const Color(0xFF8A5422)..strokeWidth = f * .1..strokeCap = StrokeCap.round;
        for (final k in [-1, 1]) {
          c.drawLine(a + side * (k * f * .19), b + side * (k * f * .19), wood);
        }
        for (var i = 1, n = (d.distance / f * 2).round(); i < n; i++) {
          final m = a + d * (i / n);
          c.drawLine(m - side * (f * .19), m + side * (f * .19), wood..strokeWidth = f * .07);
        }
      } else {
        final color = const [Color(0xFF2F8F46), Color(0xFFB8322F), Color(0xFF6B3FA0), Color(0xFF1E7C8A)][from % 4], body = Path()..moveTo(a.dx, a.dy);
        for (var i = 1; i <= 24; i++) {
          final p = a + d * (i / 24) + side * (sin(i / 24 * pi * 4) * f * .34 * (1 - i / 30));
          body.lineTo(p.dx, p.dy);
        }
        Paint line(Color x, double w) => Paint()..color = x..style = PaintingStyle.stroke..strokeWidth = w..strokeCap = StrokeCap.round..strokeJoin = StrokeJoin.round;
        c..drawPath(body, line(Colors.black38, f * .3))..drawPath(body, line(color, f * .24))..drawPath(body, line(Colors.white38, f * .06))..drawCircle(a, f * .2, Paint()..color = color);
        for (final k in [-1, 1]) {
          c..drawCircle(a + side * (k * f * .09), f * .055, Paint()..color = Colors.white)..drawCircle(a + side * (k * f * .09), f * .028, Paint()..color = Colors.black);
        }
      }
    }
    c.restore();
  }
}

// ---- Tic Tac Toe and Chaar Ki Line

class _TicTac extends StatelessWidget {
  const _TicTac(this.st, {required this.seat, required this.myTurn, required this.move, required this.name});
  final Doc st;
  final int seat;
  final bool myTurn;
  final Move move;
  final String Function(int) name;
  @override
  Widget build(BuildContext context) {
    final t = context.t, cells = _ints(st.data['cells']), last = st.data['last'] is Map ? st.sub('last') : null, fresh = last != null && cells.every((c) => c == -1);
    // Between two rounds the finished board stays until somebody begins.
    final seen = fresh ? _ints(last.data['cells']) : cells, line = fresh ? _ints(last.data['line']) : const <int>[];
    return Column(children: [
      _Note(fresh ? (last.data['winner'] == null ? t.roundTie : t.roundWon(name(last.i('winner')))) : t.roundNo(st.i('round')), good: fresh, lead: CustomPaint(painter: _Mark(seat))),
      _Square(builder: (w) => GridView.count(crossAxisCount: 3, physics: const NeverScrollableScrollPhysics(), mainAxisSpacing: 8, crossAxisSpacing: 8, children: [
        for (final (i, c) in seen.indexed)
          GestureDetector(key: ValueKey('cell-$i'), onTap: myTurn && cells[i] == -1 ? () => move({'t': 'at', 'i': i}) : null, child: Opacity(opacity: fresh && !line.contains(i) ? .45 : 1, child: Container(
            decoration: BoxDecoration(color: C.card, borderRadius: BorderRadius.circular(18), border: Border.all(color: line.contains(i) ? C.gold : C.line, width: line.contains(i) ? 3 : 1.5)),
            child: c == -1 ? null : CustomPaint(painter: _Mark(c)),
          ))),
      ])),
      const SizedBox(height: 8),
    ]);
  }
}

class _Mark extends CustomPainter {
  _Mark(this.who);
  final int who;
  @override
  bool shouldRepaint(_Mark old) => old.who != who;
  @override
  void paint(Canvas c, Size s) {
    final r = s.width * .25, o = s.center(Offset.zero), p = Paint()..style = PaintingStyle.stroke..strokeWidth = s.width * .12..strokeCap = StrokeCap.round..color = who == 0 ? C.danger : const Color(0xFF6FC7FF);
    who == 0 ? (c..drawLine(o - Offset(r, r), o + Offset(r, r), p)..drawLine(o + Offset(r, -r), o + Offset(-r, r), p)) : c.drawCircle(o, r, p);
  }
}

class _Four extends StatelessWidget {
  const _Four(this.st, {required this.seat, required this.myTurn, required this.move});
  final Doc st;
  final int seat;
  final bool myTurn;
  final Move move;
  @override
  Widget build(BuildContext context) {
    final cells = _ints(st.data['cells']), line = _ints(st.data['line']), at = st.i('at');
    return Column(children: [
      _Note(context.t.howFour, lead: _Spot(seat == 0 ? const Color(0xFFD62F47) : const Color(0xFFE9A71D))),
      _Square(ratio: 7 / 6, builder: (w) => Container(
        padding: const EdgeInsets.all(6), decoration: BoxDecoration(borderRadius: BorderRadius.circular(18), gradient: const LinearGradient(colors: [Color(0xFF2F5FC4), Color(0xFF16306F)], begin: Alignment.topCenter, end: Alignment.bottomCenter)),
        child: Row(children: [
          for (var x = 0; x < 7; x++) Expanded(child: GestureDetector(key: ValueKey('column-$x'), behavior: HitTestBehavior.opaque, onTap: myTurn && cells[x] == -1 ? () => move({'t': 'at', 'i': x}) : null, child: Column(children: [
            for (var y = 0; y < 6; y++)
              Expanded(child: Padding(padding: const EdgeInsets.all(2.5), child: Center(child: AspectRatio(aspectRatio: 1, child: Builder(builder: (_) {
                final i = y * 7 + x, who = cells[i], win = line.contains(i);
                return AnimatedContainer(duration: const Duration(milliseconds: 300), decoration: BoxDecoration(shape: BoxShape.circle, color: who == -1 ? const Color(0xFF0B1433) : null, gradient: who == -1 ? null : RadialGradient(colors: who == 0 ? const [Color(0xFFFF9AA8), Color(0xFFD62F47)] : const [Color(0xFFFFF0B8), Color(0xFFE9A71D)]), border: Border.all(color: win || i == at ? Colors.white : Colors.black26, width: win ? 4 : 2)));
              }))))),
          ]))),
        ]),
      )),
    ]);
  }
}

// ---- Pathar Kaghaz Qainchi

class _Rps extends StatelessWidget {
  const _Rps(this.st, {required this.myTurn, required this.move, required this.name});
  final Doc st;
  final bool myTurn;
  final Move move;
  final String Function(int) name;
  @override
  Widget build(BuildContext context) {
    final t = context.t, last = st.data['last'] is Map ? st.sub('last') : null, picks = last == null ? const <int>[] : _ints(last.data['picks']), names = [t.stone, t.paper, t.scissors];
    return ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 8), children: [
      Panel(gradient: const LinearGradient(colors: [Color(0xFF3B3FA0), Color(0xFF12103A)]), child: Row(children: [
        for (var i = 0; i < 2; i++) ...[
          if (i == 1) Text('VS', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w700, color: C.gold.withValues(alpha: .9))),
          Expanded(child: Column(children: [
            SizedBox(height: 92, child: Center(child: picks.length > i ? PawArt(picks[i], size: 84) : const Icon(Icons.help_outline, size: 54, color: C.violet))),
            Text(name(i), maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12.5, color: last?.data['winner'] == i ? C.gold : Colors.white)),
          ])),
        ],
      ])),
      _Note(last == null ? t.howRps : last.data['winner'] == null ? t.roundTie : t.roundWon(name(last.i('winner'))), good: last?.data['winner'] != null),
      const SizedBox(height: 4),
      Text(st.i('chosen') == 1 ? t.otherChosen(name(0)) : t.roundNo(st.i('round')), textAlign: TextAlign.center, style: const TextStyle(fontSize: 12.5, color: C.muted)), const SizedBox(height: 10),
      Row(children: [
        for (final (i, n) in names.indexed) Expanded(child: Padding(padding: const EdgeInsets.symmetric(horizontal: 4), child: Opacity(opacity: myTurn ? 1 : .45, child: GestureDetector(key: ValueKey('pick-$i'), onTap: myTurn ? () => move({'t': 'at', 'i': i}) : null, child: Container(
          padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 6), decoration: BoxDecoration(color: C.card, borderRadius: BorderRadius.circular(18), border: Border.all(color: C.gold, width: 1.5)),
          child: Column(children: [PawArt(i, size: 60), const SizedBox(height: 6), FittedBox(child: Text(n, style: const TextStyle(fontWeight: FontWeight.w600)))]),
        ))))),
      ]),
    ]);
  }
}

/// Stone, paper or scissors, our own drawings.
class PawArt extends StatelessWidget {
  const PawArt(this.kind, {super.key, required this.size});
  final int kind;
  final double size;
  @override
  Widget build(BuildContext context) => Semantics(label: [context.t.stone, context.t.paper, context.t.scissors][kind], child: CustomPaint(size: Size.square(size), painter: PawPainter(kind)));
}

// ---- Yaad ke Card

const _pictures = ['samosa', 'mango', 'chai', 'apple', 'jalebi', 'grapes', 'biryani', 'banana', 'kebab', 'watermelon', 'gulab', 'orange'];

class _Memory extends StatelessWidget {
  const _Memory(this.st, {required this.myTurn, required this.move});
  final Doc st;
  final bool myTurn;
  final Move move;
  @override
  Widget build(BuildContext context) {
    final cards = _ints(st.data['cards']), owner = _ints(st.data['owner']), up = _ints(st.data['up']);
    return Column(children: [
      _Note(context.t.howMemory),
      _Square(ratio: 4 / 5.2, builder: (w) => GridView.count(crossAxisCount: 4, childAspectRatio: (w - 18) / 4 / ((w * 1.3 - 30) / 6), physics: const NeverScrollableScrollPhysics(), mainAxisSpacing: 6, crossAxisSpacing: 6, children: [
        for (final (i, c) in cards.indexed)
          GestureDetector(key: ValueKey('card-$i'), onTap: myTurn && owner[i] == -1 && (up.length == 2 || !up.contains(i)) ? () => move({'t': 'at', 'i': i}) : null, child: AnimatedSwitcher(
            duration: const Duration(milliseconds: 280), transitionBuilder: (w, a) => ScaleTransition(scale: a, child: w),
            child: Container(
              key: ValueKey(c), alignment: Alignment.center, padding: const EdgeInsets.all(5),
              decoration: BoxDecoration(color: c == -1 ? null : const Color(0xFFFFF6E2), gradient: c == -1 ? C.royal : null, borderRadius: BorderRadius.circular(12), border: Border.all(color: owner[i] >= 0 ? ludoColors[owner[i]] : up.contains(i) ? C.gold : C.violet, width: c == -1 ? 1 : 3)),
              child: c == -1 ? const Icon(Icons.auto_awesome, color: C.gold, size: 22) : FittedBox(child: DishArt(_pictures[c], size: 60)),
            ),
          )),
      ])),
    ]);
  }
}

// ---- Number Pakro

class _Numbers extends StatefulWidget {
  const _Numbers(this.st, {required this.myTurn, required this.move, required this.name});
  final Doc st;
  final bool myTurn;
  final Move move;
  final String Function(int) name;
  @override
  State<_Numbers> createState() => _NumbersState();
}

class _NumbersState extends State<_Numbers> {
  double _n = 50;
  @override
  Widget build(BuildContext context) {
    final t = context.t, st = widget.st, lo = st.i('lo'), hi = st.i('hi'), last = st.data['last'] is Map ? st.sub('last') : null, n = _n.round().clamp(lo, hi);
    Widget step(int d, IconData icon) => IconButton.filledTonal(onPressed: n + d < lo || n + d > hi ? null : () => setState(() => _n = (n + d).toDouble()), icon: Icon(icon));
    return ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 8), children: [
      Panel(gradient: const LinearGradient(colors: [Color(0xFF1F6A7A), Color(0xFF0A2230)]), child: Column(children: [
        Text(t.roundNo(st.i('round')), style: const TextStyle(fontSize: 12.5, color: C.cream)), const SizedBox(height: 4),
        FittedBox(child: Text('\u2066$lo – $hi\u2069', style: const TextStyle(fontSize: 38, height: 1.3, fontWeight: FontWeight.w700, color: C.gold))),
        Text(t.hiddenBetween, style: const TextStyle(fontSize: 12.5)),
      ])),
      const SizedBox(height: 6),
      _Note(last == null ? t.howNumbers : switch (last.i('way')) { 0 => t.numberFound(widget.name(last.i('seat')), last.i('n')), 1 => t.numberHigher(last.i('n')), _ => t.numberLower(last.i('n')) }, good: last?.i('way') == 0),
      Directionality(textDirection: TextDirection.ltr, child: Row(children: [step(-1, Icons.remove), Expanded(child: lo == hi ? const SizedBox(height: 48) : Slider(value: n.toDouble(), min: lo.toDouble(), max: hi.toDouble(), divisions: hi - lo, label: '$n', onChanged: (v) => setState(() => _n = v))), step(1, Icons.add)])),
      const SizedBox(height: 6), BusyButton(label: t.sayNumber(n), onPressed: widget.myTurn ? () => widget.move({'t': 'at', 'i': n}) : null),
    ]);
  }
}

// ---- Tambola

class _Tambola extends StatelessWidget {
  const _Tambola(this.st, {required this.ticket, required this.myTurn, required this.move, required this.name});
  final Doc st;
  final List<String> ticket;
  final bool myTurn;
  final Move move;
  final String Function(int) name;
  @override
  Widget build(BuildContext context) {
    final t = context.t, called = _ints(st.data['called']), prizes = st.m('prizes');
    return ListView(padding: const EdgeInsets.fromLTRB(12, 4, 12, 8), children: [
      Row(children: [
        Container(width: 74, height: 74, alignment: Alignment.center, decoration: const BoxDecoration(shape: BoxShape.circle, gradient: C.goldGradient), child: Text(called.isEmpty ? '?' : '${called.last}', style: const TextStyle(fontSize: 32, height: 1.2, fontWeight: FontWeight.w700, color: C.ink))), const SizedBox(width: 12),
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(t.numbersCalled(called.length), style: const TextStyle(fontSize: 12.5, color: C.muted)), const SizedBox(height: 4),
          FittedBox(child: Directionality(textDirection: TextDirection.ltr, child: Row(children: [for (final n in called.reversed.skip(1).take(6)) Padding(padding: const EdgeInsets.only(right: 5), child: CircleAvatar(radius: 15, backgroundColor: C.card, child: Text('$n', style: const TextStyle(fontSize: 12.5))))]))),
        ])),
        BusyButton(small: true, label: t.callNumber, onPressed: myTurn ? () => move({'t': 'draw'}) : null),
      ]),
      const SizedBox(height: 12),
      if (ticket.length == 27) Directionality(textDirection: TextDirection.ltr, child: Container(
        padding: const EdgeInsets.all(6), decoration: BoxDecoration(color: const Color(0xFFFFF6E2), borderRadius: BorderRadius.circular(14), border: Border.all(color: C.gold, width: 3)),
        child: GridView.count(crossAxisCount: 9, shrinkWrap: true, childAspectRatio: .78, physics: const NeverScrollableScrollPhysics(), mainAxisSpacing: 3, crossAxisSpacing: 3, children: [
          for (final n in ticket) Builder(builder: (_) {
            final hit = n != '0' && called.contains(int.parse(n));
            return Container(alignment: Alignment.center, decoration: BoxDecoration(color: n == '0' ? const Color(0xFFEBD9B4) : hit ? C.purple : Colors.white, borderRadius: BorderRadius.circular(6)), child: n == '0' ? null : FittedBox(child: Padding(padding: const EdgeInsets.all(3), child: Text(n, style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: hit ? Colors.white : C.ink)))));
          }),
        ]),
      )),
      const SizedBox(height: 10),
      for (final (k, label, points) in [('five', t.prizeFive, 1), ('top', t.prizeTop, 1), ('middle', t.prizeMiddle, 1), ('bottom', t.prizeBottom, 1), ('full', t.prizeFull, 3)])
        Padding(padding: const EdgeInsets.symmetric(vertical: 2.5), child: Row(children: [
          Icon(prizes[k] == null ? Icons.radio_button_unchecked : Icons.emoji_events, size: 18, color: prizes[k] == null ? C.muted : C.gold), const SizedBox(width: 8),
          Expanded(child: Text(label, style: const TextStyle(fontSize: 13))), Flexible(child: Text(prizes[k] == null ? plus(points) : _ints(prizes[k]).map(name).join(context.urdu ? '، ' : ', '), maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 13, color: prizes[k] == null ? C.muted : C.gold))),
        ])),
    ]);
  }
}

// ---- Shatranj and Draughts

class _Squares extends StatefulWidget {
  const _Squares(this.st, {required this.chess, required this.seat, required this.myTurn, required this.move});
  final Doc st;
  final bool chess, myTurn;
  final int seat;
  final Move move;
  @override
  State<_Squares> createState() => _SquaresState();
}

class _SquaresState extends State<_Squares> {
  int? _from;
  @override
  void didUpdateWidget(_Squares old) {
    super.didUpdateWidget(old);
    if (old.st.s('board') != widget.st.s('board') || !widget.myTurn) _from = null;
  }

  @override
  Widget build(BuildContext context) {
    final t = context.t, st = widget.st, board = st.s('board'), moves = [for (final m in st.l('moves')) (from: int.parse(m.split('-').first), to: int.parse(m.split('-').last))], last = _ints(st.data['last']), check = st.data['check'];
    final can = {for (final m in moves) m.from}, targets = {for (final m in moves) if (m.from == _from) m.to};
    void tap(int i) {
      if (!widget.myTurn) return;
      if (_from != null && targets.contains(i)) {
        final from = _from!;
        setState(() => _from = null);
        widget.move({'t': 'at', 'i': from, 'to': i});
      } else {
        setState(() => _from = can.contains(i) && i != _from ? i : null);
      }
    }

    return Column(children: [
      _Note(check is num ? t.check : widget.chess ? t.howShatranj : t.howDraughts, good: check is num),
      _Square(builder: (w) => Container(
        decoration: BoxDecoration(border: Border.all(color: const Color(0xFF6A4423), width: 6), borderRadius: BorderRadius.circular(10)), clipBehavior: Clip.antiAlias,
        child: GridView.count(crossAxisCount: 8, physics: const NeverScrollableScrollPhysics(), children: [
          for (var k = 0; k < 64; k++)
            Builder(builder: (_) {
              // Everybody sees the own side at the bottom.
              final i = widget.seat == 1 ? 63 - k : k, dark = (i % 8 + i ~/ 8).isOdd, piece = board.length > i ? board[i] : '.', target = targets.contains(i);
              return GestureDetector(key: ValueKey('square-$i'), onTap: () => tap(i), child: ColoredBox(
                color: i == _from ? C.gold : check == i ? C.danger : last.contains(i) ? const Color(0xFFD9C36A) : dark ? const Color(0xFF9A6A3C) : const Color(0xFFF3DDB5),
                child: Stack(children: [
                  if (piece != '.') Positioned.fill(child: Semantics(label: piece, child: CustomPaint(painter: widget.chess ? _Chessman(piece) : _Draught(piece)))),
                  if (target) Center(child: FractionallySizedBox(widthFactor: piece == '.' ? .34 : .94, heightFactor: piece == '.' ? .34 : .94, child: DecoratedBox(decoration: BoxDecoration(shape: BoxShape.circle, color: piece == '.' ? const Color(0xCC2FA56D) : null, border: Border.all(color: const Color(0xCC2FA56D), width: 3))))),
                  if (!widget.chess && widget.myTurn && _from == null && can.contains(i)) Positioned.fill(child: Padding(padding: const EdgeInsets.all(2), child: DecoratedBox(decoration: BoxDecoration(shape: BoxShape.circle, border: Border.all(color: C.ok, width: 2.5))))),
                ]),
              ));
            }),
        ]),
      )),
    ]);
  }
}

class _Draught extends CustomPainter {
  _Draught(this.piece);
  final String piece;
  @override
  bool shouldRepaint(_Draught old) => old.piece != piece;
  @override
  void paint(Canvas c, Size s) {
    c.scale(s.width / 100);
    final white = piece.toLowerCase() == 'w', edge = white ? const Color(0xFFB9A98A) : const Color(0xFF3B0D14), body = white ? const Color(0xFFFFF8EA) : const Color(0xFF9C2233);
    c..drawCircle(const Offset(50, 54), 39, Paint()..color = edge)..drawCircle(const Offset(50, 48), 39, Paint()..color = body);
    for (final r in [29.0, 19.0]) {
      c.drawCircle(const Offset(50, 48), r, Paint()..color = edge.withValues(alpha: .55)..style = PaintingStyle.stroke..strokeWidth = 3);
    }
    if (piece == piece.toUpperCase()) c.drawPath(Path()..moveTo(28, 62)..lineTo(24, 34)..lineTo(38, 46)..lineTo(50, 26)..lineTo(62, 46)..lineTo(76, 34)..lineTo(72, 62)..close(), Paint()..color = const Color(0xFFF3B62B));
  }
}

/// Our own chess pieces.
class _Chessman extends CustomPainter {
  _Chessman(this.piece);
  final String piece;
  @override
  bool shouldRepaint(_Chessman old) => old.piece != piece;
  @override
  void paint(Canvas c, Size s) {
    c.scale(s.width / 100);
    final white = piece == piece.toUpperCase(), p = Path();
    void base(double w) => p..addRRect(RRect.fromRectAndRadius(Rect.fromLTRB(50 - w, 80, 50 + w, 92), const Radius.circular(4)))..addRRect(RRect.fromRectAndRadius(Rect.fromLTRB(56 - w, 73, 44 + w, 81), const Radius.circular(4)));
    void waist(double top, double narrow, double wide) => p..moveTo(50 - narrow, top)..quadraticBezierTo(50 - narrow, 62, 50 - wide, 75)..lineTo(50 + wide, 75)..quadraticBezierTo(50 + narrow, 62, 50 + narrow, top)..close();
    switch (piece.toLowerCase()) {
      case 'p':
        base(24);
        waist(44, 8, 17);
        p..addOval(Rect.fromCircle(center: const Offset(50, 34), radius: 14))..addOval(const Rect.fromLTRB(34, 43, 66, 51));
      case 'r':
        base(29);
        p..addRect(const Rect.fromLTRB(33, 38, 67, 75))..addPath(Path()..moveTo(26, 14)..lineTo(36, 14)..lineTo(36, 22)..lineTo(45, 22)..lineTo(45, 14)..lineTo(55, 14)..lineTo(55, 22)..lineTo(64, 22)..lineTo(64, 14)..lineTo(74, 14)..lineTo(74, 33)..lineTo(67, 40)..lineTo(33, 40)..lineTo(26, 33)..close(), Offset.zero);
      case 'n':
        base(29);
        p.addPath(Path()..moveTo(30, 75)..cubicTo(30, 56, 48, 52, 47, 42)..lineTo(30, 52)..lineTo(20, 46)..lineTo(24, 36)..lineTo(38, 20)..lineTo(38, 8)..lineTo(50, 16)..cubicTo(74, 18, 80, 48, 72, 75)..close(), Offset.zero);
      case 'b':
        base(28);
        waist(52, 9, 20);
        p..addOval(const Rect.fromLTRB(33, 18, 67, 54))..addOval(Rect.fromCircle(center: const Offset(50, 13), radius: 6))..addOval(const Rect.fromLTRB(31, 50, 69, 58));
      case 'q':
        base(31);
        waist(50, 14, 23);
        p.addPath(Path()..moveTo(30, 54)..lineTo(16, 22)..lineTo(34, 38)..lineTo(36, 14)..lineTo(46, 36)..lineTo(50, 10)..lineTo(54, 36)..lineTo(64, 14)..lineTo(66, 38)..lineTo(84, 22)..lineTo(70, 54)..close(), Offset.zero);
        for (final o in const [Offset(16, 20), Offset(36, 12), Offset(50, 8), Offset(64, 12), Offset(84, 20)]) {
          p.addOval(Rect.fromCircle(center: o, radius: 5));
        }
      default:
        base(31);
        waist(50, 14, 23);
        p..addPath(Path()..moveTo(32, 54)..cubicTo(8, 30, 40, 22, 50, 36)..cubicTo(60, 22, 92, 30, 68, 54)..close(), Offset.zero)..addRect(const Rect.fromLTRB(46, 6, 54, 34))..addRect(const Rect.fromLTRB(38, 13, 62, 21));
    }
    c..drawPath(p, Paint()..color = white ? const Color(0xFF4A2E14) : const Color(0xFFF7E3C0)..style = PaintingStyle.stroke..strokeWidth = 6..strokeJoin = StrokeJoin.round)
      ..drawPath(p, Paint()..shader = LinearGradient(colors: white ? const [Colors.white, Color(0xFFF1E2C6)] : const [Color(0xFF5A3A78), Color(0xFF1B1030)], begin: Alignment.topCenter, end: Alignment.bottomCenter).createShader(const Rect.fromLTWH(0, 0, 100, 100)));
    if (piece.toLowerCase() == 'n') c.drawCircle(const Offset(41, 30), 3.4, Paint()..color = white ? const Color(0xFF4A2E14) : const Color(0xFFF7E3C0));
  }
}

// ---- Carrom

class _Carrom extends StatefulWidget {
  const _Carrom(this.st, {required this.seat, required this.myTurn, required this.move});
  final Doc st;
  final int seat;
  final bool myTurn;
  final Move move;
  @override
  State<_Carrom> createState() => _CarromState();
}

class _CarromState extends State<_Carrom> with SingleTickerProviderStateMixin {
  late final Ticker _ticker = createTicker(_tick);
  List<List<Coin>> _frames = const [];
  int _at = 0;
  double _x = 500, _power = 55;

  /// In tenths of a degree: 900 is straight ahead.
  int _angle = 900;

  static List<Coin> _coins(Object? v) => [for (final c in v as List? ?? const []) (x: ((c as List)[0] as num).toDouble(), y: (c[1] as num).toDouble(), kind: '${c[2]}')];
  void _tick(Duration d) {
    final at = d.inMilliseconds * 60 ~/ 1000;
    if (at >= _frames.length) _ticker.stop();
    setState(() => _at = min(at, _frames.length));
  }

  @override
  void didUpdateWidget(_Carrom old) {
    super.didUpdateWidget(old);
    if (old.st.i('shots') == widget.st.i('shots') || widget.st.data['last'] is! Map) return;
    final last = widget.st.sub('last');
    _frames = shoot(_coins(last.data['before']), last.i('seat'), last.i('x'), last.i('a'), last.i('p')).frames;
    _at = 0;
    _ticker..stop()..start();
  }

  @override
  void dispose() {
    _ticker.dispose();
    super.dispose();
  }

  void _aim(Offset at, double w) {
    final dx = at.dx / w * carromBoard - _x, dy = carromBoard - carromLine - at.dy / w * carromBoard;
    setState(() => _angle = (atan2(max(dy, 1), dx) * 1800 / pi).round().clamp(50, 1750));
  }

  @override
  Widget build(BuildContext context) {
    final t = context.t, st = widget.st, got = _ints(st.data['got']), moving = _ticker.isActive && _at < _frames.length, coins = turned(moving ? _frames[_at] : _coins(st.data['coins']), widget.seat), mine = widget.myTurn && !moving, x = _x.round(), ok = canPlace(coins, x);
    return Column(children: [
      _Note('${widget.seat == 0 ? t.youAreWhite : t.youAreBlack} · ${got.elementAtOrNull(widget.seat) ?? 0}/9'),
      _Square(builder: (w) => GestureDetector(
        key: const ValueKey('carrom-board'), onTapDown: mine ? (d) => _aim(d.localPosition, w) : null, onPanUpdate: mine ? (d) => _aim(d.localPosition, w) : null,
        child: CustomPaint(size: Size.square(w), painter: _CarromPainter(coins, striker: mine ? x.toDouble() : null, angle: _angle, power: _power, ok: ok)),
      )),
      Directionality(textDirection: TextDirection.ltr, child: Padding(padding: const EdgeInsets.symmetric(horizontal: 14), child: Row(children: [
        const Icon(Icons.swap_horiz, color: C.cream, size: 20), Expanded(child: SizedBox(height: 34, child: Slider(key: const ValueKey('carrom-place'), value: _x, min: 170, max: 830, onChanged: mine ? (v) => setState(() => _x = v) : null))),
        const Icon(Icons.bolt, color: C.gold, size: 20), Expanded(child: SizedBox(height: 34, child: Slider(key: const ValueKey('carrom-power'), value: _power, min: 5, max: 100, onChanged: mine ? (v) => setState(() => _power = v) : null))),
      ]))),
      Padding(padding: const EdgeInsets.fromLTRB(16, 0, 16, 6), child: Row(children: [
        Expanded(child: Text(mine && !ok ? t.coinInWay : t.howCarrom, maxLines: 2, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 11.5, color: mine && !ok ? C.danger : C.muted))), const SizedBox(width: 10),
        BusyButton(small: true, label: t.shoot, onPressed: mine && ok ? () => widget.move({'t': 'shoot', 'x': x, 'a': _angle, 'p': _power.round()}) : null),
      ])),
    ]);
  }
}

class _CarromPainter extends CustomPainter {
  _CarromPainter(this.coins, {required this.striker, required this.angle, required this.power, required this.ok});
  final List<Coin> coins;
  final double? striker;
  final int angle;
  final double power;
  final bool ok;
  @override
  bool shouldRepaint(_CarromPainter old) => true;
  @override
  void paint(Canvas c, Size s) {
    c.scale(s.width / 1000);
    const all = Rect.fromLTWH(0, 0, 1000, 1000);
    c..drawRRect(RRect.fromRectAndRadius(all.inflate(14), const Radius.circular(40)), Paint()..color = const Color(0xFF5A2F14))
      ..drawRRect(RRect.fromRectAndRadius(all, const Radius.circular(26)), Paint()..shader = const RadialGradient(colors: [Color(0xFFF7DDA8), Color(0xFFE2B873)]).createShader(all));
    final line = Paint()..style = PaintingStyle.stroke..strokeWidth = 4..color = const Color(0xFF6A3A1A), red = Paint()..color = const Color(0xFFC63B3B);
    for (var q = 0; q < 4; q++) {
      c..save()..translate(500, 500)..rotate(q * pi / 2)..translate(-500, -500)
        ..drawLine(const Offset(170, 832), const Offset(830, 832), line)..drawLine(const Offset(170, 868), const Offset(830, 868), line)
        ..drawCircle(const Offset(170, 850), 18, red)..drawCircle(const Offset(830, 850), 18, red)..drawLine(const Offset(250, 750), const Offset(110, 890), line)
        ..drawCircle(const Offset(carromPocket + 10, carromPocket + 10), 44, Paint()..color = const Color(0xFF1B0F08))..restore();
    }
    c..drawCircle(const Offset(500, 500), 110, line)..drawCircle(const Offset(500, 500), 24, line);
    void disc(Offset o, double r, List<Color> colors, Color ring) => c..drawCircle(o + const Offset(3, 5), r, Paint()..color = Colors.black38)..drawCircle(o, r, Paint()..shader = RadialGradient(colors: colors).createShader(Rect.fromCircle(center: o, radius: r)))..drawCircle(o, r * .62, Paint()..style = PaintingStyle.stroke..strokeWidth = 3..color = ring);
    for (final k in coins) {
      final o = Offset(k.x, k.y);
      switch (k.kind) {
        case 'w': disc(o, coinSize, const [Color(0xFFFFFDF4), Color(0xFFE9D5A6)], const Color(0xFFB08A4A));
        case 'b': disc(o, coinSize, const [Color(0xFF5A4A44), Color(0xFF16100E)], const Color(0xFF9A8A80));
        case 'q': disc(o, coinSize, const [Color(0xFFFF7A8A), Color(0xFFB8142E)], Colors.white);
        default: disc(o, strikerSize, const [Color(0xFFDDF3FF), Color(0xFF4AA3E8)], C.gold);
      }
    }
    if (striker case final x?) {
      final from = Offset(x, carromBoard - carromLine), d = Offset(cos(angle * pi / 1800), -sin(angle * pi / 1800));
      disc(from, strikerSize, ok ? const [Color(0xFFDDF3FF), Color(0xFF4AA3E8)] : const [Color(0xFFFFC2CB), Color(0xFFE0455C)], C.gold);
      for (var k = 2; k < 4 + power / 7; k++) {
        c.drawCircle(from + d * (k * 34), 6, Paint()..color = const Color(0xFF7B3FF2).withValues(alpha: .85));
      }
    }
  }
}
