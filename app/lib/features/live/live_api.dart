import 'dart:async';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api.dart';
import '../../core/models.dart';
import '../../core/services.dart';

/// Live connection to one room.
abstract class LiveLink {
  Stream<String> get messages;
  void send(String text);
  Future<void> close();
}

class SocketLink implements LiveLink {
  SocketLink._(this._s);
  final WebSocket _s;
  static Future<LiveLink> open(Uri uri) async {
    final s = await WebSocket.connect('$uri').timeout(const Duration(seconds: 20));
    // Notices a dead connection, such as after changing from Wi-Fi to mobile data.
    s.pingInterval = const Duration(seconds: 15);
    return SocketLink._(s);
  }

  @override
  late final messages = _s.where((m) => m is String).cast<String>();
  @override
  void send(String text) => _s.add(text);
  @override
  Future<void> close() async => _s.close();
}

final liveOpenProvider = Provider<Future<LiveLink> Function(Uri)>((_) => SocketLink.open);

/// https://host/api -> wss://host/api/v1/live
Uri liveUri(String base) => Uri.parse('${base.replaceFirst(RegExp('^http'), 'ws')}/v1/live');

Json _map(Object? v) => Map<String, dynamic>.from(v! as Map);

/// A person as sent by the server.
extension type Person(Doc d) {
  Person.of(Object? v) : this(Doc('${(v! as Map)['id']}', _map(v)));
  String get id => d.id;
  String get name => d.s('name');
  String get photo => d.s('photoUrl');
  int get level => d.i('level') < 1 ? 1 : d.i('level');
  int get publicId => d.i('publicId');
  int get vip => d.i('vip');
  int get svip => d.i('svip');
  bool get goldName => d.b('goldName');
  String get frame => d.s('frameUrl');

  /// The path of what the person wears of a kind (bubble, name_tag, mic_wave, banner), empty for none.
  String wear(String kind) => '${d.m('wear')[kind] ?? ''}';
}

/// The server's room in the shape the shared widgets know.
Room roomOf(Object? v) {
  final m = _map(v), owner = Person.of(m['owner']);
  return Room(Doc('${m['id']}', {
    ...m, 'type': m['visibility'] == 'invite' ? 'private' : m['visibility'], 'hostId': owner.id, 'hostName': owner.name, 'hostPhoto': owner.photo, 'onlineCount': m['online'], 'coHosts': m['moderators'],
  }));
}

/// Places are numbered from 1 on the server and from 0 in the shared seat grid.
List<Seat> seatsFrom(Object? v) => [
  for (final s in (v as List? ?? const []).map(_map))
    Seat(Doc('${(s['position'] as int) - 1}', {
      'locked': s['locked'], 'muted': s['muted'], 'hostMuted': s['mutedByModerator'], 'giftCoins': s['giftCoins'],
      if (s['user'] != null) ...{'uid': Person.of(s['user']).id, 'name': Person.of(s['user']).name, 'photo': Person.of(s['user']).photo, 'publicId': Person.of(s['user']).publicId, 'frameUrl': Person.of(s['user']).frame, 'person': s['user']},
    })),
];

/// Room operations of server/.
class RoomsApi {
  RoomsApi(this._api);
  final Api _api;
  Future<List<Room>> _rooms(String path) async => [for (final r in (await _api.call('GET', path))! as List) roomOf(r)];
  Future<List<Room>> list({String category = '', String q = '', bool newest = false}) =>
      _rooms('/v1/rooms${Uri(queryParameters: {'limit': '50', if (category.isNotEmpty) 'category': category, if (q.isNotEmpty) 'q': q, if (newest) 'sort': 'new'})}');
  Future<List<Room>> mine() => _rooms('/v1/rooms/mine');
  Future<List<int>> layouts() async => [for (final n in (await _api.call('GET', '/v1/rooms/layouts'))! as List) n as int];
  Future<String> create(Json room) async => '${_map(await _api.call('POST', '/v1/rooms', room))['id']}';
  Future<void> update(String id, Json change) => _api.call('PATCH', '/v1/rooms/$id', change);
  Future<void> close(String id) => _api.call('DELETE', '/v1/rooms/$id');
  Future<Json> join(String id, String? password) async => _map(await _api.call('POST', '/v1/rooms/$id/join', {'password': ?password}));
  Future<void> leave(String id) => _api.call('POST', '/v1/rooms/$id/leave');
  Future<void> seat(String id, Json action) => _api.call('POST', '/v1/rooms/$id/seats', action);
  Future<Json> voice(String id) async => _map(await _api.call('POST', '/v1/rooms/$id/voice'));
  Future<Json> say(String id, String body) async => _map(await _api.call('POST', '/v1/rooms/$id/messages', {'body': body}));
  Future<void> emoji(String id, String emoji) => _api.call('POST', '/v1/rooms/$id/emoji', {'emoji': emoji});

  /// Sends a picture for my profile or room and returns its address.
  Future<String> picture(Uint8List bytes) async => '/v1/pictures/${await _api.upload('/v1/me/pictures', bytes)}';
  Future<void> unsay(String id, int message) => _api.call('DELETE', '/v1/rooms/$id/messages/$message');
  Future<void> person(String id, String user, String action) => _api.call('POST', '/v1/rooms/$id/people/$user', {'action': action});
  Future<void> invite(String id, int publicId) => _api.call('POST', '/v1/rooms/$id/invites', {'publicId': publicId});
  Future<List<Json>> people(String id) async => [for (final p in (await _api.call('GET', '/v1/rooms/$id/people'))! as List) _map(p)];
  Future<List<Person>> banned(String id) async => [for (final p in (await _api.call('GET', '/v1/rooms/$id/banned'))! as List) Person.of(_map(p)['person'])];
}

final roomsApi = Provider<RoomsApi>((ref) => RoomsApi(ref.watch(apiProvider)));
final liveRoomsProvider = FutureProvider.autoDispose.family<List<Room>, ({String category, String q, bool newest})>((ref, a) => ref.watch(roomsApi).list(category: a.category, q: a.q, newest: a.newest));
final myRoomsProvider = FutureProvider.autoDispose<List<Room>>((ref) => ref.watch(roomsApi).mine());
final layoutsProvider = FutureProvider.autoDispose<List<int>>((ref) => ref.watch(roomsApi).layouts());

/// The quick feelings of `server/`, as the phone's own font draws them.
const emojis = {'laugh': '😂', 'love': '😍', 'clap': '👏', 'wow': '😮', 'cry': '😭', 'fire': '🔥', 'party': '🎉', 'kiss': '😘', 'angry': '😡', 'rose': '🌹', 'thumb': '👍', 'pray': '🤲'};

/// Errors that pass by themselves, so the room keeps trying.
bool passing(Object e) => e is! AppError || const {'offline', 'unavailable', 'resource-exhausted'}.contains(e.code);
