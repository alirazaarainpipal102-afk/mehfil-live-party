import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/api.dart';
import '../../core/models.dart';
import '../../core/providers.dart';
import '../../core/services.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../membership/look.dart';
import '../membership/membership_api.dart';
import 'live_api.dart';
import 'lucky.dart';

Doc _doc(Object? v, [String id = 'id']) => Doc('${(v! as Map)[id]}', Map<String, dynamic>.from(v as Map));
String giftName(BuildContext c, Doc g) => c.urdu && g.s('nameUr').isNotEmpty ? g.s('nameUr') : g.s('name');

/// The picture of a gift. Files live on our server, so the address starts there.
class GiftPicture extends ConsumerWidget {
  const GiftPicture(this.gift, {super.key, this.size = 56});
  final Doc gift;
  final double size;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final code = gift.s('code'), url = gift.s('imageUrl');
    if (url.isEmpty && !GiftArt.builtIn.contains(code)) return Icon(gift.i('goldenGloryPosition') > 0 ? Icons.workspace_premium : Icons.card_giftcard, size: size * .8, color: C.gold);
    return GiftArt(code, url: url.isEmpty ? '' : '${ref.read(apiProvider).base}$url', size: size);
  }
}

/// A live `gift` event in the shape the shared gift animation plays. A small gift plays on the seat of its receiver, if [seated]; from 500,000 coins, and always
/// for Prime Set and Golden Glory, it fills the screen.
Doc giftShow(Json e, String base, {bool seated = false}) {
  final g = _doc(e['gift']), total = g.i('priceCoins') * (e['quantity'] as int), moving = g.s('animationUrl').isNotEmpty ? g.s('animationUrl') : g.s('imageUrl');
  final theme = g.i('goldenGloryPosition') > 0 ? 'gold' : g.s('category') == 'prime' ? 'prime' : '';
  return Doc('${e['id']}', {
    'name': Person.of(e['sender']).name, 'from': Person.of(e['sender']).id, 'to': Person.of(e['receiver']).id, 'toNames': [Person.of(e['receiver']).name], 'count': e['quantity'], 'combo': e['combo'] ?? 1,
    'giftId': g.s('code'), 'giftName': g.s('name'), 'giftNameUr': g.s('nameUr').isEmpty ? g.s('name') : g.s('nameUr'),
    'url': moving.isEmpty ? '' : '$base$moving', 'ms': g.s('animationUrl').isEmpty && theme.isEmpty ? 0 : g.i('animationMs'), 'theme': theme,
    if (e['lucky'] case final Map<Object?, Object?> l) ...{'luckyBest': l['best'], 'luckyPoints': l['points']},
    'effect': theme.isNotEmpty ? 'fullscreen' : g.s('code') == 'car' ? 'drive' : total >= 500000 ? 'fullscreen' : total >= 50000 ? 'burst' : seated ? 'seat' : 'float',
  });
}

/// Who sent what to whom, how often in a row, and what a lucky gift drew.
String giftText(BuildContext c, Doc g) => [
  c.t.giftSent(g.s('name'), g.s(c.urdu ? 'giftNameUr' : 'giftName'), g.i('count'), g.l('toNames').join('، ')),
  if (g.i('combo') > 1) c.t.comboTimes(g.i('combo')),
  if (g.i('luckyPoints') > 0) '\u2066×${g.i('luckyBest')}\u2069 ${c.t.luckyPoints(full(g.i('luckyPoints')))}',
].join(' · ');

final giftShelfProvider = FutureProvider.autoDispose<({bool open, List<Doc> gifts, List<String> hot})>((ref) async {
  final m = (await ref.watch(apiProvider).call('GET', '/v1/gifts'))! as Map;
  return (open: m['sendingEnabled'] == true, gifts: [for (final g in m['gifts'] as List) _doc(g)], hot: [for (final id in m['hot'] as List) '$id']);
});

/// Golden Glory of a person: how many of the ten gifts, and whether the set is complete.
final gloryProvider = FutureProvider.autoDispose.family<({int collected, bool complete, List<Doc> gifts, List<Doc> badges}), String>((ref, id) async {
  final m = (await ref.watch(apiProvider).call('GET', '/v1/users/$id/showcase'))! as Map, g = m['goldenGlory'] as Map;
  return (collected: g['collected'] as int, complete: m['goldenGloryTag'] == true, gifts: [for (final x in g['gifts'] as List) _doc(x)], badges: [for (final x in m['wearing'] as List) if ((x as Map)['kind'] == 'badge') _doc(x)]);
});

/// The gift drawer. The server sorts every gift into its tab; the last one is my own bag.
class LiveGifts extends ConsumerStatefulWidget {
  const LiveGifts({super.key, required this.roomId, required this.people, this.to, this.tab = 'hot'});
  final String roomId;

  /// Who can receive a gift: id -> person.
  final Map<String, Person> people;
  final String? to;

  /// The tab to open first.
  final String tab;
  @override
  ConsumerState<LiveGifts> createState() => _LiveGiftsState();
}

class _LiveGiftsState extends ConsumerState<LiveGifts> with SingleTickerProviderStateMixin {
  late final Set<String> _to = {widget.to ?? widget.people.keys.first};
  late String _tab = widget.tab;
  String? _gift;
  int _count = 1, _combo = 0;
  bool _busy = false;

  /// Time left to go on with the combo. The server allows ten seconds; stopping earlier leaves time for a slow network.
  late final _left = AnimationController(vsync: this, duration: const Duration(seconds: 8))..addStatusListener((s) => s == AnimationStatus.completed && mounted ? setState(() => _combo = 0) : null);

  /// One request id for each receiver, kept across retries: an uncertain network failure can never charge twice.
  final _ids = <String, String>{};

  @override
  void dispose() {
    _left.dispose();
    super.dispose();
  }

  void _change(VoidCallback f) => setState(() {
    f();
    _ids.clear();
    _combo = 0;
    _left.stop();
  });

  Future<void> _send(Doc gift) async {
    if (_busy) return;
    final api = ref.read(apiProvider), t = context.t, people = [..._to];
    var stale = false, points = 0, best = 0, combo = 1, prime = false;
    final won = <String>[];
    setState(() => _busy = true);
    _left.stop();
    final ok = await run(context, () async {
      try {
        for (final id in people) {
          final r = await api.call('POST', '/v1/gifts/send', {'giftId': gift.id, 'receiverId': id, 'roomId': widget.roomId, 'quantity': _count, 'priceCoins': gift.i('priceCoins'), 'requestId': _ids[id] ??= newRequestId()});
          if (r is! Map) continue;
          if (r['combo'] case final int n when n > combo) combo = n;
          prime = prime || r['primeBadgeNew'] == true;
          if (r['lucky'] case final Map<Object?, Object?> l) {
            points += l['points']! as int;
            if ((l['best']! as int) > best) best = l['best']! as int;
            won.addAll([for (final u in l['unlocked']! as List) '${(u as Map)['name']}']);
          }
        }
      } on AppError catch (e) {
        stale = const {'price_changed', 'not-found', 'gifts_closed'}.contains(e.code);
        rethrow;
      }
    }, done: null);
    if (!mounted) return;
    setState(() {
      _busy = false;
      _combo = ok ? combo : 0;
      if (ok) _ids.clear(); // After a failure the same ids are sent again.
    });
    if (ok) unawaited(_left.forward(from: 0));
    if (ok) {
      // In a combo the counter on the button says enough.
      final text = [if (points > 0) '\u2066×$best\u2069 ${t.luckyWon(full(points))}' else if (combo == 1) t.giftDone, for (final w in won) t.luckyUnlocked(w), if (prime) t.primeBadgeWon].join('\n');
      if (text.isNotEmpty) toast(context, text);
    }
    if (points > 0) ref.invalidate(luckyProvider);
    if (prime) ref.invalidate(bagProvider);
    ref.invalidate(apiWalletProvider);
    if (stale) ref.invalidate(giftShelfProvider);
  }

  void _go(String path) {
    final r = GoRouter.of(context);
    Navigator.pop(context);
    unawaited(r.push(path));
  }

  Widget _face(String name, bool on, Widget picture, VoidCallback f) => Semantics(
    button: true, selected: on,
    child: GestureDetector(onTap: f, child: SizedBox(width: 62, child: Column(children: [picture, Text(name, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 11, color: on ? C.gold : C.muted))]))),
  );

  Widget _tile(bool on, VoidCallback f, List<Widget> children) => Semantics(button: true, selected: on, child: GestureDetector(onTap: f, child: AnimatedContainer(
    duration: const Duration(milliseconds: 160), padding: const EdgeInsets.all(5),
    decoration: BoxDecoration(color: on ? C.card : Colors.transparent, borderRadius: BorderRadius.circular(16), border: Border.all(color: on ? C.gold : Colors.transparent)),
    child: Column(mainAxisAlignment: MainAxisAlignment.center, children: children),
  )));
  Widget _grid(List<Widget> tiles) => GridView.count(crossAxisCount: 4, childAspectRatio: .76, mainAxisSpacing: 6, crossAxisSpacing: 6, children: tiles);

  /// Decorations I own. Gifts are bought when they are sent, so there are none to keep.
  Widget _bag() {
    final t = context.t, bag = ref.watch(bagProvider);
    if (bag.hasError && !bag.hasValue) return Empty(friendly(context, bag.error!), icon: Icons.cloud_off, action: FilledButton(onPressed: () => ref.invalidate(bagProvider), child: Text(t.retry)));
    return Async(bag, (all) {
      final mine = [for (final i in all) if (!i.b('expired')) i];
      if (mine.isEmpty) return Center(child: Text(t.bagEmpty, style: const TextStyle(color: C.muted)));
      return _grid([for (final i in mine) _tile(i.b('equipped'), () async {
        if (_busy) return;
        setState(() => _busy = true);
        await run(context, () => ref.read(membershipApi).wear(i.id, !i.b('equipped')));
        if (!mounted) return;
        setState(() => _busy = false);
        refreshMine(ref);
      }, [
        Expanded(child: DecorArt(i, i.s('kind'))), Text(i.s('name'), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11.5)),
        Text(i.b('equipped') ? t.takeOff : t.wear, style: const TextStyle(fontSize: 11, color: C.gold)),
      ])]);
    });
  }

  Widget _note(String text, [Widget? more]) => Padding(padding: const EdgeInsets.only(top: 6), child: Row(children: [Expanded(child: Text(text, style: const TextStyle(fontSize: 11.5, color: C.muted))), ?more]));

  @override
  Widget build(BuildContext context) {
    final t = context.t, shelf = ref.watch(giftShelfProvider), wallet = ref.watch(walletProvider);
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 0, 16, 20),
      child: shelf.hasError && !shelf.hasValue ? Empty(friendly(context, shelf.error!), icon: Icons.cloud_off, action: FilledButton(onPressed: () => ref.invalidate(giftShelfProvider), child: Text(t.retry))) : Async(shelf, (s) {
        if (!s.open || s.gifts.isEmpty) return Empty(s.open ? t.noGifts : t.giftsClosed, icon: Icons.card_giftcard);
        final names = {'hot': t.tabHot, 'standard': t.tabStandard, 'premium': t.tabPremium, 'lucky': t.tabLucky, 'prime': t.tabPrime, 'golden_glory': t.goldenGlory, 'backpack': t.backpack};
        final by = {for (final k in names.keys) k: [for (final g in s.gifts) if (g.s('tab') == k) g], 'hot': [for (final id in s.hot) ...s.gifts.where((g) => g.id == id)]};
        final tabs = [for (final k in names.keys) if (k == 'backpack' || by[k]!.isNotEmpty) k], tab = tabs.contains(_tab) ? _tab : tabs.first, bag = tab == 'backpack';
        final gift = s.gifts.where((g) => g.id == _gift).firstOrNull, total = (gift?.i('priceCoins') ?? 0) * _count * _to.length, all = _to.containsAll(widget.people.keys);
        return Column(mainAxisSize: MainAxisSize.min, children: [
          SizedBox(
            height: 66,
            child: ListView(scrollDirection: Axis.horizontal, children: [
              if (widget.people.length > 1)
                _face(t.allOnMic, all, Container(width: 42, height: 42, decoration: BoxDecoration(shape: BoxShape.circle, gradient: C.royal, border: Border.all(color: all ? C.gold : C.line, width: 2)), child: const Icon(Icons.groups, size: 22, color: C.gold)),
                    () => _change(() => all ? _to.removeAll(widget.people.keys.skip(1).toList()) : _to.addAll(widget.people.keys))),
              for (final p in widget.people.values)
                _face(p.name, _to.contains(p.id), Avatar(p.photo, name: p.name, size: 42, ring: _to.contains(p.id) ? C.gold : C.line), () => _change(() => _to.contains(p.id) ? _to.remove(p.id) : _to.add(p.id))),
            ]),
          ),
          SizedBox(
            height: 40,
            child: ListView(scrollDirection: Axis.horizontal, children: [
              for (final k in tabs) TextButton(
                // Another tab starts without a choice, so a gift that is out of sight is never sent.
                onPressed: () => k == tab ? null : _change(() { _tab = k; _gift = null; }), style: TextButton.styleFrom(padding: const EdgeInsets.symmetric(horizontal: 10), minimumSize: const Size(48, 40)),
                child: Text(names[k]!, style: TextStyle(color: k == tab ? C.gold : C.muted, fontWeight: k == tab ? FontWeight.w700 : FontWeight.w500)),
              ),
            ]),
          ),
          SizedBox(height: 236, child: bag ? _bag() : _grid([
            for (final g in by[tab]!) _tile(g.id == _gift, () => _change(() => _gift = g.id), [
              Expanded(child: GiftPicture(g)), Text(giftName(context, g), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11.5)), FittedBox(child: Amount(g.i('priceCoins'), size: 11)),
            ]),
          ])),
          if (bag) ...[
            _note(t.bagPlay), const SizedBox(height: 8),
            FilledButton.icon(onPressed: () => _go('/store'), icon: const Icon(Icons.storefront_outlined, size: 18), label: Text(t.store)),
          ] else ...[
            if (tab == 'prime') _note(t.primeBadgeNote),
            if (tab == 'golden_glory') _note(t.gloryNote, TextButton(onPressed: () => _go('/rankings?board=golden_glory'), child: Text(t.gloryRanking))),
            // The chances stand beside the button wherever a lucky gift is chosen.
            if (tab == 'lucky' || gift?.s('tab') == 'lucky') const Padding(padding: EdgeInsets.only(top: 6), child: Align(alignment: AlignmentDirectional.centerStart, child: LuckyOdds())),
            const SizedBox(height: 8),
            Row(children: [
              for (final n in const [1, 10, 99])
                Padding(padding: const EdgeInsetsDirectional.only(end: 6), child: ChoiceChip(label: Text('×$n', style: TextStyle(color: _count == n ? C.ink : Colors.white)), selected: _count == n, onSelected: (_) => _change(() => _count = n))),
            ]),
            const SizedBox(height: 8),
            Row(children: [
              Expanded(child: InkWell(
                onTap: () => _go('/wallet'),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(t.purchasedCoins, style: const TextStyle(fontSize: 11, color: C.muted)), Amount(wallet.i('coins'), size: 15)]),
              )),
              if (_combo > 0 && gift != null) _Combo(count: _combo, left: _left, price: total, onTap: _busy ? null : () => _send(gift))
              else BusyButton(label: total == 0 ? t.send : '${t.send} · ${compact(total)}', onPressed: gift == null || _to.isEmpty ? null : () => _send(gift)),
            ]),
          ],
        ]);
      }),
    );
  }
}

/// Sends the same again. The ring shows how long the combo stays open.
class _Combo extends StatelessWidget {
  const _Combo({required this.count, required this.left, required this.price, required this.onTap});
  final int count, price;
  final Animation<double> left;
  final VoidCallback? onTap;
  @override
  Widget build(BuildContext context) => Semantics(button: true, label: context.t.comboTimes(count), child: GestureDetector(
    onTap: onTap,
    child: SizedBox.square(dimension: 72, child: Stack(alignment: Alignment.center, children: [
      AnimatedBuilder(animation: left, builder: (_, _) => SizedBox.square(dimension: 70, child: CircularProgressIndicator(value: 1 - left.value, strokeWidth: 4, color: C.gold, backgroundColor: C.line))),
      Container(
        width: 58, height: 58, decoration: const BoxDecoration(shape: BoxShape.circle, gradient: C.royal),
        child: ExcludeSemantics(child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
          Text(context.t.comboAgain, style: const TextStyle(fontSize: 10.5, color: C.cream)), Text('\u2066×$count\u2069', style: const TextStyle(fontSize: 16, height: 1.1, fontWeight: FontWeight.w800, color: C.gold)),
          Text(compact(price), style: const TextStyle(fontSize: 10, color: C.cream)),
        ])),
      ),
    ])),
  ));
}

/// The badges a person wears.
class BadgeRow extends ConsumerWidget {
  const BadgeRow(this.uid, {super.key});
  final String uid;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final badges = ref.watch(gloryProvider(uid)).value?.badges ?? const <Doc>[];
    if (badges.isEmpty) return const SizedBox.shrink();
    return Padding(padding: const EdgeInsets.only(top: 8), child: Wrap(spacing: 6, runSpacing: 6, alignment: WrapAlignment.center, children: [
      for (final b in badges) b.s('assetUrl').isEmpty ? Pill(b.s('name'), icon: Icons.military_tech) : Tooltip(message: b.s('name'), child: DecorArt(b, 'badges', size: 34)),
    ]));
  }
}

/// The ten Golden Glory gifts of a person, in one row.
class GloryRow extends ConsumerWidget {
  const GloryRow(this.uid, {super.key});
  final String uid;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final g = ref.watch(gloryProvider(uid)).value;
    if (g == null || g.collected == 0) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(top: 12),
      child: Column(children: [
        g.complete ? Pill(context.t.gloryComplete, gold: true) : Text('${context.t.goldenGlory} \u2066${g.collected}/${g.gifts.length}\u2069', style: const TextStyle(fontSize: 12, color: C.gold)),
        const SizedBox(height: 6),
        Wrap(spacing: 4, children: [for (final x in g.gifts) Opacity(opacity: x.data['receivedAt'] == null ? .2 : 1, child: Tooltip(message: giftName(context, x), child: GiftPicture(x, size: 24)))]),
      ]),
    );
  }
}
