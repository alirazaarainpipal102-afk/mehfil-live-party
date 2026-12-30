import '../../core/models.dart';
import 'people.dart' show meId;
import 'sample.dart';

/// The gift drawer, sending, and what a person has received.
class SampleGifts {
  SampleGifts(this.s) {
    s
      ..on('GET', '/v1/gifts', (_) => {'sendingEnabled': true, 'categories': [for (final (key, name, ur) in _tabs) {'key': key, 'name': name, 'nameUr': ur}], 'gifts': shelf})
      ..on('GET', '/v1/users/:id/showcase', (a) {
        final id = a['id'], person = s.people.person(id), glory = [for (final g in shelf) if (g['goldenGloryPosition'] != null) g], got = _glory.putIfAbsent(id, () => id == 'sana' ? {for (final g in glory.take(6)) g['id'] as String} : {});
        return {
          'goldenGlory': {'collected': got.length, 'completedAt': null, 'gifts': [for (final g in glory) {...g, 'receivedAt': got.contains(g['id']) ? s.now : null}]},
          'goldenGloryTag': got.length == 10, 'vip': person['vip'], 'svip': person['svip'], 'wearing': id == meId ? s.membership.wearing : [
            for (final track in ['vip', 'svip']) if (person[track] as int > 0) {'kind': 'badge', 'id': '$id$track', 'name': '${track.toUpperCase()} ${person[track]}', 'assetUrl': '/v1/artwork/badge_${track}_${person[track]}', 'animated': false},
          ],
        };
      })
      ..on('GET', '/v1/users/:id/gifts', (a) => [
        for (final g in [...shelf]..sort((x, y) => (y['priceCoins'] as int).compareTo(x['priceCoins'] as int))) if ((_got[s.people.person(a['id'])['id']]?[g['id']] ?? 0) > 0) {...g, 'count': _got[a['id']]![g['id']]},
      ])
      ..on('POST', '/v1/gifts/send', (a) {
        final b = a.body, id = '${b['requestId']}';
        return _done[id] ??= () {
          final gift = shelf.firstWhere((g) => g['id'] == b['giftId'], orElse: () => throw missing), total = (gift['priceCoins'] as int) * (b['quantity'] as int);
          s.money.spend(total, 'gift');
          give(meId, '${b['receiverId']}', gift, b['quantity'] as int, b['roomId'] as String?);
          return <String, dynamic>{'id': id, 'totalCoins': total, 'purchasedCoins': s.money.coins, 'goldenGlory': null};
        }();
      });
  }
  final Sample s;
  final _done = <String, Json>{}, _glory = <String, Set<String>>{};
  /// How many of each gift a person has received.
  late final _got = <String, Map<String, int>>{
    for (final (i, id) in s.people.all.keys.indexed) id: {for (final (k, g) in shelf.indexed) if (id == meId ? k < 3 : k < 3 + i % 6) g['id'] as String: (id == meId ? 4 : 60) ~/ (k + 1)},
  };
  static const _tabs = [('normal', 'Normal', 'عام'), ('love', 'Love', 'محبت'), ('flowers', 'Flowers', 'پھول'), ('luxury', 'Luxury', 'پرتعیش'), ('golden_glory', 'Golden Glory', 'گولڈن گلوری')];

  /// The gifts `server/` starts with.
  final shelf = <Json>[
    for (final (code, name, ur, category, price) in const [
      ('chai', 'Chai', 'چائے', 'normal', 10000), ('lantern', 'Lantern', 'فانوس', 'normal', 100000), ('heart', 'Dil', 'دل', 'love', 50000), ('rose', 'Rose', 'گلاب', 'flowers', 2000),
      ('crown', 'Crown', 'تاج', 'luxury', 500000), ('car', 'Royal Car', 'شاہی گاڑی', 'luxury', 1000000), ('lion', 'Lion', 'شیر', 'luxury', 4000000), ('palace', 'Sheesh Mahal', 'شیش محل', 'luxury', 10000000),
    ]) {'id': 'g-$code', 'code': code, 'name': name, 'nameUr': ur, 'category': category, 'priceCoins': price, 'imageUrl': '', 'animationUrl': '', 'animationMs': null, 'goldenGloryPosition': null},
  ];

  Json any() => shelf[s.random.nextInt(5)];

  void give(String from, String to, Json gift, int count, String? room) {
    if (room != null) s.tell({'type': 'gift', 'id': 'gift${s.nextId()}', 'quantity': count, 'gift': gift, 'sender': s.people.person(from), 'receiver': s.people.person(to), 'goldenGloryCompleted': false}, room: room);
    (_got[to] ??= {}).update(gift['id'] as String, (n) => n + count, ifAbsent: () => count);
    if (room != null) s.rooms.received(room, to, (gift['priceCoins'] as int) * count);
    if (gift['goldenGloryPosition'] != null) (_glory[to] ??= {}).add(gift['id'] as String);
    if (to == meId) s.money.earn((gift['priceCoins'] as int) * count ~/ 2, 'gift');
  }
}
