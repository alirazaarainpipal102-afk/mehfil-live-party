// Runs the app's own client code against a real server. Started by scripts/app-e2e.sh.
import 'dart:io';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mehfil_live_party/core/api.dart';
import 'package:mehfil_live_party/core/models.dart';
import 'package:mehfil_live_party/core/providers.dart';
import 'package:mehfil_live_party/core/services.dart';
import 'package:mehfil_live_party/features/events/events_api.dart';
import 'package:mehfil_live_party/features/games/games_api.dart';
import 'package:mehfil_live_party/features/games/play_api.dart';
import 'package:mehfil_live_party/features/help/help_api.dart';
import 'package:mehfil_live_party/features/help/reports.dart';
import 'package:mehfil_live_party/features/live/gifts.dart';
import 'package:mehfil_live_party/features/live/lucky.dart';
import 'package:mehfil_live_party/features/live/live_api.dart';
import 'package:mehfil_live_party/features/live/live_room.dart';
import 'package:mehfil_live_party/features/membership/membership_api.dart';
import 'package:mehfil_live_party/features/money/money.dart';
import 'package:mehfil_live_party/features/partner/partner_api.dart';
import 'package:mehfil_live_party/features/people/moments.dart';
import 'package:mehfil_live_party/features/people/people_api.dart';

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
    final id = await ali.box.read(roomsApi).create({'title': 'شام کی محفل', 'category': 'poetry', 'visibility': 'password', 'password': 'chai1234', 'seatCount': 25, 'seatPermission': 'request'});
    final a = liveRoomProvider((id: id, password: null)), s = liveRoomProvider((id: id, password: 'chai1234'));
    ali.box.listen(a, (_, _) {});
    LiveState av() => ali.box.read(a);
    LiveState sv() => sana.box.read(s);
    await until('the owner sits on place 1 and speaks', () => av().online && av().seats.firstOrNull?.uid == ali.uid && ali.voice.speaker == true);
    expect(av().seats.length, 25);

    expect((await sana.box.read(roomsApi).list(q: 'محفل')).map((r) => r.id), contains(id));
    sana.box.listen(s, (_, _) {});
    await until('Sana is in', () => sv().online && av().room!.online == 2);
    await sana.box.read(s.notifier).say('السلام علیکم');
    await until('the message arrives', () => av().lines.any((l) => l.body == 'السلام علیکم'));
    expect(sv().lines.where((l) => l.body == 'السلام علیکم').length, 1);
    final rooms = ali.box.read(roomsApi), cover = await rooms.picture(pixel);
    await rooms.update(id, {'coverUrl': cover, 'backgroundUrl': cover});
    await until('the new background arrives', () => sv().room!.d.s('backgroundUrl') == cover);
    await expectLater(sana.box.read(backendProvider).call('updateProfile', {'displayName': 'Sana', 'bio': '', 'country': 'PK', 'coverUrl': cover}), throwsA(isA<AppError>()), reason: 'somebody else\'s picture');
    final moments = ali.box.read(momentsApi);
    await moments.post('آج کی محفل', picture: cover.split('/').last, requestId: newUuid());
    final moment = (await sana.box.read(momentsApi).list()).first;
    expect([moment['pictureUrl'], (moment['person'] as Map)['id']], [cover, ali.uid]);
    await sana.box.read(momentsApi).like(moment['id'] as int, on: true);
    await sana.box.read(momentsApi).comment(moment['id'] as int, 'Wah');
    expect([(await moments.one('${moment['id']}'))['likes'], (await moments.comments(moment['id'] as int)).single['body']], [1, 'Wah']);
    await rooms.emoji(id, 'clap');
    await until('the emoji shows over the owner', () => sv().emoji[ali.uid] == '👏');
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
    // Both phones show the new totals, and the server's own list says the same.
    final worth = 2 * gift.i('priceCoins');
    await until('the totals show', () => sv().room!.d.i('giftCoins') == worth && ali.box.read(a).room!.d.i('giftCoins') == worth);
    expect(sv().seatOf(ali.uid)?.d.i('giftCoins') ?? worth, worth);
    final sums = await sana.box.read(roomGiftsProvider(id).future);
    expect((sums.i('total'), sums.i('today'), ((sums.data['senders'] as List).single as Map)['coins'], Person.of(((sums.data['receivers'] as List).single as Map)['person']).id), (worth, worth, worth, ali.uid));
    // A lucky gift: the chances are shown, and Sana gets points.
    final clover = shelf.gifts.firstWhere((g) => g.s('code') == 'lucky_clover'), odds = await sana.box.read(luckyProvider.future);
    expect((odds.b('open'), odds.i('points'), (odds.data['odds'] as List).length), (true, 0, 6));
    await money(['coins', sana.uid, '5000']);
    final won = (await wallet.call('POST', '/v1/gifts/send', {'giftId': clover.id, 'receiverId': ali.uid, 'quantity': 5, 'priceCoins': clover.i('priceCoins'), 'requestId': newRequestId()}))! as Map;
    sana.box.invalidate(luckyProvider);
    expect((await sana.box.read(luckyProvider.future)).i('points'), (won['lucky'] as Map)['points']);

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

    // VIP: ten levels of each kind with their first prices; a level is paid once, its items are worn, and the room shows them.
    final club = sana.box.read(membershipApi);
    var ladders = (await club.levels()).ladders;
    expect([for (final l in ladders.values) (l.mine, l.levels.length)], [(null, 10), (null, 10)]);
    for (final kind in ['frames', 'entrances', 'bubbles', 'banners', 'name_tags', 'mic_waves', 'backgrounds']) {
      expect(await club.store(kind), hasLength(10), reason: kind);
    }
    expect(await club.bag(), isEmpty);
    await money(['level', 'vip', '1000000']);
    await money(['level', 'svip', '2000000']);
    ladders = (await club.levels()).ladders;
    final joinId = newRequestId();
    await club.join('vip', ladders['vip']!.levels.first, joinId);
    await club.join('vip', ladders['vip']!.levels.first, joinId);
    await club.join('svip', ladders['svip']!.levels.first, newRequestId());
    expect((await wallet.call('GET', '/v1/me/wallet'))! as Map, containsPair('purchasedCoins', 2000000));
    ladders = (await club.levels()).ladders;
    expect([for (final l in ladders.values) (l.mine!.i('level'), l.levels.first.s('state'))], [(1, 'renew'), (1, 'renew')]);
    final bag = await club.bag(), frames = [for (final i in bag) if (i.s('kind') == 'frames') i];
    expect((bag.length, frames.length), (8, 2), reason: 'a frame, a badge, a bubble and an entrance of each');
    final look = frames.firstWhere((f) => f.s('name') == 'Bronze Laurel Frame');
    await club.wear(look.id, true);
    expect([for (final i in await club.bag()) if (i.s('kind') == 'frames' && i.b('equipped')) i.s('name')], ['Bronze Laurel Frame']);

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

    // People: found by ID, friends on both sides, and a private chat that arrives live.
    final sanaMail = <Json>[], aliMail = <Json>[], pa = ali.box.read(peopleApi), ps = sana.box.read(peopleApi);
    for (final (p, mail) in [(ali, aliMail), (sana, sanaMail)]) {
      p.box.listen(mailbox, (_, _) {});
      p.box.read(mailbox.notifier).events.listen(mail.add);
    }
    await until('both phones have their own connection', () => aliMail.any((e) => e['type'] == 'ready') && sanaMail.any((e) => e['type'] == 'ready'));
    final sanaId = Person.of((await ps.person(sana.uid)).data['person']).publicId;
    expect((await pa.find('$sanaId'))?.id, sana.uid);
    final chat = Talk.person(sana.uid), back = Talk.person(ali.uid);
    expect((await pa.open(chat)).about.data['messagesLeft'], 3);
    await pa.bond(sana.uid, 'friend', on: true);
    await until('the friend request shows', () => sanaMail.any((e) => e['type'] == 'people'));
    await ps.bond(ali.uid, 'friend', on: true);
    expect((await pa.person(sana.uid)).s('friendship'), 'friends');
    final once = newUuid(), said = await pa.say(chat, requestId: once, body: 'کیسی ہیں آپ؟');
    expect((await pa.say(chat, requestId: once, body: 'کیسی ہیں آپ؟')).id, said.id, reason: 'sent twice, stored once');
    await until('the private message arrives', () => sanaMail.any((e) => e['type'] == 'chat' && e['userId'] == ali.uid && (e['message'] as Map)['body'] == 'کیسی ہیں آپ؟'));
    expect(await ps.unread(), (private: 1, family: 0));
    await ps.read(back, int.parse(said.id));
    await until('it was read', () => aliMail.any((e) => e['type'] == 'chat_read' && e['upTo'] == int.parse(said.id)));
    final photo = await pa.say(chat, requestId: newUuid(), picture: await ali.box.read(helpApi).upload(pixel));
    expect(await sana.box.read(attachmentProvider(photo.s('pictureId')).future), pixel);
    await pa.unsay(chat, photo.id);
    expect((await ps.open(back)).messages.map((m) => m.id), [said.id]);

    // A family: made, asked, accepted, chatted in, ranked by a real gift, and closed.
    final home = await pa.create({'name': 'Lahore ${ali.uid.substring(0, 6)}', 'tag': 'LHR', 'notice': '', 'joinMode': 'request'});
    expect(await ps.join(home), false);
    expect((await pa.requests(home)).single['kind'], 'request');
    await pa.answer(home, sana.uid, accept: true);
    await until('Sana hears that she is in', () => sanaMail.any((e) => e['type'] == 'family' && e['familyId'] == home));
    expect((await ps.mine()).family?.s('myRole'), 'member');
    final hello = await ps.say(Talk.family(home), requestId: newUuid(), body: 'سب کو سلام');
    await until('the family message arrives', () => aliMail.any((e) => e['type'] == 'chat' && e['familyId'] == home));
    expect((await pa.unread()).family, 1);
    await pa.read(Talk.family(home), int.parse(hello.id));
    expect((await pa.unread()).family, 0);
    expect((await pa.family(home)).data['week'], isNull);
    await money(['coins', sana.uid, '8000000']);
    await give(newRequestId());
    final board = await ps.ranking('week'), mine = board.m('mine');
    expect((mine['familyId'], mine['rank'], mine['coins']), (home, 1, 2 * gift.i('priceCoins')));
    // The same gifts on the general boards, and the daily lucky event.
    final events = sana.box.read(eventsApi), givers = await events.ranking('givers', 'week'), families = await events.ranking('families', 'week');
    expect((givers.mine?.id, givers.mine?.i('place'), givers.items.first.id), (sana.uid, 1, sana.uid));
    expect((families.mine?.id, families.mine?.i('score')), (home, mine['coins']));
    expect((await events.ranking('agencies', 'month')).mine, isNull);
    final past = await events.ranking('givers', 'last_month');
    expect((past.items.length, past.badges.length, past.badgeDays), (0, 3, 30));
    expect([for (final e in (await events.list()).running) e.standing.board], ['lucky']);
    expect((await events.ranking('lucky', 'today')).mine?.i('score'), greaterThan(0));
    await expectLater(events.event(newUuid()), refusal('not-found'));
    // Games: Ali opens a table, invites Sana, and both play Domino to the end over the live connection.
    final ga = ali.box.read(gamesApi), gs = sana.box.read(gamesApi), lobby = await ga.home();
    expect([for (final g in lobby.data['games'] as List) (g as Map)['game']], ['ludo', 'trivia', 'word', 'mini', 'teenpatti']);
    expect(lobby.b('blindBox'), isFalse, reason: 'closed until the owner fills it');
    await expectLater(gs.openBox(), refusal('box_closed'));
    final opened = await ga.open('mini', 'domino', 'en');
    expect([for (final x in await gs.tables(null)) x.id], [opened.id]);
    await ga.invite(opened.id, sana.uid);
    expect((await help.inbox()).items.where((n) => n.s('kind') == 'game_invite').single.m('data')['gameId'], opened.id);
    final tableA = tableProvider(opened.id), tableS = tableProvider(opened.id);
    ali.box.listen(tableA, (_, _) {});
    sana.box.listen(tableS, (_, _) {});
    await until('Sana sees the table', () => sana.box.read(tableS).hasValue);
    await sana.box.read(tableS.notifier).join();
    await until('Ali sees her', () => ali.box.read(tableA).value?.players.length == 2);
    await expectLater(gs.start(opened.id), refusal('not_table_host'));
    await ali.box.read(tableA.notifier).start();
    for (var n = 0; n < 200 && ali.box.read(tableA).value!.status == 'playing'; n++) {
      final who = ali.box.read(tableA).value!.turn == ali.uid ? ali : sana, key = who == ali ? tableA : tableS, version = ali.box.read(tableA).value!.version;
      await until('both phones show the same turn', () => who.box.read(key).value!.version >= version);
      final now = who.box.read(key).value!, line = now.state.l('line'), ends = line.isEmpty ? null : [line.first.split('-').first, line.last.split('-').last];
      final i = ends == null ? 0 : now.hand.indexWhere((x) => x.split('-').any(ends.contains));
      if (n == 0) await expectLater((who == ali ? gs : ga).move(now.id, {'t': 'pass'}), refusal('illegal_move'));
      await who.box.read(key.notifier).move(i < 0 ? {'t': now.state.i('stock') > 0 ? 'draw' : 'pass'} : {'t': 'play', 'i': i, 'end': ends == null || now.hand[i].split('-').contains(ends[0]) ? 'l' : 'r'});
      final after = who.box.read(key).value!.version;
      await until('the other phone hears of it', () => ali.box.read(tableA).value!.version >= after && sana.box.read(tableS).value!.version >= after);
    }
    final end = sana.box.read(tableS).value!;
    expect((end.status, end.players.map((p) => p.place).contains(1)), ('finished', true));

    // Teen Patti and a round of Dice with free play points. The coins in the wallet do not move.
    final playA = ali.box.read(playApi), playS = sana.box.read(playApi);
    Future<List<Object?>> coins() async => [for (final p in [ali, sana]) (await p.box.read(apiProvider).call('GET', '/v1/me/wallet'))];
    final wallets = await coins();
    await expectLater(ga.open('teenpatti', 'simple', 'en'), refusal('few_points'));
    for (final p in [playA, playS]) {
      await p.daily();
      await p.daily();
      expect((await p.home()).i('balance'), 5000, reason: 'once a day');
    }
    await expectLater(ga.open('teenpatti', 'plus', 'en'), refusal('few_points'));
    final patti = await ga.open('teenpatti', 'simple', 'en'), patA = tableProvider(patti.id), patS = tableProvider(patti.id);
    ali.box.listen(patA, (_, _) {});
    sana.box.listen(patS, (_, _) {});
    await until('Sana sees the Teen Patti table', () => sana.box.read(patS).hasValue);
    await sana.box.read(patS.notifier).join();
    await until('Ali sees her there', () => ali.box.read(patA).value?.players.length == 2);
    await ali.box.read(patA.notifier).start();
    expect((await playA.home()).i('balance'), 4000);
    await until('the cards are dealt on both phones', () => sana.box.read(patS).value!.status == 'playing');
    expect((ali.box.read(patA).value!.state.i('pot'), ali.box.read(patA).value!.hand.length), (20, 0));
    // Who begins is drawn by the server.
    final aliFirst = ali.box.read(patA).value!.turn == ali.uid, first = aliFirst ? ali : sana, firstKey = aliFirst ? patA : patS, second = aliFirst ? sana : ali, secondKey = aliFirst ? patS : patA;
    await first.box.read(firstKey.notifier).move({'t': 'see'});
    expect(first.box.read(firstKey).value!.hand.length, 3);
    await until('the other one sees that, but not the cards', () => (second.box.read(secondKey).value!.state.data['seen'] as List).contains(true));
    expect(second.box.read(secondKey).value!.hand, isEmpty);
    for (final what in ['chaal', 'show']) {
      final who = ali.box.read(patA).value!.turn == ali.uid ? ali : sana, key = who == ali ? patA : patS, before = who.box.read(key).value!.version;
      await who.box.read(key.notifier).move(what == 'chaal' ? {'t': 'chaal', 'raise': false} : {'t': 'show'});
      await until('both phones hear of it', () => ali.box.read(patA).value!.version > before && sana.box.read(patS).value!.version > before);
      await until('the same turn on both phones', () => ali.box.read(patA).value!.turn == sana.box.read(patS).value!.turn);
    }
    expect((sana.box.read(patS).value!.state.sub('last').s('why'), sana.box.read(patS).value!.state.i('hand')), ('show', 2));
    await gs.leave(patti.id);
    await until('the table ends', () => ali.box.read(patA).value!.status == 'finished');
    expect((await playA.home()).i('balance') + (await playS.home()).i('balance'), 10000, reason: 'no play point is made or lost');

    var round = await playA.round('dice');
    if (!round.open || round.d.i('remainingMs') < 3000) {
      await Future<void>.delayed(round.ends.difference(DateTime.now()) + const Duration(seconds: 10));
      round = await playA.round('dice');
      if (!round.open) {
        await Future<void>.delayed(round.ends.difference(DateTime.now()) + const Duration(milliseconds: 300));
        round = await playA.round('dice');
      }
    }
    final had = round.balance, stake = newUuid();
    await playA.bet('dice', round.number, 'big', 100, stake);
    round = await playA.bet('dice', round.number, 'big', 100, stake);
    expect((round.balance, round.amounts('mine')['big']), (had - 100, 100), reason: 'the same request counts once');
    await Future<void>.delayed(round.ends.difference(DateTime.now()) + const Duration(milliseconds: 300));
    final thrown = await playA.round('dice');
    expect((thrown.number, thrown.open, thrown.won), (round.number, false, thrown.winners.contains('big') ? 195 : 0));
    expect(thrown.balance, had - 100 + thrown.won);
    expect(await coins(), wallets);

    final best = await events.ranking('players', 'week');
    expect(best.items.first.i('score'), 30);
    expect([for (final x in await gs.history()) x.id], [patti.id, opened.id]);
    await help.report(reportBody(ReportedPlayer(ali.uid, gameId: opened.id), 'cheating', '', []));

    await ali.box.read(helpApi).report(reportBody(ReportedMessage(int.parse(hello.id)), 'spam', '', []));
    await expectLater(ps.close(home), refusal('family_owner_only'));
    await expectLater(pa.leave(home), refusal('owner_must_hand_over'));
    await pa.close(home);
    expect((await ps.mine()).family, isNull);
    await ps.bond(ali.uid, 'block', on: true);
    await expectLater(pa.say(chat, requestId: newUuid(), body: 'hello?'), refusal('contact_refused'));
    await ps.bond(ali.uid, 'block', on: false);

    // Host and agency work. The administrator's approval is written straight into the test database.
    final host = ali.box.read(partnerApi), agency = sana.box.read(partnerApi);
    expect((await host.host('')).data['rules'], hasLength(9));
    await host.applyHost('Ghazal and poetry', '');
    await agency.applyAgency('App Stars', '03001234567');
    expect([(await host.host('')).sub('host').s('status'), (await agency.agency('')).sub('agency').s('status')], ['applied', 'applied']);
    final sql = await Process.run('psql', ['-v', 'ON_ERROR_STOP=1', '-q', Platform.environment['TEST_DATABASE']!, '-c', '''
      UPDATE hosts SET status = 'approved', approved_at = now();
      UPDATE agencies SET status = 'approved', approved_at = now(), code = 'APP1';
      INSERT INTO agency_terms (agency_id, effective_from, commission_bps) SELECT id, '2026-01-01', 1000 FROM agencies;
      INSERT INTO agency_members (user_id, agency_id, role) SELECT owner_id, id, 'owner' FROM agencies''']);
    expect(sql.exitCode, 0, reason: '${sql.stderr}');
    await host.join('APP1');
    final asked = docsOf((await agency.agency('')).data['requests']).single;
    await agency.answerHost(asked.id, accept: true);
    await agency.targets(ali.uid, minutes: 600, earnings: 5000);
    expect(await agency.plan(minutes: 600, earnings: 1000, shareBps: 2000), matches(RegExp(r'^20\d\d-\d\d$')));
    final work = await host.host('');
    expect([work.sub('agency').s('code'), work.sub('plan').i('shareBps'), work.sub('host').i('targetMinutes'), work.sub('report').sub('stats').i('reward')], ['APP1', 2000, 600, 0]);
    final panel = (await agency.agency(lastMonth())).sub('report');
    expect(panel.sub('stats').i('commissionBps'), 1000);
    await agency.remove(ali.uid);
    expect((await host.host('')).sub('agency').data, isEmpty);

    // Joining again, as after a lost connection, needs no password and keeps the place.
    await sana.box.read(roomsApi).join(id, null);
    expect(sv().seatOf(sana.uid), isNotNull);

    await ali.box.read(roomsApi).person(id, sana.uid, 'kick');
    await until('Sana is out', () => sv().left == 'kicked' && !sana.voice.inside && av().room!.online == 1);
    await ali.box.read(roomsApi).close(id);
    await until('the room is closed', () => av().left == 'closed');
    // The logo, checking in, and the family's own room, which any member opens.
    final lights = await pa.create({'name': 'Noor ${ali.uid.substring(0, 6)}', 'tag': 'NUR', 'notice': '', 'joinMode': 'open'});
    expect(await ps.join(lights), true);
    final logo = await ali.box.read(roomsApi).picture(pixel);
    await pa.update(lights, {'logoUrl': logo});
    await ps.checkIn(lights);
    await expectLater(ps.checkIn(lights), refusal('checked_in'));
    final todo = await ps.tasks(lights), signedIn = Map<String, dynamic>.from((todo.data['tasks'] as List).first as Map);
    expect((todo.b('checkedIn'), signedIn['key'], signedIn['done']), (true, 'checkin', 1));
    await expectLater(ps.collect(lights, 'checkin'), refusal('task_open'));
    await expectLater(ps.openFamilyRoom(lights, everybody: false), refusal('family_owner_only'));
    final hall = await pa.openFamilyRoom(lights, everybody: false);
    expect((await sana.box.read(roomsApi).join(hall, null))['status'], 'live');
    final page = await ps.family(lights);
    expect((page.s('logoUrl'), page.i('level'), page.i('nextAt'), page.m('room')['online']), (logo, 1, 100, 1));
    for (final p in [ali, sana]) {
      p.box.dispose();
    }
  }, timeout: const Timeout(Duration(minutes: 2)));
}
