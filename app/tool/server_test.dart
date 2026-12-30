// Runs the app's own client code against a real server. Started by scripts/app-e2e.sh.
import 'dart:io';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mehfil_live_party/core/api.dart';
import 'package:mehfil_live_party/core/models.dart';
import 'package:mehfil_live_party/core/providers.dart';
import 'package:mehfil_live_party/core/services.dart';
import 'package:mehfil_live_party/features/help/help_api.dart';
import 'package:mehfil_live_party/features/help/reports.dart';
import 'package:mehfil_live_party/features/live/gifts.dart';
import 'package:mehfil_live_party/features/live/live_api.dart';
import 'package:mehfil_live_party/features/live/live_room.dart';
import 'package:mehfil_live_party/features/membership/membership_api.dart';
import 'package:mehfil_live_party/features/money/money.dart';

import '../test/help_test.dart' show pixel;
import '../test/live_room_test.dart' show FakeVoice;

class _Store implements SessionStore {
  String? value;
  @override
  Future<String?> read() async => value;
  @override
  Future<void> write(String? v) async => value = v;
}

void main() {
  test('sign in, profile, wallet, history, relaunch, sign out, delete', () async {
    final base = Platform.environment['API_URL']!, store = _Store(), api = Api(base, store), auth = ApiAuth(api, 'device-e2e-1', googleToken: () async => null);
    var changed = 0;
    final backend = ApiBackend(api, () => changed++);
    expect(await api.open('GET', '/v1/auth/methods'), {'phone': true, 'google': false});

    AppError? refused;
    await auth.sendCode('+923005550000', onSent: (_) => fail('no SMS provider'), onError: (e) => refused = e);
    expect(refused?.code, 'unavailable');
    String? sent;
    await auth.sendCode(Platform.environment['TEST_PHONE']!, onSent: (id) => sent = id, onError: (e) => throw e);
    await expectLater(auth.confirmCode(sent!, '000000'), throwsA(isA<AppError>().having((e) => e.code, 'code', 'wrong_code')));
    await auth.confirmCode(sent!, '731902');
    expect(api.uid, isNotNull);

    final name = 'e2e_${DateTime.now().millisecondsSinceEpoch % 100000000}';
    await backend.call('updateProfile', {'displayName': 'ثنا', 'bio': 'سلام', 'gender': 'unspecified', 'country': 'PK', 'photoUrl': '', 'username': name});
    expect(changed, 1);
    final me = User(userDoc(Map<String, dynamic>.from((await api.call('GET', '/v1/me'))! as Map)));
    expect((me.name, me.username, me.country, me.gender, me.level), ('ثنا', name, 'PK', 'unspecified', 1));
    expect((await api.call('GET', '/v1/me/wallet'))! as Map, containsPair('purchasedCoins', 0));
    expect(await ledgerPage(api, 'coin'), isEmpty);
    await expectLater(backend.call('createRoom'), throwsA(isA<AppError>().having((e) => e.code, 'code', 'unavailable')));

    // A new launch of the app, with an access token the server no longer accepts.
    store.value = store.value!.replaceFirst(RegExp('"accessToken":"[^"]+"'), '"accessToken":"expired"');
    final again = Api(base, store);
    expect(((await again.call('GET', '/v1/me'))! as Map)['id'], me.uid);
    expect(store.value, isNot(contains('expired')));

    final auth2 = ApiAuth(again, 'device-e2e-1', googleToken: () async => null);
    await ApiBackend(again, () {}).call('deleteAccount');
    await auth2.signOut();
    expect(store.value, isNull);
  });

  test('two phones in one room: seats, chat, joining again, mic request, voice pass, kick', () async {
    final base = Platform.environment['API_URL']!;
    Future<({ProviderContainer box, FakeVoice voice, String uid})> phone(String number, String name) async {
      final api = Api(base, _Store()), auth = ApiAuth(api, 'device-$name', googleToken: () async => null), voice = FakeVoice();
      await auth.sendCode(number, onSent: (_) {}, onError: (e) => throw e);
      await auth.confirmCode(number, '731902');
      await api.call('PATCH', '/v1/me', {'displayName': name});
      final box = ProviderContainer(retry: (_, _) => null, overrides: apiOverrides(api, 'device-$name', googleToken: () async => null, voice: voice));
      box.listen(uidProvider, (_, _) {});
      await box.read(uidProvider.future);
      return (box: box, voice: voice, uid: api.uid!);
    }

    Future<void> until(String what, bool Function() f) async {
      for (var i = 0; i < 80; i++) {
        if (f()) return;
        await Future<void>.delayed(const Duration(milliseconds: 100));
      }
      fail('never happened: $what');
    }

    Future<void> money(List<String> what) async {
      final r = await Process.run('node', ['../scripts/test-money.mjs', ...what]);
      expect(r.exitCode, 0, reason: '${r.stderr}');
    }

    final numbers = Platform.environment['TEST_PHONES']!.split(' ');
    final ali = await phone(numbers[0], 'Ali'), sana = await phone(numbers[1], 'Sana');
    final id = await ali.box.read(roomsApi).create({'title': 'شام کی محفل', 'category': 'poetry', 'visibility': 'password', 'password': 'chai1234', 'seatCount': 32, 'seatPermission': 'request'});
    final a = liveRoomProvider((id: id, password: null)), s = liveRoomProvider((id: id, password: 'chai1234'));
    ali.box.listen(a, (_, _) {});
    LiveState av() => ali.box.read(a);
    LiveState sv() => sana.box.read(s);
    await until('the owner sits on place 1 and speaks', () => av().online && av().seats.firstOrNull?.uid == ali.uid && ali.voice.speaker == true);
    expect(av().seats.length, 32);

    expect((await sana.box.read(roomsApi).list(q: 'محفل')).map((r) => r.id), contains(id));
    sana.box.listen(s, (_, _) {});
    await until('Sana is in', () => sv().online && av().room!.online == 2);
    await sana.box.read(s.notifier).say('السلام علیکم');
    await until('the message arrives', () => av().lines.any((l) => l.body == 'السلام علیکم'));
    expect(sv().lines.where((l) => l.body == 'السلام علیکم').length, 1);
    await expectLater(sana.box.read(s.notifier).seat({'action': 'take', 'position': 5}), throwsA(isA<AppError>().having((e) => e.code, 'code', 'mic_by_request')));
    await sana.box.read(s.notifier).seat({'action': 'request'});
    await until('the request shows', () => av().requests.singleOrNull?.id == sana.uid && sv().asked);
    await ali.box.read(a.notifier).seat({'action': 'accept', 'userId': sana.uid});
    await until('Sana speaks', () => sv().seatOf(sana.uid) != null && sana.voice.speaker == true && sana.voice.muted == false);
    await ali.box.read(a.notifier).seat({'action': 'mute_user', 'userId': sana.uid});
    await until('Sana is muted', () => sana.voice.muted == true && sv().seatOf(sana.uid)!.hostMuted);

    // Gifts: refused without coins, then charged once although it is sent twice, and shown on both phones.
    final shelf = await sana.box.read(giftShelfProvider.future), gift = shelf.gifts.firstWhere((g) => g.i('goldenGloryPosition') == 1), wallet = sana.box.read(apiProvider);
    expect(shelf.open, true);
    Future<Object?> give(String request) => wallet.call('POST', '/v1/gifts/send', {'giftId': gift.id, 'receiverId': ali.uid, 'roomId': id, 'quantity': 2, 'priceCoins': gift.i('priceCoins'), 'requestId': request});
    await expectLater(give(newRequestId()), throwsA(isA<AppError>().having((e) => e.code, 'code', 'insufficient_balance')));
    await money(['coins', sana.uid, '15000000']);
    final shown = <Doc>[], request = newRequestId();
    ali.box.read(a.notifier).gifts.listen(shown.add);
    expect(await give(request), await give(request));
    await until('the gift shows', () => shown.isNotEmpty && sv().lines.any((l) => l.gift != null));
    expect((shown.single.s('name'), shown.single.i('count'), shown.single.s('effect')), ('Sana', 2, 'fullscreen'));
    expect((await wallet.call('GET', '/v1/me/wallet'))! as Map, containsPair('purchasedCoins', 5000000));
    expect((await sana.box.read(gloryProvider(ali.uid).future)).collected, 1);

    // Money is closed until the owner opens it.
    final till = sana.box.read(moneyApi);
    Matcher refusal(String code) => throwsA(isA<AppError>().having((e) => e.code, 'code', code));
    expect((await till.rechargeOptions()).open, false);
    expect((await till.payoutOptions()).rules.b('enabled'), false);
    await money(['open']);
    // An order made twice is one order, and saying "I have paid" adds no coins.
    final offer = await till.rechargeOptions(), pack = offer.packages.singleWhere((p) => p.s('name') == 'Test').id, buy = newRequestId(), order = await till.buy(pack, buy);
    expect((await till.buy(pack, buy)).id, order.id);
    await till.paid(order.id, {'method': offer.methods.single.id, 'reference': bareReference('tid ۱۲۳-456'), 'receiptFileId': await till.receipt(pixel)});
    expect(((await till.order(order.id)).s('status'), (await till.order(order.id)).s('reference')), ('under_review', 'TID123456'));
    expect((await wallet.call('GET', '/v1/me/wallet'))! as Map, containsPair('purchasedCoins', 5000000));
    // Withdrawal: earnings only, set aside at once and returned on cancel. Purchased Coins cannot leave.
    final rules = (await till.payoutOptions()).rules, least = rules.i('minimumEarnings');
    Json out() => {'channel': 'official', 'earnings': least, 'payoutMethod': 'jazzcash', 'payoutAccount': '03001234567', 'payoutName': 'Sana Test', 'requestId': newRequestId()};
    await expectLater(till.withdraw(out()), refusal('insufficient_balance'));
    await money(['earnings', sana.uid, '$least']);
    await till.withdraw(out());
    await expectLater(till.withdraw(out()), refusal('withdrawal_open'));
    expect((await wallet.call('GET', '/v1/me/wallet'))! as Map, allOf(containsPair('eligibleEarnings', 0), containsPair('reservedForWithdrawal', least)));
    await till.cancelPayout((await till.payouts()).single.id);
    expect((await wallet.call('GET', '/v1/me/wallet'))! as Map, allOf(containsPair('eligibleEarnings', least), containsPair('reservedForWithdrawal', 0)));
    expect((await till.payouts()).single.s('status'), 'cancelled');
    expect([await till.sellers(), await till.purchases(), await till.complaints()], everyElement(isEmpty));

    // VIP: nothing for sale until the owner opens a level; then it is paid once, its items are worn, and the room shows them.
    final club = sana.box.read(membershipApi);
    var ladders = (await club.levels()).ladders;
    expect([for (final l in ladders.values) (l.mine, l.levels.length)], [(null, 0), (null, 0)]);
    expect([for (final kind in ['frames', 'entrances', 'badges']) ...await club.store(kind), ...await club.bag()], isEmpty);
    await money(['level', 'vip', '1000000']);
    await money(['level', 'svip', '2000000']);
    ladders = (await club.levels()).ladders;
    final joinId = newRequestId();
    await club.join('vip', ladders['vip']!.levels.single, joinId);
    await club.join('vip', ladders['vip']!.levels.single, joinId);
    await club.join('svip', ladders['svip']!.levels.single, newRequestId());
    expect((await wallet.call('GET', '/v1/me/wallet'))! as Map, containsPair('purchasedCoins', 2000000));
    ladders = (await club.levels()).ladders;
    expect([for (final l in ladders.values) (l.mine!.i('level'), l.levels.single.s('state'))], [(1, 'renew'), (1, 'renew')]);
    final bag = await club.bag(), frames = [for (final i in bag) if (i.s('kind') == 'frames') i];
    expect((bag.length, frames.length), (5, 2), reason: 'a frame and a badge of each, and the SVIP entrance');
    final look = frames.firstWhere((f) => f.s('name') == 'VIP 1 Frame');
    await club.wear(look.id, true);
    expect([for (final i in await club.bag()) if (i.s('kind') == 'frames' && i.b('equipped')) i.s('name')], ['VIP 1 Frame']);

    // Reports: a message and a person, each only once.
    final help = sana.box.read(helpApi), line = sv().lines.firstWhere((l) => l.body == 'السلام علیکم');
    await ali.box.read(helpApi).report(reportBody(ReportedMessage(line.id), 'spam', '', []));
    final proof = await help.upload(pixel);
    final person = reportBody(ReportedPerson(ali.uid, roomId: id), 'abuse', 'آزمائش', [proof]);
    await help.report(person);
    await expectLater(help.report({...person}..remove('attachmentIds')), throwsA(isA<AppError>().having((e) => e.code, 'code', 'already_reported')));
    expect((await sana.box.read(reportsProvider.future)).single.s('status'), 'open');

    // Support: a request with a picture, sent twice by a bad connection, stays one request.
    final ask = {'subject': 'کوائنز نہیں آئے', 'category': 'recharge', 'message': 'رسید ساتھ ہے', 'transactionReference': 'E2E-1', 'attachmentIds': [await help.upload(pixel)], 'requestId': newRequestId()};
    final ticket = await help.ask(ask);
    expect(await help.ask(ask), ticket);
    await help.write(ticket, {'message': 'کوئی جواب؟', 'requestId': newRequestId()});
    final talk = await sana.box.read(ticketProvider(ticket).future), messages = (talk.data['messages'] as List).cast<Map<dynamic, dynamic>>();
    expect(messages.map((m) => m['from']), ['me', 'me']);
    expect(await sana.box.read(attachmentProvider((messages.first['attachmentIds'] as List).single as String).future), pixel);
    await help.resolve(ticket);
    expect((await sana.box.read(ticketsProvider.future)).single.s('status'), 'resolved');
    expect((await help.inbox()).items, isEmpty);

    // Joining again, as after a lost connection, needs no password and keeps the place.
    await sana.box.read(roomsApi).join(id, null);
    expect(sv().seatOf(sana.uid), isNotNull);

    await ali.box.read(roomsApi).person(id, sana.uid, 'kick');
    await until('Sana is out', () => sv().left == 'kicked' && !sana.voice.inside && av().room!.online == 1);
    await ali.box.read(roomsApi).close(id);
    await until('the room is closed', () => av().left == 'closed');
    for (final p in [ali, sana]) {
      p.box.dispose();
    }
  }, timeout: const Timeout(Duration(minutes: 2)));
}
