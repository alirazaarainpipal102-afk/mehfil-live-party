import 'dart:async';
import 'dart:convert';
import 'dart:math';
import 'dart:typed_data';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api.dart';
import '../../core/models.dart';
import '../../core/providers.dart';
import '../live/live_api.dart';

Json _map(Object? v) => Map<String, dynamic>.from(v! as Map);
List<Json> _list(Object? v) => [for (final m in v! as List) _map(m)];

/// Random UUID, version 4.
String newUuid() {
  final r = Random.secure(), b = List.generate(16, (_) => r.nextInt(256));
  b[6] = b[6] & 0x0f | 0x40;
  b[8] = b[8] & 0x3f | 0x80;
  final h = b.map((x) => x.toRadixString(16).padLeft(2, '0')).join();
  return '${h.substring(0, 8)}-${h.substring(8, 12)}-${h.substring(12, 16)}-${h.substring(16, 20)}-${h.substring(20)}';
}

/// One chat: with a person, or in a family.
class Talk {
  const Talk.person(this.id) : family = false;
  const Talk.family(this.id) : family = true;
  final String id;
  final bool family;
  String get path => family ? '/v1/families/$id' : '/v1/chats/$id';
  bool owns(Json e) => e[family ? 'familyId' : 'userId'] == id;
}

/// People, private chat and families of server/.
class PeopleApi {
  PeopleApi(this._api);
  final Api _api;

  Future<Doc> person(String id) async => Doc(id, _map(await _api.call('GET', '/v1/people/$id')));
  Future<Person?> find(String q) async => _list(await _api.call('GET', '/v1/people${Uri(queryParameters: {'q': q})}')).map((m) => Person.of(m['person'])).firstOrNull;

  /// friends, received, sent, following, followers or blocked.
  Future<List<Json>> people(String list, int offset) async => _list(await _api.call('GET', '/v1/me/people/$list?offset=$offset&limit=$pageSize'));

  /// [bond] is follow, friend or block.
  Future<void> bond(String id, String bond, {required bool on}) => _api.call(on ? 'PUT' : 'DELETE', '/v1/people/$id/$bond');

  Future<({int private, int family})> unread() async {
    final m = _map(await _api.call('GET', '/v1/chats/unread'));
    return (private: m['private'] as int, family: m['family'] as int);
  }

  Future<List<Json>> chats(int offset) async => _list(await _api.call('GET', '/v1/chats?offset=$offset&limit=$pageSize'));

  /// Oldest message first. [about] says what I may send in a private chat, and is empty for a family.
  Future<({Doc about, List<Doc> messages})> open(Talk talk, {int? before}) async {
    final page = '?limit=$pageSize${before == null ? '' : '&before=$before'}';
    final answer = await _api.call('GET', talk.family ? '${talk.path}/messages$page' : '${talk.path}$page');
    final about = talk.family ? const <String, dynamic>{} : _map(answer);
    return (about: Doc(talk.id, about), messages: [for (final m in _list(talk.family ? answer : about['messages'])) Doc('${m['id']}', m)]);
  }

  Future<Doc> say(Talk talk, {required String requestId, String body = '', String? picture, String? voice, int? seconds}) async {
    final m = _map(await _api.call('POST', '${talk.path}/messages', {if (body.isNotEmpty) 'body': body, 'pictureId': ?picture, 'voiceId': ?voice, 'voiceSeconds': ?seconds, 'requestId': requestId}));
    return Doc('${m['id']}', m);
  }

  Future<String> uploadVoice(Uint8List sound) => _api.upload('/v1/me/voice-notes', sound, type: 'audio/mp4');
  Future<void> read(Talk talk, int upTo) => _api.call('POST', '${talk.path}/read', {'upTo': upTo});
  Future<void> unsay(Talk talk, String message) => _api.call('DELETE', '${talk.path}/messages/$message');

  Future<List<Json>> families(String q, int offset) async => _list(await _api.call('GET', '/v1/families${Uri(queryParameters: {'offset': '$offset', 'limit': '$pageSize', if (q.isNotEmpty) 'q': q})}'));
  Future<({Doc? family, List<Json> pending})> mine() async {
    final m = _map(await _api.call('GET', '/v1/families/mine'));
    return (family: m['family'] == null ? null : familyOf(m['family']), pending: _list(m['pending']));
  }

  Future<Doc> ranking(String period) async => Doc(period, _map(await _api.call('GET', '/v1/families/ranking?period=$period')));
  Future<Doc> family(String id) async => familyOf(await _api.call('GET', '/v1/families/$id'));
  Future<String> create(Json family) async => '${_map(await _api.call('POST', '/v1/families', family))['id']}';
  Future<void> update(String id, Json change) => _api.call('PATCH', '/v1/families/$id', change);
  Future<void> close(String id) => _api.call('DELETE', '/v1/families/$id');

  /// True when I am in at once, false when the owner or an elder has to accept.
  Future<bool> join(String id) async => _map(await _api.call('POST', '/v1/families/$id/join'))['joined'] == true;

  /// Takes my request back, or declines an invitation.
  Future<void> withdraw(String id) => _api.call('DELETE', '/v1/families/$id/join');
  Future<void> leave(String id) => _api.call('POST', '/v1/families/$id/leave');
  Future<List<Json>> requests(String id) async => _list(await _api.call('GET', '/v1/families/$id/requests'));
  Future<void> answer(String id, String user, {required bool accept}) => _api.call('POST', '/v1/families/$id/requests/$user', {'accept': accept});
  Future<void> invite(String id, int publicId) => _api.call('POST', '/v1/families/$id/invites', {'publicId': publicId});
  /// The leader's: a room for the members, or for everybody.
  Future<String> openFamilyRoom(String id, {required bool everybody}) async => '${_map(await _api.call('POST', '/v1/families/$id/room', {'visibility': everybody ? 'public' : 'invite'}))['id']}';
  Future<Doc> tasks(String id) async => Doc(id, _map(await _api.call('GET', '/v1/families/$id/tasks')));
  Future<void> checkIn(String id) => _api.call('POST', '/v1/families/$id/check-in');
  Future<({int level, bool levelUp})> collect(String id, String task) async {
    final m = _map(await _api.call('POST', '/v1/families/$id/tasks/$task/collect'));
    return (level: m['level'] as int, levelUp: m['levelUp'] == true);
  }

  Future<void> member(String id, String user, String action) => _api.call('POST', '/v1/families/$id/members/$user', {'action': action});
}

const pageSize = 50;
Doc familyOf(Object? v) => Doc('${(v! as Map)['id']}', _map(v));

final peopleApi = Provider<PeopleApi>((ref) => PeopleApi(ref.watch(apiProvider)));

/// Counts up whenever something changed, so that open pages load again.
typedef Mail = ({int chats, int people, int families});

/// Opens my own live connection. Rooms have theirs.
final mailOpenProvider = Provider<Future<LiveLink> Function(Uri)>((_) => SocketLink.open);

/// My own live connection, open while the app is: private and family messages, friends and family changes.
class Mailbox extends Notifier<Mail> {
  bool _closed = false;
  LiveLink? _link;
  Completer<void>? _wait;
  Timer? _timer;
  final _events = StreamController<Json>.broadcast();

  /// Everything that arrives, for the open chat. `ready` means connected again: something may have been missed.
  Stream<Json> get events => _events.stream;

  @override
  Mail build() {
    ref.onDispose(() {
      _closed = true;
      _timer?.cancel();
      if (!(_wait?.isCompleted ?? true)) _wait!.complete();
      unawaited(_link?.close().catchError((_) {}));
      unawaited(_events.close());
    });
    unawaited(Future.microtask(_run));
    return (chats: 0, people: 0, families: 0);
  }

  Future<void> _run() async {
    var failures = 0;
    while (!_closed) {
      try {
        // An ordinary call first: it renews the sign-in when that is needed.
        await ref.read(peopleApi).unread();
        if (_closed) return;
        final link = await ref.read(mailOpenProvider)(liveUri(ref.read(apiProvider).base));
        if (_closed) return unawaited(link.close().catchError((_) {}));
        _link = link;
        link.send(jsonEncode({'token': ref.read(apiProvider).accessToken}));
        await for (final text in link.messages) {
          if (_closed) return;
          failures = 0;
          _on(_map(jsonDecode(text)));
        }
      } catch (_) {} // Tried again below; pages show their own errors.
      if (_closed) return;
      _link = null;
      final c = _wait = Completer<void>();
      _timer = Timer(Duration(seconds: 2 << (failures++).clamp(0, 4)), () => c.isCompleted ? null : c.complete());
      await c.future;
    }
  }

  void _on(Json e) {
    switch (e['type']) {
      case 'ready': changed(chats: true, people: true, families: true);
      case 'chat' || 'chat_deleted' || 'chat_read': changed(chats: true);
      case 'people': changed(chats: true, people: true); // blocking also changes the chats
      case 'family': changed(chats: true, families: true);
    }
    _events.add(e);
  }

  /// Also called after my own actions, so that nothing depends on the live connection.
  void changed({bool chats = false, bool people = false, bool families = false}) {
    if (_closed) return;
    state = (chats: state.chats + (chats ? 1 : 0), people: state.people + (people ? 1 : 0), families: state.families + (families ? 1 : 0));
  }
}

final mailbox = NotifierProvider.autoDispose<Mailbox, Mail>(Mailbox.new);

final unreadChatsProvider = FutureProvider.autoDispose<({int private, int family})>((ref) async {
  ref.watch(mailbox.select((m) => m.chats));
  if (ref.watch(uidProvider).value == null) return (private: 0, family: 0);
  return ref.watch(peopleApi).unread();
});
final personProvider = FutureProvider.autoDispose.family<Doc, String>((ref, id) {
  ref.watch(mailbox.select((m) => (m.people, m.families)));
  return ref.watch(peopleApi).person(id);
});
final requestCountProvider = FutureProvider.autoDispose<int>((ref) async {
  ref.watch(mailbox.select((m) => m.people));
  return (await ref.watch(peopleApi).people('received', 0)).length;
});
final myFamilyProvider = FutureProvider.autoDispose<({Doc? family, List<Json> pending})>((ref) {
  ref.watch(mailbox.select((m) => m.families));
  return ref.watch(peopleApi).mine();
});
final familyProvider = FutureProvider.autoDispose.family<Doc, String>((ref, id) {
  ref.watch(mailbox.select((m) => m.families));
  return ref.watch(peopleApi).family(id);
});

/// Today's and this week's tasks of my family, and whether I checked in.
final familyTasksProvider = FutureProvider.autoDispose.family<Doc, String>((ref, id) {
  ref.watch(mailbox.select((m) => (m.families, m.chats)));
  return ref.watch(peopleApi).tasks(id);
});
final rankingProvider = FutureProvider.autoDispose.family<Doc, String>((ref, period) => ref.watch(peopleApi).ranking(period));
