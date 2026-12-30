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
import 'package:shared_preferences/shared_preferences.dart';

import 'api_test.dart' show MemoryStore, error, json, session;
import 'gifts_test.dart' show GiftServer;
import 'help_test.dart' show pixel;

class MoneyServer extends GiftServer {
  MoneyServer({super.owner, super.count, super.rule});
  bool on = true;
  http.Response? buyAnswer, withdrawAnswer;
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
      'GET /recharge/options' => json({'enabled': on, 'packages': [if (on) {'id': 'p1', 'name': 'Starter', 'coins': 1000000, 'bonusCoins': 50000, 'pricePaisa': 30000}], 'methods': [if (on) ...[{'key': 'easypaisa', 'name': 'Easypaisa', 'instructions': 'Send to 0300-0000000'}, {'key': 'bank_transfer', 'name': 'Bank', 'instructions': 'IBAN PK00TEST'}]]}),
      'GET /recharge/orders' => json([if (on) _order]),
      'GET /recharge/orders/o1' => json(_order),
      'POST /recharge/orders' => buyAnswer ?? json(_order, 201),
      'POST /recharge/orders/o1/payment' => () { order = 'under_review'; return json(_order); }(),
      'POST /files/receipt' => json({'id': 'r9'}, 201),
      'GET /files/f1' => http.Response.bytes(pixel, 200),
      'GET /withdrawals/options' => json({'enabled': on, 'earningsPerUsd': 2000000, 'paisaPerUsd': 28000, 'minimumEarnings': 10000000, 'officialHours': 48, 'sellers': [if (on) {'code': 'MLP-7', 'name': 'Karachi Coins', 'contact': '0300-7654321'}]}),
      'GET /withdrawals' => json(payouts),
      'POST /withdrawals' => withdrawAnswer ?? () { payouts.add(payout('pending')); return json(payouts.last, 201); }(),
      'POST /withdrawals/w1/confirm' => () { payouts[0] = payout('completed', channel: 'seller'); return json(payouts[0]); }(),
      'POST /withdrawals/w1/cancel' => () { payouts[0] = payout('cancelled'); return json(payouts[0]); }(),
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
  Future<void> start(WidgetTester t, MoneyServer s, String open, {String lang = 'en'}) async {
    t.view.physicalSize = const Size(340, 640);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    SharedPreferences.setMockInitialValues({'lang': lang});
    final prefs = await SharedPreferences.getInstance();
    box = ProviderContainer(retry: (_, _) => null, overrides: [
      prefsProvider.overrideWithValue(prefs), ...apiOverrides(Api('https://x/api', MemoryStore(session('good')), client: MockClient(s.handle)), 'device-1', googleToken: () async => null),
      choosePicture.overrideWithValue(() async => pixel),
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
    await tap(t, find.text('Seller'));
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
