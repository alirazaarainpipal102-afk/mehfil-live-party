import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/models.dart';
import '../../core/providers.dart';
import '../../core/services.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../help/help_widgets.dart';
import '../money/money.dart' show inOrder;
import 'look.dart';
import 'membership_api.dart';

Map<String, String> _kinds(BuildContext c) => {
  'frames': c.t.frames, 'entrances': c.t.entrances, 'bubbles': c.t.bubbles, 'banners': c.t.profileBanners, 'name_tags': c.t.nameTags, 'mic_waves': c.t.micWaves, 'backgrounds': c.t.roomBackgrounds, 'badges': c.t.badges,
};

typedef Offer = ({int? days, int price});

/// Everything an item is sold for, shortest first.
List<Offer> _offers(Doc d) => [for (final o in d.data['offers'] as List? ?? const []) (days: (o as Map)['days'] as int?, price: o['priceCoins'] as int)];
String _time(BuildContext c, int? days) => days == null ? c.t.forever : c.t.forDays(days);

/// Who may buy an item, null when everybody may.
String? _only(BuildContext c, Doc d) => switch (d.s('eligibility')) {
  'vip' || 'svip' => c.t.needLevel('${d.s('eligibility').toUpperCase()} ${d.i('minLevel') < 1 ? 1 : d.i('minLevel')}'), 'golden_glory' => c.t.needGlory, _ => null,
};

/// A large look at an item, as it looks on me.
Future<void> _look(BuildContext context, Doc d, String kind) => sheet<void>(context, Padding(
  padding: const EdgeInsets.fromLTRB(20, 0, 20, 28),
  child: Column(mainAxisSize: MainAxisSize.min, children: [_OnMe(d, kind), const SizedBox(height: 8), Text(d.s('name'), textAlign: TextAlign.center, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600))]),
));

class _OnMe extends ConsumerWidget {
  const _OnMe(this.item, this.kind);
  final Doc item;
  final String kind;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final u = ref.watch(me);
    return TryOn(item, kind, name: u.name, photo: u.photo);
  }
}

/// Decorations for coins, for 7 days, 30 days or for good. Gifts are not sold here.
class StoreScreen extends ConsumerStatefulWidget {
  const StoreScreen({super.key});
  @override
  ConsumerState<StoreScreen> createState() => _StoreScreenState();
}

class _StoreScreenState extends ConsumerState<StoreScreen> {
  String _kind = 'frames';

  /// One request id for each offer until it is bought, so trying again after a lost answer never charges twice.
  final _ids = <String, String>{};

  Future<void> _reload() async {
    ref..invalidate(storeProvider(_kind))..invalidate(bagProvider);
    try {
      await ref.read(storeProvider(_kind).future);
    } catch (_) {} // The page shows the error itself.
  }

  Future<bool> _buy(Doc d, String kind, Offer o) async {
    final t = context.t, key = '${d.id} ${o.days}';
    var refused = false;
    final ok = await run(context, () async {
      try {
        await ref.read(membershipApi).buy(kind, d.id, o, _ids[key] ??= newRequestId());
      } on AppError catch (e) {
        refused = !const {'offline', 'unavailable'}.contains(e.code);
        rethrow;
      }
    }, done: t.itemDone);
    if (ok || refused) _ids.remove(key);
    if (mounted) ok ? refreshMine(ref) : ref.invalidate(storeProvider(kind));
    return ok;
  }

  @override
  Widget build(BuildContext context) {
    final t = context.t, bag = ref.watch(bagProvider).value ?? const <Doc>[], kinds = _kinds(context);
    bool forever(Doc d) => bag.any((i) => i.s('kind') == _kind && i.s('itemId') == d.id && i.data['expiresAt'] == null);
    final wide = _kind == 'banners' || _kind == 'name_tags';
    return MehfilPage(
      title: t.store, actions: [IconButton(tooltip: t.bag, onPressed: () => context.push('/bag'), icon: const Icon(Icons.backpack_outlined))],
      body: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        SizedBox(height: 56, child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4), children: [
          for (final e in kinds.entries) Padding(padding: const EdgeInsetsDirectional.only(end: 8), child: ChoiceChip(
            avatar: Icon(decorIcon(e.key), size: 17, color: _kind == e.key ? C.ink : C.gold), showCheckmark: false,
            label: Text(e.value, style: TextStyle(color: _kind == e.key ? C.ink : Colors.white, fontWeight: FontWeight.w500)), selected: _kind == e.key, onSelected: (_) => setState(() => _kind = e.key),
          )),
        ])),
        Padding(padding: const EdgeInsets.fromLTRB(16, 0, 16, 6), child: Text(t.storeNote, style: const TextStyle(fontSize: 12, color: C.muted))),
        Expanded(child: Refreshed(value: ref.watch(storeProvider(_kind)), reload: _reload, builder: (list) => list.isEmpty ? emptyList(t.storeEmpty) : GridView.builder(
          key: ValueKey(_kind), padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
          gridDelegate: SliverGridDelegateWithMaxCrossAxisExtent(maxCrossAxisExtent: wide ? 420 : 210, mainAxisSpacing: 12, crossAxisSpacing: 12, mainAxisExtent: 226),
          itemCount: list.length,
          itemBuilder: (context, i) => _Card(list[i], _kind, mine: forever(list[i]), onTap: () => sheet<void>(context, _BuySheet(list[i], _kind, mine: forever(list[i]), buy: _buy))),
        ))),
      ]),
    );
  }
}

/// One item in the shop window.
class _Card extends StatelessWidget {
  const _Card(this.d, this.kind, {required this.mine, required this.onTap});
  final Doc d;
  final String kind;
  final bool mine;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => Semantics(button: true, child: InkWell(
    borderRadius: BorderRadius.circular(20), onTap: onTap,
    child: Container(
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(20), border: Border.all(color: C.gold.withValues(alpha: .35)),
        gradient: const RadialGradient(center: Alignment(0, -.35), radius: 1, colors: [Color(0xFF4A2A86), Color(0xFF251247), Color(0xFF170B2E)]),
      ),
      child: Column(children: [
        Expanded(child: Padding(padding: const EdgeInsets.fromLTRB(8, 10, 8, 4), child: LayoutBuilder(builder: (_, box) => switch (kind) {
          'banners' => Center(child: ProfileBanner(d.s('assetUrl'))),
          _ => Center(child: ClipRRect(borderRadius: BorderRadius.circular(kind == 'backgrounds' ? 12 : 0), child: DecorArt(d, kind, size: box.biggest.width < box.biggest.height ? box.biggest.width : kind == 'name_tags' ? box.biggest.width * .72 : box.biggest.height))),
        }))),
        Padding(padding: const EdgeInsets.symmetric(horizontal: 10), child: Text(d.s('name'), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13.5))),
        const SizedBox(height: 3),
        if (_only(context, d) case final who?) Text(who, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 11.5, color: d.b('eligible') ? C.gold : C.danger)),
        Container(
          width: double.infinity, padding: const EdgeInsets.fromLTRB(10, 7, 10, 9),
          child: mine ? Text(context.t.inBag, textAlign: TextAlign.center, style: const TextStyle(fontSize: 12.5, color: C.muted)) : FittedBox(fit: BoxFit.scaleDown, child: Row(mainAxisSize: MainAxisSize.min, children: [
            Amount(d.i('priceCoins')), Text(' · ${_time(context, d.data['durationDays'] as int?)}', style: const TextStyle(fontSize: 12, color: C.muted)),
          ])),
        ),
      ]),
    ),
  ));
}

/// The item on me, how long to have it, and what that costs. Buying happens only with the button here.
class _BuySheet extends StatefulWidget {
  const _BuySheet(this.d, this.kind, {required this.mine, required this.buy});
  final Doc d;
  final String kind;
  final bool mine;
  final Future<bool> Function(Doc d, String kind, Offer o) buy;
  @override
  State<_BuySheet> createState() => _BuySheetState();
}

class _BuySheetState extends State<_BuySheet> {
  int _at = 0;
  @override
  Widget build(BuildContext context) {
    final t = context.t, d = widget.d, offers = _offers(d), o = offers[_at.clamp(0, offers.length - 1)], price = inOrder(full(o.price)), who = _only(context, d);
    return Padding(padding: const EdgeInsets.fromLTRB(20, 0, 20, 24), child: Column(mainAxisSize: MainAxisSize.min, children: [
      _OnMe(d, widget.kind), const SizedBox(height: 6),
      Text(d.s('name'), textAlign: TextAlign.center, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
      if (who != null) Padding(padding: const EdgeInsets.only(top: 4), child: Text(who, style: TextStyle(fontSize: 12.5, color: d.b('eligible') ? C.gold : C.danger))),
      const SizedBox(height: 14),
      if (widget.mine) Text(t.inBag, style: const TextStyle(color: C.muted)) else ...[
        Row(children: [for (final (i, x) in offers.indexed) Expanded(child: Padding(padding: EdgeInsetsDirectional.only(start: i == 0 ? 0 : 8), child: Semantics(button: true, selected: i == _at, child: InkWell(
          borderRadius: BorderRadius.circular(14), onTap: () => setState(() => _at = i),
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 10),
            decoration: BoxDecoration(borderRadius: BorderRadius.circular(14), color: i == _at ? C.gold.withValues(alpha: .16) : C.card, border: Border.all(color: i == _at ? C.gold : C.line, width: i == _at ? 1.6 : 1)),
            child: Column(children: [
              FittedBox(child: Text(_time(context, x.days), style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600))), const SizedBox(height: 4), FittedBox(child: Amount(x.price, size: 13)),
            ]),
          ),
        ))))]),
        const SizedBox(height: 12),
        Text(o.days == null ? t.itemCostForever(price) : t.levelCost(price, o.days!), textAlign: TextAlign.center, style: const TextStyle(fontSize: 12.5, color: C.muted)),
        const SizedBox(height: 12),
        SizedBox(width: double.infinity, child: BusyButton(label: t.buy, onPressed: d.b('eligible') ? () async {
          final nav = Navigator.of(context);
          if (await widget.buy(d, widget.kind, o) && mounted) nav.pop();
        } : null)),
      ],
    ]));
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
