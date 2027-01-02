import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/models.dart';
import '../../core/providers.dart';
import '../../core/services.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';

String txLabel(BuildContext c, String type) => switch (type) {
  'gift_sent' => c.t.txGiftSent, 'gift_received' => c.t.txGiftReceived, 'purchase' => c.t.txPurchase, 'exchange' => c.t.exchange, 'task' => c.t.txTask, 'wheel' => c.t.luckyWheel,
  'agency_commission' => c.t.txCommission, 'salary' => c.t.salary, 'family_reward' => c.t.txFamily, 'family_create' => c.t.createFamily, 'admin_adjust' => c.t.txAdjust,
  final x when x.startsWith('trade') => c.t.txTrade, final x when x.startsWith('withdraw') => c.t.withdraw, _ => type,
};

class WalletScreen extends ConsumerWidget {
  const WalletScreen({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t, w = ref.watch(walletProvider), s = ref.watch(settingsProvider), uid = ref.watch(myUid), mode = s.sub('payments').s('mode');
    final packs = [for (final p in (s.data['packages'] as List? ?? const [])) Doc('', Map<String, dynamic>.from(p as Map))];
    return MehfilPage(
      title: t.wallet,
      body: ListView(padding: const EdgeInsets.all(16), children: [
        Panel(
          gradient: C.royal,
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(t.coins, style: const TextStyle(color: C.cream)),
            Amount(w.i('coins'), size: 28, exact: true),
            const Divider(height: 28, color: Colors.white24),
            Row(children: [
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(t.diamonds, style: const TextStyle(fontSize: 12)), Amount(w.i('diamonds'), diamond: true, size: 17)])),
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(t.points, style: const TextStyle(fontSize: 12)), Text(compact(w.i('points')), style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w600))])),
              if (w.i('heldCoins') + w.i('heldDiamonds') > 0) Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(t.onHold, style: const TextStyle(fontSize: 12)), Text(compact(w.i('heldCoins') + w.i('heldDiamonds')))])),
            ]),
          ]),
        ),
        const SizedBox(height: 12),
        Row(children: [
          for (final (i, (label, go)) in [(t.exchange, () => sheet<void>(context, const _Exchange())), if (!ref.watch(playBuildProvider)) (t.sellers, () => context.push<void>('/sellers')), (t.withdraw, () => context.push<void>('/withdraw'))].indexed) ...[
            if (i > 0) const SizedBox(width: 8),
            Expanded(child: OutlinedButton(onPressed: go, style: OutlinedButton.styleFrom(padding: const EdgeInsets.symmetric(horizontal: 8)), child: FittedBox(fit: BoxFit.scaleDown, child: Text(label)))),
          ],
        ]),
        Section(t.buyCoins, trailing: mode == 'mock' || mode == 'sandbox' ? Pill(t.testMode, gold: true) : null),
        if (mode.isEmpty || mode == 'disabled')
          Panel(child: Text(t.purchasesClosed, style: const TextStyle(color: C.muted)))
        else
          for (final p in packs)
            Panel(
              margin: const EdgeInsets.only(bottom: 8),
              child: Row(children: [Expanded(child: Amount(p.i('coins'), size: 16)), BusyButton(small: true, label: pkr(p.i('paisa')), onPressed: () => _buy(context, ref, p.s('id'), mode))]),
            ),
        Section(t.history),
        LiveList(
          shrink: true, padding: EdgeInsets.zero, empty: t.noTransactions,
          stream: () => ref.read(dbProvider).collection('transactions').where('uid', isEqualTo: uid).orderBy('createdAt', descending: true).limit(50).snapshots().map(docs),
          item: (c, d) {
            final n = d.i('amount');
            return ListTile(
              contentPadding: EdgeInsets.zero,
              leading: CircleAvatar(backgroundColor: C.card, child: d.s('currency') == 'points' ? const Icon(Icons.star, color: C.violet) : CoinIcon(diamond: d.s('currency').toLowerCase().contains('diamond'))),
              title: Text(txLabel(c, d.s('type'))), subtitle: Text(when(d.t('createdAt'))),
              trailing: Text('${n > 0 ? '+' : ''}${full(n)}', style: TextStyle(fontWeight: FontWeight.w600, color: n > 0 ? C.ok : C.danger)),
            );
          },
        ),
      ]),
    );
  }

  Future<void> _buy(BuildContext context, WidgetRef ref, String pack, String mode) async {
    final api = ref.read(backendProvider), t = context.t;
    await run(context, () async {
      // Hosted card/wallet checkout opens only after the merchant account is approved; the server refuses otherwise.
      final o = await api.call('createPayment', {'packageId': pack, 'provider': mode == 'mock' ? 'mock' : 'jazzcash'});
      if (o['mode'] != 'mock') throw AppError('unavailable', t.checkoutPending);
      if (!context.mounted || !await confirm(context, t.testPayTitle, body: t.testPayBody)) return;
      await api.call('confirmMockPayment', {'orderId': o['orderId']});
      if (context.mounted) toast(context, t.done);
    });
  }
}

class _Exchange extends ConsumerStatefulWidget {
  const _Exchange();
  @override
  ConsumerState<_Exchange> createState() => _ExchangeState();
}

class _ExchangeState extends ConsumerState<_Exchange> {
  final _c = TextEditingController(), _id = newRequestId();
  String _from = 'diamonds';
  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final t = context.t, s = ref.watch(settingsProvider), w = ref.watch(walletProvider), n = int.tryParse(_c.text) ?? 0;
    final out = _from == 'points' ? n * s.i('pointsToCoins') : n * s.i('diamondsToCoinsBps') ~/ 10000;
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(t.exchangeTitle, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600)), const SizedBox(height: 12),
        Choices(options: {'diamonds': '${t.diamonds} · ${compact(w.i('diamonds'))}', 'points': '${t.points} · ${compact(w.i('points'))}'}, value: _from, onChanged: (v) => setState(() => _from = v)),
        const SizedBox(height: 12),
        TextField(controller: _c, keyboardType: TextInputType.number, decoration: InputDecoration(labelText: t.amount), onChanged: (_) => setState(() {})),
        const SizedBox(height: 12), Center(child: Amount(out, size: 20, exact: true)), const SizedBox(height: 4),
        Text(t.exchangeOneWay, textAlign: TextAlign.center, style: const TextStyle(fontSize: 12, color: C.muted)), const SizedBox(height: 12),
        BusyButton(label: t.exchange, onPressed: n < 1 ? null : () async {
          final nav = Navigator.of(context);
          if (await run(context, () => ref.read(backendProvider).call('exchange', {'from': _from, 'amount': n, 'requestId': _id}), done: t.done)) nav.pop();
        }),
      ]),
    );
  }
}
