import '../../core/models.dart';
import 'sample.dart';

/// VIP, SVIP, the store and the bag, with the artwork of `server/artwork`.
class SampleMembership {
  SampleMembership(this.s) {
    s
      ..on('GET', '/v1/memberships', (_) => {'coinsSpent': s.money.spent, for (final track in ['vip', 'svip']) track: {'mine': _mine(track), 'levels': _levels(track), 'emblems': <String>[]}})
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
        for (final (key, kind) in [('frame', 'frames'), ('badge', 'badges'), ('entrance', 'entrances')]) {
          if (level[key] case final Json item) _own(kind, item, track, 30);
        }
      }))
      ..on('GET', '/v1/store/:kind', (a) => _shop[a['kind']] ?? (throw missing))
      ..on('POST', '/v1/store/:kind/:id/buy', (a) => _once(a, () {
        final item = _shop[a['kind']]!.firstWhere((x) => x['id'] == a['id'], orElse: () => throw missing);
        if (item['eligible'] != true) throw const Refuse(403, 'not_eligible', 'This item needs a VIP, SVIP or Golden Glory status you do not have.');
        s.money.spend(item['priceCoins'] as int, 'item_purchase');
        _own(a['kind'], item, 'purchase', item['durationDays'] as int?);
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
  static const _prices = [2000000, 4000000, 8000000, 15000000, 25000000, 40000000, 60000000, 90000000, 130000000, 200000000];

  Object? _once(Ask a, void Function() f) {
    final id = '${a.body['requestId']}';
    if (!_done.contains(id)) {
      f();
      _done.add(id);
    }
    return <String, dynamic>{};
  }

  static Json _item(String kind, String track, int n) => {'id': '${kind}_${track}_$n', 'name': '${track.toUpperCase()} $n', 'assetUrl': '/v1/artwork/${kind}_${track}_$n', 'animated': true, if (kind == 'entrance') 'animationMs': 3400};
  Json? _mine(String track) => s.people.me[track] == 0 ? null : {'level': s.people.me[track], 'name': '${track.toUpperCase()} ${s.people.me[track]}', 'endsAt': s.ahead(const Duration(days: 30)), 'privileges': <String, dynamic>{}};

  List<Json> _levels(String track) {
    final svip = track == 'svip', held = s.people.me[track] as int, vip = s.people.me['vip'] as int;
    return [
      for (var n = 1; n <= 10; n++) () {
        final need = svip && vip < 5 ? [{'need': 'vip_level', 'level': 5}] : <Json>[];
        return <String, dynamic>{
          'level': n, 'name': '${track.toUpperCase()} $n', 'state': n < held ? 'lower' : n == held ? 'renew' : need.isEmpty ? 'open' : 'locked', 'priceCoins': _prices[n - 1] * (svip ? 5 : 1), 'regularPriceCoins': _prices[n - 1] * (svip ? 5 : 1), 'durationDays': 30, 'endsAt': null,
          'privileges': {'goldName': svip || n >= 3, 'listFirst': svip || n >= 5, 'enterFullRooms': svip || n >= 7, 'extraModerators': svip ? 5 + n : n >= 8 ? 3 : 0},
          'frame': _item('frame', track, n), 'badge': _item('badge', track, n), 'entrance': svip ? _item('entrance', track, n) : null, 'requirements': <String, dynamic>{}, 'missing': need,
        };
      }(),
    ];
  }

  static final _shop = <String, List<Json>>{
    'frames': [
      for (final (i, (art, name, price, days)) in const [('vip_1', 'Amber Moon', 300000, 7), ('vip_3', 'Turquoise Night', 900000, 7), ('vip_5', 'Sapphire Court', 3000000, 30), ('vip_8', 'Amethyst Wings', 9000000, 30), ('svip_1', 'Violet Crown', 40000000, null)].indexed)
        {'id': 'sf$i', 'name': name, 'assetUrl': '/v1/artwork/frame_$art', 'animated': true, 'priceCoins': price, 'durationDays': days, 'eligibility': 'all', 'minLevel': 0, 'eligible': true},
    ],
    'entrances': [
      for (final (i, (art, name, price, days)) in const [('svip_1', 'Violet Gate', 5000000, 7), ('svip_5', 'Rose Storm', 20000000, 30)].indexed)
        {'id': 'se$i', 'name': name, 'assetUrl': '/v1/artwork/entrance_$art', 'animated': true, 'animationMs': 3400, 'priceCoins': price, 'durationDays': days, 'eligibility': 'all', 'minLevel': 0, 'eligible': true},
    ],
    'badges': [
      for (final (i, (art, name, price)) in const [('vip_2', 'Mehfil Friend', 200000), ('vip_6', 'Night Star', 800000)].indexed)
        {'id': 'sb$i', 'name': name, 'assetUrl': '/v1/artwork/badge_$art', 'animated': false, 'priceCoins': price, 'durationDays': null, 'eligibility': 'all', 'minLevel': 0, 'eligible': true},
    ],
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
  }

  /// What I wear now, as on a profile.
  List<Json> get wearing => [for (final b in _bag) if (b['equipped'] == true) {...b, 'id': b['itemId'], 'kind': switch (b['kind']) { 'frames' => 'frame', 'entrances' => 'entrance', _ => 'badge' }}];
  Json? get entrance => wearing.where((w) => w['kind'] == 'entrance').firstOrNull;
}
