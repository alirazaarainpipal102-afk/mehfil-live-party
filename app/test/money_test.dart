import 'dart:async';
import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mehfil_live_party/app.dart';
import 'package:mehfil_live_party/core/api.dart';
import 'package:mehfil_live_party/core/models.dart';
import 'package:mehfil_live_party/core/providers.dart';
import 'package:mehfil_live_party/features/help/help_api.dart' show choosePicture;
import 'package:mehfil_live_party/features/money/money.dart';
import 'package:mehfil_live_party/features/money/payouts.dart';
import 'package:mehfil_live_party/features/money/play_store.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'api_test.dart' show MemoryStore, error, json, session;
import 'gifts_test.dart' show GiftServer;
import 'help_test.dart' show pixel;

/// Google Play as the test wants it.
class FakePlay implements PlayBilling {
  final _news = StreamController<List<PlayPurchase>>.broadcast();
  final unfinished = <PlayPurchase>[], finished = <String>[], bought = <(String, String)>[];
  @override
  Stream<List<PlayPurchase>> get purchases => _news.stream;
  @override
  Future<Map<String, String>> prices(Set<String> products) async => {for (final p in products) if (p == 'coins_1m') p: 'Rs 300.00'};
  @override
  Future<void> buy(String product, String accountId) async => bought.add((product, accountId));
  @override
  Future<void> resume() async => unfinished.isEmpty ? null : _news.add([...unfinished]);
  @override
  Future<void> finish(PlayPurchase p) async {
    finished.add(p.token);
    unfinished.remove(p);
  }

  void close() => _news.add([]);
  void paid(String token) {
    unfinished.add((product: 'coins_1m', token: token, source: null));
    unawaited(resume());
  }
}

class MoneyServer extends GiftServer {
  MoneyServer({super.owner, super.count, super.rule});
  bool on = true;
  http.Response? buyAnswer, withdrawAnswer, playAnswer, sellAnswer;
  String seller = 'approved';
  int stock = 5000000, payoutStep = 0;
  bool play = false;
  String order = 'pending';
  final payouts = <Json>[];
  Json get _order => {
    'id': 'o1', 'coins': 1000000, 'bonusCoins': 50000, 'pricePaisa': 30000, 'status': order, 'createdAt': '2026-12-30T05:00:00Z', 'expiresAt': '2099-01-02T05:00:00Z', 'transactionId': null,
    'method': order == 'pending' ? null : 'easypaisa', 'reference': order == 'pending' ? null : 'TID123456', 'rejectionReason': order == 'rejected' ? 'No such payment on our statement.' : null,
  };
  static Json payout(String status, {String channel = 'official', bool confirm = false}) => {
    'id': 'w1', 'channel': channel, 'sellerCode': channel == 'seller' ? 'MLP-7' : null, 'sellerName': channel == 'seller' ? 'Karachi Coins' : null, 'sellerContact': channel == 'seller' ? '0300-7654321' : null,
    'earnings': 25000000, 'usdCents': 1250, 'payoutPaisa': 350000, 'payoutMethod': 'jazzcash', 'payoutAccount': '03001234567', 'payoutName': 'Sana Khan', 'status': status, 'paymentReference': confirm ? 'JC998877' : null, 'paidPaisa': confirm ? 350000 : null,
    'proofFileId': confirm ? 'f1' : null, 'decisionReason': null, 'createdAt': '2026-12-30T05:00:00Z', 'confirmReceipt': confirm, 'canCancel': status == 'pending',
  };

  @override
  Future<http.Response> handle(http.Request r) async {
    final call = '${r.method} ${r.url.path.replaceFirst('/api/v1', '')}', picture = r.headers['content-type'] == 'image/jpeg';
    final answer = switch (call) {
      'GET /me/wallet' => json({'purchasedCoins': 1000000, 'eligibleEarnings': 30000001, 'pendingEarnings': 0, 'reservedForWithdrawal': 0}),
      'GET /me/ledger' => json(<Json>[]),
      'GET /recharge/options' => json({'enabled': on, 'packages': [if (on) {'id': 'p1', 'name': 'Starter', 'coins': 1000000, 'bonusCoins': 50000, 'pricePaisa': 30000, 'playProductId': 'coins_1m'}, if (play) {'id': 'p2', 'name': 'Not at Google', 'coins': 5000000, 'bonusCoins': 0, 'pricePaisa': 150000, 'playProductId': 'coins_5m'}], 'play': play ? {'accountId': 'me-1'} : null, 'methods': [if (on) ...[{'key': 'easypaisa', 'name': 'Easypaisa', 'instructions': 'Send to 0300-0000000'}, {'key': 'bank_transfer', 'name': 'Bank', 'instructions': 'IBAN PK00TEST'}]]}),
      'GET /recharge/orders' => json([if (on) _order]),
      'GET /recharge/orders/o1' => json(_order),
      'POST /recharge/play' => playAnswer ?? json({'status': 'paid', 'orderId': 'o1'}),
      'POST /recharge/orders' => buyAnswer ?? json(_order, 201),
      'POST /recharge/orders/o1/payment' => () { order = 'under_review'; return json(_order); }(),
      'POST /files/receipt' => json({'id': 'r9'}, 201),
      'GET /files/f1' => http.Response.bytes(pixel, 200),
      'GET /withdrawals/options' => json({'enabled': on, 'earningsPerUsd': 2000000, 'paisaPerUsd': 28000, 'minimumEarnings': 10000000, 'officialHours': 72, 'coinsPer1000Pkr': 4166667, 'sellers': [if (on) {'code': 'MLP-7', 'name': 'Karachi Coins', 'contact': '0300-7654321'}]}),
      'GET /withdrawals' => json(payouts),
      'POST /withdrawals' => withdrawAnswer ?? () { payouts.add(payout('pending')); return json(payouts.last, 201); }(),
      'POST /withdrawals/w1/confirm' => () { payouts[0] = payout('completed', channel: 'seller'); return json(payouts[0]); }(),
      'POST /withdrawals/w1/cancel' => () { payouts[0] = payout('cancelled'); return json(payouts[0]); }(),
      'GET /seller' => json({
        'seller': seller.isEmpty ? null : {'code': 'MS1001', 'status': seller, 'businessName': 'Karachi Coins', 'decisionReason': 'Wrong number'},
        'tradingEnabled': true, 'coinsPer1000Pkr': 4166667, 'stats': {'inventory': stock, 'soldToday': 5000000 - stock, 'soldTotal': 5000000 - stock, 'openWithdrawals': 2}, 'owed': <String, Object>{},
      }),
      'GET /seller/transactions' => json({'total': 1, 'page': 1, 'rows': [{'id': 's1', 'kind': 'stock_in', 'coins': 5000000, 'commissionCoins': 0, 'pricePaisa': 109091, 'status': 'completed', 'createdAt': '2026-12-30T05:00:00Z'}]}),
      'GET /seller/buyers/500009' => json({'publicId': 500009, 'username': 'bilal', 'displayName': 'Bilal Ahmed'}),
      'GET /seller/buyers/1' => error(404, 'not_found'),
      'POST /seller/sales' => sellAnswer ?? () { stock -= 1000000; return json({'id': 's2'}); }(),
      'GET /seller/withdrawals' => json([
        {'id': 'q1', 'userPublicId': 500009, 'username': 'bilal', 'usdCents': 100, 'payoutPaisa': 28000, 'payoutCoins': 1166666, 'payoutMethod': 'coins', 'payoutAccount': null, 'status': payoutStep == 0 ? 'pending' : 'completed', 'waitingForOffice': false, 'canAccept': payoutStep == 0, 'paidAt': null, 'createdAt': '2026-12-30T05:00:00Z'},
        {'id': 'q2', 'userPublicId': 500010, 'username': 'sana', 'usdCents': 200, 'payoutPaisa': 56000, 'payoutCoins': null, 'payoutMethod': 'jazzcash', 'payoutAccount': '03001234567', 'payoutName': 'Sana Khan', 'status': 'processing', 'waitingForOffice': false, 'canAccept': false, 'paidAt': null, 'createdAt': '2026-12-30T05:00:00Z'},
      ]),
      'POST /seller/withdrawals/q1/accept' => () { payoutStep = 1; return json({'status': 'completed'}); }(),
      'POST /seller/withdrawals/q2/paid' || 'POST /seller/withdrawals/q2/decline' => json({'status': 'processing'}),
      'POST /seller/apply' => () { seller = 'applied'; return json({'status': 'applied'}); }(),
      'GET /coin-sellers' => json([if (on) {'code': 'MLP-7', 'name': 'Karachi Coins', 'contact': '0300-7654321', 'photoUrl': '', 'verified': true}]),
      'GET /coin-sellers/purchases' => json([if (on) {'id': 't1', 'sellerCode': 'MLP-7', 'sellerName': 'Karachi Coins', 'coins': 2000000, 'pricePaisa': 60000, 'status': 'completed', 'createdAt': '2026-12-30T05:00:00Z'}]),
      'GET /coin-sellers/complaints' => json([if (on) {'id': 'c1', 'sellerCode': 'MLP-7', 'transactionId': null, 'withdrawalId': null, 'description': 'Paid but no coins', 'status': 'resolved', 'resolution': 'The coins were sent.', 'createdAt': '2026-12-30T05:00:00Z', 'decidedAt': null}]),
      'POST /coin-sellers/complaints' => json({'id': 'c2', 'status': 'open'}, 201),
      _ => null,
    };
    if (answer == null) return super.handle(r);
    calls.add('$call${picture || r.body.isEmpty ? '' : ' ${r.body}'}');
    return answer;
  }

  List<Json> bodies(String call) => [for (final c in calls) if (c.startsWith('$call {')) jsonDecode(c.substring(call.length + 1)) as Json];
}

void main() {
  Future<void> settle(WidgetTester t) async {
    for (var i = 0; i < 12; i++) {
      await t.pump(const Duration(milliseconds: 100));
    }
  }

  late ProviderContainer box;
  Future<void> start(WidgetTester t, MoneyServer s, String open, {String lang = 'en', FakePlay? play}) async {
    t.view.physicalSize = const Size(340, 640);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    SharedPreferences.setMockInitialValues({'lang': lang});
    final prefs = await SharedPreferences.getInstance();
    box = ProviderContainer(retry: (_, _) => null, overrides: [
      prefsProvider.overrideWithValue(prefs), ...apiOverrides(Api('https://x/api', MemoryStore(session('good')), client: MockClient(s.handle)), 'device-1', googleToken: () async => null),
      choosePicture.overrideWithValue(() async => pixel),
      if (play != null) ...[playBuildProvider.overrideWithValue(true), playBillingProvider.overrideWithValue(play)],
    ]);
    addTearDown(box.dispose);
    await t.pumpWidget(UncontrolledProviderScope(container: box, child: const MehfilApp()));
    await settle(t);
    unawaited(box.read(routerProvider).push(open));
    await settle(t);
  }

  Future<void> tap(WidgetTester t, Finder f) async {
    FocusManager.instance.primaryFocus?.unfocus();
    await settle(t);
    await t.ensureVisible(f);
    await settle(t);
    await t.tap(f);
    await settle(t);
  }

  /// Lets a message at the bottom go away, so it does not cover the next button.
  Future<void> quiet(WidgetTester t) async {
    await t.pump(const Duration(seconds: 5));
    await settle(t);
  }

  Future<void> close(WidgetTester t) async {
    await t.pumpWidget(const SizedBox());
    await t.pump(const Duration(seconds: 1));
  }

  test('amounts, digits, references and accounts', () {
    expect([cents('12.5'), cents('10'), cents('0.05'), cents('۱۲٫۵۰'), cents('1.234'), cents('-5'), cents('')], [1250, 1000, 5, 1250, null, null, null]);
    expect([dollars(5), dollars(1250)], [r'$0.05', r'$12.50']);
    expect(bareReference('tid ۱۲۳-٤٥٦'), 'TID123456');
    expect([goodAccount('jazzcash', '03001234567'), goodAccount('easypaisa', '3001234567'), goodAccount('bank_transfer', 'PK36SCBL0000001123456702'), goodAccount('bank_transfer', '03001234567')], [true, false, true, false]);
  });

  testWidgets('buying coins: one order, a receipt, and no coins before the check', (t) async {
    final s = MoneyServer()..buyAnswer = http.Response('', 502);
    await start(t, s, '/wallet');
    await tap(t, find.text('Buy coins'));
    Future<void> buy() async {
      await tap(t, find.text('PKR 300').first);
      expect(find.textContaining('1,050,000'), findsWidgets);
      await tap(t, find.text('Make order'));
    }

    await buy();
    s.buyAnswer = null;
    await quiet(t);
    await buy();
    final ids = [for (final b in s.bodies('POST /recharge/orders')) b['requestId']];
    expect((ids.length, ids.toSet().length), (2, 1), reason: 'trying again must not make a second order');
    expect(find.text('Send to 0300-0000000'), findsOneWidget);
    await tap(t, find.text('Bank transfer'));
    expect(find.text('IBAN PK00TEST'), findsOneWidget);
    await tap(t, find.text('Easypaisa'));
    await tap(t, find.text('I have paid'));
    expect(find.text('Type the transaction number from your receipt.'), findsOneWidget);
    await quiet(t);
    await t.enterText(find.byType(TextField), 'tid 123-456');
    await tap(t, find.text('Add receipt picture'));
    expect(find.text('Add receipt picture'), findsNothing, reason: 'one picture is enough');
    await tap(t, find.text('I have paid'));
    expect(s.bodies('POST /recharge/orders/o1/payment').single, {'method': 'easypaisa', 'reference': 'TID123456', 'receiptFileId': 'r9'});
    expect(find.text('Waiting for review'), findsOneWidget);
    expect(find.text('I have paid'), findsNothing);
    await close(t);
  });

  testWidgets('the Play Store version sells coins through Google Play only', (t) async {
    final s = MoneyServer()..play = true, play = FakePlay();
    await start(t, s, '/recharge', play: play);
    expect(find.text('PKR 300'), findsNothing, reason: 'the price is the one Google charges');
    expect(find.text('Not at Google'), findsNothing);
    for (final other in ['Coin sellers', 'Easypaisa', 'JazzCash', 'Bank transfer']) {
      expect(find.text(other), findsNothing);
    }
    final buy = find.textContaining('Rs 300.00');
    await tap(t, buy);
    await tap(t, buy);
    expect(play.bought, [('coins_1m', 'me-1')], reason: 'one payment page at a time');
    play.close();
    await settle(t);
    await tap(t, buy);
    s.playAnswer = json({'status': 'pending', 'orderId': null});
    play.paid('token-1');
    await settle(t);
    expect(find.textContaining('still waiting for your payment'), findsOneWidget);
    s.playAnswer = http.Response('', 502);
    await play.resume();
    await quiet(t);
    expect(play.finished, isEmpty, reason: 'nothing is confirmed before the coins are there');
    s.playAnswer = null;
    await play.resume();
    await settle(t);
    expect(find.text('The coins are in your wallet.'), findsOneWidget);
    expect(play.finished, ['token-1']);
    expect(s.bodies('POST /recharge/play').last, {'productId': 'coins_1m', 'purchaseToken': 'token-1'});

    for (final closed in ['/sellers', '/seller']) {
      unawaited(box.read(routerProvider).push(closed));
      await settle(t);
      expect(find.textContaining('Karachi Coins'), findsNothing);
    }
    unawaited(box.read(routerProvider).push('/recharge/o1'));
    await settle(t);
    expect(find.textContaining('0300-0000000'), findsNothing, reason: 'an old order shows no other way to pay');
    unawaited(box.read(routerProvider).push('/withdraw'));
    await settle(t);
    expect(find.text('Request withdrawal'), findsOneWidget);
    expect(find.text('Seller'), findsNothing);
    await close(t);
  });

  testWidgets('a purchase that never reached the server is sent when the app opens, in Urdu', (t) async {
    final s = MoneyServer()..play = true, play = FakePlay()..unfinished.add((product: 'coins_1m', token: 'token-old', source: null));
    await start(t, s, '/wallet', play: play, lang: 'ur');
    expect(play.finished, ['token-old']);
    s.playAnswer = error(409, 'other_account');
    unawaited(box.read(routerProvider).push('/recharge'));
    await settle(t);
    play.paid('token-other');
    await settle(t);
    expect(find.textContaining('کسی اور اکاؤنٹ'), findsOneWidget);
    expect(play.finished, ['token-old']);
    await close(t);
  });

  testWidgets('a seller sends coins by ID, once, after seeing the name', (t) async {
    final s = MoneyServer()..sellAnswer = http.Response('', 502);
    await start(t, s, '/seller');
    expect(find.text('5,000,000'), findsWidgets);
    final id = find.byType(TextField).at(0), coins = find.byType(TextField).at(1), send = find.widgetWithText(FilledButton, 'Send');
    await tap(t, send.first);
    expect(find.text('Please check what you entered.'), findsOneWidget);
    await quiet(t);
    await t.enterText(id, '500009');
    await t.enterText(coins, '6,000,000');
    await tap(t, send.first);
    expect(find.text('You do not have that many coins in stock.'), findsOneWidget);
    await quiet(t);
    await t.enterText(coins, '1000000');
    await settle(t);
    expect(find.textContaining('PKR 240'), findsOneWidget);
    for (var i = 0; i < 2; i++) {
      await tap(t, send.first);
      expect(find.textContaining('Bilal Ahmed'), findsOneWidget);
      await tap(t, send.last);
      s.sellAnswer = null;
      await quiet(t);
    }
    final sent = s.bodies('POST /seller/sales');
    expect((sent.length, sent.map((b) => b['requestId']).toSet().length), (2, 1), reason: 'trying again must not send twice');
    expect({...sent.last}..remove('requestId'), {'buyerPublicId': 500009, 'coins': 1000000, 'pricePaisa': 24000});
    expect(find.text('4,000,000'), findsWidgets);
    await close(t);
  });

  testWidgets('a seller pays customers in coins or money from the app', (t) async {
    final s = MoneyServer();
    await start(t, s, '/seller');
    await tap(t, find.widgetWithText(FilledButton, 'Accept'));
    expect(find.textContaining('leave your stock'), findsOneWidget);
    await tap(t, find.widgetWithText(FilledButton, 'Accept').last);
    expect(s.bodies('POST /seller/withdrawals/q1/accept').length, 1);
    await quiet(t);
    expect(find.widgetWithText(FilledButton, 'Accept'), findsNothing);
    await tap(t, find.widgetWithText(FilledButton, 'I have paid'));
    await t.enterText(find.byType(TextField).last, 'jc 998-877');
    await tap(t, find.byType(FilledButton).last);
    expect(s.bodies('POST /seller/withdrawals/q2/paid').single, {'paymentReference': 'JC998877', 'paidPaisa': 56000});
    await close(t);
  });

  testWidgets('diamonds can come back as coins from a seller', (t) async {
    final s = MoneyServer();
    await start(t, s, '/withdraw');
    await t.enterText(find.byType(TextField).at(0), '10');
    await tap(t, find.text('Coin seller withdrawal'));
    await tap(t, find.text('Karachi Coins'));
    await tap(t, find.text('Coins'));
    expect(find.textContaining('11,666,667 coins'), findsOneWidget);
    expect(find.byType(TextField), findsOneWidget, reason: 'no account to fill in');
    final send = find.widgetWithText(FilledButton, 'Request withdrawal');
    await tap(t, send.first);
    await tap(t, send.last);
    expect({...s.bodies('POST /withdrawals').single}..remove('requestId'), {'channel': 'seller', 'sellerCode': 'MLP-7', 'earnings': 20000000, 'payoutMethod': 'coins'});
    await close(t);
  });

  testWidgets('applying to be a seller, in Urdu, and a stopped seller', (t) async {
    final s = MoneyServer()..seller = '';
    await start(t, s, '/seller', lang: 'ur');
    await t.enterText(find.byType(TextField).at(0), 'Karachi Coins');
    await t.enterText(find.byType(TextField).at(1), '0300 1234567');
    await tap(t, find.byType(FilledButton).last);
    expect(s.bodies('POST /seller/apply').single, {'businessName': 'Karachi Coins', 'contact': '0300 1234567'});
    expect(find.textContaining('درخواست دیکھی جا رہی ہے'), findsOneWidget);
    s.seller = 'suspended';
    unawaited(box.read(routerProvider).push('/wallet'));
    await settle(t);
    box.read(routerProvider).go('/seller');
    await settle(t);
    expect(find.byType(TextField), findsNothing);
    await close(t);
  });

  testWidgets('a withdrawal is checked, confirmed and sent once', (t) async {
    final s = MoneyServer()..withdrawAnswer = http.Response('', 502);
    await start(t, s, '/withdraw');
    final send = find.widgetWithText(FilledButton, 'Request withdrawal');
    Future<void> refused(String why) async {
      await tap(t, send);
      expect(find.text(why), findsWidgets);
      await quiet(t);
    }

    await refused('Type an amount such as 10 or 12.50.');
    await t.enterText(find.byType(TextField).at(0), '4.99');
    await refused('Minimum ${inOrder(r'$5.00')}');
    await t.enterText(find.byType(TextField).at(0), '15.01');
    await refused('Not enough balance.');
    await tap(t, find.text('All'));
    expect(find.text('15.00'), findsOneWidget);
    await t.enterText(find.byType(TextField).at(0), '12.5');
    await t.enterText(find.byType(TextField).at(1), '12345');
    await refused('Type the account number like 03001234567.');
    await t.enterText(find.byType(TextField).at(1), '0300-1234567');
    await t.enterText(find.byType(TextField).at(2), 'Sana Khan');
    expect(find.text('Takes 2 to 3 days'), findsOneWidget);
    await tap(t, find.text('Coin seller withdrawal'));
    await refused('Choose a seller.');
    await tap(t, find.text('Karachi Coins'));
    expect(find.textContaining('PKR 3,500'), findsOneWidget, reason: r'$12.50 at 280');
    for (var i = 0; i < 2; i++) {
      await tap(t, send.first);
      await tap(t, send.last);
      s.withdrawAnswer = null;
      await quiet(t);
    }
    final sent = s.bodies('POST /withdrawals');
    expect((sent.length, sent.map((b) => b['requestId']).toSet().length), (2, 1));
    expect({...sent.last}..remove('requestId'), {'channel': 'seller', 'sellerCode': 'MLP-7', 'earnings': 25000000, 'payoutMethod': 'jazzcash', 'payoutAccount': '03001234567', 'payoutName': 'Sana Khan'});
    expect(send, findsNothing, reason: 'only one withdrawal can be open');
    await tap(t, find.text('Cancel withdrawal'));
    await tap(t, find.byType(FilledButton).last);
    expect(s.calls, contains('POST /withdrawals/w1/cancel'));
    await close(t);
  });

  testWidgets('a seller payout is confirmed by the person, in Urdu', (t) async {
    final s = MoneyServer()..payouts.add(MoneyServer.payout('processing', channel: 'seller', confirm: true));
    await start(t, s, '/withdraw', lang: 'ur');
    expect(find.text('JC998877'), findsOneWidget);
    expect(s.calls, contains('GET /files/f1'));
    await tap(t, find.text('مجھے رقم مل گئی'));
    expect(s.calls, isNot(contains('POST /withdrawals/w1/confirm')), reason: 'it asks first');
    await tap(t, find.byType(FilledButton).last);
    expect(s.calls, contains('POST /withdrawals/w1/confirm'));
    await close(t);
  });

  testWidgets('coin sellers, purchases and complaints', (t) async {
    final s = MoneyServer();
    await start(t, s, '/sellers');
    expect(find.text('0300-7654321'), findsOneWidget);
    await t.scrollUntilVisible(find.text('The coins were sent.'), 200, scrollable: find.byType(Scrollable).last);
    await tap(t, find.widgetWithText(TextButton, 'Complain'));
    await t.enterText(find.byType(TextField), 'Wrong amount of coins');
    await tap(t, find.text('Send'));
    expect(s.bodies('POST /coin-sellers/complaints').single, {'transactionId': 't1', 'description': 'Wrong amount of coins'});
    await close(t);
  });

  for (final lang in ['en', 'ur']) {
    testWidgets('closed money pages say so, and every state fits: $lang', (t) async {
      final s = MoneyServer()..on = false;
      await start(t, s, '/recharge', lang: lang);
      expect(find.text(lang == 'en' ? 'Buying coins is not open yet.' : 'کوائنز کی خریداری ابھی شروع نہیں ہوئی۔'), findsOneWidget);
      for (final page in ['/withdraw', '/sellers']) {
        unawaited(box.read(routerProvider).push(page));
        await settle(t);
        expect(find.byType(FilledButton), findsNothing);
      }
      s.on = true;
      for (final state in ['pending', 'under_review', 'paid', 'rejected', 'refunded']) {
        s.order = state;
        box.read(routerProvider).go('/');
        await settle(t);
        for (final page in ['/recharge', '/recharge/o1']) {
          unawaited(box.read(routerProvider).push(page));
          await settle(t);
        }
      }
      s.payouts.add(MoneyServer.payout('approved'));
      unawaited(box.read(routerProvider).push('/withdraw'));
      await settle(t);
      await close(t);
    });
  }

  testWidgets('a used transaction number is explained in Urdu', (t) async {
    final s = MoneyServer()..buyAnswer = error(409, 'reference_used');
    await start(t, s, '/recharge', lang: 'ur');
    await tap(t, find.text('PKR 300').first);
    await tap(t, find.byType(FilledButton).last);
    expect(find.text('یہ ٹرانزیکشن نمبر پہلے استعمال ہو چکا ہے۔'), findsOneWidget);
    await close(t);
  });
}
