import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/models.dart';
import '../../core/providers.dart';
import '../../core/services.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';

class SellersScreen extends ConsumerWidget {
  const SellersScreen({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t, my = ref.watch(me), open = ref.watch(settingsProvider).b('coinTradingEnabled'), api = ref.read(backendProvider);
    final application = ref.watch(docProvider('seller_applications/${my.uid}')).value, mine = ref.watch(docProvider('coin_sellers/${my.uid}')).value;
    return MehfilPage(
      title: t.sellers,
      actions: [TextButton(onPressed: () => context.push('/trades'), child: Text(t.myTrades))],
      body: Column(children: [
        if (my.isSeller && mine != null)
          SwitchListTile(title: Text(t.sellerOnline), value: mine.b('online'), activeThumbColor: C.ok, onChanged: (v) => run(context, () => api.call('setSellerOnline', {'online': v})))
        else
          Panel(
            margin: const EdgeInsets.fromLTRB(16, 8, 16, 0), gradient: C.royal,
            child: Row(children: [
              const Icon(Icons.storefront, color: C.gold), const SizedBox(width: 12),
              Expanded(child: Text(application?.s('status') == 'pending' ? t.applicationPending : t.becomeSeller)),
              if (application?.s('status') != 'pending') TextButton(onPressed: () => sheet<void>(context, const _Apply()), child: Text(t.apply)),
            ]),
          ),
        if (!open) Padding(padding: const EdgeInsets.fromLTRB(16, 12, 16, 0), child: Text(t.tradingClosed, textAlign: TextAlign.center, style: const TextStyle(color: C.muted, fontSize: 12.5))),
        Expanded(
          child: LiveList(
            empty: t.noSellers, stream: () => ref.read(dbProvider).collection('coin_sellers').where('status', isEqualTo: 'approved').orderBy('online', descending: true).limit(100).snapshots().map(docs),
            item: (c, d) => Panel(
              margin: const EdgeInsets.only(bottom: 10),
              child: Column(children: [
                Row(children: [
                  Avatar(d.s('photo'), name: d.s('name'), ring: d.b('online') ? C.ok : C.line), const SizedBox(width: 12),
                  Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Row(children: [Flexible(child: Text(d.s('name'), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600))), const SizedBox(width: 4), const Icon(Icons.verified, size: 16, color: C.gold)]),
                    Text('${d.s('city')} · ${d.b('online') ? t.online : t.offline}', style: TextStyle(fontSize: 12, color: d.b('online') ? C.ok : C.muted)),
                  ])),
                  IconButton(tooltip: 'WhatsApp', icon: const Icon(Icons.chat, color: C.ok), onPressed: () => run(c, () async {
                    final ok = await launchUrl(Uri.parse('https://wa.me/${d.s('whatsapp').replaceAll('+', '').replaceFirst(RegExp('^0'), '92')}'), mode: LaunchMode.externalApplication);
                    if (!ok) throw const AppError('unavailable', 'WhatsApp could not be opened.');
                  })),
                ]),
                if (d.id != my.uid) ...[
                  const SizedBox(height: 10),
                  Row(children: [
                    Expanded(child: FilledButton(onPressed: open ? () => sheet<void>(c, _Trade(d, 'buy')) : null, child: Text(t.buy))), const SizedBox(width: 10),
                    Expanded(child: OutlinedButton(onPressed: open ? () => sheet<void>(c, _Trade(d, 'sell')) : null, child: Text(t.sell))),
                  ]),
                ],
              ]),
            ),
          ),
        ),
      ]),
    );
  }
}

class _Apply extends ConsumerStatefulWidget {
  const _Apply();
  @override
  ConsumerState<_Apply> createState() => _ApplyState();
}

class _ApplyState extends ConsumerState<_Apply> {
  final _wa = TextEditingController(), _city = TextEditingController(), _note = TextEditingController();
  @override
  void dispose() {
    for (final c in [_wa, _city, _note]) {
      c.dispose();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final t = context.t;
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(t.becomeSeller, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600)), const SizedBox(height: 14),
        TextField(controller: _wa, keyboardType: TextInputType.phone, decoration: InputDecoration(labelText: t.whatsappNumber, hintText: '+923001234567')), const SizedBox(height: 10),
        TextField(controller: _city, decoration: InputDecoration(labelText: t.city)), const SizedBox(height: 10),
        TextField(controller: _note, maxLength: 300, decoration: InputDecoration(labelText: t.note)), const SizedBox(height: 6),
        BusyButton(label: t.apply, onPressed: () async {
          final nav = Navigator.of(context);
          if (await run(context, () => ref.read(backendProvider).call('applySeller', {'whatsapp': _wa.text.trim(), 'city': _city.text.trim(), 'note': _note.text.trim()}), done: t.applicationSent)) nav.pop();
        }),
      ]),
    );
  }
}

class _Trade extends ConsumerStatefulWidget {
  const _Trade(this.seller, this.kind);
  final Doc seller;
  final String kind;
  @override
  ConsumerState<_Trade> createState() => _TradeState();
}

class _TradeState extends ConsumerState<_Trade> {
  int _coins = 2000000;
  final _id = newRequestId();
  @override
  Widget build(BuildContext context) {
    final t = context.t, s = ref.watch(settingsProvider), perUsd = s.i('coinsPerUsd'), rate = (s.data['pkrPerUsd'] as num?) ?? 0;
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text('${widget.kind == 'buy' ? t.buy : t.sell} · ${widget.seller.s('name')}', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600)), const SizedBox(height: 14),
        Choices(options: {for (final n in const [1000000, 2000000, 5000000, 10000000, 20000000]) '$n': compact(n)}, value: '$_coins', onChanged: (v) => setState(() => _coins = int.parse(v))),
        const SizedBox(height: 14),
        Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [Amount(_coins, size: 18, exact: true), if (perUsd > 0) Text(pkr((_coins * rate * 100) ~/ perUsd), style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600))]),
        const SizedBox(height: 12), Text(widget.kind == 'buy' ? t.buySafety : t.sellSafety, style: const TextStyle(fontSize: 12.5, color: C.muted)), const SizedBox(height: 14),
        BusyButton(label: t.sendRequest, onPressed: () async {
          final nav = Navigator.of(context);
          if (await run(context, () => ref.read(backendProvider).call('createCoinRequest', {'sellerId': widget.seller.id, 'kind': widget.kind, 'coins': _coins, 'requestId': _id}), done: t.requestSent)) nav.pop();
        }),
      ]),
    );
  }
}

String statusLabel(BuildContext c, String s) => switch (s) {
  'pending' => c.t.stPending, 'pending_seller' => c.t.stSeller, 'pending_admin' => c.t.stAdmin, 'accepted' => c.t.stAccepted, 'approved' => c.t.stApproved,
  'completed' || 'paid' => c.t.stCompleted, 'rejected' => c.t.stRejected, 'cancelled' => c.t.stCancelled, _ => s,
};
Color statusColor(String s) => switch (s) { 'completed' || 'paid' || 'approved' || 'accepted' => C.ok, 'rejected' || 'cancelled' => C.danger, _ => C.gold };

class TradesScreen extends ConsumerWidget {
  const TradesScreen({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t, uid = ref.watch(myUid);
    return MehfilPage(
      title: t.myTrades,
      body: LiveList(
        empty: t.noTrades, stream: () => ref.read(dbProvider).collection('coin_requests').where('parties', arrayContains: uid).orderBy('createdAt', descending: true).limit(60).snapshots().map(docs),
        item: (c, d) {
          final seller = d.s('sellerId') == uid, buy = d.s('kind') == 'buy', holder = buy ? d.s('sellerId') : d.s('userId'), st = d.s('status');
          Widget b(String label, String op, {bool out = false}) => Expanded(child: BusyButton(small: true, outlined: out, label: label, onPressed: () async {
            if (op == 'complete' && !await confirm(c, t.releaseTitle, body: t.releaseBody)) return;
            if (c.mounted) await run(c, () => ref.read(backendProvider).call('coinRequestAction', {'requestDocId': d.id, 'op': op}), done: t.done);
          }));
          final actions = [
            if (st == 'pending' && seller) b(t.accept, 'accept'),
            if (st == 'accepted' && holder == uid) b(t.paymentReceived, 'complete'),
            if (st == 'pending' || (st == 'accepted' && holder != uid)) b(t.cancel, 'cancel', out: true),
          ];
          return Panel(
            margin: const EdgeInsets.only(bottom: 10),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [Expanded(child: Text(seller ? d.s('userName') : d.s('sellerName'), style: const TextStyle(fontWeight: FontWeight.w600))), Text(statusLabel(c, st), style: TextStyle(fontSize: 12, color: statusColor(st)))]),
              const SizedBox(height: 6),
              Row(children: [Text(buy == seller ? t.sell : t.buy, style: const TextStyle(color: C.muted)), const SizedBox(width: 8), Amount(d.i('coins')), const Spacer(), Text(pkr(d.i('paisa')))]),
              if (actions.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 10), child: Row(children: [for (final (i, a) in actions.indexed) ...[if (i > 0) const SizedBox(width: 8), a]])),
            ]),
          );
        },
      ),
    );
  }
}
