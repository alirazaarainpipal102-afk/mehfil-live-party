import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/api.dart';
import '../../core/models.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../games/blind_box.dart' show chance;
import '../membership/look.dart' show DecorArt;
import 'live_api.dart';

List<Doc> _list(Doc d, String k) => [for (final x in d.data[k] as List? ?? const []) Doc('', Map<String, dynamic>.from(x as Map))];

/// Chances, my points, what they open, and big draws. All of it comes from the server.
final luckyProvider = FutureProvider.autoDispose<Doc>((ref) async => Doc('lucky', Map<String, dynamic>.from((await ref.watch(apiProvider).call('GET', '/v1/lucky'))! as Map)));
final roomGiftsProvider = FutureProvider.autoDispose.family<Doc, String>((ref, room) async => Doc(room, Map<String, dynamic>.from((await ref.watch(apiProvider).call('GET', '/v1/rooms/$room/gifts'))! as Map)));

/// Every possible result of a lucky gift with its exact chance. Shown wherever a lucky gift can be sent.
class LuckyOdds extends ConsumerWidget {
  const LuckyOdds({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final d = ref.watch(luckyProvider).value;
    if (d == null) return const SizedBox(height: 44);
    return Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
      Text(context.t.luckyChances, style: const TextStyle(fontSize: 11, color: C.muted)), const SizedBox(height: 4),
      Wrap(spacing: 5, runSpacing: 5, children: [
        for (final o in _list(d, 'odds'))
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
            decoration: BoxDecoration(color: C.card, borderRadius: BorderRadius.circular(10), border: Border.all(color: C.line)),
            child: Text.rich(TextSpan(style: const TextStyle(fontSize: 11), children: [TextSpan(text: '\u2066×${o.i('multiplier')}\u2069 ', style: const TextStyle(color: C.gold, fontWeight: FontWeight.w700)), TextSpan(text: chance(o.i('weight'), d.i('total')))])),
          ),
      ]),
    ]);
  }
}

/// The lucky corner of a room.
class LuckySheet extends ConsumerWidget {
  const LuckySheet({super.key, required this.onSend});

  /// Opens the lucky gifts.
  final VoidCallback onSend;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t, v = ref.watch(luckyProvider);
    if (v.hasError && !v.hasValue) return Empty(friendly(context, v.error!), icon: Icons.cloud_off, action: FilledButton(onPressed: () => ref.invalidate(luckyProvider), child: Text(t.retry)));
    return Async(v, (d) {
      final points = d.i('points'), stones = _list(d, 'milestones'), next = stones.where((m) => !m.b('reached')).firstOrNull, winners = _list(d, 'winners');
      return ListView(padding: const EdgeInsets.fromLTRB(16, 0, 16, 24), children: [
        Panel(gradient: C.royal, child: Row(children: [
          const GiftArt('lucky_clover', size: 64), const SizedBox(width: 12),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(t.luckyPlay, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
            Text(t.luckyMine(full(points)), style: const TextStyle(color: C.cream)),
            if (next != null) ...[
              const SizedBox(height: 8), ClipRRect(borderRadius: BorderRadius.circular(8), child: LinearProgressIndicator(value: (points / next.i('points')).clamp(0, 1), minHeight: 7, color: C.gold, backgroundColor: Colors.black26)),
              const SizedBox(height: 4), Text(t.luckyNext(full(next.i('points') - points), next.s('name')), style: const TextStyle(fontSize: 12, color: C.cream)),
            ],
          ])),
        ])),
        const SizedBox(height: 12),
        if (d.b('open')) FilledButton.icon(onPressed: onSend, icon: const Icon(Icons.auto_awesome, size: 18), label: Text(t.luckySend)) else Text(t.luckyClosed, textAlign: TextAlign.center, style: const TextStyle(color: C.muted)),
        const SizedBox(height: 8),
        OutlinedButton.icon(onPressed: () { final r = GoRouter.of(context); Navigator.pop(context); unawaited(r.push('/blind-box')); }, icon: const Icon(Icons.redeem, size: 18), label: Text(t.luckyFree)),
        OutlinedButton.icon(onPressed: () { final r = GoRouter.of(context); Navigator.pop(context); unawaited(r.push('/rankings?board=lucky&period=today')); }, icon: const Icon(Icons.emoji_events_outlined, size: 18), label: Text(t.luckyDaily)),
        const SizedBox(height: 14), const LuckyOdds(),
        const SizedBox(height: 8), Text(t.luckyRule, style: const TextStyle(fontSize: 12, color: C.muted)),
        Section(t.luckyRewards),
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          for (final m in stones) Expanded(child: Semantics(label: '${m.s('name')} ${full(m.i('points'))}', child: ExcludeSemantics(child: Column(children: [
            Stack(alignment: Alignment.center, children: [
              Opacity(opacity: m.b('reached') ? 1 : .5, child: DecorArt(m, m.s('kind'), size: 60)),
              if (!m.b('reached')) const Icon(Icons.lock, size: 16, color: Colors.white70),
            ]),
            const SizedBox(height: 4), Text(m.s('name'), maxLines: 2, textAlign: TextAlign.center, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11)),
            Text(compact(m.i('points')), style: const TextStyle(fontSize: 11.5, color: C.gold, fontWeight: FontWeight.w600)),
          ])))),
        ]),
        if (winners.isNotEmpty) Section(t.luckyWinners),
        for (final w in winners) Padding(padding: const EdgeInsets.only(bottom: 8), child: Row(children: [
          Avatar(Person.of(w.data['person']).photo, name: Person.of(w.data['person']).name, size: 34), const SizedBox(width: 10),
          Expanded(child: Text(Person.of(w.data['person']).name, maxLines: 1, overflow: TextOverflow.ellipsis)),
          Text('\u2066×${w.i('best')}\u2069 · ${t.luckyPoints(full(w.i('points')))}', style: const TextStyle(fontSize: 12.5, color: C.gold)),
        ])),
      ]);
    });
  }
}

/// What the gifts of a room are worth, and who sent and received the most today.
class RoomGiftsSheet extends ConsumerWidget {
  const RoomGiftsSheet({super.key, required this.roomId});
  final String roomId;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t, v = ref.watch(roomGiftsProvider(roomId));
    if (v.hasError && !v.hasValue) return Empty(friendly(context, v.error!), icon: Icons.cloud_off, action: FilledButton(onPressed: () => ref.invalidate(roomGiftsProvider(roomId)), child: Text(t.retry)));
    Widget box(String label, int coins) => Expanded(child: Panel(padding: const EdgeInsets.all(12), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(label, style: const TextStyle(fontSize: 12, color: C.muted)), const SizedBox(height: 4), Amount(coins, size: 18, exact: true)])));
    List<Widget> top(Doc d, String key, String title) => [
      Section(title),
      if (_list(d, key).isEmpty) Text(t.roomNoGifts, style: const TextStyle(color: C.muted)),
      for (final (i, x) in _list(d, key).indexed) Padding(padding: const EdgeInsets.only(bottom: 8), child: Row(children: [
        SizedBox(width: 24, child: Text('${i + 1}', style: TextStyle(color: i < 3 ? C.gold : C.muted, fontWeight: FontWeight.w700))),
        Avatar(Person.of(x.data['person']).photo, name: Person.of(x.data['person']).name, size: 36), const SizedBox(width: 10),
        Expanded(child: Text(Person.of(x.data['person']).name, maxLines: 1, overflow: TextOverflow.ellipsis)), const SizedBox(width: 8), Amount(x.i('coins')),
      ])),
    ];
    return Async(v, (d) => ListView(padding: const EdgeInsets.fromLTRB(16, 0, 16, 24), children: [
      Text(t.roomEarning, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700)), const SizedBox(height: 10),
      Row(children: [box(t.roomToday, d.i('today')), const SizedBox(width: 10), box(t.roomAllTime, d.i('total'))]),
      const SizedBox(height: 8), Text(t.roomEarningNote, style: const TextStyle(fontSize: 12, color: C.muted)),
      ...top(d, 'senders', t.roomTopSenders), ...top(d, 'receivers', t.roomTopReceivers),
    ]));
  }
}
