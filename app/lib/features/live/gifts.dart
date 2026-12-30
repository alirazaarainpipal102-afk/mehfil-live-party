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

/// A live `gift` event in the shape the shared gift animation plays.
Doc giftShow(Json e, String base) {
  final g = _doc(e['gift']), total = g.i('priceCoins') * (e['quantity'] as int), moving = g.s('animationUrl').isNotEmpty ? g.s('animationUrl') : g.s('imageUrl');
  return Doc('${e['id']}', {
    'name': Person.of(e['sender']).name, 'toNames': [Person.of(e['receiver']).name], 'count': e['quantity'], 'giftId': g.s('code'), 'giftName': g.s('name'), 'giftNameUr': g.s('nameUr').isEmpty ? g.s('name') : g.s('nameUr'),
    'url': moving.isEmpty ? '' : '$base$moving', 'ms': g.s('animationUrl').isEmpty ? 0 : g.i('animationMs'),
    if (e['lucky'] case final Map<Object?, Object?> l) ...{'luckyBest': l['best'], 'luckyPoints': l['points']},
    'effect': g.s('code') == 'car' ? 'drive' : total >= 1000000 ? 'fullscreen' : total >= 50000 ? 'burst' : 'float',
  });
}

/// Who sent what to whom, and what a lucky gift drew.
String giftText(BuildContext c, Doc g) => [
  c.t.giftSent(g.s('name'), g.s(c.urdu ? 'giftNameUr' : 'giftName'), g.i('count'), g.l('toNames').join('، ')),
  if (g.i('luckyPoints') > 0) '\u2066×${g.i('luckyBest')}\u2069 ${c.t.luckyPoints(full(g.i('luckyPoints')))}',
].join(' · ');

final giftShelfProvider = FutureProvider.autoDispose<({bool open, List<Doc> categories, List<Doc> gifts})>((ref) async {
  final m = (await ref.watch(apiProvider).call('GET', '/v1/gifts'))! as Map;
  return (open: m['sendingEnabled'] == true, categories: [for (final c in m['categories'] as List) _doc(c, 'key')], gifts: [for (final g in m['gifts'] as List) _doc(g)]);
});

/// Golden Glory of a person: how many of the ten gifts, and whether the set is complete.
final gloryProvider = FutureProvider.autoDispose.family<({int collected, bool complete, List<Doc> gifts, List<Doc> badges}), String>((ref, id) async {
  final m = (await ref.watch(apiProvider).call('GET', '/v1/users/$id/showcase'))! as Map, g = m['goldenGlory'] as Map;
  return (collected: g['collected'] as int, complete: m['goldenGloryTag'] == true, gifts: [for (final x in g['gifts'] as List) _doc(x)], badges: [for (final x in m['wearing'] as List) if ((x as Map)['kind'] == 'badge') _doc(x)]);
});

class LiveGifts extends ConsumerStatefulWidget {
  const LiveGifts({super.key, required this.roomId, required this.people, this.to, this.category});
  final String roomId;

  /// Who can receive a gift: id -> person.
  final Map<String, Person> people;
  final String? to;

  /// The category to open first.
  final String? category;
  @override
  ConsumerState<LiveGifts> createState() => _LiveGiftsState();
}

class _LiveGiftsState extends ConsumerState<LiveGifts> {
  late final Set<String> _to = {widget.to ?? widget.people.keys.first};
  late String? _category = widget.category;
  String? _gift;
  int _count = 1;

  /// One request id for each receiver, kept across retries: an uncertain network failure can never charge twice.
  final _ids = <String, String>{};

  void _change(VoidCallback f) => setState(() {
    f();
    _ids.clear();
  });

  Future<void> _send(Doc gift) async {
    final api = ref.read(apiProvider), t = context.t, people = [..._to];
    var stale = false, points = 0, best = 0;
    final won = <String>[];
    final ok = await run(context, () async {
      try {
        for (final id in people) {
          final r = await api.call('POST', '/v1/gifts/send', {'giftId': gift.id, 'receiverId': id, 'roomId': widget.roomId, 'quantity': _count, 'priceCoins': gift.i('priceCoins'), 'requestId': _ids[id] ??= newRequestId()});
          if ((r as Map?)?['lucky'] case final Map<Object?, Object?> l) {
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
    if (ok) toast(context, points == 0 ? t.giftDone : ['\u2066×$best\u2069 ${t.luckyWon(full(points))}', for (final w in won) t.luckyUnlocked(w)].join('\n'));
    if (points > 0) ref.invalidate(luckyProvider);
    ref.invalidate(apiWalletProvider);
    if (stale) ref.invalidate(giftShelfProvider);
    if (ok) _change(() {});
  }

  @override
  Widget build(BuildContext context) {
    final t = context.t, shelf = ref.watch(giftShelfProvider), wallet = ref.watch(walletProvider);
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 0, 16, 20),
      child: shelf.hasError && !shelf.hasValue ? Empty(friendly(context, shelf.error!), icon: Icons.cloud_off, action: FilledButton(onPressed: () => ref.invalidate(giftShelfProvider), child: Text(t.retry))) : Async(shelf, (s) {
        final used = [for (final c in s.categories) if (s.gifts.any((g) => g.s('category') == c.id)) c];
        if (!s.open || used.isEmpty) return Empty(s.open ? t.noGifts : t.giftsClosed, icon: Icons.card_giftcard);
        final category = used.any((c) => c.id == _category) ? _category! : used.first.id, list = [for (final g in s.gifts) if (g.s('category') == category) g];
        final gift = s.gifts.where((g) => g.id == _gift).firstOrNull, total = (gift?.i('priceCoins') ?? 0) * _count * _to.length;
        return Column(mainAxisSize: MainAxisSize.min, children: [
          SizedBox(
            height: 66,
            child: ListView(scrollDirection: Axis.horizontal, children: [
              for (final p in widget.people.values)
                Semantics(
                  button: true, selected: _to.contains(p.id),
                  child: GestureDetector(
                    onTap: () => _change(() => _to.contains(p.id) ? _to.remove(p.id) : _to.add(p.id)),
                    child: SizedBox(width: 62, child: Column(children: [
                      Avatar(p.photo, name: p.name, size: 42, ring: _to.contains(p.id) ? C.gold : C.line),
                      Text(p.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 11, color: _to.contains(p.id) ? C.gold : C.muted)),
                    ])),
                  ),
                ),
            ]),
          ),
          SizedBox(
            height: 40,
            child: ListView(scrollDirection: Axis.horizontal, children: [
              for (final c in used) TextButton(onPressed: () => setState(() => _category = c.id), child: Text(giftName(context, c), style: TextStyle(color: c.id == category ? C.gold : C.muted))),
            ]),
          ),
          SizedBox(
            height: 236,
            child: GridView.count(crossAxisCount: 4, childAspectRatio: .76, mainAxisSpacing: 6, crossAxisSpacing: 6, children: [
              for (final g in list)
                Semantics(
                  button: true, selected: g.id == _gift,
                  child: GestureDetector(
                    onTap: () => _change(() => _gift = g.id),
                    child: AnimatedContainer(
                      duration: const Duration(milliseconds: 160), padding: const EdgeInsets.all(5),
                      decoration: BoxDecoration(color: g.id == _gift ? C.card : Colors.transparent, borderRadius: BorderRadius.circular(16), border: Border.all(color: g.id == _gift ? C.gold : Colors.transparent)),
                      child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                        Expanded(child: GiftPicture(g)), Text(giftName(context, g), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11.5)), FittedBox(child: Amount(g.i('priceCoins'), size: 11)),
                      ]),
                    ),
                  ),
                ),
            ]),
          ),
          if (category == 'lucky') const Padding(padding: EdgeInsets.only(top: 6), child: Align(alignment: AlignmentDirectional.centerStart, child: LuckyOdds())),
          const SizedBox(height: 8),
          Row(children: [
            for (final n in const [1, 5, 10, 99])
              Padding(padding: const EdgeInsetsDirectional.only(end: 6), child: ChoiceChip(label: Text('×$n', style: TextStyle(color: _count == n ? C.ink : Colors.white)), selected: _count == n, onSelected: (_) => _change(() => _count = n))),
          ]),
          const SizedBox(height: 8),
          Row(children: [
            Expanded(child: InkWell(
              onTap: () { final r = GoRouter.of(context); Navigator.pop(context); unawaited(r.push('/wallet')); },
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(t.purchasedCoins, style: const TextStyle(fontSize: 11, color: C.muted)), Amount(wallet.i('coins'), size: 15)]),
            )),
            BusyButton(label: total == 0 ? t.send : '${t.send} · ${compact(total)}', onPressed: gift == null || _to.isEmpty ? null : () => _send(gift)),
          ]),
        ]);
      }),
    );
  }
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
