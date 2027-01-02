import '../../core/models.dart';
import 'sample.dart';

/// VIP, SVIP, the store and the bag, with the artwork of `server/artwork`.
class SampleMembership {
  SampleMembership(this.s) {
    s
      ..on('GET', '/v1/memberships', (_) => {'coinsSpent': s.money.spent, 'hiddenEntry': _hidden, for (final track in ['vip', 'svip']) track: {'mine': _mine(track), 'levels': _levels(track), 'emblems': <String>[]}})
      ..on('POST', '/v1/memberships/:track/:level/buy', (a) => _once(a, () {
        final track = a['track'], level = _levels(track)[int.parse(a['level']) - 1];
        switch (level['state']) {
          case 'lower': throw const Refuse(409, 'lower_level', 'You already have a higher level.');
          case 'owned': throw const Refuse(409, 'not_renewable', 'This level can be bought again after it ends.');
          case 'locked': throw const Refuse(403, 'not_eligible', 'You do not meet the conditions of this level yet.');
        }
        s.money.spend(level['priceCoins'] as int, 'membership');
        s.people.me[track] = level['level'];
        s.people.me['goldName'] = true;
        for (final (key, kind) in [('frame', 'frames'), ('badge', 'badges'), ('entrance', 'entrances'), ('bubble', 'bubbles')]) {
          if (level[key] case final Json item) _own(kind, item, track, 30);
        }
      }))
      ..on('PUT', '/v1/memberships/hidden-entry', (a) {
        if ((s.people.me['svip'] as int) < 3) throw const Refuse(403, 'not_eligible', 'This needs an SVIP level with invisible entry.');
        _hidden = a.body['on'] == true;
        return null;
      })
      ..on('GET', '/v1/store/:kind', (a) => _shop[a['kind']] ?? (throw missing))
      ..on('POST', '/v1/store/:kind/:id/buy', (a) => _once(a, () {
        final item = _shop[a['kind']]!.firstWhere((x) => x['id'] == a['id'], orElse: () => throw missing);
        if (item['eligible'] != true) throw const Refuse(403, 'not_eligible', 'This item needs a VIP, SVIP or Golden Glory status you do not have.');
        final offer = (item['offers'] as List<Json>).firstWhere((o) => o['days'] == a.body['days'], orElse: () => throw const Refuse(409, 'offer_gone', 'This item is no longer sold for this time. Please check it again.'));
        s.money.spend(offer['priceCoins'] as int, 'item_purchase');
        _own(a['kind'], item, 'purchase', offer['days'] as int?);
      }))
      ..on('GET', '/v1/me/bag', (_) => _bag.reversed.toList())
      ..on('POST', '/v1/me/bag/:id', (a) {
        final item = _bag.firstWhere((i) => i['id'] == a['id'], orElse: () => throw missing);
        _wear(item, a.body['equipped'] == true);
        return null;
      });
  }
  final Sample s;
  final _bag = <Json>[], _done = <String>{};
  bool _hidden = false;
  bool get hidden => _hidden;
  static const _prices = {
    'vip': [500000, 1000000, 2000000, 3500000, 5000000, 8000000, 12000000, 18000000, 25000000, 35000000],
    'svip': [50000000, 65000000, 85000000, 110000000, 140000000, 180000000, 230000000, 300000000, 400000000, 500000000],
  };
  static const _names = {
    'vip': ['Bronze Laurel', 'Steel Knight', 'Ocean Pearl', 'Emerald Garden', 'Midnight Moon', 'Ruby Rose', 'Butterfly', 'Peacock', 'Ice Crystal', 'Golden Sun'],
    'svip': ['Royal Lotus', 'Grand Palace', 'Emerald Cobra', 'Crossed Swords', 'Winged Heart', 'Galaxy', 'Phoenix', 'Dragon', 'Diamond Angel', 'Emperor'],
  };

  Object? _once(Ask a, void Function() f) {
    final id = '${a.body['requestId']}';
    if (!_done.contains(id)) {
      f();
      _done.add(id);
    }
    return <String, dynamic>{};
  }

  static Json _item(String kind, String track, int n) => {
    'id': '${kind}_${track}_$n', 'name': kind == 'badge' ? '${track.toUpperCase()} $n Badge' : '${_names[track]![n - 1]} ${kind == 'frame' ? 'Frame' : kind == 'bubble' ? 'Bubble' : 'Entrance'}',
    'assetUrl': '/v1/artwork/${kind == 'badge' ? '' : 'own_'}${kind}_${track}_$n', 'animated': kind != 'badge', if (kind == 'entrance') 'animationMs': _entranceMs(track),
  };
  static int _entranceMs(String track) => track == 'svip' ? 3744 : 2496;
  static Json _privileges(String track, int n) => {
    'goldName': true, 'listFirst': track == 'svip' || n >= 3, 'enterFullRooms': track == 'svip' || n >= 5, 'extraModerators': track == 'svip' ? n + 5 : n > 5 ? n - 5 : 0,
    'invisibleEntry': track == 'svip' && n >= 3, 'kickProtection': track == 'svip' && n >= 5, 'globalEntryBanner': track == 'svip' && n >= 8,
  };
  Json? _mine(String track) => s.people.me[track] == 0 ? null : {'level': s.people.me[track], 'name': '${track.toUpperCase()} ${s.people.me[track]}', 'endsAt': s.ahead(const Duration(days: 30)), 'privileges': _privileges(track, s.people.me[track] as int)};

  List<Json> _levels(String track) {
    final held = s.people.me[track] as int;
    return [
      for (var n = 1; n <= 10; n++) () {
        final price = _prices[track]![n - 1];
        return <String, dynamic>{
          'level': n, 'name': '${track.toUpperCase()} $n', 'state': n < held ? 'lower' : n == held ? 'renew' : 'open', 'priceCoins': n == held ? price * 8 ~/ 10 : price, 'regularPriceCoins': price, 'durationDays': 30, 'endsAt': null,
          'privileges': _privileges(track, n),
          'frame': _item('frame', track, n), 'badge': _item('badge', track, n), 'entrance': _item('entrance', track, n), 'bubble': _item('bubble', track, n), 'requirements': <String, dynamic>{}, 'missing': <Json>[],
        };
      }(),
    ];
  }

  /// The same designs, names and prices as the first items of the server (server/src/common/artwork.ts).
  static const _designs = <String, (String, double)>{
    'blossom': ('Cherry Blossom', 1), 'lantern': ('Moon and Lanterns', 1.5), 'truck': ('Truck Art', 2), 'cricket': ('Cricket Star', 1), 'music': ('Melody', 1.5),
    'cat': ('Lucky Cat', 1), 'honey': ('Honey Bee', 1.5), 'candy': ('Candy', 1), 'neon': ('Neon Night', 2.5), 'koi': ('Golden Koi', 2),
  };
  static const _waves = <String, (String, double)>{
    'ripple': ('Golden Ripple', 1), 'equalizer': ('Sound Bars', 1), 'fire': ('Ring of Fire', 2), 'lightning': ('Lightning', 2.5), 'petals': ('Falling Petals', 1.5),
    'stars': ('Star Circle', 1.5), 'hearts': ('Beating Hearts', 1), 'hexagons': ('Neon Hexagon', 1.5), 'comets': ('Comets', 2), 'spiral': ('Colour Spiral', 2),
  };
  static const _skies = <String, (String, double)>{
    'palace': ('Palace Night', 2.5), 'ocean': ('Ocean Voyage', 1.5), 'icevalley': ('Ice Valley', 1.5), 'rosegarden': ('Rose Garden', 1), 'galaxy': ('Galaxy', 2),
    'throne': ('Throne Hall', 3), 'moonlight': ('Moonlit Lanterns', 1), 'neoncity': ('Neon City', 2), 'sakura': ('Sakura Hills', 1.5), 'lotuslake': ('Lotus Lake', 1.5),
  };
  static List<Json> _sale(String art, String title, int week, Map<String, (String, double)> designs) => [
    for (final MapEntry(:key, value: (name, cost)) in designs.entries)
      () {
        final price = (week * cost).round();
        return <String, dynamic>{
          'id': '${art}_$key', 'name': '$name$title', 'assetUrl': '/v1/artwork/${art}_$key', 'animated': art != 'background', if (art == 'entrance') 'animationMs': _entranceMs('vip'),
          'priceCoins': price, 'durationDays': 7, 'eligibility': 'all', 'minLevel': 0, 'eligible': true,
          'offers': <Json>[{'days': 7, 'priceCoins': price}, {'days': 30, 'priceCoins': price * 3}, {'days': null, 'priceCoins': price * 12}],
        };
      }(),
  ]..sort((a, b) => (a['priceCoins'] as int).compareTo(b['priceCoins'] as int));
  static final _shop = <String, List<Json>>{
    'frames': _sale('frame', ' Frame', 200000, _designs), 'entrances': _sale('entrance', ' Entrance', 300000, _designs), 'bubbles': _sale('bubble', ' Bubble', 60000, _designs),
    'banners': _sale('banner', ' Banner', 100000, _designs), 'name_tags': _sale('name_tag', ' Name Tag', 50000, _designs), 'mic_waves': _sale('mic_wave', '', 80000, _waves),
    'backgrounds': _sale('background', '', 150000, _skies), 'badges': [],
  };

  void _own(String kind, Json item, String source, int? days) {
    final old = _bag.where((b) => b['itemId'] == item['id']).firstOrNull;
    if (old != null && old['expiresAt'] == null) throw const Refuse(409, 'already_owned', 'You already own this item.');
    if (old != null) {
      old['expiresAt'] = DateTime.parse(old['expiresAt'] as String).add(Duration(days: days ?? 0)).toIso8601String();
      return;
    }
    _bag.add({
      'id': 'b${s.nextId()}', 'kind': kind, 'itemId': item['id'], 'name': item['name'], 'assetUrl': item['assetUrl'], 'animated': item['animated'], 'animationMs': item['animationMs'], 'source': source, 'acquiredAt': s.now,
      'expiresAt': days == null ? null : s.ahead(Duration(days: days)), 'expired': false, 'equipped': false,
    });
    if (source != 'purchase') _wear(_bag.last, true);
  }

  /// A decoration won with a gift. True when it is new. Badges are worn at once.
  bool gift(String id, String name, String asset, int? days, {String kind = 'badges'}) {
    if (_bag.any((b) => b['itemId'] == id)) return false;
    _bag.add({
      'id': 'b${s.nextId()}', 'kind': kind, 'itemId': id, 'name': name, 'assetUrl': asset, 'animated': false, 'animationMs': null, 'source': 'game', 'acquiredAt': s.now,
      'expiresAt': days == null ? null : s.ahead(Duration(days: days)), 'expired': false, 'equipped': kind == 'badges',
    });
    return true;
  }

  void _wear(Json item, bool on) {
    if (on && item['kind'] != 'badges') {
      for (final b in _bag) {
        if (b['kind'] == item['kind']) b['equipped'] = false;
      }
    }
    item['equipped'] = on;
    s.people.me['frameUrl'] = _bag.where((b) => b['kind'] == 'frames' && b['equipped'] == true).firstOrNull?['assetUrl'] ?? '';
    s.people.me['wear'] = {for (final b in _bag) if (b['equipped'] == true && !const {'frames', 'entrances', 'badges'}.contains(b['kind'])) _one(b): b['assetUrl']};
  }

  /// What I wear now, as on a profile.
  List<Json> get wearing => [for (final b in _bag) if (b['equipped'] == true) {...b, 'id': b['itemId'], 'kind': _one(b)}];
  /// The kind of an item, for one of it: frames becomes frame.
  static String _one(Json b) => '${b['kind']}'.replaceFirst(RegExp(r's$'), '');
  /// How I come in, null while I come in unannounced.
  Json? get entrance => _hidden ? null : wearing.where((w) => w['kind'] == 'entrance').firstOrNull;
}
