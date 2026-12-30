import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:in_app_purchase/in_app_purchase.dart';
import 'package:in_app_purchase_android/in_app_purchase_android.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/api.dart';
import '../../core/models.dart';
import '../../core/services.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../help/help_api.dart' show time;
import '../help/help_widgets.dart';
import 'money.dart';

/// Google Play on this phone. It only takes the payment; the server asks Google and adds the coins.
abstract class PlayBilling {
  /// Purchases that are paid or waiting for money. An empty list: the person closed the payment, or it failed.
  Stream<List<PlayPurchase>> get purchases;
  /// What Google charges, by product. Products that Google does not sell here are missing.
  Future<Map<String, String>> prices(Set<String> products);
  Future<void> buy(String product, String accountId);
  /// Sends purchases again that never reached the server.
  Future<void> resume();
  /// Lets the same package be bought again. The server has confirmed the purchase already.
  Future<void> finish(PlayPurchase p);
}

typedef PlayPurchase = ({String product, String token, Object? source});

class GooglePlayBilling implements PlayBilling {
  final _products = <String, ProductDetails>{};
  InAppPurchase get _store => InAppPurchase.instance;

  @override
  Stream<List<PlayPurchase>> get purchases => _store.purchaseStream.map((all) => [
    for (final p in all)
      if (p.status != PurchaseStatus.canceled && p.status != PurchaseStatus.error && p.verificationData.serverVerificationData.isNotEmpty)
        (product: p.productID, token: p.verificationData.serverVerificationData, source: p),
  ]);

  @override
  Future<Map<String, String>> prices(Set<String> products) async {
    if (products.isEmpty || !await _store.isAvailable()) return {};
    final r = await _store.queryProductDetails(products);
    for (final p in r.productDetails) {
      _products[p.id] = p;
    }
    return {for (final p in r.productDetails) p.id: p.price};
  }

  @override
  Future<void> buy(String product, String accountId) async {
    // Not consumed here: that would confirm delivery to Google before the coins are really there.
    final opened = await _store.buyConsumable(purchaseParam: PurchaseParam(productDetails: _products[product]!, applicationUserName: accountId), autoConsume: false);
    if (!opened) throw const AppError('play_unavailable', 'Google Play is not available right now.');
  }

  @override
  Future<void> resume() => _store.restorePurchases();
  @override
  Future<void> finish(PlayPurchase p) async => _store.getPlatformAddition<InAppPurchaseAndroidPlatformAddition>().consumePurchase(p.source! as PurchaseDetails);
}

final playBillingProvider = Provider<PlayBilling>((_) => GooglePlayBilling());

enum PlayOutcome { added, pending, closed, failed }

/// The last news about a purchase; [count] tells two equal ones apart.
typedef PlayNews = ({int count, PlayOutcome? outcome, Object? error});

/// Listens as long as somebody is signed in, because a payment may arrive long after the page was closed.
class PlayDesk extends Notifier<PlayNews> {
  final _busy = <String>{};
  @override
  PlayNews build() {
    final sub = ref.watch(playBillingProvider).purchases.listen((all) {
      if (all.isEmpty) return _say(PlayOutcome.closed);
      for (final p in all) {
        unawaited(_claim(p));
      }
    }, onError: (Object e) => _say(PlayOutcome.failed, e));
    ref.onDispose(sub.cancel);
    unawaited(Future.microtask(resume));
    return (count: 0, outcome: null, error: null);
  }

  void _say(PlayOutcome o, [Object? error]) {
    if (ref.mounted) state = (count: state.count + 1, outcome: o, error: error);
  }

  Future<void> resume() async {
    if (!ref.mounted) return;
    try {
      await ref.read(playBillingProvider).resume();
    } catch (_) {} // No Play Store on this phone, or no connection: tried again on the next visit.
  }

  Future<void> _claim(PlayPurchase p) async {
    if (!ref.mounted || !_busy.add(p.token)) return;
    try {
      final paid = await ref.read(moneyApi).claimPlay(p.product, p.token);
      if (!ref.mounted) return;
      if (paid) {
        ref.invalidate(apiWalletProvider);
        unawaited(ref.read(playBillingProvider).finish(p).catchError((_) {})); // The server has done it already.
      }
      _say(paid ? PlayOutcome.added : PlayOutcome.pending);
    } catch (e) {
      _say(PlayOutcome.failed, e);
    } finally {
      _busy.remove(p.token);
    }
  }
}

final playDesk = NotifierProvider.autoDispose<PlayDesk, PlayNews>(PlayDesk.new);

final _shelf = FutureProvider.autoDispose<({String? account, List<Doc> packages, Map<String, String> prices, List<Doc> orders})>((ref) async {
  final api = ref.watch(moneyApi), options = api.rechargeOptions(), mine = api.orders();
  await Future.wait([options, mine]);
  final o = await options, packages = o.playAccount == null ? <Doc>[] : [for (final p in o.packages) if (p.s('playProductId').isNotEmpty) p];
  final prices = packages.isEmpty ? <String, String>{} : await ref.read(playBillingProvider).prices({for (final p in packages) p.s('playProductId')});
  return (
    account: o.playAccount, packages: [for (final p in packages) if (prices.containsKey(p.s('playProductId'))) p], prices: prices,
    orders: [for (final x in await mine) if (x.s('method') == 'google_play') x],
  );
});

/// Buying coins in the Play Store version: Google Play only, and no other way is mentioned.
class PlayRechargeScreen extends ConsumerStatefulWidget {
  const PlayRechargeScreen({super.key});
  @override
  ConsumerState<PlayRechargeScreen> createState() => _PlayRechargeScreenState();
}

class _PlayRechargeScreenState extends ConsumerState<PlayRechargeScreen> {
  bool _buying = false;
  @override
  void initState() {
    super.initState();
    unawaited(ref.read(playDesk.notifier).resume());
  }

  Future<void> _reload() async {
    ref.invalidate(_shelf);
    unawaited(ref.read(playDesk.notifier).resume());
    try {
      await ref.read(_shelf.future);
    } catch (_) {} // The page shows the error itself.
  }

  Future<void> _buy(Doc p, String account) async {
    if (_buying) return;
    setState(() => _buying = true);
    final opened = await run(context, () => ref.read(playBillingProvider).buy(p.s('playProductId'), account));
    if (!opened && mounted) setState(() => _buying = false);
  }

  @override
  Widget build(BuildContext context) {
    final t = context.t;
    ref.listen(playDesk, (_, news) {
      if (news.outcome == null) return;
      setState(() => _buying = false);
      switch (news.outcome!) {
        case PlayOutcome.added:
          ref.invalidate(_shelf);
          toast(context, t.playAdded);
        case PlayOutcome.pending: toast(context, t.playPending);
        case PlayOutcome.failed: toast(context, friendly(context, news.error!));
        case PlayOutcome.closed:
      }
    });
    return MehfilPage(
      title: t.buyCoins,
      body: Refreshed(value: ref.watch(_shelf), reload: _reload, builder: (s) => ListView(padding: const EdgeInsets.all(16), children: [
        if (s.packages.isEmpty) Empty(t.rechargeClosed, icon: Icons.storefront_outlined)
        else ...[
          for (final p in s.packages) Panel(
            margin: const EdgeInsets.only(bottom: 10), onTap: _buying ? null : () => _buy(p, s.account!),
            child: Row(children: [
              const CoinIcon(size: 34), const SizedBox(width: 12),
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(full(p.i('coins')), style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w600)),
                if (p.i('bonusCoins') > 0) Text('+${full(p.i('bonusCoins'))} ${t.bonus}', style: const TextStyle(fontSize: 12, color: C.gold)),
                UserText(p.s('name'), maxLines: 1, style: const TextStyle(fontSize: 12, color: C.muted)),
              ])),
              Pill(inOrder(s.prices[p.s('playProductId')]!), gold: true),
            ]),
          ),
          Text(t.playNote, style: const TextStyle(fontSize: 12, color: C.muted)),
        ],
        if (s.orders.isNotEmpty) Section(t.myOrders),
        for (final o in s.orders) Panel(
          margin: const EdgeInsets.only(bottom: 10), onTap: () => context.push('/recharge/${o.id}'),
          child: Row(children: [
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Amount(o.i('coins') + o.i('bonusCoins'), exact: true), Text(when(time(o, 'createdAt')), style: const TextStyle(fontSize: 12, color: C.muted))])),
            Pill(o.s('status') == 'refunded' ? t.stRefunded : t.stCoinsAdded, gold: o.s('status') == 'paid'),
          ]),
        ),
      ])),
    );
  }
}
