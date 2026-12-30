import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/models.dart';
import '../../core/services.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../help/help_widgets.dart';
import '../money/money.dart' show inOrder;
import 'look.dart';
import 'membership_api.dart';

Map<String, String> _kinds(BuildContext c) => {'frames': c.t.frames, 'entrances': c.t.entrances, 'badges': c.t.badges};

/// Who may buy an item, null when everybody may.
String? _only(BuildContext c, Doc d) => switch (d.s('eligibility')) {
  'vip' || 'svip' => c.t.needLevel('${d.s('eligibility').toUpperCase()} ${d.i('minLevel') < 1 ? 1 : d.i('minLevel')}'), 'golden_glory' => c.t.needGlory, _ => null,
};

/// A large look at an item. A moving picture plays by itself.
Future<void> _look(BuildContext context, Doc d, String kind) => sheet<void>(context, Padding(
  padding: const EdgeInsets.fromLTRB(20, 0, 20, 28),
  child: Column(mainAxisSize: MainAxisSize.min, children: [DecorArt(d, kind, size: 220), const SizedBox(height: 12), Text(d.s('name'), style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600))]),
));

/// Frames, entrances and badges for coins.
class StoreScreen extends ConsumerStatefulWidget {
  const StoreScreen({super.key});
  @override
  ConsumerState<StoreScreen> createState() => _StoreScreenState();
}

class _StoreScreenState extends ConsumerState<StoreScreen> {
  String _kind = 'frames';

  /// One request id for each item until it is bought, so trying again after a lost answer never charges twice.
  final _ids = <String, String>{};

  Future<void> _reload() async {
    ref..invalidate(storeProvider(_kind))..invalidate(bagProvider);
    try {
      await ref.read(storeProvider(_kind).future);
    } catch (_) {} // The page shows the error itself.
  }

  Future<void> _buy(Doc d) async {
    final t = context.t, kind = _kind, days = d.i('durationDays'), price = inOrder(full(d.i('priceCoins')));
    if (!await confirm(context, d.s('name'), body: days == 0 ? t.itemCostForever(price) : t.levelCost(price, days), yes: t.buy) || !mounted) return;
    var refused = false;
    final ok = await run(context, () async {
      try {
        await ref.read(membershipApi).buy(kind, d, _ids[d.id] ??= newRequestId());
      } on AppError catch (e) {
        refused = !const {'offline', 'unavailable'}.contains(e.code);
        rethrow;
      }
    }, done: t.itemDone);
    if (ok || refused) _ids.remove(d.id);
    if (mounted) ok ? refreshMine(ref) : ref.invalidate(storeProvider(kind));
  }

  @override
  Widget build(BuildContext context) {
    final t = context.t, bag = ref.watch(bagProvider).value ?? const <Doc>[];
    bool forever(Doc d) => bag.any((i) => i.s('kind') == _kind && i.s('itemId') == d.id && i.data['expiresAt'] == null);
    return MehfilPage(
      title: t.store, actions: [IconButton(tooltip: t.bag, onPressed: () => context.push('/bag'), icon: const Icon(Icons.backpack_outlined))],
      body: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Padding(padding: const EdgeInsets.fromLTRB(16, 8, 16, 0), child: Choices(options: _kinds(context), value: _kind, onChanged: (v) => setState(() => _kind = v))),
        Expanded(child: Refreshed(value: ref.watch(storeProvider(_kind)), reload: _reload, builder: (list) => list.isEmpty ? emptyList(t.storeEmpty) : ListView(padding: const EdgeInsets.all(16), children: [
          for (final d in list) Panel(
            margin: const EdgeInsets.only(bottom: 10), padding: const EdgeInsets.all(12), onTap: () => _look(context, d, _kind),
            child: Row(children: [
              DecorArt(d, _kind), const SizedBox(width: 12),
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(d.s('name'), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600)),
                Amount(d.i('priceCoins')), Text(d.i('durationDays') == 0 ? t.forever : t.forDays(d.i('durationDays')), style: const TextStyle(fontSize: 12, color: C.muted)),
                if (_only(context, d) case final who?) Text(who, style: TextStyle(fontSize: 12, color: d.b('eligible') ? C.gold : C.danger)),
              ])),
              const SizedBox(width: 8),
              if (forever(d)) Text(t.inBag, style: const TextStyle(fontSize: 12.5, color: C.muted)) else BusyButton(small: true, label: t.buy, onPressed: d.b('eligible') ? () => _buy(d) : null),
            ]),
          ),
        ]))),
      ]),
    );
  }
}

/// What I own: wear it, take it off, and see until when it lasts.
class BagScreen extends ConsumerWidget {
  const BagScreen({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t;
    Future<void> reload() async {
      ref.invalidate(bagProvider);
      try {
        await ref.read(bagProvider.future);
      } catch (_) {} // The page shows the error itself.
    }

    String from(Doc i) => switch (i.s('source')) { 'vip' => 'VIP', 'svip' => 'SVIP', 'golden_glory' => t.goldenGlory, 'purchase' => t.itemBought, _ => t.itemPrize };
    Widget item(Doc i) => Panel(
      margin: const EdgeInsets.only(bottom: 10), padding: const EdgeInsets.all(12), onTap: () => _look(context, i, i.s('kind')),
      child: Row(children: [
        Opacity(opacity: i.b('expired') ? .4 : 1, child: DecorArt(i, i.s('kind'))), const SizedBox(width: 12),
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(i.s('name'), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600)),
          Text(from(i), style: const TextStyle(fontSize: 12, color: C.muted)),
          Text(i.data['expiresAt'] == null ? t.forever : i.b('expired') ? t.itemEnded(dayOf(i, 'expiresAt')) : t.levelUntil(dayOf(i, 'expiresAt')), style: const TextStyle(fontSize: 12, color: C.muted)),
        ])),
        const SizedBox(width: 8),
        if (!i.b('expired')) BusyButton(small: true, outlined: i.b('equipped'), label: i.b('equipped') ? t.takeOff : t.wear, onPressed: () async {
          await run(context, () => ref.read(membershipApi).wear(i.id, !i.b('equipped')));
          if (context.mounted) refreshMine(ref);
        }),
      ]),
    );
    return MehfilPage(
      title: t.bag, actions: [IconButton(tooltip: t.store, onPressed: () => context.push('/store'), icon: const Icon(Icons.storefront_outlined))],
      body: Refreshed(value: ref.watch(bagProvider), reload: reload, builder: (all) {
        if (all.isEmpty) return emptyList(t.bagEmpty);
        final old = [for (final i in all) if (i.b('expired')) i];
        return ListView(padding: const EdgeInsets.fromLTRB(16, 0, 16, 16), children: [
          for (final e in _kinds(context).entries) if (all.any((i) => i.s('kind') == e.key && !i.b('expired'))) ...[Section(e.value), for (final i in all) if (i.s('kind') == e.key && !i.b('expired')) item(i)],
          if (old.isNotEmpty) ...[Section(t.expiredItems), for (final i in old) item(i)],
        ]);
      }),
    );
  }
}
