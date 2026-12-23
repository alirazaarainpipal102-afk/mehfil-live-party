import 'dart:async';
import 'dart:io';
import 'dart:math';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:flutter_riverpod/misc.dart' show Override;

import '../core/models.dart';
import '../core/providers.dart';
import '../core/services.dart';
import '../core/voice.dart';
import '../features/home/rankings.dart' show boardPeriods;

/// Local design preview used when the build has no Firebase configuration, and by widget tests.
/// Everything lives in memory: no accounts, no network, no voice, no money. Never compiled into configured builds.
Future<List<Override>> previewOverrides({bool signedIn = false}) async {
  final db = FakeFirebaseFirestore();
  await seedPreview(db);
  return [
    dbProvider.overrideWithValue(db),
    backendProvider.overrideWithValue(PreviewBackend(db)),
    authProvider.overrideWithValue(PreviewAuth(signedIn ? 'me' : null)),
    uploaderProvider.overrideWithValue(PreviewUploader()),
    voiceProvider.overrideWithValue(PreviewVoice()),
  ];
}

class PreviewAuth implements AuthService {
  PreviewAuth(this._uid);
  String? _uid;
  final _c = StreamController<String?>.broadcast();
  void _set(String? v) => _c.add(_uid = v);
  @override
  String? get uid => _uid;
  @override
  Stream<String?> changes() async* {
    yield _uid;
    yield* _c.stream;
  }

  @override
  Future<void> sendCode(String phone, {required onSent, required onError}) async => onSent('preview');
  @override
  Future<void> confirmCode(String verificationId, String code) async => _set('me');
  @override
  Future<void> google() async => _set('me');
  @override
  Future<void> refreshClaims() async {}
  @override
  Future<void> signOut() async => _set(null);
}

class PreviewUploader implements Uploader {
  @override
  Future<String> upload(String folder, File file, String contentType) async => throw const AppError('unavailable', 'Uploads need the live server. This is a preview.');
}

class PreviewVoice extends Voice {
  Timer? _t;
  @override
  Future<bool> askMicrophone() async => true;
  @override
  Future<void> sync({required bool speaker}) async => _t ??= Timer.periodic(const Duration(milliseconds: 1400), (t) => speaking.value = {10000001 + t.tick % 3});
  @override
  Future<void> setMuted(bool muted) async {}
  @override
  Future<void> playTrack(String? url) async {}
  @override
  Future<void> leave() async {
    _t?.cancel();
    _t = null;
    speaking.value = {};
  }
}

class PreviewBackend implements Backend {
  PreviewBackend(this.db);
  final FirebaseFirestore db;
  static final _now = FieldValue.serverTimestamp();

  @override
  Future<Json> call(String name, [Json data = const {}]) async {
    final d = Doc('', data), room = d.s('roomId'), user = User(Doc.of(await db.doc('users/me').get()));
    final brief = {'name': user.name, 'photo': user.photo, 'level': user.level, 'vip': user.vip};
    final seatsRef = db.doc('room_seats/$room');
    Future<Json> seats() async => Doc.of(await seatsRef.get()).m('seats');
    Json seated() => {'uid': 'me', 'name': user.name, 'photo': user.photo, 'publicId': user.publicId, 'muted': false, 'hostMuted': false, 'locked': false};
    Future<void> clear(String uid) async => seatsRef.update({'seats': (await seats()).map((k, v) => MapEntry(k, (v as Map)['uid'] == uid ? {'locked': false} : v))});

    switch (name) {
      case 'bootstrapUser' || 'agoraToken':
        return {};
      case 'joinRoom':
        await db.doc('room_members/$room/members/me').set({'uid': 'me', ...brief, 'lastSeen': _now, 'isHost': false});
        await db.doc('rooms/$room').update({'onlineCount': FieldValue.increment(1)});
        await db.collection('rooms/$room/messages').add({'type': 'join', 'uid': 'me', ...brief, 'createdAt': _now});
      case 'leaveRoom':
        await clear('me');
        await db.doc('rooms/$room').update({'onlineCount': FieldValue.increment(-1)});
        await db.doc('room_members/$room/members/me').delete();
      case 'createRoom':
        const id = 'r10000000';
        await db.doc('rooms/$id').set({'title': d.s('title'), 'titleLower': d.s('title').toLowerCase(), 'category': d.s('category'), 'type': d.s('type'), 'coverUrl': '', 'seatCount': d.i('seatCount'), 'hostId': 'me', 'hostName': user.name, 'hostPhoto': '', 'country': 'PK', 'coHosts': <String>[], 'level': 1, 'exp': 0, 'frame': 'classic', 'announcement': '', 'onlineCount': 0, 'heat': 0, 'status': 'live', 'createdAt': _now});
        await db.doc('room_seats/$id').set({'seats': {for (var i = 0; i < d.i('seatCount'); i++) '$i': i == 0 ? seated() : <String, Object>{}}});
        return {'roomId': id};
      case 'updateRoom':
        await db.doc('rooms/$room').update({for (final k in const ['title', 'type', 'announcement']) if (data[k] != null) k: data[k], if (data['close'] == true) 'status': 'closed'});
      case 'seatAction':
        final s = await seats(), i = '${d.i('index')}', mine = s.entries.where((e) => (e.value as Map)['uid'] == 'me').firstOrNull?.key;
        switch (d.s('op')) {
          case 'take':
            await clear('me');
            await seatsRef.update({'seats': {...await seats(), i: seated()}});
          case 'leave':
            await clear('me');
          case 'mute' when mine != null:
            await seatsRef.update({'seats': {...s, mine: {...s[mine] as Map, 'muted': d.b('muted')}}});
          case 'lock':
            await seatsRef.update({'seats': {...s, i: {'locked': d.b('locked')}}});
          default:
            _no();
        }
      case 'sendGift':
        final g = Doc.of(await db.doc('gifts/${d.s('giftId')}').get()), to = d.l('receivers'), total = g.i('price') * d.i('count') * to.length;
        final w = Doc.of(await db.doc('wallets/me').get());
        if (w.i('coins') < total) throw const AppError('failed-precondition', 'Not enough coins.');
        await db.doc('wallets/me').update({'coins': w.i('coins') - total});
        await db.collection('transactions').add({'uid': 'me', 'currency': 'coins', 'amount': -total, 'type': 'gift_sent', 'createdAt': _now});
        final names = [for (final u in to) Doc.of(await db.doc('users/$u').get()).s('displayName')];
        await db.collection('rooms/$room/messages').add({'type': 'gift', 'uid': 'me', ...brief, 'giftId': g.id, 'giftName': g.s('name'), 'giftNameUr': g.s('nameUr'), 'effect': g.s('effect'), 'count': d.i('count'), 'toNames': names, 'createdAt': _now});
      case 'toggleLike':
        final l = db.doc('moments/${d.s('momentId')}/likes/me'), on = (await l.get()).exists;
        on ? await l.delete() : await l.set({'uid': 'me'});
        await db.doc('moments/${d.s('momentId')}').update({'likes': FieldValue.increment(on ? -1 : 1)});
      case 'toggleFollow':
        final f = db.doc('follows/me_${d.s('targetUid')}'), on = (await f.get()).exists;
        on ? await f.delete() : await f.set({'follower': 'me', 'target': d.s('targetUid')});
        await db.doc('users/${d.s('targetUid')}').update({'followers': FieldValue.increment(on ? -1 : 1)});
      case 'updateProfile':
        await db.doc('users/me').update(data);
      case 'dailyTask' || 'spinWheel':
        final progress = db.doc('daily_progress/me_${boardPeriods(DateTime.now()).day}');
        final index = Random().nextInt(8), points = name == 'dailyTask' ? 50 : _wheel[index];
        await progress.set(name == 'dailyTask' ? {'claimed': {d.s('taskId'): true}} : {'spun': true}, SetOptions(merge: true));
        await db.doc('wallets/me').update({'points': FieldValue.increment(points)});
        return {'index': index, 'points': points};
      default:
        _no();
    }
    return {};
  }

  Never _no() => throw const AppError('unavailable', 'This needs the live server. You are viewing a preview.');
}

const _wheel = [10, 20, 30, 50, 100, 200, 500, 0];

Future<void> seedPreview(FirebaseFirestore db) async {
  final now = DateTime.now();
  Timestamp ago(int min) => Timestamp.fromDate(now.subtract(Duration(minutes: min)));
  const people = {
    'me': ('Mehfil Guest', 4), 'ayesha': ('Ayesha Noor', 12), 'bilal': ('Bilal Khan', 9), 'sana': ('Sana Malik', 21), 'hamza': ('Hamza Ali', 6), 'zoya': ('Zoya Shah', 15), 'usman': ('Usman Raza', 3),
  };
  for (final (i, e) in people.entries.indexed) {
    await db.doc('users/${e.key}').set({
      'uid': e.key, 'publicId': 10000000 + i, 'username': e.key == 'me' ? 'guest' : e.key, 'displayName': e.value.$1, 'photoUrl': '', 'bio': e.key == 'me' ? '' : 'محفل میں خوش آمدید', 'country': 'PK', 'gender': 'unspecified', 'level': e.value.$2, 'exp': 100 * (e.value.$2 - 1) * (e.value.$2 - 1) + 40,
      'vipLevel': i % 4, 'followers': 120 * i, 'following': 30 + i, 'isHost': i.isOdd, 'isSeller': e.key == 'usman', 'familyId': i < 4 ? 'f1' : null, 'familyTag': i < 4 ? 'LHR' : null, 'role': 'user', 'status': 'active', 'createdAt': ago(i * 99),
    });
  }
  await db.doc('wallets/me').set({'coins': 48500000, 'diamonds': 3200000, 'points': 640});
  await db.doc('app_settings/public').set({
    'coinsPerUsd': 2000000, 'diamondsPerUsd': 2000000, 'pkrPerUsd': 280, 'pointsToCoins': 10, 'diamondsToCoinsBps': 10000, 'familyCreateCost': 500000, 'familyWeeklyGoal': 5000, 'coinTradingEnabled': false,
    'payments': {'mode': 'disabled'}, 'withdrawals': {'enabled': false, 'minDiamonds': 10000000}, 'wheel': [for (final p in _wheel) {'points': p}],
    'tasks': [{'id': 'checkin', 'metric': 'checkin', 'target': 1, 'points': 50}, {'id': 'join3', 'metric': 'join_room', 'target': 3, 'points': 50}, {'id': 'seat30', 'metric': 'seat_minutes', 'target': 30, 'points': 100}],
    'salaryTiers': [{'minMinutes': 1200, 'minDiamonds': 20000000, 'salary': 4000000}],
  });
  const gifts = [('rose', 'Rose', 'گلاب', 2000, 'float'), ('chai', 'Chai', 'چائے', 10000, 'float'), ('heart', 'Dil', 'دل', 50000, 'burst'), ('lantern', 'Lantern', 'فانوس', 100000, 'burst'), ('crown', 'Crown', 'تاج', 500000, 'fullscreen'), ('car', 'Royal Car', 'شاہی گاڑی', 1000000, 'drive'), ('lion', 'Lion', 'شیر', 5000000, 'fullscreen'), ('palace', 'Sheesh Mahal', 'شیش محل', 10000000, 'fullscreen')];
  for (final g in gifts) {
    await db.doc('gifts/${g.$1}').set({'name': g.$2, 'nameUr': g.$3, 'price': g.$4, 'effect': g.$5, 'imageUrl': '', 'enabled': true});
  }
  const rooms = [('Shaam-e-Ghazal', 'music', 'ayesha', 128, 10, 'royal'), ('Lahore Late Night', 'friendship', 'bilal', 86, 5, 'gold'), ('شعر و سخن', 'poetry', 'sana', 64, 3, 'silver'), ('Ludo Champions', 'game', 'hamza', 41, 2, 'classic'), ('Hansi Ka Adda', 'funny', 'zoya', 37, 1, 'classic'), ('Ghar Jaisi Mehfil', 'family', 'usman', 22, 1, 'classic')];
  for (final (i, r) in rooms.indexed) {
    final host = people[r.$3]!, id = 'r1000000${i + 1}', others = people.entries.where((p) => p.key != r.$3 && p.key != 'me').take(3).toList();
    await db.doc('rooms/$id').set({
      'title': r.$1, 'titleLower': r.$1.toLowerCase(), 'category': r.$2, 'type': i == 4 ? 'password' : 'public', 'coverUrl': '', 'hostPhoto': '', 'hostId': r.$3, 'hostName': host.$1, 'country': 'PK', 'coHosts': <String>[], 'seatCount': 12, 'level': r.$5, 'exp': 100 * r.$5 * r.$5 - 30,
      'frame': r.$6, 'announcement': 'Welcome! Respect everyone and enjoy the mehfil.', 'onlineCount': r.$4, 'heat': r.$4 * 10, 'status': 'live', 'createdAt': ago(i * 20),
    });
    Json seat(String uid, String name) => {'uid': uid, 'name': name, 'photo': '', 'publicId': 10000000 + people.keys.toList().indexOf(uid), 'muted': uid == 'hamza', 'hostMuted': false};
    await db.doc('room_seats/$id').set({'seats': {for (var s = 0; s < 12; s++) '$s': s == 0 ? seat(r.$3, host.$1) : s <= 3 ? seat(others[s - 1].key, others[s - 1].value.$1) : {'locked': s == 11}}});
    for (final p in [MapEntry(r.$3, host), ...others]) {
      await db.doc('room_members/$id/members/${p.key}').set({'uid': p.key, 'name': p.value.$1, 'photo': '', 'level': p.value.$2, 'vip': 1, 'isHost': p.key == r.$3, 'lastSeen': ago(0)});
    }
    for (final (n, m) in [('sana', 'السلام علیکم سب کو'), ('bilal', 'Wah wah! Ek aur ho jaye'), ('zoya', 'Next song please')].indexed) {
      await db.collection('rooms/$id/messages').add({'type': 'text', 'uid': m.$1, 'name': people[m.$1]!.$1, 'photo': '', 'level': people[m.$1]!.$2, 'vip': n, 'text': m.$2, 'createdAt': ago(9 - n)});
    }
  }
  for (final (i, m) in [('sana', 'محبت کرنے والے کم نہ ہوں گے، محفل یوں ہی سجتی رہے۔', 214), ('hamza', 'Three wins in a row tonight. Who is next?', 58), ('zoya', 'Chai, rain and good company.', 131)].indexed) {
    await db.doc('moments/m$i').set({'uid': m.$1, 'name': people[m.$1]!.$1, 'photo': '', 'text': m.$2, 'imageUrl': '', 'likes': m.$3, 'comments': 0, 'hidden': false, 'createdAt': ago(30 + i * 70)});
  }
  for (final (i, m) in [('ayesha', 'Aaj raat mehfil mein aa rahe ho?', 2), ('bilal', 'Shukriya dost!', 0)].indexed) {
    final cid = m.$1.compareTo('me') < 0 ? '${m.$1}_me' : 'me_${m.$1}';
    await db.doc('messages/$cid').set({'users': cid.split('_'), 'last': m.$2, 'lastType': 'text', 'updatedAt': ago(5 + i * 60), 'unread': {'me': m.$3}, 'info': {m.$1: {'name': people[m.$1]!.$1, 'photo': ''}}});
    await db.collection('messages/$cid/items').add({'uid': m.$1, 'type': 'text', 'text': m.$2, 'createdAt': ago(5 + i * 60)});
  }
  await db.doc('families/f1').set({'name': 'Lahori Lions', 'tag': 'LHR', 'motto': 'Dil bara, mehfil bari', 'ownerId': 'ayesha', 'memberCount': 4, 'exp': 84200, 'weekly': {boardPeriods(now).week: 3400}});
  for (final (i, k) in people.keys.take(4).indexed) {
    await db.doc('families/f1/members/$k').set({'uid': k, 'name': people[k]!.$1, 'photo': '', 'role': k == 'ayesha' ? 'owner' : 'member', 'contribution': 9000 - i * 1200});
  }
  await db.doc('coin_sellers/usman').set({'uid': 'usman', 'name': 'Usman Raza', 'photo': '', 'city': 'Karachi', 'whatsapp': '', 'online': true, 'status': 'approved'});
  final p = boardPeriods(now);
  for (final kind in const ['gifters', 'hosts']) {
    for (final span in ['daily_${p.day}', 'weekly_${p.week}']) {
      for (final (i, k) in people.keys.skip(1).indexed) {
        await db.doc('leaderboards/${kind}_$span/entries/$k').set({'name': people[k]!.$1, 'photo': '', 'score': (70 - i * i * 2) * 1000000 ~/ (span.startsWith('d') ? 5 : 1)});
      }
    }
  }
}
