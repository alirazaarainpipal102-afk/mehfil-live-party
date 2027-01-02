import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/models.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../help/help_widgets.dart';
import '../home/home.dart' show openRoom;
import '../live/live_api.dart';
import '../membership/look.dart' show FramedAvatar;
import '../people/chats.dart' show Crest;
import '../membership/look.dart' show artLoader;
import 'events_api.dart';

Map<String, String> boardNames(BuildContext c) => {'givers': c.t.topGifters, 'receivers': c.t.topReceivers, 'rooms': c.t.topRooms, 'families': c.t.topFamily, 'agencies': c.t.topAgency, 'lucky': c.t.topLucky, 'golden_glory': c.t.goldenGlory, 'hosts': c.t.topHosts, 'players': c.t.topPlayers};
/// Boards of points. The others count coins of gifts.
bool ofPoints(String board) => board == 'players' || board == 'lucky';
String _note(BuildContext c, String board) => switch (board) {
  'givers' => c.t.noteGivers, 'receivers' => c.t.noteReceivers, 'rooms' => c.t.noteRooms, 'hosts' => c.t.noteHosts, 'families' => c.t.noteFamilies, 'players' => c.t.notePlayers, 'lucky' => c.t.noteLucky, 'golden_glory' => c.t.noteGlory, _ => c.t.noteAgencies,
};

/// Gold, silver and bronze for the first three.
const _metals = [[Color(0xFFFFF1C2), Color(0xFFF3C04B), Color(0xFFA86E0C)], [Color(0xFFFFFFFF), Color(0xFFC3CBDA), Color(0xFF7D879C)], [Color(0xFFFFDCC2), Color(0xFFD08B5B), Color(0xFF7C4522)]];
LinearGradient? metal(int place) => place < 1 || place > 3 ? null : LinearGradient(colors: _metals[place - 1], begin: Alignment.topLeft, end: Alignment.bottomRight);

/// Daily, weekly and monthly rankings of everybody.
class StandingsScreen extends StatefulWidget {
  const StandingsScreen({super.key, this.board, this.period});

  /// The board and the time to begin with.
  final String? board, period;
  @override
  State<StandingsScreen> createState() => _StandingsState();
}

class _StandingsState extends State<StandingsScreen> {
  late String _period = widget.period ?? 'week';
  static const _before = {'today': 'yesterday', 'week': 'last_week', 'month': 'last_month'};
  @override
  Widget build(BuildContext context) {
    final t = context.t, boards = boardNames(context), past = _before.containsValue(_period), now = past ? _before.keys.firstWhere((k) => _before[k] == _period) : _period;
    return DefaultTabController(length: boards.length, initialIndex: boards.keys.toList().indexOf(widget.board ?? '').clamp(0, boards.length - 1), child: MehfilPage(
      title: t.rankings,
      bottom: TabBar(isScrollable: true, tabAlignment: TabAlignment.start, tabs: [for (final b in boards.values) Tab(text: b)]),
      body: Column(children: [
        Padding(padding: const EdgeInsets.fromLTRB(16, 10, 16, 4), child: Column(children: [
          Choices(options: {'today': t.rankDaily, 'week': t.rankWeekly, 'month': t.rankMonthly}, value: now, onChanged: (v) => setState(() => _period = past ? _before[v]! : v)),
          const SizedBox(height: 6),
          Choices(options: {now: switch (now) { 'today' => t.daily, 'week' => t.weekly, _ => t.thisMonth }, _before[now]!: switch (now) { 'today' => t.yesterday, 'week' => t.lastWeek, _ => t.lastMonth }}, value: _period, onChanged: (v) => setState(() => _period = v)),
        ])),
        Expanded(child: TabBarView(children: [for (final b in boards.keys) _Board(b, _period, key: ValueKey('$b$_period'))])),
      ]),
    ));
  }
}

class _Board extends ConsumerWidget {
  const _Board(this.board, this.period, {super.key});
  final String board, period;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final key = standingProvider((board, period));
    return Refreshed(value: ref.watch(key), reload: () => ref.refresh(key.future).then<void>((_) {}, onError: (_) {}), builder: (s) => Column(children: [
      Expanded(child: s.items.isEmpty ? Column(children: [Expanded(child: emptyList(context.t.noRankings)), if (s.badges.isNotEmpty) Padding(padding: const EdgeInsets.symmetric(horizontal: 16), child: _BadgeStrip(s))]) : ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 16), children: [
        ...places(s),
        if (s.badges.isNotEmpty) _BadgeStrip(s),
        Padding(padding: const EdgeInsets.only(top: 8), child: Text(_note(context, board), textAlign: TextAlign.center, style: const TextStyle(fontSize: 12, color: C.muted))),
      ])),
      if (s.mine case final m?) MyPlace(board, m),
    ]));
  }
}

/// What the first three wear when the time is over.
class _BadgeStrip extends ConsumerWidget {
  const _BadgeStrip(this.s);
  final Standing s;
  @override
  Widget build(BuildContext context, WidgetRef ref) => Container(
    margin: const EdgeInsets.only(top: 6, bottom: 8), padding: const EdgeInsets.all(12), decoration: BoxDecoration(color: C.card, borderRadius: BorderRadius.circular(18)),
    child: Row(children: [
      for (final b in s.badges) SizedBox.square(dimension: 46, child: ref.watch(artLoader)(b.s('assetUrl'), Icon(Icons.military_tech, size: 36, color: _metals[(b.i('place') - 1).clamp(0, 2)][1]))),
      const SizedBox(width: 10), Expanded(child: Text(context.t.rankBadges(s.badgeDays), style: const TextStyle(fontSize: 12.5, height: 1.4, color: C.cream))),
    ]),
  );
}

/// The first three on a podium, everybody else below.
List<Widget> places(Standing s) {
  // People with equal coins share a place, so the podium needs three different ones.
  final podium = s.items.length >= 3 && [for (final x in s.items.take(3)) x.i('place')].join() == '123' && (s.items.length == 3 || s.items[3].i('place') > 3);
  return [
    if (podium) Podium(s.board, s.items.sublist(0, 3), mine: s.mine?.id),
    for (final x in s.items.skip(podium ? 3 : 0)) PlaceRow(s.board, x, mine: x.id == s.mine?.id),
  ];
}

/// Opens the page of whoever is listed. Agencies have none in the app.
VoidCallback? _open(BuildContext context, WidgetRef ref, String board, Doc x) => switch (board) {
  'givers' || 'receivers' || 'hosts' || 'players' || 'lucky' || 'golden_glory' => () => unawaited(context.push('/user/${x.id}')),
  'families' => () => unawaited(context.push('/family/${x.id}')),
  // The list of open rooms knows whether a password is needed.
  'rooms' => () => unawaited(run(context, () async {
    final room = (await ref.read(roomsApi).list(q: x.s('code'))).where((r) => r.id == x.id).firstOrNull;
    if (!context.mounted) return;
    room == null ? toast(context, context.t.errorRoomNotOpen) : await openRoom(context, ref, room);
  })),
  _ => null,
};

/// The picture of a person, room, family or agency on a ranking.
class StandingPhoto extends ConsumerWidget {
  const StandingPhoto(this.board, this.x, {super.key, required this.size, this.ring});
  final String board;
  final Doc x;
  final double size;
  final Color? ring;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (board == 'families') return Crest(x.s('code'), logo: x.s('photoUrl'), size: size);
    if (board == 'agencies') {
      return Container(
        width: size, height: size, alignment: Alignment.center,
        decoration: BoxDecoration(gradient: C.royal, borderRadius: BorderRadius.circular(size * .3), border: Border.all(color: ring ?? C.violet, width: 1.5)), child: Icon(Icons.business_center, size: size * .5, color: C.cream),
      );
    }
    final url = x.s('photoUrl');
    return FramedAvatar(url.startsWith('/') ? ref.watch(eventsApi).picture(url) : url, frame: x.s('frameUrl'), name: x.s('name'), size: size, ring: ring);
  }
}

/// Coins of gifts, or points.
class Score extends StatelessWidget {
  const Score(this.board, this.value, {super.key, this.size = 14});
  final String board;
  final int value;
  final double size;
  @override
  Widget build(BuildContext context) => !ofPoints(board) ? Amount(value, size: size) : FittedBox(fit: BoxFit.scaleDown, child: Row(mainAxisSize: MainAxisSize.min, children: [
    Icon(Icons.stars_rounded, size: size + 4, color: C.gold), const SizedBox(width: 4), Text(compact(value), style: TextStyle(fontSize: size, fontWeight: FontWeight.w600, color: C.cream)),
  ]));
}

class Podium extends ConsumerWidget {
  const Podium(this.board, this.three, {super.key, this.mine});
  final String board;
  final List<Doc> three;
  final String? mine;
  @override
  Widget build(BuildContext context, WidgetRef ref) => Padding(padding: const EdgeInsets.only(top: 6, bottom: 14), child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
    for (final i in const [1, 0, 2]) Expanded(child: Semantics(button: board != 'agencies', child: InkWell(
      borderRadius: BorderRadius.circular(18), onTap: _open(context, ref, board, three[i]),
      child: Column(mainAxisSize: MainAxisSize.min, children: [
        if (i == 0) ShaderMask(shaderCallback: metal(1)!.createShader, child: const Icon(Icons.workspace_premium, size: 34, color: Colors.white)),
        DecoratedBox(
          decoration: BoxDecoration(shape: BoxShape.circle, boxShadow: [BoxShadow(color: _metals[i][1].withValues(alpha: i == 0 ? .45 : .2), blurRadius: i == 0 ? 26 : 14)]),
          child: StandingPhoto(board, three[i], size: i == 0 ? 78 : 60, ring: _metals[i][1]),
        ),
        const SizedBox(height: 8),
        Container(
          height: const [118.0, 98.0, 88.0][i], width: double.infinity, margin: const EdgeInsets.symmetric(horizontal: 3), padding: const EdgeInsets.all(1.5),
          decoration: BoxDecoration(gradient: metal(i + 1), borderRadius: const BorderRadius.vertical(top: Radius.circular(18), bottom: Radius.circular(8))),
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 6),
            decoration: BoxDecoration(
              borderRadius: const BorderRadius.vertical(top: Radius.circular(17), bottom: Radius.circular(7)),
              gradient: LinearGradient(colors: [Color.alphaBlend(_metals[i][1].withValues(alpha: .28), C.night), C.night], begin: Alignment.topCenter, end: Alignment.bottomCenter),
            ),
            child: Column(mainAxisAlignment: MainAxisAlignment.spaceEvenly, children: [
              Flexible(child: FittedBox(child: Text('${i + 1}', style: TextStyle(fontSize: i == 0 ? 30 : 22, height: 1.1, fontWeight: FontWeight.w700, color: _metals[i][1])))),
              Text(three[i].s('name'), maxLines: 1, overflow: TextOverflow.ellipsis, textAlign: TextAlign.center, style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, color: three[i].id == mine ? C.gold : Colors.white)),
              if (three[i].i('vip') > 0 || three[i].i('svip') > 0) FittedBox(child: MemberTags(vip: three[i].i('vip'), svip: three[i].i('svip'))),
              Score(board, three[i].i('score'), size: 12.5),
            ]),
          ),
        ),
      ]),
    ))),
  ]));
}

class PlaceRow extends ConsumerWidget {
  const PlaceRow(this.board, this.x, {super.key, required this.mine});
  final String board;
  final Doc x;
  final bool mine;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final place = x.i('place'), m = metal(place), sized = board == 'families' ? context.t.memberCount(x.i('members')) : board == 'agencies' ? context.t.hostCount(x.i('members')) : 'ID ${x.s('code')}';
    return Container(
      margin: const EdgeInsets.only(bottom: 10), padding: const EdgeInsets.all(1.5), decoration: BoxDecoration(borderRadius: BorderRadius.circular(19), gradient: m, color: m != null ? null : mine ? C.violet : C.card),
      child: Material(color: C.night, borderRadius: BorderRadius.circular(18), child: InkWell(
        borderRadius: BorderRadius.circular(18), onTap: _open(context, ref, board, x),
        child: Padding(padding: const EdgeInsets.all(11), child: Row(children: [
          SizedBox(width: 34, child: FittedBox(fit: BoxFit.scaleDown, child: Text('$place', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: m == null ? C.muted : _metals[place - 1][1])))),
          const SizedBox(width: 8), StandingPhoto(board, x, size: 42, ring: m == null ? null : _metals[place - 1][1]), const SizedBox(width: 10),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(x.s('name'), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600)), Text(sized, maxLines: 1, style: const TextStyle(fontSize: 12, color: C.muted)),
            if (x.i('vip') > 0 || x.i('svip') > 0) Padding(padding: const EdgeInsets.only(top: 3), child: MemberTags(vip: x.i('vip'), svip: x.i('svip'))),
          ])),
          const SizedBox(width: 6), Score(board, x.i('score')),
        ])),
      )),
    );
  }
}

/// My own place at the bottom, also when it is far below the list.
class MyPlace extends StatelessWidget {
  const MyPlace(this.board, this.mine, {super.key});
  final String board;
  final Doc mine;
  @override
  Widget build(BuildContext context) {
    final t = context.t, n = mine.i('place');
    return Container(
      width: double.infinity, padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12), decoration: const BoxDecoration(gradient: C.royal),
      child: Row(children: [
        Expanded(child: Text(n == 0 ? t.placeNone : switch (board) { 'rooms' => t.placeRoom(n), 'families' => t.myFamilyRank(n), 'agencies' => t.placeAgency(n), _ => t.placeMe(n) }, style: const TextStyle(fontWeight: FontWeight.w600))),
        if (n > 0) Score(board, mine.i('score')),
      ]),
    );
  }
}
