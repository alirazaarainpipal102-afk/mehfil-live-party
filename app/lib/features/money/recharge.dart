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
import '../help/help_api.dart' show time;
import '../help/help_widgets.dart';
import 'money.dart';

final _shelf = FutureProvider.autoDispose<({bool open, List<Doc> packages, List<Doc> methods, List<Doc> orders})>((ref) async {
  final api = ref.watch(moneyApi), options = api.rechargeOptions(), orders = api.orders();
  await Future.wait([options, orders]);
  final o = await options;
  return (open: o.open, packages: o.packages, methods: o.methods, orders: await orders);
});
final _order = FutureProvider.autoDispose.family<({Doc order, List<Doc> methods}), String>((ref, id) async {
  final api = ref.watch(moneyApi), order = api.order(id), options = api.rechargeOptions();
  await Future.wait([order, options]);
  return (order: await order, methods: (await options).methods);
});

/// An unpaid order holds its price for a while only.
String _state(Doc o) => o.s('status') == 'pending' && (time(o, 'expiresAt')?.isBefore(DateTime.now()) ?? false) ? 'expired' : o.s('status');
Widget _pill(BuildContext c, String s) => Pill(switch (s) {
  'pending' => c.t.stToPay, 'under_review' => c.t.stAdmin, 'paid' => c.t.stCoinsAdded, 'rejected' => c.t.stRejected, 'refunded' => c.t.stRefunded, 'expired' => c.t.stExpired, _ => s,
}, gold: s == 'pending' || s == 'paid');

/// Coin packages and my orders.
class RechargeScreen extends ConsumerStatefulWidget {
  const RechargeScreen({super.key});
  @override
  ConsumerState<RechargeScreen> createState() => _RechargeScreenState();
}

class _RechargeScreenState extends ConsumerState<RechargeScreen> {
  /// One request id for each package until its order exists, so trying again never makes a second order.
  final _ids = <String, String>{};

  Future<void> _reload() async {
    ref.invalidate(_shelf);
    try {
      await ref.read(_shelf.future);
    } catch (_) {} // The page shows the error itself.
  }

  Future<void> _buy(Doc p) async {
    if (!await confirm(context, '${full(p.i('coins') + p.i('bonusCoins'))} ${context.t.coins} · ${pkr(p.i('pricePaisa'))}', body: context.t.orderHow, yes: context.t.makeOrder) || !mounted) return;
    Doc? made;
    final ok = await run(context, () async => made = await ref.read(moneyApi).buy(p.id, _ids[p.id] ??= newRequestId()));
    if (!ok || !mounted) return;
    _ids.remove(p.id);
    ref.invalidate(_shelf);
    unawaited(context.push('/recharge/${made!.id}'));
  }

  @override
  Widget build(BuildContext context) {
    final t = context.t;
    return MehfilPage(
      title: t.buyCoins,
      body: Refreshed(value: ref.watch(_shelf), reload: _reload, builder: (s) => ListView(padding: const EdgeInsets.all(16), children: [
        if (!s.open || s.packages.isEmpty || s.methods.isEmpty) Empty(t.rechargeClosed, icon: Icons.storefront_outlined)
        else for (final p in s.packages) Panel(
          margin: const EdgeInsets.only(bottom: 10), onTap: () => _buy(p),
          child: Row(children: [
            const CoinIcon(size: 34), const SizedBox(width: 12),
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(full(p.i('coins')), style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w600)),
              if (p.i('bonusCoins') > 0) Text('+${full(p.i('bonusCoins'))} ${t.bonus}', style: const TextStyle(fontSize: 12, color: C.gold)),
              UserText(p.s('name'), maxLines: 1, style: const TextStyle(fontSize: 12, color: C.muted)),
            ])),
            Pill(pkr(p.i('pricePaisa')), gold: true),
          ]),
        ),
        ListTile(contentPadding: EdgeInsets.zero, leading: const Icon(Icons.storefront_outlined), title: Text(t.sellers), trailing: const Icon(Icons.chevron_right, color: C.muted), onTap: () => context.push('/sellers')),
        if (s.orders.isNotEmpty) Section(t.myOrders),
        for (final o in s.orders) Panel(
          margin: const EdgeInsets.only(bottom: 10), onTap: () => context.push('/recharge/${o.id}'),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [Expanded(child: Align(alignment: AlignmentDirectional.centerStart, child: Amount(o.i('coins') + o.i('bonusCoins'), exact: true))), Text(pkr(o.i('pricePaisa')))]), const SizedBox(height: 8),
            Wrap(spacing: 10, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [_pill(context, _state(o)), Text(when(time(o, 'createdAt')), style: const TextStyle(fontSize: 12, color: C.muted))]),
          ]),
        ),
      ])),
    );
  }
}

/// One order: how to pay, then its progress.
class OrderScreen extends ConsumerStatefulWidget {
  const OrderScreen({super.key, required this.id});
  final String id;
  @override
  ConsumerState<OrderScreen> createState() => _OrderScreenState();
}

class _OrderScreenState extends ConsumerState<OrderScreen> {
  final _reference = TextEditingController();
  String? _method, _receipt;
  @override
  void dispose() {
    _reference.dispose();
    super.dispose();
  }

  Future<void> _reload() async {
    ref.invalidate(_shelf);
    ref.invalidate(apiWalletProvider);
    ref.invalidate(_order(widget.id));
    try {
      await ref.read(_order(widget.id).future);
    } catch (_) {} // The page shows the error itself.
  }

  Future<void> _send(String method) async {
    final reference = bareReference(_reference.text);
    if (reference.length < 6 || reference.length > 40) return toast(context, context.t.referenceShort);
    if (await run(context, () => ref.read(moneyApi).paid(widget.id, {'method': method, 'reference': reference, 'receiptFileId': ?_receipt}), done: context.t.paymentSent) && mounted) await _reload();
  }

  @override
  Widget build(BuildContext context) {
    final t = context.t;
    return MehfilPage(
      title: t.order,
      body: Refreshed(value: ref.watch(_order(widget.id)), reload: _reload, builder: (x) {
        final o = x.order, state = _state(o), method = x.methods.where((m) => m.id == _method).firstOrNull ?? x.methods.firstOrNull;
        // Not a lazy list: the form must survive being scrolled out of sight.
        return SingleChildScrollView(physics: const AlwaysScrollableScrollPhysics(), padding: const EdgeInsets.all(16), child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Panel(child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Align(alignment: AlignmentDirectional.centerStart, child: _pill(context, state)), const SizedBox(height: 8),
            Line(t.coins, full(o.i('coins'))), if (o.i('bonusCoins') > 0) Line(t.bonus, '+${full(o.i('bonusCoins'))}'),
            Line(t.price, pkr(o.i('pricePaisa'))),
            if (state == 'pending') Line(t.payBefore, when(time(o, 'expiresAt'))),
            if (o.s('reference').isNotEmpty) ...[Line(t.payWith, methodName(context, o.s('method'))), Line(t.paymentReference, o.s('reference'))],
          ])),
          const SizedBox(height: 14),
          if (state == 'pending') ...[
            if (method == null || ref.watch(playBuildProvider)) Empty(t.rechargeClosed) else ...[
              Section(t.payStep), Choices(options: {for (final m in x.methods) m.id: methodName(context, m.id)}, value: method.id, onChanged: (v) => setState(() => _method = v)), const SizedBox(height: 10),
              Panel(child: SelectionArea(child: UserText(method.s('instructions').isEmpty ? t.payAsk : method.s('instructions')))),
              Section(t.paidStep),
              TextField(controller: _reference, maxLength: 60, textCapitalization: TextCapitalization.characters, decoration: InputDecoration(labelText: t.transactionNumber)),
              const SizedBox(height: 4),
              Pictures(max: 1, upload: ref.read(moneyApi).receipt, label: t.addReceipt, onChanged: (v) => _receipt = v.firstOrNull), const SizedBox(height: 12),
              Text(t.paySafety, style: const TextStyle(fontSize: 12, color: C.muted)), const SizedBox(height: 12),
              BusyButton(label: t.iHavePaid, icon: Icons.check, onPressed: () => _send(method.id)),
            ],
          ] else if (state == 'under_review') Text(t.reviewNote, style: const TextStyle(color: C.muted))
          else if (state == 'rejected') ...[UserText(o.s('rejectionReason')), const SizedBox(height: 12), BusyButton(label: t.askHelp, outlined: true, icon: Icons.support_agent, onPressed: () async => unawaited(context.push('/support/new')))]
          else if (state == 'expired') Text(t.orderExpired, style: const TextStyle(color: C.muted)),
        ]));
      }),
    );
  }
}
