import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/models.dart';
import '../../core/services.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../help/help_api.dart' show time;
import '../help/help_widgets.dart';
import 'money.dart';

final _panel = FutureProvider.autoDispose<({Doc? seller, Doc stats, int rate, bool open, List<Doc> history, List<Doc> payouts})>((ref) async {
  final api = ref.watch(moneyApi), mine = api.mySeller(), history = api.sellerHistory(), payouts = api.sellerPayouts();
  await Future.wait([mine, history, payouts]);
  final m = await mine;
  return (seller: m.seller, stats: m.stats, rate: m.rate, open: m.open, history: await history, payouts: await payouts);
});

/// For approved coin sellers: my stock, and sending coins to a customer by their ID. Others can apply here.
/// Never part of the Play Store version.
class SellerPanelScreen extends ConsumerStatefulWidget {
  const SellerPanelScreen({super.key});
  @override
  ConsumerState<SellerPanelScreen> createState() => _SellerPanelScreenState();
}

class _SellerPanelScreenState extends ConsumerState<SellerPanelScreen> {
  final _id = TextEditingController(), _coins = TextEditingController(), _name = TextEditingController(), _contact = TextEditingController();
  /// Kept until this exact sale went through, so trying again never sends the coins twice.
  (String, String)? _request;

  @override
  void dispose() {
    for (final c in [_id, _coins, _name, _contact]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _reload() async {
    ref.invalidate(_panel);
    try {
      await ref.read(_panel.future);
    } catch (_) {} // The page shows the error itself.
  }

  static int? _number(String v) => int.tryParse(plainDigits(v).replaceAll(RegExp(r'[\s,]'), ''));
  int _price(int coins, int rate) => rate == 0 ? 0 : (coins * 100000 / rate).round();

  Future<void> _send(int stock, int rate) async {
    final t = context.t, id = _number(_id.text), coins = _number(_coins.text);
    if (id == null || id <= 0 || coins == null || coins <= 0) return toast(context, t.errorInput);
    if (coins > stock) return toast(context, t.sellerStockShort);
    Doc? buyer;
    if (!await run(context, () async => buyer = await ref.read(moneyApi).buyer(id)) || !mounted) return;
    final price = _price(coins, rate);
    if (!await confirm(context, '${full(coins)} ${t.coins}', body: '${buyer!.s('displayName')}\n${inOrder('@${buyer!.s('username')} · $id')}\n${inOrder(pkr(price))}\n\n${t.sellerSendWarning}', yes: t.send) || !mounted) return;
    final sale = '$id:$coins';
    if (_request?.$1 != sale) _request = (sale, newRequestId());
    if (!await run(context, () => ref.read(moneyApi).sell({'buyerPublicId': id, 'coins': coins, 'pricePaisa': price, 'requestId': _request!.$2}), done: t.sellerSent) || !mounted) return;
    _request = null;
    _id.clear();
    _coins.clear();
    await _reload();
  }

  Future<void> _apply() async {
    final name = _name.text.trim(), contact = _contact.text.trim();
    if (name.length < 3 || contact.length < 5) return toast(context, context.t.errorInput);
    if (await run(context, () => ref.read(moneyApi).applySeller(name, contact), done: context.t.done) && mounted) await _reload();
  }

  @override
  Widget build(BuildContext context) {
    final t = context.t;
    return MehfilPage(
      title: t.sellerPanel,
      body: Refreshed(value: ref.watch(_panel), reload: _reload, builder: (d) {
        final s = d.seller, status = s?.s('status') ?? '', stock = d.stats.i('inventory'), coins = _number(_coins.text) ?? 0;
        // Not a lazy list: the form must survive being scrolled out of sight.
        return SingleChildScrollView(physics: const AlwaysScrollableScrollPhysics(), padding: const EdgeInsets.all(16), child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          if (status == 'approved') ...[
            Panel(gradient: C.royal, child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(t.sellerStock, style: const TextStyle(color: C.cream)), Amount(stock, size: 26, exact: true), const SizedBox(height: 6),
              UserText('${s!.s('businessName')} · ${s.s('code')}', style: const TextStyle(fontSize: 12)),
            ])),
            const SizedBox(height: 10),
            Panel(child: Column(children: [Line(t.sellerSoldToday, full(d.stats.i('soldToday'))), Line(t.sellerSoldTotal, full(d.stats.i('soldTotal'))), Line(t.sellerRate, inOrder('PKR 1,000 = ${full(d.rate)}'))])),
            Section(t.sellerSend),
            if (!d.open) Empty(t.tradingClosed, icon: Icons.lock_clock) else ...[
              TextField(controller: _id, keyboardType: TextInputType.number, textDirection: TextDirection.ltr, maxLength: 12, decoration: InputDecoration(labelText: t.sellerBuyerId, counterText: '')), const SizedBox(height: 10),
              TextField(controller: _coins, onChanged: (_) => setState(() {}), keyboardType: TextInputType.number, textDirection: TextDirection.ltr, maxLength: 14, decoration: InputDecoration(labelText: t.coins, counterText: '', helperText: coins > 0 ? inOrder('≈ ${pkr(_price(coins, d.rate))}') : null)), const SizedBox(height: 12),
              BusyButton(label: t.send, icon: Icons.send, onPressed: () => _send(stock, d.rate)),
            ],
            if (d.payouts.isNotEmpty) Section(t.sellerPayouts),
            for (final w in d.payouts) _Request(w, onChanged: _reload),
            if (d.history.isNotEmpty) Section(t.history),
            for (final h in d.history) ListTile(
              contentPadding: EdgeInsets.zero, leading: Icon(h.s('kind') == 'stock_in' ? Icons.south_west : Icons.north_east, color: h.s('kind') == 'stock_in' ? C.gold : C.muted),
              title: Text('${full(h.i('coins'))} ${t.coins}'),
              subtitle: Text('${h.s('kind') == 'sale' ? inOrder('@${h.s('buyerUsername')} · ${h.i('buyerPublicId')}') : h.s('kind') == 'stock_in' ? t.sellerStockIn : t.sellerStockOut}\n${when(time(h, 'createdAt'))}'),
              trailing: h.s('status') == 'completed' ? null : Pill(h.s('status') == 'reversed' ? t.stRefunded : t.stReview),
            ),
          ] else if (status == 'applied') Empty(t.sellerWaiting, icon: Icons.hourglass_empty)
          else if (status == 'suspended') Empty('${t.sellerSuspended}\n${s!.s('decisionReason')}', icon: Icons.block)
          else ...[
            if (status == 'rejected') Panel(margin: const EdgeInsets.only(bottom: 12), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Pill(t.stRejected), const SizedBox(height: 6), UserText(s!.s('decisionReason'))])),
            Text(t.sellerAbout, style: const TextStyle(color: C.muted)), Section(t.becomeSeller),
            TextField(controller: _name, maxLength: 60, decoration: InputDecoration(labelText: t.sellerBusiness, counterText: '')), const SizedBox(height: 10),
            TextField(controller: _contact, maxLength: 100, decoration: InputDecoration(labelText: t.contact, hintText: '0300 1234567', counterText: '')), const SizedBox(height: 14),
            BusyButton(label: t.apply, icon: Icons.storefront_outlined, onPressed: _apply),
          ],
        ]));
      }),
    );
  }
}

/// A customer who wants their diamonds paid out by this seller.
class _Request extends ConsumerWidget {
  const _Request(this.w, {required this.onChanged});
  final Doc w;
  final Future<void> Function() onChanged;

  Future<void> _step(BuildContext context, WidgetRef ref, String step, [Json body = const {}]) async {
    if (await run(context, () => ref.read(moneyApi).sellerPayout(w.id, step, body), done: context.t.done) && context.mounted) await onChanged();
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t, status = w.s('status'), coins = w.i('payoutCoins'), paid = w.s('paidAt').isNotEmpty, open = const {'pending', 'under_review', 'approved', 'processing'}.contains(status);
    final amount = coins > 0 ? '${full(coins)} ${t.coins}' : inOrder(pkr(w.i('payoutPaisa')));
    return Panel(margin: const EdgeInsets.only(bottom: 10), child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Row(children: [
        Expanded(child: Text(amount, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w600))),
        Pill(w.b('waitingForOffice') ? t.stAdmin : status == 'processing' ? (paid ? t.sellerWaitCustomer : t.stSending) : switch (status) { 'completed' => t.stCompleted, 'rejected' => t.stRejected, 'cancelled' => t.stCancelled, _ => t.stPending }, gold: open),
      ]),
      const SizedBox(height: 4), Text(inOrder('@${w.s('username')} · ${w.i('userPublicId')}'), style: const TextStyle(fontSize: 13)),
      if (w.s('payoutAccount').isNotEmpty) ...[Line(methodName(context, w.s('payoutMethod')), w.s('payoutAccount'), copy: true), Line(t.accountName, w.s('payoutName'))],
      Text(when(time(w, 'createdAt')), style: const TextStyle(fontSize: 12, color: C.muted)),
      if (w.b('canAccept')) Padding(padding: const EdgeInsets.only(top: 8), child: BusyButton(label: t.accept, icon: Icons.check, onPressed: () async {
        if (await confirm(context, amount, body: coins > 0 ? t.sellerAcceptCoins : t.sellerAcceptMoney, yes: t.accept) && context.mounted) await _step(context, ref, 'accept');
      })),
      if (status == 'processing' && !paid) Padding(padding: const EdgeInsets.only(top: 8), child: BusyButton(label: t.sellerPaid, icon: Icons.check, onPressed: () async {
        final typed = await ask(context, t.paymentReference, max: 80);
        if (typed == null || !context.mounted) return;
        final reference = bareReference(typed);
        if (reference.length < 6) return toast(context, t.errorInput);
        await _step(context, ref, 'paid', {'paymentReference': reference, 'paidPaisa': w.i('payoutPaisa')});
      })),
      if (open && !paid) TextButton(onPressed: () async {
        final why = await ask(context, t.reason);
        if (why == null || !context.mounted) return;
        if (why.trim().length < 5) return toast(context, t.errorInput);
        await _step(context, ref, 'decline', {'reason': why.trim()});
      }, child: Text(t.decline, style: const TextStyle(color: C.danger))),
    ]));
  }
}
