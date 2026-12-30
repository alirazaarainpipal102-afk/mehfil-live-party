import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/api.dart';
import '../../core/models.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';

String ledgerLabel(BuildContext c, String type, int amount) => switch (type) {
  'gift' => amount < 0 ? c.t.txGiftSent : c.t.txGiftReceived, 'recharge' => c.t.txPurchase, 'recharge_refund' || 'reversal' || 'withdrawal_restore' => c.t.txRefund,
  'earning_release' => c.t.txRelease, 'host_reward' => c.t.txHostReward, 'agency_commission' => c.t.txCommission, 'withdrawal_reserve' || 'withdrawal_paid' => c.t.withdraw,
  'seller_stock' => c.t.txSellerStock, 'seller_sale' => c.t.txTrade, 'membership' => c.t.txMembership, 'item_purchase' => c.t.txItem, 'game_reward' => c.t.txGame,
  'event_reward' => c.t.txEvent, 'promotion' => c.t.txPromo, 'adjustment' => c.t.txAdjust, _ => type,
};

/// Balances and history from the ledger. Purchased Coins and Eligible Earnings are always shown apart.
class ApiWalletScreen extends ConsumerStatefulWidget {
  const ApiWalletScreen({super.key});
  @override
  ConsumerState<ApiWalletScreen> createState() => _ApiWalletState();
}

class _ApiWalletState extends ConsumerState<ApiWalletScreen> {
  String _unit = 'coin';
  List<Json>? _rows;
  bool _more = false;
  Object? _error;
  int _request = 0;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load({bool next = false}) async {
    final n = ++_request;
    try {
      final page = await ledgerPage(ref.read(apiProvider), _unit, before: next ? _rows!.last['id'] as int : null);
      if (!mounted || n != _request) return;
      setState(() {
        _rows = [if (next) ..._rows!, ...page];
        _more = page.length == 30;
        _error = null;
      });
    } catch (e) {
      if (!mounted || n != _request) return;
      next ? toast(context, friendly(context, e)) : setState(() => _error = e);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = context.t, wallet = ref.watch(apiWalletProvider), w = wallet.value;
    Widget small(String label, int v) => Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(label, style: const TextStyle(fontSize: 12)), Amount(v, diamond: true, size: 15, exact: true)]));
    return MehfilPage(
      title: t.wallet,
      body: RefreshIndicator(
        onRefresh: () async {
          ref.invalidate(apiWalletProvider);
          await _load();
        },
        child: ListView(padding: const EdgeInsets.all(16), children: [
          if (w == null)
            wallet.hasError ? Empty(friendly(context, wallet.error!), icon: Icons.cloud_off, action: FilledButton(onPressed: () => ref.invalidate(apiWalletProvider), child: Text(t.retry))) : const Center(child: Padding(padding: EdgeInsets.all(24), child: CircularProgressIndicator()))
          else ...[
            Panel(
              gradient: C.royal,
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(t.purchasedCoins, style: const TextStyle(color: C.cream)), Amount(w.i('purchasedCoins'), size: 26, exact: true),
                const SizedBox(height: 4), Text(t.coinsNote, style: const TextStyle(fontSize: 12)), const SizedBox(height: 12),
                FilledButton.icon(onPressed: () => context.push('/recharge'), icon: const Icon(Icons.add, size: 18), label: Text(t.buyCoins)),
              ]),
            ),
            const SizedBox(height: 12),
            Panel(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(t.eligibleEarnings, style: const TextStyle(color: C.cream)), Amount(w.i('eligibleEarnings'), diamond: true, size: 26, exact: true),
                const SizedBox(height: 4), Text(t.earningsNote, style: const TextStyle(fontSize: 12, color: C.muted)), const SizedBox(height: 14),
                Row(crossAxisAlignment: CrossAxisAlignment.start, children: [small(t.pendingEarnings, w.i('pendingEarnings')), const SizedBox(width: 12), small(t.reservedWithdrawal, w.i('reservedForWithdrawal'))]), const SizedBox(height: 12),
                OutlinedButton.icon(onPressed: () => context.push('/withdraw'), icon: const Icon(Icons.payments_outlined, size: 18), label: Text(t.withdraw)),
              ]),
            ),
          ],
          Section(t.history),
          Choices(options: {'coin': t.coins, 'earning': t.eligibleEarnings}, value: _unit, onChanged: (v) {
            setState(() { _unit = v; _rows = null; _error = null; _more = false; });
            _load();
          }),
          const SizedBox(height: 8),
          if (_error != null)
            Empty(friendly(context, _error!), icon: Icons.cloud_off, action: FilledButton(onPressed: _load, child: Text(t.retry)))
          else if (_rows == null)
            const Center(child: Padding(padding: EdgeInsets.all(24), child: CircularProgressIndicator()))
          else if (_rows!.isEmpty)
            Empty(t.noTransactions)
          else ...[
            for (final r in _rows!) _row(context, r),
            if (_more) BusyButton(label: t.loadMore, outlined: true, onPressed: () => _load(next: true)),
          ],
        ]),
      ),
    );
  }

  Widget _row(BuildContext context, Json r) {
    final n = r['amount'] as int, earning = r['unit'] == 'earning';
    return ListTile(
      contentPadding: EdgeInsets.zero,
      leading: CircleAvatar(backgroundColor: C.card, child: CoinIcon(diamond: earning)),
      title: Text(ledgerLabel(context, r['type'] as String, n)), subtitle: Text(when(DateTime.parse(r['createdAt'] as String).toLocal())),
      trailing: Text('${n > 0 ? '+' : ''}${full(n)}', textDirection: TextDirection.ltr, style: TextStyle(fontWeight: FontWeight.w600, color: n > 0 ? C.ok : C.danger)),
    );
  }
}
