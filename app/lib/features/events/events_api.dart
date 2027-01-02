import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api.dart';
import '../../core/models.dart';

Json _map(Object? v) => Map<String, dynamic>.from(v! as Map);
Doc _doc(Object? v) => Doc('${(v! as Map)['id'] ?? ''}', _map(v));
List<Doc> _docs(Object? v) => [for (final x in v as List? ?? const []) _doc(x)];

/// People, rooms, families or agencies in order, and my own place on the same list.
class Standing {
  Standing(Json m) : board = m['board'] as String? ?? '', items = _docs(m['items']), mine = m['mine'] == null ? null : _doc(m['mine']), badges = _docs((m['badges'] as Map?)?['items']), badgeDays = (m['badges'] as Map?)?['days'] as int? ?? 0;
  final String board;
  final List<Doc> items;
  final Doc? mine;

  /// Worn by the first three for [badgeDays] days when the time is over. Rankings give no coins.
  final List<Doc> badges;
  final int badgeDays;
}

class Event {
  Event(Object? v) : d = _doc(v), standing = Standing(_map(v)), rewards = _docs((v as Map)['rewards']), categories = _docs(v['categories']);
  final Doc d;
  final Standing standing;
  final List<Doc> rewards, categories;
  String get id => d.id;
  String get state => d.s('state');
  bool get competes => standing.board.isNotEmpty;
  Doc get rules => d.sub('rules');
  DateTime get starts => DateTime.parse(d.s('startsAt')).toLocal();
  DateTime get ends => DateTime.parse(d.s('endsAt')).toLocal();
  /// Urdu where it was written, otherwise English.
  String text(String key, {required bool urdu}) => urdu && d.s('${key}Ur').isNotEmpty ? d.s('${key}Ur') : d.s(key);
}

typedef EventList = ({List<Event> running, List<Event> upcoming, List<Event> ended});

/// Rankings and events of server/.
class EventsApi {
  EventsApi(this._api);
  final Api _api;
  Future<Standing> ranking(String board, String period) async => Standing(_map(await _api.call('GET', '/v1/rankings/$board?period=$period')));
  Future<EventList> list() async {
    final m = _map(await _api.call('GET', '/v1/events'));
    List<Event> of(String k) => [for (final e in m[k] as List) Event(e)];
    return (running: of('running'), upcoming: of('upcoming'), ended: of('ended'));
  }

  Future<Event> event(String id) async => Event(await _api.call('GET', '/v1/events/$id'));

  /// Uploaded pictures come as a path on the server.
  String picture(String path) => path.isEmpty ? '' : '${_api.base}$path';
}

final eventsApi = Provider<EventsApi>((ref) => EventsApi(ref.watch(apiProvider)));
final standingProvider = FutureProvider.autoDispose.family<Standing, (String, String)>((ref, k) => ref.watch(eventsApi).ranking(k.$1, k.$2));
final eventsProvider = FutureProvider.autoDispose<EventList>((ref) => ref.watch(eventsApi).list());
final eventProvider = FutureProvider.autoDispose.family<Event, String>((ref, id) => ref.watch(eventsApi).event(id));
