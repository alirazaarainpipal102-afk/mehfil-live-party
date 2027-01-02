import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/models.dart';
import '../../core/providers.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../events/events.dart' show EventBanner;
import '../events/events_api.dart';
import '../events/standings.dart' show Score, StandingPhoto, boardNames, metal;
import '../games/games_api.dart' show gameName, gamesProvider;
import '../people/families.dart' show FamilyCard;
import '../people/moments.dart' show MomentCard, newestMoments;
import '../people/people.dart' show findPerson;
import '../people/people_api.dart';

final _familiesProvider = FutureProvider.autoDispose<List<Doc>>((ref) async {
  ref.watch(mailbox.select((m) => m.families));
  return [for (final f in await ref.watch(peopleApi).families('', 0)) familyOf(f)];
});

/// People, rankings, events, games and families to find.
class DiscoverTab extends ConsumerWidget {
  const DiscoverTab({super.key});
  static const _boards = ['givers', 'receivers', 'rooms', 'families'];
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t, events = ref.watch(eventsProvider).value, games = [for (final g in ref.watch(gamesProvider).value?.data['games'] as List? ?? const []) '${(g as Map)['game']}'];
    final families = ref.watch(_familiesProvider).value?.take(3) ?? const <Doc>[], soon = [...?events?.running, ...?events?.upcoming];
    Widget all(String path) => TextButton(onPressed: () => context.push(path), child: Text(t.seeAll));
    return RefreshIndicator(
      onRefresh: () async {
        for (final p in [eventsProvider, gamesProvider, _familiesProvider]) {
          ref.invalidate(p);
        }
        ref.invalidate(standingProvider);
        ref.invalidate(newestMoments);
        await ref.read(eventsProvider.future).then<void>((_) {}, onError: (_) {});
      },
      child: ListView(physics: const AlwaysScrollableScrollPhysics(), padding: const EdgeInsets.fromLTRB(16, 12, 16, 90), children: [
        Row(children: [
          Expanded(child: Text(t.discover, style: const TextStyle(fontSize: 21, fontWeight: FontWeight.w700))),
          IconButton(tooltip: t.searchUserHint, onPressed: () => findPerson(context, ref), icon: const Icon(Icons.person_search_outlined)),
        ]),
        Section(t.rankings, trailing: all('/rankings')),
        SizedBox(height: 178, child: ListView.separated(scrollDirection: Axis.horizontal, itemCount: _boards.length, separatorBuilder: (_, _) => const SizedBox(width: 10), itemBuilder: (_, i) => _BoardCard(_boards[i]))),
        if (soon.isNotEmpty) ...[
          Section(t.events, trailing: all('/events')),
          SizedBox(height: 134, child: ListView.separated(scrollDirection: Axis.horizontal, itemCount: soon.length, separatorBuilder: (_, _) => const SizedBox(width: 10), itemBuilder: (_, i) => GestureDetector(
            onTap: () => context.push('/event/${soon[i].id}'),
            child: SizedBox(width: 260, child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              EventBanner(soon[i]), const SizedBox(height: 6),
              UserText(soon[i].text('title', urdu: context.urdu), maxLines: 1, style: const TextStyle(fontWeight: FontWeight.w600)),
            ])),
          ))),
        ],
        Section(t.moments, trailing: all('/moments')),
        if (ref.watch(newestMoments).value case final list? when list.isNotEmpty) for (final m in list) MomentCard(m, key: ValueKey(m['id']))
        else Panel(onTap: () => context.push('/moments'), child: Text(t.shareMoment, style: const TextStyle(color: C.muted))),
        Section(t.games, trailing: all('/games')),
        SizedBox(height: 92, child: ListView(scrollDirection: Axis.horizontal, children: [
          for (final g in games) _Tile(gameName(context, g), switch (g) { 'ludo' => Icons.casino, 'trivia' => Icons.lightbulb, 'word' => Icons.abc, _ => Icons.style }, () => unawaited(context.push('/games'))),
          _Tile(t.blindBox, Icons.redeem, () => unawaited(context.push('/blind-box'))),
        ])),
        if (families.isNotEmpty) ...[Section(t.families, trailing: all('/families')), for (final f in families) FamilyCard(f)],
        const SizedBox(height: 8),
        if (ref.watch(connectedProvider)) Panel(gradient: C.vip, onTap: () => context.push('/vip'), child: Row(children: [
          const LevelEmblem('vip', 10, size: 58), const SizedBox(width: 12), Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(t.vipTitle, style: const TextStyle(fontWeight: FontWeight.w700, color: C.cream)), Text(t.bannerVipBody, style: const TextStyle(fontSize: 12.5, color: C.muted))])), const Icon(Icons.chevron_right, color: C.gold),
        ])),
      ]),
    );
  }
}

class _Tile extends StatelessWidget {
  const _Tile(this.name, this.icon, this.onTap);
  final String name;
  final IconData icon;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => Panel(margin: const EdgeInsetsDirectional.only(end: 10).resolve(Directionality.of(context)), padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 12), gradient: C.royal, onTap: onTap, child: SizedBox(width: 84, child: Column(children: [
    Icon(icon, color: C.gold, size: 30), const SizedBox(height: 6), FittedBox(child: Text(name, maxLines: 1, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600))),
  ])));
}

/// The first three of one ranking this week.
class _BoardCard extends ConsumerWidget {
  const _BoardCard(this.board);
  final String board;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final top = ref.watch(standingProvider((board, 'week'))).value?.items.take(3) ?? const <Doc>[];
    return Panel(padding: const EdgeInsets.fromLTRB(12, 10, 12, 8), onTap: () => context.push('/rankings?board=$board'), child: SizedBox(width: 176, child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Row(children: [const Icon(Icons.emoji_events, size: 17, color: C.gold), const SizedBox(width: 6), Expanded(child: Text(boardNames(context)[board]!, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600)))]),
      const SizedBox(height: 4),
      if (top.isEmpty) const Expanded(child: Center(child: Icon(Icons.nightlight_round, color: C.line))),
      for (final (i, x) in top.indexed) Expanded(child: Row(children: [
        StandingPhoto(board, x, size: 32, ring: metal(i + 1)!.colors[1]), const SizedBox(width: 8),
        Expanded(child: Text(x.s('name'), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12.5))), const SizedBox(width: 4), Score(board, x.i('score'), size: 11),
      ])),
    ])));
  }
}
