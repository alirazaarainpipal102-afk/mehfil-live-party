import 'dart:typed_data';

import '../../core/models.dart';
import 'sample.dart';

/// Wallet, recharge, withdrawals and coin sellers. Nothing here is money: an order in the preview never adds coins.
class SampleMoney {
  SampleMoney(this.s) {
    earn(3200000, 'gift');
    s
      ..on('GET', '/v1/me/wallet', (_) => {'purchasedCoins': coins, 'eligibleEarnings': earnings, 'pendingEarnings': 0, 'reservedForWithdrawal': _reserved})
      ..on('GET', '/v1/me/ledger', (a) => a.query['before'] != null ? <Json>[] : [for (final r in _ledger.reversed) if (r['unit'] == a.query['unit']) r].take(30).toList())
      ..on('GET', '/v1/recharge/options', (_) => {'enabled': true, 'packages': [for (final (i, (n, bonus, price)) in _packages.indexed) {'id': 'p$i', 'name': '$n Million Coins', 'coins': n * 1000000, 'bonusCoins': bonus, 'pricePaisa': price * 100}], 'methods': [for (final (key, name) in const [('jazzcash', 'JazzCash'), ('easypaisa', 'Easypaisa'), ('bank_transfer', 'Bank')]) {'key': key, 'name': name, 'instructions': _note}]})
      ..on('GET', '/v1/recharge/orders', (_) => _orders.reversed.toList())
      ..on('GET', '/v1/recharge/orders/:id', (a) => _order(a['id']))
      ..on('POST', '/v1/recharge/orders', (a) {
        final (n, bonus, price) = _packages[int.parse('${a.body['packageId']}'.substring(1))];
        _orders.add({'id': 'o${s.nextId()}', 'coins': n * 1000000, 'bonusCoins': bonus, 'pricePaisa': price * 100, 'status': 'pending', 'createdAt': s.now, 'expiresAt': s.ahead(const Duration(days: 1)), 'transactionId': null, 'method': null, 'reference': null, 'rejectionReason': null});
        return _orders.last;
      })
      ..on('POST', '/v1/recharge/orders/:id/payment', (a) => _order(a['id'])..addAll({'status': 'under_review', 'method': a.body['method'], 'reference': a.body['reference']}))
      ..on('POST', '/v1/recharge/orders/:id/cancel', (a) => _order(a['id'])..['status'] = 'cancelled')
      ..on('POST', '/v1/files/:purpose', (a) => _keep(a.bytes))
      ..on('POST', '/v1/me/pictures', (a) => _keep(a.bytes))
      ..on('GET', '/v1/files/:id', (a) => pictures[a['id']] ?? (throw missing))
      ..on('GET', '/v1/withdrawals/options', (_) => {'enabled': true, 'earningsPerUsd': 2000000, 'minimumEarnings': 2000000, 'officialHours': 72, 'sellers': [_seller]})
      ..on('GET', '/v1/withdrawals', (_) => _payouts.reversed.toList())
      ..on('POST', '/v1/withdrawals', (a) {
        final n = a.body['earnings'] as int, seller = a.body['channel'] == 'seller';
        if (_payouts.any((p) => p['status'] == 'pending')) throw const Refuse(409, 'withdrawal_open', 'You already have an open withdrawal.');
        if (n > earnings) throw const Refuse(409, 'insufficient_balance', 'You do not have enough earnings.');
        earnings -= n;
        _reserved += n;
        _write('earning', -n, 'withdrawal_reserve');
        _payouts.add({
          'id': 'w${s.nextId()}', 'channel': a.body['channel'], 'sellerCode': seller ? _seller['code'] : null, 'sellerName': seller ? _seller['name'] : null, 'sellerContact': seller ? _seller['contact'] : null, 'earnings': n, 'usdCents': n * 100 ~/ 2000000,
          'payoutMethod': a.body['payoutMethod'], 'payoutAccount': a.body['payoutAccount'], 'payoutName': a.body['payoutName'], 'status': 'pending', 'paymentReference': null, 'paidPaisa': null, 'proofFileId': null, 'decisionReason': null, 'createdAt': s.now, 'confirmReceipt': false, 'canCancel': true,
        });
        return _payouts.last;
      })
      ..on('POST', '/v1/withdrawals/:id/cancel', (a) {
        final p = _payouts.firstWhere((p) => p['id'] == a['id'], orElse: () => throw missing), n = p['earnings'] as int;
        if (p['canCancel'] != true) throw const Refuse(409, 'too_late', 'It is too late to cancel this.');
        p.addAll({'status': 'cancelled', 'canCancel': false});
        _reserved -= n;
        earnings += n;
        _write('earning', n, 'withdrawal_restore');
        return p;
      })
      ..on('GET', '/v1/coin-sellers', (_) => [_seller])
      ..on('GET', '/v1/coin-sellers/purchases', (_) => <Json>[])
      ..on('GET', '/v1/coin-sellers/complaints', (_) => _complaints)
      ..on('POST', '/v1/coin-sellers/complaints', (a) {
        _complaints.insert(0, {'id': 'c${s.nextId()}', 'transactionId': null, 'withdrawalId': null, ...a.body, 'status': 'open', 'resolution': null, 'createdAt': s.now, 'decidedAt': null});
        return _complaints.first;
      });
  }
  final Sample s;
  int coins = 48500000, earnings = 0, spent = 12000000, _reserved = 0;
  static const _packages = [(1, 0, 300), (2, 0, 600), (5, 100000, 1500), (10, 300000, 3000), (50, 2000000, 15000)];
  static const _note = 'Preview only. Do not send any money.';
  static const _seller = <String, dynamic>{'code': 'MLP-1', 'name': 'Sample Seller (preview)', 'contact': 'Preview', 'photoUrl': '', 'verified': true};
  final _ledger = <Json>[], _orders = <Json>[], _payouts = <Json>[], _complaints = <Json>[];

  /// Uploaded pictures, by id.
  final pictures = <String, Uint8List>{};
  Json _keep(Uint8List b) {
    final id = 'pic${s.nextId()}';
    pictures[id] = b;
    return {'id': id};
  }

  Json keep(Uint8List b) => _keep(b);
  Json _order(String id) => _orders.firstWhere((o) => o['id'] == id, orElse: () => throw missing);
  void _write(String unit, int amount, String type) => _ledger.add({'id': s.nextId(), 'unit': unit, 'amount': amount, 'type': type, 'createdAt': s.now});

  void spend(int n, String type) {
    if (n > coins) throw const Refuse(409, 'insufficient_balance', 'You do not have enough coins.');
    coins -= n;
    spent += n;
    _write('coin', -n, type);
  }

  void earn(int n, String type) {
    earnings += n;
    _write('earning', n, type);
  }
}
