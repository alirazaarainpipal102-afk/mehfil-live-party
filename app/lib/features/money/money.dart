import 'dart:async';

import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/api.dart';
import '../../core/models.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';

Doc _doc(Object? v, [String id = 'id']) => Doc('${(v! as Map)[id]}', Map<String, dynamic>.from(v as Map));
List<Doc> _docs(Object? v, [String id = 'id']) => [for (final m in v! as List) _doc(m, id)];

/// Coin purchases, withdrawals and coin sellers of server/. The phone only asks; the server and its administrators decide.
class MoneyApi {
  MoneyApi(this._api);
  final Api _api;

  Future<({bool open, List<Doc> packages, List<Doc> methods, String? playAccount})> rechargeOptions() async {
    final m = (await _api.call('GET', '/v1/recharge/options'))! as Map;
    return (open: m['enabled'] == true, packages: _docs(m['packages']), methods: _docs(m['methods'], 'key'), playAccount: (m['play'] as Map?)?['accountId'] as String?);
  }

  /// True: the coins are there. False: Google still waits for the money.
  Future<bool> claimPlay(String product, String token) async => ((await _api.call('POST', '/v1/recharge/play', {'productId': product, 'purchaseToken': token}))! as Map)['status'] == 'paid';

  Future<List<Doc>> orders() async => _docs(await _api.call('GET', '/v1/recharge/orders'));
  Future<Doc> order(String id) async => _doc(await _api.call('GET', '/v1/recharge/orders/$id'));
  Future<Doc> buy(String package, String requestId) async => _doc(await _api.call('POST', '/v1/recharge/orders', {'packageId': package, 'requestId': requestId}));
  Future<void> paid(String order, Json payment) => _api.call('POST', '/v1/recharge/orders/$order/payment', payment);
  Future<String> receipt(Uint8List picture) => _api.upload('/v1/files/receipt', picture);
  Future<Uint8List> file(String id) => _api.picture('/v1/files/$id');

  Future<({Doc rules, List<Doc> sellers})> payoutOptions() async {
    final m = (await _api.call('GET', '/v1/withdrawals/options'))! as Map;
    return (rules: _doc(m), sellers: _docs(m['sellers'], 'code'));
  }

  Future<List<Doc>> payouts() async => _docs(await _api.call('GET', '/v1/withdrawals'));
  Future<void> withdraw(Json request) => _api.call('POST', '/v1/withdrawals', request);
  Future<void> cancelPayout(String id) => _api.call('POST', '/v1/withdrawals/$id/cancel');
  Future<void> confirmPayout(String id) => _api.call('POST', '/v1/withdrawals/$id/confirm');

  /// [rate]: the coins a customer should get for PKR 1,000.
  Future<({Doc? seller, Doc stats, int rate, bool open})> mySeller() async {
    final m = _doc(await _api.call('GET', '/v1/seller'));
    return (seller: m.data['seller'] == null ? null : _doc(m.data['seller'], 'code'), stats: _doc(m.data['stats']), rate: m.i('coinsPer1000Pkr'), open: m.b('tradingEnabled'));
  }

  Future<List<Doc>> sellerHistory() async => _docs(((await _api.call('GET', '/v1/seller/transactions?limit=50'))! as Map)['rows']);
  Future<Doc> buyer(int publicId) async => _doc(await _api.call('GET', '/v1/seller/buyers/$publicId'), 'publicId');
  Future<void> sell(Json sale) => _api.call('POST', '/v1/seller/sales', sale);
  Future<List<Doc>> sellerPayouts() async => _docs(await _api.call('GET', '/v1/seller/withdrawals'));

  /// [step]: accept, paid or decline.
  Future<void> sellerPayout(String id, String step, [Json body = const {}]) => _api.call('POST', '/v1/seller/withdrawals/$id/$step', body);
  Future<void> applySeller(String name, String contact) => _api.call('POST', '/v1/seller/apply', {'businessName': name, 'contact': contact});

  Future<List<Doc>> sellers() async => _docs(await _api.call('GET', '/v1/coin-sellers'), 'code');
  Future<List<Doc>> purchases() async => _docs(await _api.call('GET', '/v1/coin-sellers/purchases'));
  Future<List<Doc>> complaints() async => _docs(await _api.call('GET', '/v1/coin-sellers/complaints'));
  Future<void> complain(Json complaint) => _api.call('POST', '/v1/coin-sellers/complaints', complaint);
}

final moneyApi = Provider<MoneyApi>((ref) => MoneyApi(ref.watch(apiProvider)));
final proofProvider = FutureProvider.autoDispose.family<Uint8List, String>((ref, id) => ref.watch(moneyApi).file(id));

/// Keeps an amount in order inside an Urdu sentence.
String inOrder(String v) => '\u2066$v\u2069';

String dollars(int cents) => '\$${cents ~/ 100}.${'${cents % 100}'.padLeft(2, '0')}';

/// Urdu and Arabic keyboards type their own digits.
String plainDigits(String v) => v.replaceAllMapped(RegExp('[٠-٩۰-۹]'), (m) {
  final c = m[0]!.codeUnitAt(0);
  return '${c - (c >= 0x6F0 ? 0x6F0 : 0x660)}';
});

/// The letters and digits of a payment reference, as the server compares them.
String bareReference(String v) => plainDigits(v).toUpperCase().replaceAll(RegExp('[^A-Z0-9]'), '');

String methodName(BuildContext c, String key) => switch (key) { 'jazzcash' => 'JazzCash', 'easypaisa' => 'Easypaisa', 'bank_transfer' => c.t.bankTransfer, 'google_play' => 'Google Play', 'coins' => c.t.coins, _ => key };

/// One line of a receipt: a name and its value. [copy] adds a button for values that are typed elsewhere.
class Line extends StatelessWidget {
  const Line(this.label, this.value, {super.key, this.copy = false});
  final String label, value;
  final bool copy;
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 4),
    child: Row(children: [
      Flexible(flex: 2, fit: FlexFit.tight, child: Text(label, style: const TextStyle(color: C.muted, fontSize: 13))), const SizedBox(width: 12),
      Expanded(flex: 3, child: UserText(value, align: context.urdu ? TextAlign.left : TextAlign.right, style: const TextStyle(fontWeight: FontWeight.w600))),
      if (copy) IconButton(visualDensity: VisualDensity.compact, tooltip: context.t.copy, icon: const Icon(Icons.copy, size: 18), onPressed: () {
        unawaited(Clipboard.setData(ClipboardData(text: value)));
        toast(context, context.t.copiedText);
      }),
    ]),
  );
}
