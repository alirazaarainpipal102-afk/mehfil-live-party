import 'dart:async';
import 'dart:math';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/models.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../help/help_api.dart' show time;
import 'boards.dart' show DieFace;
import '../people/people_api.dart' show newUuid;
import 'dishes.dart';
import 'more_chance.dart';
import 'patti.dart';
import 'play_api.dart';
import 'table.dart' show Countdown;

/// My play points, and the free ones of today.
class PointsBar extends ConsumerWidget {
  const PointsBar({super.key, this.balance, this.onTaken});

  /// Newer than the page around it, for example after a round.
  final int? balance;

  /// After today's points have arrived.
  final VoidCallback? onTaken;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t, home = ref.watch(playProvider).value;
    if (home == null) return const SizedBox(height: 58);
    final day = home.sub('daily');
    return Panel(padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10), child: Row(children: [
      Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(t.playPoints, style: const TextStyle(fontSize: 12, color: C.muted)), Chips(balance ?? home.i('balance'), size: 17)])),
      const SizedBox(width: 8),
      Flexible(child: day.b('taken')
          ? Text(t.boxNext(when(time(day, 'nextAt'))), textAlign: TextAlign.end, style: const TextStyle(fontSize: 11.5, color: C.muted))
          : BusyButton(small: true, label: t.takeDaily(full(day.i('amount'))), onPressed: () => run(context, () async {
              await ref.read(playApi).daily();
              ref.invalidate(playProvider);
              await ref.read(playProvider.future);
              onTaken?.call();
            }))),
    ]));
  }
}

/// Opens the right screen for a game of chance.
class ChanceScreen extends ConsumerWidget {
  const ChanceScreen({super.key, required this.game});
  final String game;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t, home = ref.watch(playProvider), h = home.value;
    Widget page(Widget body) => MehfilPage(title: chanceName(context, game), body: body);
    if (h == null) return page(home.hasError ? Empty(friendly(context, home.error!), icon: Icons.cloud_off, action: FilledButton(onPressed: () => ref.invalidate(playProvider), child: Text(t.retry))) : const Center(child: CircularProgressIndicator()));
    final g = [for (final x in h.data['games'] as List? ?? const []) if ((x as Map)['game'] == game) Doc(game, Map<String, dynamic>.from(x))].firstOrNull;
    if (g == null) return page(Empty(t.errorGameClosed, icon: Icons.casino));
    return game == 'dawat_line' ? LineScreen(limits: g) : RoundScreen(game: game);
  }
}

/// How likely every result is and what it pays, exactly as the server draws it.
class _Chances extends StatelessWidget {
  const _Chances(this.spots, this.name);
  final List<Spot> spots;
  final String Function(String) name;
  @override
  Widget build(BuildContext context) {
    final t = context.t;
    return ListView(shrinkWrap: true, padding: const EdgeInsets.fromLTRB(20, 18, 20, 24), children: [
      Text(t.boxChances0, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w600)), const SizedBox(height: 10),
      for (final s in spots) Padding(padding: const EdgeInsets.symmetric(vertical: 5), child: Row(children: [Expanded(child: Text(name(s.id))), SizedBox(width: 70, child: Text(s.times, style: const TextStyle(color: C.gold, fontWeight: FontWeight.w600))), Text(percent(s.chance))])),
      const SizedBox(height: 10), Text(t.chanceFair, style: const TextStyle(fontSize: 12, color: C.muted)),
    ]);
  }
}

/// How many play points one tap puts in.
class _Coins extends StatelessWidget {
  const _Coins({required this.value, required this.least, required this.most, required this.onChanged});
  final int value, least, most;
  final ValueChanged<int> onChanged;
  static List<int> of(int least, int most) => [for (final n in {least, 10, 50, 100, 500, 1000, 5000}.toList()..sort()) if (n >= least && n <= most) n].take(5).toList();
  @override
  Widget build(BuildContext context) => Row(mainAxisAlignment: MainAxisAlignment.center, children: [
    for (final (i, n) in of(least, most).indexed)
      Padding(padding: const EdgeInsets.symmetric(horizontal: 4), child: Semantics(button: true, selected: n == value, label: full(n), child: GestureDetector(onTap: () => onChanged(n), child: AnimatedContainer(
        duration: const Duration(milliseconds: 150), width: 50, height: 50, padding: const EdgeInsets.all(4), alignment: Alignment.center,
        decoration: BoxDecoration(shape: BoxShape.circle, color: const [Color(0xFF3B73E0), Color(0xFF2F9E6B), Color(0xFFD6455D), Color(0xFF7B3FF2), Color(0xFFB7791F)][i % 5], border: Border.all(color: n == value ? C.gold : Colors.white38, width: n == value ? 4 : 2)),
        child: ExcludeSemantics(child: FittedBox(child: Text(compact(n), style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700)))),
      )))),
  ]);
}

/// Every game of chance but Greedy Dawat Line: one round for everybody.
class RoundScreen extends ConsumerStatefulWidget {
  const RoundScreen({super.key, required this.game});
  final String game;
  @override
  ConsumerState<RoundScreen> createState() => _RoundState();
}

class _RoundState extends ConsumerState<RoundScreen> with SingleTickerProviderStateMixin {
  late final _round = roundProvider(widget.game);
  late final _turning = AnimationController(vsync: this, duration: Duration(milliseconds: const ['gaari', 'ghora'].contains(widget.game) ? 5000 : 2600));
  int _amount = 0;

  /// The round whose result has been seen, so that it turns only once.
  int _shown = 0;

  @override
  void dispose() {
    _turning.dispose();
    super.dispose();
  }

  Future<void> _put(Round r, String spot) async {
    if (!r.open) return;
    if (!await run(context, () => ref.read(_round.notifier).bet(spot, _amount)) && mounted) await ref.read(_round.notifier).reload();
  }

  String _name(String id) => widget.game == 'teen_haath' ? context.t.handLetter(id.toUpperCase()) : placeName(context, id);

  Widget _board(Round r, bool settled) => switch (widget.game) {
    'teen_haath' => _Cafe(r, settled: settled, onTap: (s) => _put(r, s)),
    'lucky_wheel' => _Lucky(r, turn: _turning.value, settled: settled, onTap: (s) => _put(r, s)),
    'dice' => _Dice(r, turn: _turning.value, settled: settled, onTap: (s) => _put(r, s)),
    'sher_baaz' => SherBaaz(r, turn: _turning.value, settled: settled, onTap: (s) => _put(r, s)),
    'andar_bahar' => AndarBahar(r, turn: _turning.value, settled: settled, onTap: (s) => _put(r, s)),
    'saat' => SaatDice(r, turn: _turning.value, settled: settled, onTap: (s) => _put(r, s)),
    'gaari' || 'ghora' => RaceTrack(r, cars: widget.game == 'gaari', turn: _turning.value, settled: settled, onTap: (s) => _put(r, s)),
    _ => _Wheel(r, turn: _turning.value, settled: settled, onTap: (s) => _put(r, s)),
  };

  Widget _past(String w) => switch (widget.game) {
    'teen_haath' => CircleAvatar(radius: 14, backgroundColor: C.card, child: Text(w.toUpperCase(), style: const TextStyle(fontSize: 12, color: C.gold))),
    'lucky_wheel' => Semantics(label: _name(w), child: CircleAvatar(radius: 12, backgroundColor: _wheelColors[w])),
    'gaari' || 'ghora' => CircleAvatar(radius: 14, backgroundColor: raceColors[laneOf(w)], child: Text('${laneOf(w) + 1}', style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: Colors.white))),
    'dice' || 'sher_baaz' || 'andar_bahar' || 'saat' => Center(child: Text(_name(w), style: const TextStyle(fontSize: 12.5, color: C.gold))),
    _ => DishArt(w, size: 30),
  };

  @override
  Widget build(BuildContext context) {
    ref.listen(_round, (before, now) {
      final r = now.value;
      if (r == null || r.open || _shown == r.number) return;
      _shown = r.number;
      // Who comes in while a result stands sees it at once.
      before?.value?.number == r.number ? unawaited(_turning.forward(from: 0)) : _turning.value = 1;
    });
    final t = context.t, value = ref.watch(_round), r = value.value;
    if (r == null) {
      return MehfilPage(title: chanceName(context, widget.game), body: value.hasError ? Empty(friendly(context, value.error!), icon: Icons.cloud_off, action: FilledButton(onPressed: ref.read(_round.notifier).retry, child: Text(t.retry))) : const Center(child: CircularProgressIndicator()));
    }
    final least = r.d.i('minBet'), most = r.d.i('maxRound'), chips = _Coins.of(least, most);
    if (!chips.contains(_amount)) _amount = chips.firstOrNull ?? least;
    final mine = r.amounts('mine'), put = mine.values.fold(0, (a, b) => a + b);
    return MehfilPage(
      title: chanceName(context, widget.game),
      actions: [IconButton(tooltip: t.boxChances0, onPressed: () => sheet<void>(context, _Chances(r.spots, _name)), icon: const Icon(Icons.percent))],
      body: AnimatedBuilder(animation: _turning, builder: (_, _) {
        final settled = !r.open && _shown == r.number && _turning.isCompleted;
        return ListView(padding: const EdgeInsets.fromLTRB(12, 0, 12, 20), children: [
          PointsBar(balance: r.balance - (settled || r.open ? 0 : r.won), onTaken: ref.read(_round.notifier).reload), const SizedBox(height: 10),
          Row(children: [Text(r.open ? t.chooseNow : t.resultNow, style: const TextStyle(fontWeight: FontWeight.w600)), const SizedBox(width: 12), Expanded(child: Countdown(ends: r.ends, total: r.d.i('seconds')))]), const SizedBox(height: 10),
          _board(r, settled),
          const SizedBox(height: 10),
          SizedBox(height: 44, child: Center(child: settled
              ? Text(put == 0 ? t.wonBy(r.winners.map(_name).join(' + ')) : r.won > 0 ? t.youWon(full(r.won)) : t.notThisTime, textAlign: TextAlign.center, style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: r.won > 0 ? C.gold : Colors.white))
              : Text(put == 0 ? t.tapToPut : t.youPut(full(put)), textAlign: TextAlign.center, style: const TextStyle(color: C.muted)))),
          _Coins(value: _amount, least: least, most: most, onChanged: (n) => setState(() => _amount = n)), const SizedBox(height: 14),
          if (r.d.l('past').isNotEmpty) SizedBox(height: 34, child: ListView(scrollDirection: Axis.horizontal, children: [
            for (final w in r.d.l('past')) Padding(padding: const EdgeInsetsDirectional.only(end: 8), child: _past(w)),
          ])),
          const SizedBox(height: 8), Text(t.playPointsNote, textAlign: TextAlign.center, style: const TextStyle(fontSize: 11.5, color: C.muted)),
        ]);
      }),
    );
  }
}

/// What everybody and what I put on a place.
class _Put extends StatelessWidget {
  const _Put(this.r, this.id);
  final Round r;
  final String id;
  @override
  Widget build(BuildContext context) {
    final mine = r.amounts('mine')[id] ?? 0, all = r.amounts('totals')[id] ?? 0;
    return SizedBox(height: 14, child: all == 0 ? null : FittedBox(child: Text(mine > 0 ? '\u2066${compact(mine)} / ${compact(all)}\u2069' : compact(all), style: TextStyle(fontSize: 11, height: 1.2, fontWeight: FontWeight.w700, color: mine > 0 ? C.gold : C.muted))));
  }
}

class _Wheel extends StatelessWidget {
  const _Wheel(this.r, {required this.turn, required this.settled, required this.onTap});
  final Round r;
  final double turn;
  final bool settled;
  final void Function(String) onTap;
  @override
  Widget build(BuildContext context) {
    final t = context.t, dishes = [for (final s in r.spots) if (s.id != 'sweet' && s.id != 'savoury') s], groups = [for (final s in r.spots) if (s.id == 'sweet' || s.id == 'savoury') s], n = dishes.length, won = dishes.indexWhere((s) => r.winners.contains(s.id));
    // Three rounds, slower towards the end, and then the dish the server drew.
    final lit = r.open || won < 0 ? -1 : settled ? won : (Curves.easeOutCubic.transform(turn) * (n * 3 + won)).floor() % n;
    return Column(children: [
      Directionality(textDirection: TextDirection.ltr, child: LayoutBuilder(builder: (_, box) {
        final side = min(box.maxWidth, 380.0), size = n > 8 ? side * .205 : side * .25, radius = (side - size) / 2 - 2;
        return SizedBox(width: side, height: side, child: Stack(children: [
          Positioned.fill(child: Padding(padding: EdgeInsets.all(size / 2), child: DecoratedBox(decoration: BoxDecoration(shape: BoxShape.circle, border: Border.all(color: const Color(0xFF8A5A2B), width: 6), gradient: const RadialGradient(colors: [Color(0xFF6A2A12), Color(0xFF2A0E08)]))))),
          Center(child: SizedBox(width: side * .36, child: settled && won >= 0
              ? Column(mainAxisSize: MainAxisSize.min, children: [DishArt(dishes[won].id, size: side * .24), FittedBox(child: Text('${dishName(context, dishes[won].id)} ${dishes[won].times}', style: const TextStyle(fontWeight: FontWeight.w700, color: C.gold)))])
              : Column(mainAxisSize: MainAxisSize.min, children: [Icon(r.d.s('game') == 'phal' ? Icons.eco : Icons.restaurant, color: C.gold, size: 38), const SizedBox(height: 4), FittedBox(child: Text(r.open ? t.chooseNow : '…', style: const TextStyle(fontWeight: FontWeight.w600)))]))),
          for (final (i, s) in dishes.indexed)
            Positioned(
              left: side / 2 - size / 2 + radius * sin(2 * pi * i / n), top: side / 2 - size / 2 - radius * cos(2 * pi * i / n), width: size, height: size,
              child: GestureDetector(key: ValueKey('spot-${s.id}'), onTap: () => onTap(s.id), child: Container(
                decoration: BoxDecoration(shape: BoxShape.circle, color: i == lit ? const Color(0xFF8A5A0C) : C.card, border: Border.all(color: i == lit ? C.gold : C.line, width: i == lit ? 3.5 : 1.5), boxShadow: i == lit ? const [BoxShadow(color: C.gold, blurRadius: 14)] : null),
                child: FittedBox(child: Padding(padding: const EdgeInsets.all(5), child: Column(mainAxisSize: MainAxisSize.min, children: [DishArt(s.id, size: 40), Text(s.times, textScaler: TextScaler.noScaling, style: const TextStyle(fontSize: 12, height: 1.2, fontWeight: FontWeight.w700)), _Put(r, s.id)]))),
              )),
            ),
        ]));
      })),
      if (groups.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 10), child: Row(children: [
        for (final s in groups) Expanded(child: Padding(padding: const EdgeInsets.symmetric(horizontal: 4), child: GestureDetector(key: ValueKey('spot-${s.id}'), onTap: () => onTap(s.id), child: Container(
          padding: const EdgeInsets.all(8), decoration: BoxDecoration(color: C.card, borderRadius: BorderRadius.circular(14), border: Border.all(color: settled && r.winners.contains(s.id) ? C.gold : C.line, width: settled && r.winners.contains(s.id) ? 3 : 1)),
          child: Column(children: [Row(mainAxisAlignment: MainAxisAlignment.center, children: [DishArt(s.id, size: 34), const SizedBox(width: 6), Flexible(child: FittedBox(child: Text('${dishName(context, s.id)} ${s.times}', style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600))))]), _Put(r, s.id)]),
        )))),
      ])),
    ]);
  }
}

String placeName(BuildContext c, String id) => switch (id) {
  'red' => c.t.colorRed, 'blue' => c.t.colorBlue, 'green' => c.t.colorGreen, 'gold' => c.t.colorGold,
  'small' => c.t.diceSmall, 'big' => c.t.diceBig, 'odd' => c.t.diceOdd, 'even' => c.t.diceEven, 'triple' => c.t.diceTriple,
  'sher' => c.t.sher, 'baaz' => c.t.baaz, 'barabar' => c.t.barabar, 'andar' => c.t.andar, 'bahar' => c.t.bahar, 'neeche' => c.t.under7, 'saat' => c.t.exactly7, 'upar' => c.t.over7,
  _ when RegExp(r'^c\d$').hasMatch(id) => c.t.carNo(laneOf(id) + 1), _ when RegExp(r'^h\d$').hasMatch(id) => c.t.horseNo(laneOf(id) + 1), _ => dishName(c, id),
};
const _wheelColors = {'red': Color(0xFFD6455D), 'blue': Color(0xFF3B73E0), 'green': Color(0xFF2F9E6B), 'gold': C.gold};

/// A place to put play points on, with its name and what it pays.
class SpotPlace extends StatelessWidget {
  const SpotPlace(this.r, this.spot, {super.key, required this.won, required this.onTap, this.color});
  final Round r;
  final Spot spot;
  final bool won;
  final VoidCallback onTap;
  final Color? color;
  @override
  Widget build(BuildContext context) => Expanded(child: Padding(padding: const EdgeInsets.all(4), child: Semantics(button: true, child: GestureDetector(key: ValueKey('spot-${spot.id}'), onTap: onTap, child: Container(
    padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 6),
    decoration: BoxDecoration(color: color?.withValues(alpha: .28) ?? C.card, borderRadius: BorderRadius.circular(14), border: Border.all(color: won ? C.gold : color ?? C.line, width: won ? 3.5 : 1.5)),
    child: Column(children: [FittedBox(child: Text(placeName(context, spot.id), style: const TextStyle(fontWeight: FontWeight.w600))), Text(spot.times, style: const TextStyle(fontSize: 13, height: 1.3, color: C.gold, fontWeight: FontWeight.w700)), _Put(r, spot.id)]),
  )))));
}

/// The Lucky Wheel: 21 equal places, so that everybody can count the chances.
class _Lucky extends StatelessWidget {
  const _Lucky(this.r, {required this.turn, required this.settled, required this.onTap});
  final Round r;
  final double turn;
  final bool settled;
  final void Function(String) onTap;

  /// The same order as `WHEEL` on the server.
  static const places = ['gold', 'red', 'blue', 'red', 'green', 'red', 'blue', 'red', 'green', 'red', 'gold', 'red', 'blue', 'red', 'green', 'red', 'blue', 'red', 'green', 'red', 'blue'];
  @override
  Widget build(BuildContext context) {
    final slot = r.show.data['slot'], angle = r.open || slot is! int ? 0.0 : Curves.easeOutCubic.transform(settled ? 1 : turn) * (2 * pi * 5 - 2 * pi * slot / places.length);
    return Column(children: [
      Center(child: SizedBox(width: 290, height: 300, child: Stack(alignment: Alignment.topCenter, children: [
        Positioned(top: 14, child: Transform.rotate(angle: angle, child: const CustomPaint(size: Size.square(280), painter: _WheelPainter(places)))),
        const Positioned(top: 119, child: CircleAvatar(radius: 35, backgroundColor: C.ink, child: Icon(Icons.star_rounded, color: C.gold, size: 46))),
        const Positioned(top: -14, child: Icon(Icons.arrow_drop_down, size: 62, color: C.cream)),
      ]))),
      Directionality(textDirection: TextDirection.ltr, child: Row(children: [for (final s in r.spots) SpotPlace(r, s, color: _wheelColors[s.id], won: settled && r.winners.contains(s.id), onTap: () => onTap(s.id))])),
    ]);
  }
}

class _WheelPainter extends CustomPainter {
  const _WheelPainter(this.places);
  final List<String> places;
  @override
  bool shouldRepaint(_WheelPainter old) => false;
  @override
  void paint(Canvas c, Size s) {
    final middle = s.center(Offset.zero), radius = s.width / 2, one = 2 * pi / places.length, inside = Rect.fromCircle(center: middle, radius: radius - 9);
    c.drawCircle(middle, radius, Paint()..shader = C.goldGradient.createShader(Offset.zero & s));
    for (final (i, p) in places.indexed) {
      // The first place is centred under the pointer.
      final from = -pi / 2 - one / 2 + i * one;
      c..drawArc(inside, from, one, true, Paint()..color = _wheelColors[p]!)..drawArc(inside, from, one, true, Paint()..color = C.ink.withValues(alpha: .5)..style = PaintingStyle.stroke..strokeWidth = 1.5);
      c.drawCircle(middle + Offset.fromDirection(from, radius - 4.5), 2.6, Paint()..color = Colors.white);
    }
  }
}

/// Three dice in a tray.
class _Dice extends StatelessWidget {
  const _Dice(this.r, {required this.turn, required this.settled, required this.onTap});
  final Round r;
  final double turn;
  final bool settled;
  final void Function(String) onTap;
  @override
  Widget build(BuildContext context) {
    final t = context.t, thrown = [for (final x in r.show.data['dice'] as List? ?? const []) x as int], spots = r.spots;
    Widget row(List<String> ids) => Row(children: [for (final s in spots) if (ids.contains(s.id)) SpotPlace(r, s, won: settled && r.winners.contains(s.id), onTap: () => onTap(s.id))]);
    return Column(children: [
      Container(
        height: 150, decoration: BoxDecoration(borderRadius: BorderRadius.circular(26), border: Border.all(color: const Color(0xFF8A5A2B), width: 6), gradient: const RadialGradient(colors: [Color(0xFF7A1F3D), Color(0xFF2A0A18)], radius: 1.2)),
        child: Directionality(textDirection: TextDirection.ltr, child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
          Row(mainAxisAlignment: MainAxisAlignment.center, children: [
            for (var i = 0; i < 3; i++) Padding(padding: const EdgeInsets.symmetric(horizontal: 9), child: Transform.rotate(
              // The dice come to rest one after another.
              angle: thrown.isEmpty || settled ? 0 : max(0, .6 + i * .2 - turn) * 14,
              child: DieFace(thrown.isEmpty ? const [2, 5, 3][i] : settled || turn >= .6 + i * .2 ? thrown[i] : ((turn * 30).floor() + i * 2) % 6 + 1, size: 58),
            )),
          ]),
          const SizedBox(height: 8), SizedBox(height: 26, child: Text(settled ? '${r.show.i('total')}' : r.open ? '' : '…', style: const TextStyle(fontSize: 19, height: 1.2, fontWeight: FontWeight.w700, color: C.gold))),
        ])),
      ),
      const SizedBox(height: 8), row(const ['small', 'big']), row(const ['odd', 'even']), row(const ['triple']),
      Text(t.tripleNote, textAlign: TextAlign.center, style: const TextStyle(fontSize: 11.5, color: C.muted)),
    ]);
  }
}

class _Cafe extends StatelessWidget {
  const _Cafe(this.r, {required this.settled, required this.onTap});
  final Round r;
  final bool settled;
  final void Function(String) onTap;
  @override
  Widget build(BuildContext context) {
    final hands = r.show.data['hands'] as List? ?? const [], names = r.show.l('names');
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 14),
      decoration: BoxDecoration(borderRadius: BorderRadius.circular(26), border: Border.all(color: const Color(0xFF8A5A2B), width: 6), gradient: const RadialGradient(colors: [Color(0xFF1F7A54), Color(0xFF0C3D2A)], radius: 1)),
      child: Directionality(textDirection: TextDirection.ltr, child: Row(children: [
        for (final (i, s) in r.spots.indexed) Expanded(child: Padding(padding: const EdgeInsets.symmetric(horizontal: 3), child: GestureDetector(key: ValueKey('spot-${s.id}'), onTap: () => onTap(s.id), child: AnimatedContainer(
          duration: const Duration(milliseconds: 250), padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 4),
          decoration: BoxDecoration(color: C.ink.withValues(alpha: .45), borderRadius: BorderRadius.circular(16), border: Border.all(color: settled && r.winners.contains(s.id) ? C.gold : Colors.white24, width: settled && r.winners.contains(s.id) ? 3 : 1)),
          child: Column(children: [
            Text(s.id.toUpperCase(), style: const TextStyle(fontSize: 22, height: 1.2, fontWeight: FontWeight.w700, color: C.gold)), Text(s.times, style: const TextStyle(fontSize: 12)), const SizedBox(height: 8),
            FittedBox(child: Row(children: [for (var k = 0; k < 3; k++) Padding(padding: const EdgeInsets.all(1), child: PattiCard(hands.length > i ? '${(hands[i] as List)[k]}' : '', width: 34))])), const SizedBox(height: 6),
            SizedBox(height: 18, child: names.length > i ? FittedBox(child: Text(handName(context, names[i]), style: const TextStyle(fontSize: 12, color: C.cream))) : null), _Put(r, s.id),
          ]),
        )))),
      ])),
    );
  }
}

/// Greedy Dawat Line: nine places and up to five lines. Everybody spins alone.
class LineScreen extends ConsumerStatefulWidget {
  const LineScreen({super.key, required this.limits});
  final Doc limits;
  @override
  ConsumerState<LineScreen> createState() => _LineState();
}

class _LineState extends ConsumerState<LineScreen> with SingleTickerProviderStateMixin {
  static const _dishes = ['chai', 'samosa', 'jalebi', 'mango', 'biryani'];
  static const _colors = [Color(0xFFF3C04B), Color(0xFF55D6A0), Color(0xFFFF6B81), Color(0xFF9BE7FF), Color(0xFFB48CFF)];
  late final _reel = AnimationController(vsync: this, duration: const Duration(milliseconds: 1500), value: 1);
  List<String> _grid = const ['chai', 'mango', 'samosa', 'jalebi', 'biryani', 'chai', 'samosa', 'jalebi', 'mango'];
  List<Doc> _wins = const [];
  int _amount = 0, _lines = 5;
  int? _won, _balance;

  @override
  void dispose() {
    _reel.dispose();
    super.dispose();
  }

  Future<void> _spin() async {
    Doc? r;
    setState(() {
      _won = null;
      _wins = const [];
    });
    if (!await run(context, () async => r = await ref.read(playApi).spin(_amount, _lines, newUuid())) || !mounted) return;
    final now = r!;
    setState(() {
      _grid = now.l('grid');
      _balance = now.i('balance') - now.i('won');
    });
    await _reel.forward(from: 0).orCancel.then<void>((_) {}, onError: (_) {});
    if (!mounted) return;
    setState(() {
      _won = now.i('won');
      _balance = now.i('balance');
      _wins = [for (final w in now.data['wins'] as List) Doc('', Map<String, dynamic>.from(w as Map))];
    });
  }

  @override
  Widget build(BuildContext context) {
    final t = context.t, view = ref.watch(lineProvider), least = widget.limits.i('minBet'), most = widget.limits.i('maxRound'), chips = _Coins.of(least, most ~/ _lines);
    ref.listen(lineProvider, (_, v) => v.hasValue ? setState(() => _balance = v.value!.i('balance')) : null);
    if (!chips.contains(_amount)) _amount = chips.firstOrNull ?? least;
    final pays = [for (final p in view.value?.data['pays'] as List? ?? const []) Spot(Doc('${(p as Map)['id']}', Map<String, dynamic>.from(p)))], lines = [for (final l in view.value?.data['lines'] as List? ?? const []) [for (final x in l as List) x as int]];
    return MehfilPage(
      title: t.dawatLine, actions: [if (pays.isNotEmpty) IconButton(tooltip: t.boxChances0, onPressed: () => sheet<void>(context, _Chances(pays, (id) => t.threeOf(dishName(context, id)))), icon: const Icon(Icons.percent))],
      body: ListView(padding: const EdgeInsets.fromLTRB(16, 0, 16, 20), children: [
        PointsBar(balance: _balance, onTaken: () => ref.invalidate(lineProvider)), const SizedBox(height: 12),
        Center(child: ConstrainedBox(constraints: const BoxConstraints(maxWidth: 340), child: Directionality(textDirection: TextDirection.ltr, child: AspectRatio(aspectRatio: 1, child: Container(
          padding: const EdgeInsets.all(8), decoration: BoxDecoration(borderRadius: BorderRadius.circular(24), gradient: const LinearGradient(colors: [Color(0xFF7A2318), Color(0xFF2A0E08)], begin: Alignment.topCenter, end: Alignment.bottomCenter), border: Border.all(color: C.gold, width: 4)),
          child: AnimatedBuilder(animation: _reel, builder: (_, _) => Stack(children: [
            GridView.count(crossAxisCount: 3, physics: const NeverScrollableScrollPhysics(), mainAxisSpacing: 6, crossAxisSpacing: 6, children: [
              for (final (i, d) in _grid.indexed) DecoratedBox(decoration: BoxDecoration(color: const Color(0xFFFFF3DC), borderRadius: BorderRadius.circular(14)), child: Center(child: FractionallySizedBox(widthFactor: .82, heightFactor: .82, child: FittedBox(
                // The columns stop from left to right.
                child: DishArt(_reel.value < .5 + (i % 3) * .25 ? _dishes[((_reel.value * 40).floor() + i * 2) % 5] : d, size: 80),
              )))),
            ]),
            if (_wins.isNotEmpty && lines.isNotEmpty) Positioned.fill(child: IgnorePointer(child: CustomPaint(painter: _Lines([for (final w in _wins) (lines[w.i('line')], _colors[w.i('line')])])))),
          ])),
        ))))),
        SizedBox(height: 50, child: Center(child: Text(_won == null ? (_reel.isAnimating ? '…' : t.lineHow) : _won! > 0 ? t.youWon(full(_won!)) : t.notThisTime, textAlign: TextAlign.center, style: TextStyle(fontSize: _won == null ? 13 : 17, fontWeight: _won == null ? FontWeight.w400 : FontWeight.w700, color: _won == null ? C.muted : _won! > 0 ? C.gold : Colors.white)))),
        Center(child: Choices(options: {for (var i = 1; i <= 5; i += 2) '$i': t.linesOf(i)}, value: '$_lines', onChanged: (v) => setState(() => _lines = int.parse(v)))), const SizedBox(height: 8),
        _Coins(value: _amount, least: least, most: most ~/ _lines, onChanged: (n) => setState(() => _amount = n)), const SizedBox(height: 14),
        BusyButton(label: t.spinFor(full(_amount * _lines)), icon: Icons.refresh, onPressed: _spin), const SizedBox(height: 10),
        Text(t.playPointsNote, textAlign: TextAlign.center, style: const TextStyle(fontSize: 11.5, color: C.muted)),
      ]),
    );
  }
}

class _Lines extends CustomPainter {
  _Lines(this.lines);
  final List<(List<int>, Color)> lines;
  @override
  bool shouldRepaint(_Lines old) => old.lines != lines;
  @override
  void paint(Canvas c, Size s) {
    Offset at(int i) => Offset((i % 3 + .5) * s.width / 3, (i ~/ 3 + .5) * s.height / 3);
    for (final (l, color) in lines) {
      c.drawLine(at(l.first), at(l.last), Paint()..color = color.withValues(alpha: .85)..strokeWidth = 7..strokeCap = StrokeCap.round);
    }
  }
}
