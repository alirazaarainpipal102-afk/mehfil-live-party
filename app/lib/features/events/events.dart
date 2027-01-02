import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../games/games_api.dart' show gameName;
import '../help/help_widgets.dart';
import 'events_api.dart';
import 'standings.dart';

/// Rankings, events and games, on the home page.
class HomeDoors extends StatelessWidget {
  const HomeDoors({super.key});
  @override
  Widget build(BuildContext context) => Row(children: [
    for (final (icon, name, page) in [(Icons.emoji_events, context.t.rankings, '/rankings'), (Icons.auto_awesome, context.t.events, '/events'), (Icons.casino, context.t.games, '/games'), (Icons.diversity_3, context.t.families, '/families')]) ...[
      if (page != '/rankings') const SizedBox(width: 8),
      Expanded(child: Panel(padding: const EdgeInsets.symmetric(horizontal: 3, vertical: 10), gradient: C.royal, onTap: () => context.push(page), child: Column(children: [
        Icon(icon, color: C.gold), const SizedBox(height: 4), FittedBox(child: Text(name, maxLines: 1, style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600))),
      ]))),
    ],
  ]);
}

String _time(BuildContext c, Event e) => switch (e.state) { 'upcoming' => c.t.eventStarts(when(e.starts)), 'running' => c.t.eventEnds(when(e.ends)), 'finishing' => c.t.eventCounting, _ => c.t.eventEnded(when(e.ends)) };

class EventsScreen extends ConsumerWidget {
  const EventsScreen({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t;
    return MehfilPage(title: t.events, body: Refreshed(value: ref.watch(eventsProvider), reload: () => ref.refresh(eventsProvider.future).then<void>((_) {}, onError: (_) {}), builder: (l) {
      if (l.running.isEmpty && l.upcoming.isEmpty && l.ended.isEmpty) return emptyList(t.noEventsNow);
      return ListView(padding: const EdgeInsets.fromLTRB(16, 0, 16, 24), children: [
        for (final (name, events) in [(t.eventsNow, l.running), (t.eventsSoon, l.upcoming), (t.eventsPast, l.ended)]) if (events.isNotEmpty) ...[Section(name), for (final e in events) _Card(e)],
      ]);
    }));
  }
}

class _Card extends StatelessWidget {
  const _Card(this.e);
  final Event e;
  @override
  Widget build(BuildContext context) => Panel(
    margin: const EdgeInsets.only(bottom: 12), padding: const EdgeInsets.all(10), onTap: () => context.push('/event/${e.id}'),
    child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      EventBanner(e), const SizedBox(height: 10),
      UserText(e.text('title', urdu: context.urdu), maxLines: 1, align: TextAlign.start, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
      const SizedBox(height: 6),
      Row(children: [
        if (e.competes) ...[Pill(boardNames(context)[e.standing.board] ?? '', gold: e.state == 'running'), const SizedBox(width: 8)],
        Expanded(child: Text(_time(context, e), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: C.muted))),
      ]),
    ]),
  );
}

/// The uploaded banner, or our own gold look while there is none.
class EventBanner extends ConsumerWidget {
  const EventBanner(this.e, {super.key});
  final Event e;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final url = ref.watch(eventsApi).picture(e.d.s('bannerUrl'));
    final plain = DecoratedBox(
      decoration: const BoxDecoration(gradient: LinearGradient(colors: [Color(0xFF2A0F5C), Color(0xFF7B3FF2), Color(0xFFC98A1B)], begin: Alignment.topLeft, end: Alignment.bottomRight)),
      child: Center(child: ShaderMask(shaderCallback: metal(1)!.createShader, child: Icon(e.competes ? Icons.emoji_events : Icons.auto_awesome, size: 56, color: Colors.white))),
    );
    return ClipRRect(borderRadius: BorderRadius.circular(14), child: AspectRatio(aspectRatio: 2.6, child: url.isEmpty ? plain : CachedNetworkImage(imageUrl: url, fit: BoxFit.cover, placeholder: (_, _) => plain, errorWidget: (_, _, _) => plain)));
  }
}

class EventScreen extends ConsumerWidget {
  const EventScreen({super.key, required this.id});
  final String id;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t, key = eventProvider(id);
    return MehfilPage(title: t.eventOne, body: Refreshed(value: ref.watch(key), reload: () => ref.refresh(key.future).then<void>((_) {}, onError: (_) {}), builder: (e) {
      final about = e.text('description', urdu: context.urdu), s = e.standing, days = e.rules.i('minAccountDays'), least = e.rules.i('minScore');
      return Column(children: [
        Expanded(child: ListView(padding: const EdgeInsets.fromLTRB(16, 4, 16, 24), children: [
          EventBanner(e), const SizedBox(height: 12),
          UserText(e.text('title', urdu: context.urdu), align: TextAlign.center, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700)),
          const SizedBox(height: 4),
          Text(_time(context, e), textAlign: TextAlign.center, style: TextStyle(color: e.state == 'running' ? C.gold : C.muted, fontSize: 13)),
          if (about.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 12), child: UserText(about, align: TextAlign.start)),
          if (e.competes) ...[
            Section(t.eventRules),
            for (final line in [
              _rule(context, s.board),
              if (e.categories.isNotEmpty) t.eventGifts(e.categories.map((c) => context.urdu && c.s('nameUr').isNotEmpty ? c.s('nameUr') : c.s('name')).join(context.urdu ? '، ' : ', ')),
              if (s.board == 'players' && e.rules.l('games').isNotEmpty) t.eventGames(e.rules.l('games').map((g) => gameName(context, g)).join(context.urdu ? '، ' : ', ')),
              if (days > 0) t.eventAccountAge(days), if (e.rewards.isNotEmpty && least > 0) s.board == 'players' ? t.eventLeastPoints(compact(least)) : t.eventLeast(compact(least)), s.board == 'players' ? t.eventTiePoints : t.eventTie,
              if (e.rewards.isNotEmpty && const {'rooms', 'families', 'agencies'}.contains(s.board)) t.eventOwner,
            ]) Padding(padding: const EdgeInsets.only(bottom: 6), child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [const Padding(padding: EdgeInsets.only(top: 3), child: Icon(Icons.check_circle, size: 15, color: C.gold)), const SizedBox(width: 8), Expanded(child: Text(line, style: const TextStyle(fontSize: 13)))])),
            if (e.rewards.isNotEmpty) ...[Section(t.eventRewards), for (final r in e.rewards) _Reward(r.i('from'), r.i('to'), r.s('kind'), r.s('name'), r.i('days'), ref.watch(eventsApi).picture(r.s('assetUrl')))],
            if (e.state != 'upcoming') ...[Section(e.state == 'ended' ? t.eventResults : t.eventPlaces), if (s.items.isEmpty) Padding(padding: const EdgeInsets.all(16), child: Text(t.noRankings, textAlign: TextAlign.center, style: const TextStyle(color: C.muted))) else ...places(s)],
          ],
        ])),
        if (e.competes && e.state != 'upcoming') if (s.mine case final m?) MyPlace(s.board, m),
      ]);
    }));
  }

  static String _rule(BuildContext c, String board) => switch (board) {
    'givers' => c.t.ruleGivers, 'receivers' => c.t.ruleReceivers, 'rooms' => c.t.ruleRooms, 'hosts' => c.t.ruleHosts, 'families' => c.t.ruleFamilies, 'players' => c.t.rulePlayers, 'lucky' => c.t.ruleLucky, 'golden_glory' => c.t.ruleGlory, _ => c.t.ruleAgencies,
  };
}

class _Reward extends StatelessWidget {
  const _Reward(this.from, this.to, this.kind, this.name, this.days, this.url);
  final int from, to, days;
  final String kind, name, url;
  @override
  Widget build(BuildContext context) {
    final t = context.t, icon = Icon(switch (kind) { 'frames' => Icons.filter_frames, 'entrances' => Icons.auto_awesome, _ => Icons.military_tech }, color: C.gold);
    return Panel(margin: const EdgeInsets.only(bottom: 8), padding: const EdgeInsets.all(10), child: Row(children: [
      SizedBox.square(dimension: 48, child: url.isEmpty ? icon : CachedNetworkImage(imageUrl: url, errorWidget: (_, _, _) => icon)), const SizedBox(width: 10),
      Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        UserText(name, maxLines: 1, style: const TextStyle(fontWeight: FontWeight.w600)),
        Text('${switch (kind) { 'frames' => t.itemFrame, 'entrances' => t.itemEntrance, _ => t.itemBadge }} · ${days == 0 ? t.itemForever : t.itemDays(days)}', style: const TextStyle(fontSize: 12, color: C.muted)),
      ])),
      const SizedBox(width: 6), Pill(from == to ? t.eventPlace(from) : t.eventPlaceRange(from, to), gold: from == 1),
    ]));
  }
}
