import 'dart:math';

import '../../core/models.dart';
import 'people.dart' show meId;
import 'sample.dart';

/// The gift drawer, sending, and what a person has received.
class SampleGifts {
  SampleGifts(this.s) {
    s
      ..on('GET', '/v1/gifts', (_) => {'sendingEnabled': true, 'categories': <Json>[], 'gifts': shelf, 'hot': [for (final g in ([...shelf]..sort((a, b) => (a['priceCoins'] as int).compareTo(b['priceCoins'] as int))).take(12)) g['id']]})
      ..on('GET', '/v1/lucky', (_) => {
        'open': true, 'points': _points, 'total': 10000, 'odds': _odds, 'winners': [{'person': s.people.person('zoya'), 'points': 10000, 'best': 500, 'gift': 'Lucky Box', 'giftUr': 'لکی ڈبہ'}], 'milestones': [for (final m in _stones) {...m, 'reached': _points >= (m['points']! as int)}],
      })
      ..on('GET', '/v1/rooms/:id/gifts', (a) {
        final room = a['id'], today = _today[room] ?? const {}, sent = _sent[room] ?? const {}, sum = sent.values.fold(0, (n, x) => n + x);
        List<Json> top(Map<String, int> m) => [for (final e in (m.entries.toList()..sort((a, b) => b.value.compareTo(a.value))).take(10)) {'person': s.people.person(e.key), 'coins': e.value}];
        return {'total': worth(room), 'today': sum, 'senders': top(sent), 'receivers': top(today)};
      })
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
          final (:combo, :drawn) = give(meId, '${b['receiverId']}', gift, b['quantity'] as int, b['roomId'] as String?);
          final prime = gift['category'] == 'prime' && s.membership.gift('prime', 'Prime', '/v1/artwork/badge_prime', 30);
          return <String, dynamic>{'id': id, 'totalCoins': total, 'purchasedCoins': s.money.coins, 'goldenGlory': null, 'lucky': drawn, 'combo': combo, 'primeBadgeNew': prime};
        }();
      });
  }
  final Sample s;
  final _done = <String, Json>{}, _glory = <String, Set<String>>{};
  /// How many of each gift a person has received.
  late final _got = <String, Map<String, int>>{
    for (final (i, id) in s.people.all.keys.indexed) id: {for (final (k, g) in shelf.indexed) if (id == meId ? k < 3 : k < 3 + i % 6) g['id'] as String: (id == meId ? 4 : 60) ~/ (k + 1)},
  };
  /// Coins of the gifts of each room: before today, and today by receiver and by sender.
  final _today = <String, Map<String, int>>{}, _sent = <String, Map<String, int>>{}, _combos = <String, (DateTime, int)>{};
  int _points = 320;
  int worth(String room) => (room.hashCode % 90 + 10) * 100000 + (_today[room]?.values.fold<int>(0, (n, x) => n + x) ?? 0);
  int received(String room, String id) => _today[room]?[id] ?? 0;

  static const _odds = [{'multiplier': 1, 'weight': 7000}, {'multiplier': 2, 'weight': 2000}, {'multiplier': 5, 'weight': 700}, {'multiplier': 10, 'weight': 250}, {'multiplier': 50, 'weight': 45}, {'multiplier': 500, 'weight': 5}];
  static const _stones = <Map<String, Object>>[
    {'points': 500, 'kind': 'badges', 'name': 'Lucky Star', 'assetUrl': '/v1/artwork/badge_lucky_star', 'animated': false}, {'points': 5000, 'kind': 'frames', 'name': 'Lucky Clover Frame', 'assetUrl': '/v1/artwork/frame_lucky_clover', 'animated': false},
    {'points': 50000, 'kind': 'badges', 'name': 'Lucky Legend', 'assetUrl': '/v1/artwork/badge_lucky_legend', 'animated': false}, {'points': 250000, 'kind': 'frames', 'name': 'Lucky Legend Frame', 'assetUrl': '/v1/artwork/frame_lucky_legend', 'animated': false},
  ];

  /// The gifts of `server/`, with their real names and prices.
  final shelf = <Json>[
    for (final (code, name, ur, category, price) in const [
      ('lucky_clover', 'Lucky Clover', 'لکی پتا', 'lucky', 1000), ('lucky_coin', 'Lucky Coin', 'لکی سکہ', 'lucky', 5000), ('lucky_box', 'Lucky Box', 'لکی ڈبہ', 'lucky', 20000), ('lucky_wheel', 'Lucky Wheel', 'لکی پہیہ', 'lucky', 50000),
      ('lucky_lamp', 'Lucky Lamp', 'لکی چراغ', 'lucky', 100000), ('lucky_diamond', 'Lucky Diamond', 'لکی ہیرا', 'lucky', 500000), ('chocolate', 'Chocolate', 'چاکلیٹ', 'normal', 3000), ('samosa', 'Samosa', 'سموسہ', 'normal', 5000),
      ('chai', 'Chai', 'چائے', 'normal', 10000), ('mango', 'Mango', 'آم', 'normal', 20000), ('biryani', 'Biryani', 'بریانی', 'normal', 30000), ('love_letter', 'Love Letter', 'محبت کا خط', 'love', 15000),
      ('heart', 'Dil', 'دل', 'love', 50000), ('ring', 'Diamond Ring', 'ہیرے کی انگوٹھی', 'love', 300000), ('swans', 'Swan Pair', 'ہنسوں کا جوڑا', 'love', 2000000), ('rose', 'Rose', 'گلاب', 'flowers', 2000),
      ('jasmine', 'Jasmine', 'چنبیلی', 'flowers', 5000), ('tulip', 'Tulip', 'ٹیولپ', 'flowers', 8000), ('sunflower', 'Sunflower', 'سورج مکھی', 'flowers', 15000), ('bouquet', 'Bouquet', 'گلدستہ', 'flowers', 80000),
      ('lollipop', 'Lollipop', 'لالی پاپ', 'cute', 4000), ('teddy', 'Teddy Bear', 'ٹیڈی بیئر', 'cute', 25000), ('kitten', 'Kitten', 'بلی کا بچہ', 'cute', 60000), ('panda', 'Panda', 'پانڈا', 'cute', 150000),
      ('perfume', 'Perfume', 'عطر', 'luxury', 200000), ('watch', 'Gold Watch', 'سونے کی گھڑی', 'luxury', 800000), ('yacht', 'Yacht', 'یاٹ', 'luxury', 6000000), ('palace', 'Sheesh Mahal', 'شیش محل', 'luxury', 10000000),
      ('crown', 'Crown', 'تاج', 'royal', 500000), ('sceptre', 'Royal Sceptre', 'شاہی عصا', 'royal', 700000), ('throne', 'Throne', 'تخت', 'royal', 3000000), ('carriage', 'Royal Carriage', 'شاہی بگھی', 'royal', 5000000),
      ('rickshaw', 'Rickshaw', 'رکشہ', 'cars', 40000), ('heavy_bike', 'Heavy Bike', 'ہیوی بائیک', 'cars', 600000), ('car', 'Royal Car', 'شاہی گاڑی', 'cars', 1000000), ('sports_car', 'Sports Car', 'اسپورٹس کار', 'cars', 2500000),
      ('private_jet', 'Private Jet', 'نجی جہاز', 'cars', 8000000), ('butterfly', 'Butterfly', 'تتلی', 'animals', 10000), ('parrot', 'Parrot', 'طوطا', 'animals', 70000), ('peacock', 'Peacock', 'مور', 'animals', 900000),
      ('horse', 'White Horse', 'سفید گھوڑا', 'animals', 1500000), ('falcon', 'Falcon', 'شاہین', 'animals', 3500000), ('lion', 'Lion', 'شیر', 'animals', 4000000), ('balloons', 'Balloons', 'غبارے', 'celebration', 6000),
      ('cake', 'Cake', 'کیک', 'celebration', 50000), ('lantern', 'Lantern', 'فانوس', 'celebration', 100000), ('dhol', 'Dhol', 'ڈھول', 'celebration', 120000), ('fireworks', 'Fireworks', 'آتش بازی', 'celebration', 1200000),
      ('moon', 'Moon and Star', 'چاند ستارہ', 'special', 250000), ('rocket', 'Rocket', 'راکٹ', 'special', 4500000), ('prime_ring', 'Prime Ring', 'پرائم انگوٹھی', 'prime', 300000), ('prime_swans', 'Prime Swans', 'پرائم ہنس', 'prime', 500000),
      ('prime_butterfly', 'Prime Butterfly', 'پرائم تتلی', 'prime', 800000), ('prime_horse', 'Prime Horse', 'پرائم گھوڑا', 'prime', 1000000), ('prime_car', 'Prime Sports Car', 'پرائم اسپورٹس کار', 'prime', 1500000), ('prime_yacht', 'Prime Yacht', 'پرائم یاٹ', 'prime', 2000000),
      ('prime_jet', 'Prime Jet', 'پرائم جہاز', 'prime', 3000000), ('prime_phoenix', 'Prime Phoenix', 'پرائم ققنس', 'prime', 4000000),
    ]) _gift(code, name, ur, category, price),
    for (final (i, (name, ur)) in const [('Golden Rose', 'سنہرا گلاب'), ('Golden Lantern', 'سنہری فانوس'), ('Golden Falcon', 'سنہرا شاہین'), ('Golden Crown', 'سنہرا تاج'), ('Golden Peacock', 'سنہرا مور'), ('Golden Chariot', 'سنہرا رتھ'), ('Golden Lion', 'سنہرا شیر'), ('Golden Ship', 'سنہرا جہاز'), ('Golden Palace', 'سنہرا محل'), ('Golden Throne', 'سنہرا تخت')].indexed) _gift('golden_glory_${i + 1}', name, ur, 'golden_glory', (i + 1) * 5000000, glory: i + 1),
  ];
  static Json _gift(String code, String name, String ur, String category, int price, {int? glory}) => {
    'id': 'g-$code', 'code': code, 'name': name, 'nameUr': ur, 'category': category, 'tab': const ['lucky', 'prime', 'golden_glory'].contains(category) ? category : price >= 200000 ? 'premium' : 'standard',
    'priceCoins': price, 'imageUrl': '', 'animationUrl': '', 'animationMs': glory != null ? 9000 : category == 'prime' ? 6000 : null, 'goldenGloryPosition': glory,
  };

  /// What the others send: mostly small gifts, now and then a great one.
  Json any() {
    final great = s.random.nextInt(6) == 0, some = [for (final g in shelf) if (great ? g['tab'] == 'premium' || g['tab'] == 'prime' : (g['priceCoins'] as int) <= 50000) g];
    return some[s.random.nextInt(some.length)];
  }

  Json? _draw(Json gift, int count, bool mine) {
    if (gift['category'] != 'lucky') return null;
    final hits = <int, int>{};
    for (var i = 0; i < count; i++) {
      var n = s.random.nextInt(10000);
      final hit = _odds.firstWhere((o) => (n -= o['weight']!) < 0)['multiplier']!;
      hits[hit] = (hits[hit] ?? 0) + 1;
    }
    final points = max(1, (gift['priceCoins'] as int) ~/ 1000) * hits.entries.fold<int>(0, (n, e) => n + e.key * e.value), before = _points;
    if (mine) _points += points;
    final unlocked = [if (mine) for (final m in _stones) if (before < (m['points']! as int) && _points >= (m['points']! as int)) m];
    for (final m in unlocked) {
      s.membership.gift('lucky${m['points']}', '${m['name']}', '${m['assetUrl']}', null, kind: '${m['kind']}');
    }
    return {'points': points, 'best': hits.keys.reduce(max), 'hits': [for (final e in hits.entries) {'multiplier': e.key, 'count': e.value}], 'total': _points, 'unlocked': unlocked};
  }

  ({int combo, Json? drawn}) give(String from, String to, Json gift, int count, String? room) {
    final key = '$from $to ${gift['id']} $count $room', last = _combos[key], now = DateTime.now(), total = (gift['priceCoins'] as int) * count;
    final combo = last != null && now.difference(last.$1) < const Duration(seconds: 10) ? last.$2 + 1 : 1, drawn = _draw(gift, count, from == meId);
    _combos[key] = (now, combo);
    (_got[to] ??= {}).update(gift['id'] as String, (n) => n + count, ifAbsent: () => count);
    if (room != null) {
      for (final (book, id) in [(_today, to), (_sent, from)]) {
        final of = book.putIfAbsent(room, () => {});
        of[id] = (of[id] ?? 0) + total;
      }
      s.tell({
        'type': 'gift', 'id': 'gift${s.nextId()}', 'quantity': count, 'combo': combo, 'gift': gift, 'sender': s.people.person(from), 'receiver': s.people.person(to), 'goldenGloryCompleted': false,
        'roomCoins': worth(room), 'receiverCoins': received(room, to), if (drawn != null) 'lucky': {'points': drawn['points'], 'best': drawn['best']},
      }, room: room);
      if (total >= 5000000 || (drawn != null && (drawn['best'] as int) >= 500)) announce(room, from, to, gift, count: count, drawn: drawn);
    }
    if (gift['goldenGloryPosition'] != null) (_glory[to] ??= {}).add(gift['id'] as String);
    if (to == meId) s.money.earn((gift['priceCoins'] as int) * count ~/ 2, 'gift');
    return (combo: combo, drawn: drawn);
  }

  /// A great gift in [room], told to the room I am in.
  void announce(String room, String from, String to, Json gift, {int count = 1, Json? drawn}) => s.tellRooms({
    'type': 'gift_banner', 'id': 'gift${s.nextId()}', 'quantity': count, 'gift': gift, 'sender': s.people.person(from), 'receiver': s.people.person(to), 'room': s.rooms.place(room), if (drawn != null) 'lucky': {'points': drawn['points'], 'best': drawn['best']},
  });
  Json golden() => shelf[shelf.length - 1 - s.random.nextInt(10)];
}
