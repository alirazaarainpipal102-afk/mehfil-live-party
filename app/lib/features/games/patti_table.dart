import 'dart:async';
import 'dart:math';

import 'package:material_ui/material_ui.dart';

import '../../core/models.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../live/live_api.dart';
import '../membership/look.dart' show FramedAvatar;
import 'boards.dart' show Move;
import 'games_api.dart';
import 'patti.dart';

/// The three tables: a small coffee table, a table with proper chairs, and a royal one with cakes.
({List<Color> cloth, Color rim, List<Color> chair, String how}) pattiLook(BuildContext c, String mode) => switch (mode) {
  'simple' => (cloth: const [Color(0xFFB9824C), Color(0xFF6B4020)], rim: const Color(0xFF4A2A14), chair: const [Color(0xFF8A6A4A), Color(0xFF4C3722)], how: c.t.pattiSimpleHow),
  'plus' => (cloth: const [Color(0xFF8A2F78), Color(0xFF32103F)], rim: const Color(0xFFF3C04B), chair: const [Color(0xFFB48A2E), Color(0xFF5A2A6B)], how: c.t.pattiPlusHow),
  _ => (cloth: const [Color(0xFF1F7A54), Color(0xFF0C3D2A)], rim: const Color(0xFF8A5A2B), chair: const [Color(0xFF9C2F45), Color(0xFF4E1424)], how: c.t.pattiProHow),
};

/// The table seen from above, with what stands on it.
class PattiSurface extends StatelessWidget {
  const PattiSurface(this.mode, {super.key});
  final String mode;
  @override
  Widget build(BuildContext context) => CustomPaint(size: Size.infinite, painter: _Surface(mode, pattiLook(context, mode)));
}

class _Surface extends CustomPainter {
  _Surface(this.mode, this.look);
  final String mode;
  final ({List<Color> cloth, Color rim, List<Color> chair, String how}) look;
  @override
  bool shouldRepaint(_Surface old) => old.mode != mode;

  @override
  void paint(Canvas c, Size s) {
    final all = Offset.zero & s, rim = s.shortestSide * .045, cloth = all.deflate(rim * 1.6);
    c.drawOval(all.shift(Offset(0, rim)).inflate(rim * .5), Paint()..color = Colors.black45..maskFilter = const MaskFilter.blur(BlurStyle.normal, 12));
    c.drawOval(all, Paint()..shader = LinearGradient(colors: [Color.lerp(look.rim, Colors.white, .35)!, look.rim, Color.lerp(look.rim, Colors.black, .4)!], begin: Alignment.topLeft, end: Alignment.bottomRight).createShader(all));
    c.drawOval(cloth, Paint()..shader = RadialGradient(colors: look.cloth, radius: .75).createShader(cloth));
    c.save();
    c.clipPath(Path()..addOval(cloth));
    if (mode == 'simple') {
      // Rings in the wood.
      for (var i = 1; i < 9; i++) {
        c.drawOval(Rect.fromCenter(center: cloth.center.translate(cloth.width * .06, 0), width: cloth.width * i * .14, height: cloth.height * i * .15), Paint()..style = PaintingStyle.stroke..strokeWidth = 1.2..color = Colors.black.withValues(alpha: .13));
      }
    } else {
      c.drawOval(cloth.deflate(rim * 1.4), Paint()..style = PaintingStyle.stroke..strokeWidth = 1.5..color = (mode == 'plus' ? C.gold : Colors.white).withValues(alpha: .4));
    }
    c.restore();
    final u = min(s.shortestSide, 230) / 100;
    void at(double x, double y, void Function() draw) {
      c..save()..translate(all.center.dx + x * s.width, all.center.dy + y * s.height)..scale(u);
      draw();
      c.restore();
    }

    if (mode == 'simple') {
      at(-.27, 0, () => _cup(c));
      at(.27, 0, () => _cup(c));
    }
    if (mode == 'plus') {
      at(-.27, .06, () => _cake(c));
      at(.27, .06, () => _cake(c));
    }
  }

  void _cup(Canvas c) {
    void dot(double r, int v) => c.drawCircle(Offset.zero, r, Paint()..color = Color(0xFF000000 | v));
    dot(9.5, 0xE9DFCF);
    dot(8.2, 0xFFFFFF);
    c.drawLine(const Offset(5, 0), const Offset(10.5, -3.5), Paint()..color = Colors.white..strokeWidth = 2.4..strokeCap = StrokeCap.round);
    dot(6, 0xF6EEE0);
    dot(4.9, 0x5B3318);
    c.drawArc(Rect.fromCircle(center: Offset.zero, radius: 2.6), .3, 4.2, false, Paint()..style = PaintingStyle.stroke..strokeWidth = 1.2..color = const Color(0xFFD9B88A));
  }

  void _cake(Canvas c) {
    Paint p(int v) => Paint()..color = Color(0xFF000000 | v);
    void tier(double w, double y, double h, int side) {
      c..drawRRect(RRect.fromRectAndRadius(Rect.fromLTWH(-w / 2, y, w, h), const Radius.circular(1.6)), p(side))..drawOval(Rect.fromCenter(center: Offset(0, y), width: w, height: w * .26), p(0xFFF4E6));
      for (var i = 0; i < 5; i++) {
        c.drawCircle(Offset(-w / 2 + w * (i + .5) / 5, y + w * .1), w * .075, p(0xFFF4E6));
      }
    }

    c.drawOval(Rect.fromCenter(center: const Offset(0, 9), width: 25, height: 7), p(0xF3C04B));
    tier(20, 2, 7, 0xE86A92);
    tier(14, -5, 7, 0xF9B4C8);
    tier(8, -11, 6, 0xE86A92);
    c.drawCircle(const Offset(0, -13), 1.9, p(0xD6243F));
  }
}

/// A Teen Patti table with up to five players. My own seat is always at the bottom.
class PattiTable extends StatefulWidget {
  const PattiTable(this.g, {super.key, required this.me, required this.myTurn, required this.photo, required this.onPerson, required this.move});
  final GameTable g;
  final String me;
  final bool myTurn;

  /// The address of a picture on our server.
  final String Function(String path) photo;
  final void Function(Person) onPerson;
  final Move move;
  @override
  State<PattiTable> createState() => _PattiState();
}

class _PattiState extends State<PattiTable> with TickerProviderStateMixin {
  /// The pot on its way to the winner, and the announcement.
  late final _won = AnimationController(vsync: this, duration: const Duration(milliseconds: 3600), value: 1);
  late final _time = Timer.periodic(const Duration(milliseconds: 200), (_) => setState(() {}));
  double _whole = 1;
  GameTable get g => widget.g;
  double get _left => (g.ends?.difference(DateTime.now()).inMilliseconds ?? 0).clamp(0, 1 << 31) / 1000;

  @override
  void initState() {
    super.initState();
    _time;
    _whole = max(1, _left);
  }

  @override
  void didUpdateWidget(PattiTable old) {
    super.didUpdateWidget(old);
    if (old.g.version == g.version) return;
    if (old.g.turn != g.turn || _left > _whole) _whole = max(1, _left);
    final last = g.state.sub('last').i('hand');
    if (last > 0 && last != old.g.state.sub('last').i('hand')) unawaited(_won.forward(from: 0));
  }

  @override
  void dispose() {
    _time.cancel();
    _won.dispose();
    super.dispose();
  }

  String _name(int seat) => g.player(g.state.l('players').elementAtOrNull(seat) ?? '')?.person.name ?? '';

  @override
  Widget build(BuildContext context) {
    final t = context.t, st = g.state, ids = st.l('players'), n = ids.length, first = max(0, ids.indexOf(widget.me)), look = pattiLook(context, g.mode);
    if (n == 0) return const SizedBox.shrink();
    final seen = st.l('seen'), packed = st.l('packed'), last = st.data['last'] is Map ? st.sub('last') : null;
    return Column(children: [
      Expanded(child: LayoutBuilder(builder: (_, box) {
        const w = 92.0, h = 112.0;
        final cx = box.maxWidth / 2, cy = box.maxHeight / 2, rx = cx - w / 2 - 2, ry = max(0.0, cy - h / 2);
        Offset seat(int i) {
          final a = 2 * pi * ((i - first + n) % n) / n;
          return Offset(cx - rx * sin(a), cy + ry * cos(a));
        }

        final across = min(box.maxWidth - 60, 330.0), down = min(box.maxHeight - h * .8, g.mode == 'simple' ? across * .9 : across * 1.05);
        return Stack(clipBehavior: Clip.none, children: [
          Positioned(left: cx - across / 2, top: cy - down / 2, width: across, height: max(60, down), child: PattiSurface(g.mode)),
          Positioned.fill(child: Center(child: Column(mainAxisSize: MainAxisSize.min, children: [
            Text(t.handOf(st.i('hand'), st.i('hands')), style: const TextStyle(fontSize: 11, color: C.cream)), Text(t.pot, style: const TextStyle(fontSize: 11.5, color: C.cream)),
            TweenAnimationBuilder(tween: Tween(end: st.i('pot').toDouble()), duration: const Duration(milliseconds: 400), builder: (_, v, _) => Chips(v.round(), size: 21, color: Colors.white)),
            Text(t.bootIs(full(st.i('boot'))), style: const TextStyle(fontSize: 10.5, color: C.cream)),
          ]))),
          for (final (i, id) in ids.indexed)
            if (g.player(id) case final p?)
              Positioned(left: seat(i).dx - w / 2, top: seat(i).dy - h / 2, width: w, height: h, child: _Seat(
                p.person, photo: widget.photo(p.person.photo), colors: look.chair, royal: g.mode == 'plus', stool: g.mode == 'simple', stack: int.tryParse(st.l('stacks')[i]) ?? 0, dealer: st.i('dealer') == i, onTap: () => widget.onPerson(p.person),
                left: st.i('turn') == i ? (_left / _whole).clamp(0, 1) : null, state: p.out ? t.leftGame : packed[i] == 'true' ? t.packed : seen[i] == 'true' ? t.seenCards : t.blind,
                active: !p.out && packed[i] != 'true', cards: id != widget.me && !p.out && packed[i] != 'true',
              )),
          if (last != null) Positioned.fill(child: IgnorePointer(child: AnimatedBuilder(animation: _won, builder: (_, _) => _won.isCompleted ? const SizedBox.shrink() : _celebrate(last, seat, Offset(cx, cy))))),
        ]);
      })),
      if (last != null) _LastHand(g, last),
      if (ids.contains(widget.me)) _mine(st, ids.indexOf(widget.me), packed),
    ]);
  }

  /// The chips fly from the pot to the winner while the name appears.
  Widget _celebrate(Doc last, Offset Function(int) seat, Offset middle) {
    final winners = last.l('winners').map(int.parse).toList(), v = _won.value, fade = v > .85 ? (1 - v) / .15 : 1.0;
    return Stack(clipBehavior: Clip.none, children: [
      for (final w in winners) for (var k = 0; k < 9; k++) () {
        final f = Curves.easeInOutCubic.transform(((v - .22 - k * .025) / .32).clamp(0, 1)), start = middle + Offset(cos(k * .7) * 22, sin(k * .7) * 14), o = Offset.lerp(start, seat(w), f)!;
        return Positioned(left: o.dx - 9, top: o.dy - 9 - sin(f * pi) * 26, child: Opacity(opacity: f >= 1 ? 0 : 1, child: const Icon(Icons.trip_origin, size: 18, color: C.gold)));
      }(),
      Center(child: Opacity(opacity: fade, child: Transform.scale(scale: Curves.elasticOut.transform((v / .3).clamp(0, 1)), child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12), decoration: BoxDecoration(gradient: C.goldGradient, borderRadius: BorderRadius.circular(20), boxShadow: const [BoxShadow(color: C.gold, blurRadius: 26)]),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          const Icon(Icons.emoji_events, color: C.ink, size: 30), Text(context.t.winsPot(winners.map(_name).join(context.urdu ? '، ' : ', ')), textAlign: TextAlign.center, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700, color: C.ink)),
          Text(plus(last.i('pot')), style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: C.ink)),
        ]),
      )))),
    ]);
  }

  Widget _mine(Doc st, int seat, List<String> packed) {
    final t = context.t, iSee = g.hand.isNotEmpty, inHand = packed[seat] != 'true', on = widget.myTurn, cost = st.i('cost'), raise = st.data['raise'] is num ? st.i('raise') : null, side = st.data['side'] is num, show = st.b('canShow');
    final ask = st.data['ask'] is Map ? st.sub('ask') : null, secret = g.d.data['secret'] is Map ? g.d.sub('secret') : null;
    final Widget actions;
    if (ask != null) {
      actions = SizedBox(height: 86, child: on
          ? Column(mainAxisAlignment: MainAxisAlignment.center, children: [
              Text(t.sideAsked(_name(ask.i('from'))), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600)), const SizedBox(height: 6),
              Row(children: [Expanded(child: _Act(t.sideNo, null, C.danger, () => widget.move({'t': 'decline'}))), const SizedBox(width: 8), Expanded(child: _Act(t.sideYes, null, C.ok, () => widget.move({'t': 'accept'})))]),
            ])
          : Center(child: Text(t.sideWaits(_name(ask.i('from')), _name(ask.i('to'))), textAlign: TextAlign.center, style: const TextStyle(color: C.cream))));
    } else {
      final buttons = [
        _Act(t.pack, null, C.danger, on ? () => widget.move({'t': 'pack'}) : null),
        _Act(t.blindBet, on && !iSee ? cost : null, const Color(0xFF9BE7FF), on && !iSee ? () => widget.move({'t': 'chaal', 'raise': false}) : null),
        _Act(t.chaal, on && iSee ? cost : null, C.ok, on && iSee ? () => widget.move({'t': 'chaal', 'raise': false}) : null),
        _Act(t.sideShow, on && side ? cost : null, C.violet, on && side ? () => widget.move({'t': 'side'}) : null),
        _Act(t.showCards, on && show ? cost : null, C.cream, on && show ? () => widget.move({'t': 'show'}) : null),
        _Act(t.raiseIt, on ? raise : null, C.gold, on && raise != null ? () => widget.move({'t': 'chaal', 'raise': true}) : null),
      ];
      actions = Column(children: [
        for (var r = 0; r < 6; r += 3) Padding(padding: EdgeInsets.only(top: r == 0 ? 0 : 6), child: Row(children: [for (var k = r; k < r + 3; k++) ...[if (k > r) const SizedBox(width: 6), Expanded(child: buttons[k])]])),
      ]);
    }
    return Padding(padding: const EdgeInsets.fromLTRB(12, 6, 12, 8), child: Column(children: [
      if (secret != null) Padding(padding: const EdgeInsets.only(bottom: 6), child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
        Flexible(child: Text(t.sideCards(_name(secret.i('seat'))), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: C.cream))), const SizedBox(width: 6), for (final x in secret.l('cards')) PattiCard(x, width: 20),
      ])),
      SizedBox(height: 62, child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
        if (inHand) for (var i = 0; i < 3; i++) Padding(padding: const EdgeInsets.symmetric(horizontal: 3), child: AnimatedSwitcher(
          duration: const Duration(milliseconds: 350), transitionBuilder: (w, a) => ScaleTransition(scale: a, child: w), child: PattiCard(iSee ? g.hand[i] : '', key: ValueKey(iSee ? g.hand[i] : 'back$i'), width: 42),
        ))
        else Flexible(child: Text(t.nextHandWait, textAlign: TextAlign.center, style: const TextStyle(color: C.muted))),
        if (on && ask == null && !iSee) Flexible(child: Padding(padding: const EdgeInsetsDirectional.only(start: 10), child: FittedBox(child: OutlinedButton.icon(onPressed: () => widget.move({'t': 'see'}), icon: const Icon(Icons.visibility, size: 18), label: Text(t.seeCards))))),
      ])),
      const SizedBox(height: 8), actions,
    ]));
  }
}

class _Act extends StatelessWidget {
  const _Act(this.label, this.cost, this.color, this.onTap);
  final String label;
  final int? cost;
  final Color color;
  final VoidCallback? onTap;
  @override
  Widget build(BuildContext context) => FilledButton(
    onPressed: onTap,
    style: FilledButton.styleFrom(minimumSize: const Size(48, 40), maximumSize: const Size(double.infinity, 40), tapTargetSize: MaterialTapTargetSize.shrinkWrap, padding: const EdgeInsets.symmetric(horizontal: 6), backgroundColor: color, foregroundColor: C.ink),
    child: FittedBox(child: Row(mainAxisSize: MainAxisSize.min, children: [Text(label, style: const TextStyle(fontSize: 14, height: 1.3)), if (cost != null) Text(' ${full(cost!)}', style: const TextStyle(fontSize: 13, height: 1.3, fontWeight: FontWeight.w700))])),
  );
}

class _Seat extends StatelessWidget {
  const _Seat(this.person, {required this.photo, required this.colors, required this.royal, required this.stool, required this.stack, required this.state, required this.left, required this.dealer, required this.active, required this.cards, required this.onTap});
  final Person person;
  final String photo, state;
  final List<Color> colors;
  final bool royal, stool, dealer, active, cards;
  final int stack;

  /// The part of the time that is left, for the player whose turn it is.
  final double? left;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) {
    final turn = left != null;
    return Opacity(opacity: active ? 1 : .55, child: GestureDetector(onTap: onTap, child: Stack(alignment: Alignment.topCenter, clipBehavior: Clip.none, children: [
      Positioned(top: stool ? 6 : 2, child: Container(width: stool ? 58 : 68, height: stool ? 58 : 62, decoration: BoxDecoration(
        gradient: LinearGradient(colors: colors, begin: Alignment.topCenter, end: Alignment.bottomCenter), border: Border.all(color: turn || royal ? C.gold : Colors.black38, width: 2),
        shape: stool ? BoxShape.circle : BoxShape.rectangle, borderRadius: stool ? null : BorderRadius.vertical(top: Radius.circular(royal ? 34 : 24), bottom: const Radius.circular(12)), boxShadow: turn ? const [BoxShadow(color: C.gold, blurRadius: 12)] : null,
      ))),
      if (royal) const Positioned(top: -7, child: Icon(Icons.diamond, size: 15, color: C.cream)),
      Positioned(top: 12, child: SizedBox.square(dimension: 48, child: Stack(alignment: Alignment.center, clipBehavior: Clip.none, children: [
        FramedAvatar(photo, frame: person.frame, name: person.name, size: 42),
        if (turn) SizedBox.square(dimension: 48, child: CircularProgressIndicator(value: left, strokeWidth: 4, strokeCap: StrokeCap.round, backgroundColor: Colors.black45, color: left! < .25 ? C.danger : C.ok)),
      ]))),
      if (dealer) const PositionedDirectional(top: 4, start: 8, child: CircleAvatar(radius: 8, backgroundColor: C.cream, child: Text('D', textScaler: TextScaler.noScaling, style: TextStyle(fontSize: 10, height: 1.2, fontWeight: FontWeight.w700, color: C.ink)))),
      if (cards) PositionedDirectional(top: 38, end: 2, child: Row(children: [for (var i = 0; i < 3; i++) Align(widthFactor: .6, child: Transform.rotate(angle: (i - 1) * .16, child: const PattiCard('', width: 15)))])),
      Positioned(top: 62, left: 0, right: 0, child: Container(padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 2), decoration: BoxDecoration(color: C.ink.withValues(alpha: .88), borderRadius: BorderRadius.circular(10), border: Border.all(color: turn ? C.gold : Colors.transparent)), child: Column(children: [
        Text(person.name, maxLines: 1, overflow: TextOverflow.ellipsis, textScaler: TextScaler.noScaling, style: TextStyle(fontSize: 11, height: 1.25, color: turn ? C.gold : Colors.white)),
        SizedBox(height: 15, child: Chips(stack, size: 11)),
        SizedBox(height: 13, child: FittedBox(child: Text(state, style: const TextStyle(fontSize: 10, height: 1.2, color: C.muted)))),
      ]))),
    ])));
  }
}

/// How the hand before ended, with the cards that were shown.
class _LastHand extends StatelessWidget {
  const _LastHand(this.g, this.last);
  final GameTable g;
  final Doc last;
  @override
  Widget build(BuildContext context) {
    final t = context.t, ids = g.state.l('players'), winners = last.l('winners').map(int.parse).toList(), cards = last.data['cards'] as List? ?? const [], names = last.data['names'] as List? ?? const [];
    final who = winners.map((i) => g.player(ids[i])?.person.name ?? '').join(context.urdu ? '، ' : ', '), hand = names.elementAtOrNull(winners.first);
    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 12), padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5), decoration: BoxDecoration(color: C.card, borderRadius: BorderRadius.circular(12)),
      child: Row(children: [
        Expanded(child: Text([t.wonHand(who, full(last.i('pot'))), if (hand is String) handName(context, hand)].join(' · '), maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, height: 1.3, color: C.cream))),
        for (final (i, c) in cards.indexed) if (c is List) Padding(padding: const EdgeInsetsDirectional.only(start: 6), child: Row(children: [for (final x in c) PattiCard('$x', width: cards.whereType<List<dynamic>>().length > 3 ? 13 : 18, dim: !winners.contains(i))])),
      ]),
    );
  }
}

/// One of the three lobbies on the page with all games.
class PattiLobbyCard extends StatelessWidget {
  const PattiLobbyCard(this.mode, {super.key, required this.onTap});
  final Doc mode;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) {
    final look = pattiLook(context, mode.id), t = context.t;
    return Panel(
      margin: const EdgeInsets.only(bottom: 10), padding: const EdgeInsets.all(12), onTap: onTap, gradient: LinearGradient(colors: [look.cloth.last, C.card], begin: AlignmentDirectional.centerStart, end: AlignmentDirectional.centerEnd),
      child: Row(children: [
        SizedBox(width: 92, height: 66, child: PattiSurface(mode.id)), const SizedBox(width: 14),
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('${t.teenPatti} ${modeName(context, mode.id)}', style: const TextStyle(fontWeight: FontWeight.w600)), Text(look.how, style: const TextStyle(fontSize: 12, color: C.cream)),
          Text(t.bootIs(full(mode.i('boot'))), style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: C.gold)),
        ])),
        const Icon(Icons.chevron_right, color: C.muted),
      ]),
    );
  }
}
