import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../core/api.dart';
import '../../core/models.dart';
import '../../core/providers.dart';
import '../help/help_api.dart' show time;

Doc _doc(Object? v, [String id = 'id']) => Doc('${(v! as Map)[id]}', Map<String, dynamic>.from(v as Map));
List<Doc> _docs(Object? v, [String id = 'id']) => [for (final m in v! as List) _doc(m, id)];

/// A date with its year, kept in order inside Urdu text. Memberships can end next year.
String dayOf(Doc d, String key) => '\u2066${DateFormat('d MMM yyyy', 'en').format(time(d, key)!)}\u2069';

/// One ladder: my level, if any, the levels on sale, and the moving emblems of levels 1 to 10.
typedef Ladder = ({Doc? mine, List<Doc> levels, List<String> emblems});
typedef Levels = ({int spent, bool hidden, Map<String, Ladder> ladders});

/// VIP, SVIP, the store and the bag of server/. The phone only asks; prices, conditions and dates come from the server.
class MembershipApi {
  MembershipApi(this._api);
  final Api _api;

  Future<Levels> levels() async {
    final m = (await _api.call('GET', '/v1/memberships'))! as Map;
    Ladder of(String k) { final l = m[k] as Map; return (mine: l['mine'] == null ? null : _doc(l['mine'], 'level'), levels: _docs(l['levels'], 'level'), emblems: [...?(l['emblems'] as List?)?.cast<String>()]); }
    return (spent: m['coinsSpent'] as int, hidden: m['hiddenEntry'] == true, ladders: {'vip': of('vip'), 'svip': of('svip')});
  }

  Future<void> join(String track, Doc level, String requestId) => _api.call('POST', '/v1/memberships/$track/${level.id}/buy', {'priceCoins': level.i('priceCoins'), 'requestId': requestId});
  Future<List<Doc>> store(String kind) async => _docs(await _api.call('GET', '/v1/store/$kind'));
  /// [days] is null for good.
  Future<void> buy(String kind, String id, ({int? days, int price}) offer, String requestId) => _api.call('POST', '/v1/store/$kind/$id/buy', {'priceCoins': offer.price, 'days': offer.days, 'requestId': requestId});
  Future<List<Doc>> bag() async => _docs(await _api.call('GET', '/v1/me/bag'));
  Future<void> hideEntry(bool on) => _api.call('PUT', '/v1/memberships/hidden-entry', {'on': on});
  Future<void> wear(String id, bool on) => _api.call('POST', '/v1/me/bag/$id', {'equipped': on});
}

final membershipApi = Provider<MembershipApi>((ref) => MembershipApi(ref.watch(apiProvider)));
final levelsProvider = FutureProvider.autoDispose<Levels>((ref) => ref.watch(membershipApi).levels());
final storeProvider = FutureProvider.autoDispose.family<List<Doc>, String>((ref, kind) => ref.watch(membershipApi).store(kind));
final bagProvider = FutureProvider.autoDispose<List<Doc>>((ref) => ref.watch(membershipApi).bag());

/// After a purchase or a change of clothes: coins, levels, bag and my own picture are all out of date.
void refreshMine(WidgetRef ref) {
  for (final p in [apiWalletProvider, levelsProvider, bagProvider]) {
    ref.invalidate(p);
  }
  ref..invalidate(storeProvider)..invalidate(meProvider);
}
