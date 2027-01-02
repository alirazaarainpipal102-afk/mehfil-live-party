import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/models.dart';
import '../../core/providers.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../events/events_api.dart' show eventsApi;
import '../help/reports.dart';
import '../live/live_api.dart';
import '../people/people_api.dart';
import 'board_games.dart';
import 'boards.dart';
import 'games_api.dart';
import 'patti_table.dart';
import 'quiz.dart';

/// A game table: waiting for players, playing, and the result.
class TableScreen extends ConsumerStatefulWidget {
  const TableScreen({super.key, required this.id});
  final String id;
  @override
  ConsumerState<TableScreen> createState() => _TableState();
}

class _TableState extends ConsumerState<TableScreen> {
  late final _table = tableProvider(widget.id);
  TableControl get _ctl => ref.read(_table.notifier);
  bool _sending = false;

  void _back() => context.canPop() ? context.pop() : context.go('/');

  Future<void> _leave(GameTable g) async {
    if (g.status == 'playing' && !await confirm(context, context.t.leaveTableTitle, body: context.t.leaveTableBody, yes: context.t.leave)) return;
    if (!mounted) return;
    if (await run(context, () => ref.read(gamesApi).leave(g.id)) && mounted) _back();
  }

  /// One move at a time: a second tap waits for the answer to the first.
  Future<void> _move(Json m) async {
    if (_sending) return;
    _sending = true;
    try {
      if (!await run(context, () => _ctl.move(m)) && mounted) await _ctl.reload();
    } finally {
      _sending = false;
    }
  }

  Future<void> _again(GameTable g) async {
    await run(context, () async {
      final api = ref.read(gamesApi), room = g.d.s('roomId'), language = g.d.s('language');
      final next = room.isNotEmpty ? await api.open(g.game, g.mode, language, roomId: room) : await api.quick(g.game, g.mode, language);
      if (mounted) context.pushReplacement('/game/${next.id}');
    });
  }

  Future<void> _person(GameTable g, Person p) async {
    if (p.id == ref.read(myUid)) return;
    final t = context.t, op = await showModalBottomSheet<String>(context: context, builder: (c) => SafeArea(child: Column(mainAxisSize: MainAxisSize.min, children: [
      Padding(padding: const EdgeInsets.fromLTRB(20, 16, 20, 8), child: Text(p.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600))),
      ListTile(leading: const Icon(Icons.person_outline), title: Text(t.openProfile), onTap: () => Navigator.pop(c, 'open')),
      if (g.status != 'waiting') ListTile(leading: const Icon(Icons.flag_outlined, color: C.danger), title: Text(t.report), onTap: () => Navigator.pop(c, 'report')),
    ])));
    if (!mounted) return;
    if (op == 'open') unawaited(context.push('/user/${p.id}'));
    if (op == 'report') await openReport(context, ReportedPlayer(p.id, gameId: g.id));
  }

  @override
  Widget build(BuildContext context) {
    final t = context.t, value = ref.watch(_table), g = value.value;
    if (g == null) {
      return MehfilPage(title: t.games, body: value.hasError
          ? Empty(friendly(context, value.error!), icon: Icons.cloud_off, action: FilledButton(onPressed: _ctl.retry, child: Text(t.retry)))
          : const Center(child: CircularProgressIndicator()));
    }
    final over = g.status == 'finished' || g.status == 'cancelled', inside = g.sitting && !over;
    return PopScope(
      canPop: !inside, onPopInvokedWithResult: (did, _) => did ? null : unawaited(_leave(g)),
      child: MehfilPage(
        title: playName(context, g.game, g.mode),
        body: switch (g.status) {
          'waiting' => _Lobby(g, start: () => run(context, _ctl.start), join: () => run(context, _ctl.join), onPerson: (p) => _person(g, p)),
          'playing' => _playing(g),
          'cancelled' => Empty(t.tableClosed, icon: Icons.casino, action: FilledButton(onPressed: _back, child: Text(t.back))),
          _ => _Result(g, again: () => _again(g), back: _back, onPerson: (p) => _person(g, p)),
        },
      ),
    );
  }

  Widget _playing(GameTable g) {
    final t = context.t, me = ref.watch(myUid), st = g.state, quiz = isQuiz(g.game), mine = g.sitting && !quiz && g.turn == me, name = g.player(g.turn)?.person.name ?? '';
    return Column(children: [
      if (g.game != 'teenpatti') _Strip(g, onPerson: (p) => _person(g, p)),
      if (!g.sitting) Padding(padding: const EdgeInsets.fromLTRB(16, 4, 16, 0), child: Text(t.notPlaying, textAlign: TextAlign.center, style: const TextStyle(color: C.muted, fontSize: 12.5))),
      if (quiz) Padding(padding: const EdgeInsets.fromLTRB(16, 4, 16, 6), child: Countdown(ends: g.ends, total: st.s('phase') == 'question' ? st.i('seconds') : 4)),
      Expanded(child: switch ((g.game, g.mode)) {
        ('teenpatti', _) => PattiTable(g, me: me, myTurn: mine, move: _move, onPerson: (p) => _person(g, p), photo: ref.watch(eventsApi).picture),
        ('ludo', _) => LudoTable(st, myTurn: mine, me: me, move: _move),
        ('mini', 'domino') => DominoTable(st, hand: g.hand, myTurn: mine, move: _move),
        ('mini', 'cards') => CardsTable(st, hand: g.hand, myTurn: mine, move: _move),
        ('mini', final m) when m != 'truth' => BoardGame(g, me: me, myTurn: mine, move: _move),
        ('mini', _) => TruthTable(st, myTurn: mine, name: name, move: _move),
        _ => QuizTable(st, urdu: g.d.s('language') == 'ur', playing: g.sitting, move: _move),
      }),
      if (!quiz && g.game != 'teenpatti') Container(
        color: C.night, padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(mine ? t.yourTurn : t.turnOf(name), maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontWeight: FontWeight.w600, color: mine ? C.gold : Colors.white)), const SizedBox(height: 6),
          Countdown(ends: g.ends),
        ]),
      ),
    ]);
  }
}

/// The time left, as a bar and in seconds. The server decides when it is really over.
class Countdown extends StatefulWidget {
  const Countdown({super.key, required this.ends, this.total = 0});
  final DateTime? ends;

  /// Seconds from the beginning. When 0, the time left at first sight is the whole bar.
  final int total;
  @override
  State<Countdown> createState() => _CountdownState();
}

class _CountdownState extends State<Countdown> {
  late final Timer _t = Timer.periodic(const Duration(milliseconds: 500), (_) => setState(() {}));
  late double _whole;
  double get _left => (widget.ends?.difference(DateTime.now()).inMilliseconds ?? 0).clamp(0, 1 << 31) / 1000;
  @override
  void initState() {
    super.initState();
    _t;
    _whole = _left;
  }

  @override
  void didUpdateWidget(Countdown old) {
    super.didUpdateWidget(old);
    // A little earlier or later is the same turn, seen through another answer.
    if (old.ends == null || widget.ends == null || widget.ends!.difference(old.ends!).abs() > const Duration(seconds: 2)) _whole = _left;
  }

  @override
  void dispose() {
    _t.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final left = _left, whole = widget.total > 0 ? widget.total.toDouble() : _whole, hurry = left <= 5;
    return Row(children: [
      Expanded(child: ClipRRect(borderRadius: BorderRadius.circular(4), child: LinearProgressIndicator(value: whole <= 0 ? 0 : (left / whole).clamp(0, 1), minHeight: 6, backgroundColor: C.line, color: hurry ? C.danger : C.gold))),
      const SizedBox(width: 10), SizedBox(width: 34, child: Text(context.t.secondsShort(left.ceil()), textAlign: TextAlign.end, style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, color: hurry ? C.danger : C.cream))),
    ]);
  }
}

class _Face extends ConsumerWidget {
  const _Face(this.p, {required this.size, this.ring});
  final Person p;
  final double size;
  final Color? ring;
  @override
  Widget build(BuildContext context, WidgetRef ref) => Avatar(p.photo.startsWith('/') ? ref.watch(eventsApi).picture(p.photo) : p.photo, name: p.name, size: size, ring: ring);
}

/// Everybody at the table: whose turn it is, or who has answered.
class _Strip extends ConsumerWidget {
  const _Strip(this.g, {required this.onPerson});
  final GameTable g;
  final void Function(Person) onPerson;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final st = g.state, quiz = isQuiz(g.game), ludo = g.game == 'ludo', order = quiz ? [for (final p in g.players) p.person.id] : st.l('players'), scores = st.l('scores'), counts = [for (final k in const ['counts', 'wins', 'got', 'marks', 'pos']) if (st.data[k] is List) st.l(k)].firstOrNull ?? const <String>[], colors = st.l('colors');
    final answered = st.l('answered'), right = st.l('right'), shown = st.s('phase') == 'reveal';
    return SizedBox(height: 92, child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 12), children: [
      for (final (i, id) in order.indexed)
        if (g.player(id) case final p?)
          Opacity(opacity: p.out ? .4 : 1, child: InkWell(onTap: () => onPerson(p.person), borderRadius: BorderRadius.circular(12), child: SizedBox(width: 74, child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
            Badge(
              isLabelVisible: quiz ? answered.contains(id) : ludo ? id == g.turn : counts.length > i, backgroundColor: quiz ? (!shown ? C.violet : right.contains(id) ? C.ok : C.danger) : C.gold, textColor: C.ink,
              label: quiz ? Icon(!shown || right.contains(id) ? Icons.check : Icons.close, size: 11, color: C.ink) : ludo ? const Icon(Icons.casino, size: 12, color: C.ink) : Text(counts.elementAtOrNull(i) ?? ''),
              child: _Face(p.person, size: 46, ring: ludo ? ludoColors[int.parse(colors[i])] : !quiz && id == g.turn ? C.gold : C.line),
            ),
            Text(p.person.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 11.5, height: 1.4, color: !quiz && id == g.turn ? C.gold : C.muted)),
            if (scores.length > i) Text(scores[i], style: const TextStyle(fontSize: 11.5, height: 1.2, fontWeight: FontWeight.w600, color: C.cream)),
          ])))),
    ]));
  }
}

class _Lobby extends ConsumerWidget {
  const _Lobby(this.g, {required this.start, required this.join, required this.onPerson});
  final GameTable g;
  final Future<void> Function() start, join;
  final void Function(Person) onPerson;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t, n = g.players.length, host = g.d.s('hostId') == ref.watch(myUid), enough = n >= g.d.i('min'), auto = g.d.b('startsByItself');
    return ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 24), children: [
      Text(t.waitingPlayers(n, g.d.i('max')), textAlign: TextAlign.center, style: const TextStyle(color: C.muted)), const SizedBox(height: 16),
      Wrap(alignment: WrapAlignment.center, spacing: 10, runSpacing: 14, children: [
        for (final p in g.players) InkWell(borderRadius: BorderRadius.circular(16), onTap: () => onPerson(p.person), child: SizedBox(width: 88, child: Column(children: [
          _Face(p.person, size: 62, ring: p.person.id == g.d.s('hostId') ? C.gold : C.violet), const SizedBox(height: 4),
          Text(p.person.name, maxLines: 1, overflow: TextOverflow.ellipsis, textAlign: TextAlign.center, style: const TextStyle(fontSize: 12.5)),
        ]))),
        for (var i = n; i < g.d.i('min').clamp(2, 12); i++) const SizedBox(width: 88, child: Column(children: [CircleAvatar(radius: 31, backgroundColor: C.card, child: Icon(Icons.person_add_alt, color: C.line)), SizedBox(height: 4), Text('…', style: TextStyle(color: C.muted))])),
      ]),
      const SizedBox(height: 22),
      if (g.buyIn > 0) Padding(padding: const EdgeInsets.only(bottom: 12), child: Text(t.bringsPoints(full(g.buyIn)), textAlign: TextAlign.center, style: const TextStyle(fontSize: 12.5, color: C.cream))),
      if (!g.sitting) BusyButton(label: t.join, onPressed: join)
      else ...[
        if (auto && n >= 2) ...[Text(t.startsSoon, textAlign: TextAlign.center), const SizedBox(height: 8), Countdown(ends: g.ends), const SizedBox(height: 14)],
        if (host) BusyButton(label: t.startGame, icon: Icons.play_arrow, onPressed: enough ? start : null)
        else if (!auto) Text(t.hostStarts, textAlign: TextAlign.center, style: const TextStyle(color: C.muted)),
        if (host && !enough) Padding(padding: const EdgeInsets.only(top: 8), child: Text(auto ? t.searching : t.errorFewPlayers, textAlign: TextAlign.center, style: const TextStyle(fontSize: 12.5, color: C.muted))),
        if (host && enough && n == 1) Padding(padding: const EdgeInsets.only(top: 8), child: Text(t.practice, textAlign: TextAlign.center, style: const TextStyle(fontSize: 12.5, color: C.muted))),
        if (g.d.s('roomId').isEmpty) ...[const SizedBox(height: 10), BusyButton(outlined: true, icon: Icons.group_add_outlined, label: t.inviteFriends, onPressed: () => sheet<void>(context, _Friends(g.id), tall: true))],
      ],
    ]);
  }
}

/// Friends to invite; each gets one notification for this table.
class _Friends extends ConsumerStatefulWidget {
  const _Friends(this.table);
  final String table;
  @override
  ConsumerState<_Friends> createState() => _FriendsState();
}

class _FriendsState extends ConsumerState<_Friends> {
  late final _list = ref.read(peopleApi).people('friends', 0);
  final _asked = <String>{};
  @override
  Widget build(BuildContext context) => FutureBuilder(future: _list, builder: (_, s) {
    if (s.hasError) return Empty(friendly(context, s.error!), icon: Icons.cloud_off);
    if (!s.hasData) return const Center(child: CircularProgressIndicator());
    if (s.data!.isEmpty) return Empty(context.t.noFriends, icon: Icons.group_outlined);
    return ListView(padding: const EdgeInsets.symmetric(vertical: 12), children: [
      for (final p in s.data!.map((m) => Person.of(m['person']))) ListTile(
        leading: _Face(p, size: 42), title: Text(p.name, maxLines: 1, overflow: TextOverflow.ellipsis),
        trailing: _asked.contains(p.id) ? const Icon(Icons.check_circle, color: C.ok) : SizedBox(width: 104, child: BusyButton(small: true, label: context.t.inviteOne, onPressed: () async {
          if (await run(context, top: true, () => ref.read(gamesApi).invite(widget.table, p.id)) && mounted) setState(() => _asked.add(p.id));
        })),
      ),
    ]);
  });
}

class _Result extends ConsumerWidget {
  const _Result(this.g, {required this.again, required this.back, required this.onPerson});
  final GameTable g;
  final Future<void> Function() again;
  final VoidCallback back;
  final void Function(Person) onPerson;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t, me = ref.watch(myUid), alone = g.players.length == 1, first = g.players.where((p) => p.place == 1).toList(), placed = g.players.any((p) => p.place != null);
    final order = [...g.players]..sort((a, b) => (a.place ?? 99).compareTo(b.place ?? 99));
    final title = !placed ? t.gameOver : alone ? t.scoreIs(g.players.first.score) : first.length != 1 ? t.gameTie : first.first.person.id == me ? t.youWin : t.winner(first.first.person.name);
    return ListView(padding: const EdgeInsets.fromLTRB(16, 12, 16, 24), children: [
      ShaderMask(shaderCallback: C.goldGradient.createShader, child: Icon(placed ? Icons.emoji_events : Icons.theater_comedy, size: 76, color: Colors.white)), const SizedBox(height: 8),
      Text(title, textAlign: TextAlign.center, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w600)), const SizedBox(height: 14),
      if (g.d.b('voided')) Padding(padding: const EdgeInsets.only(bottom: 10), child: Text(t.voidedNote, textAlign: TextAlign.center, style: const TextStyle(color: C.danger))),
      if (!alone) for (final p in order)
        Panel(margin: const EdgeInsets.only(bottom: 8), padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10), onTap: () => onPerson(p.person), child: Row(children: [
          SizedBox(width: 26, child: Text(p.place == null ? '–' : '${p.place}', style: TextStyle(fontWeight: FontWeight.w700, color: p.place == 1 ? C.gold : C.muted))),
          _Face(p.person, size: 38, ring: p.place == 1 ? C.gold : null), const SizedBox(width: 10),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(p.person.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontWeight: FontWeight.w600, color: p.person.id == me ? C.gold : Colors.white)),
            if (p.out) Text(t.leftGame, style: const TextStyle(fontSize: 12, color: C.muted)) else if (g.game == 'teenpatti') Text(t.endedWith(full(p.score)), style: const TextStyle(fontSize: 12, color: C.muted)) else if (isQuiz(g.game)) Text(t.scoreIs(p.score), style: const TextStyle(fontSize: 12, color: C.muted)),
          ])),
          if (p.points > 0 && !g.d.b('voided')) Pill(plus(p.points), icon: Icons.stars_rounded, gold: true),
        ])),
      if (placed) Padding(padding: const EdgeInsets.symmetric(vertical: 6), child: Text(g.game == 'teenpatti' ? t.playPointsNote : alone ? t.practice : t.pointsNote, textAlign: TextAlign.center, style: const TextStyle(fontSize: 12, color: C.muted))),
      const SizedBox(height: 10), BusyButton(label: t.playAgain, icon: Icons.replay, onPressed: again), const SizedBox(height: 10),
      OutlinedButton(onPressed: back, child: Text(t.back)),
    ]);
  }
}
