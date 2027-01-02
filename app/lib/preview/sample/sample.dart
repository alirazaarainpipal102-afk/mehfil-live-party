import 'dart:async';
import 'dart:convert';
import 'dart:math';
import 'dart:typed_data';

import 'package:flutter_riverpod/misc.dart' show Override;
import 'package:http/http.dart' as http;
import 'package:http/testing.dart' show MockClient;
import 'package:material_ui/material_ui.dart';

import '../../core/api.dart';
import '../../core/models.dart';
import '../../features/live/live_api.dart';
import '../../features/membership/look.dart';
import '../../features/people/people_api.dart';
import '../preview.dart' show PreviewVoice;
import 'events.dart';
import 'games.dart';
import 'gifts.dart';
import 'help.dart';
import 'membership.dart';
import 'moments.dart';
import 'money.dart';
import 'partner.dart';
import 'people.dart';
import 'rooms.dart';

/// An answer of the sample server that is an error, with a code of `server/`.
class Refuse implements Exception {
  const Refuse(this.status, this.code, this.message);
  final int status;
  final String code, message;
}

const missing = Refuse(404, 'not_found', 'Not found.');

/// One request: the named parts of the path, the query and the body.
class Ask {
  Ask(this.path, this.query, this.body, this.bytes);
  final Map<String, String> path, query;
  final Json body;

  /// An uploaded picture.
  final Uint8List bytes;
  String operator [](String name) => path[name]!;
}

/// Gives JSON, bytes for a picture, or null for "done".
typedef Handler = Object? Function(Ask a);

/// The preview app talks to this instead of `server/`: the same routes and answers, kept in memory on the phone.
/// No accounts, no network, no money. Each area registers its routes with [on]; a route added to `server/` gets a sample here in the file of its area.
class Sample {
  Sample({this.lively = true, DateTime? now}) : started = now ?? DateTime.now() {
    people = SamplePeople(this);
    rooms = SampleRooms(this);
    money = SampleMoney(this);
    membership = SampleMembership(this);
    gifts = SampleGifts(this);
    games = SampleGames(this);
    SampleEvents(this);
    SamplePartner(this);
    SampleHelp(this);
    SampleMoments(this);
  }

  /// Other people chat, come and send gifts by themselves. Off in tests.
  final bool lively;
  final DateTime started;
  final random = Random(7);
  late final SamplePeople people;
  late final SampleRooms rooms;
  late final SampleMoney money;
  late final SampleMembership membership;
  late final SampleGifts gifts;
  late final SampleGames games;
  final _routes = <({String method, List<String> path, Handler handler})>[];
  int _id = 1000;

  void on(String method, String path, Handler handler) => _routes.add((method: method, path: path.split('/'), handler: handler));
  int nextId() => ++_id;
  String ago(Duration d) => DateTime.now().subtract(d).toUtc().toIso8601String();
  String ahead(Duration d) => DateTime.now().add(d).toUtc().toIso8601String();
  String get now => ago(Duration.zero);

  static Map<String, String>? _match(List<String> pattern, List<String> path) {
    if (pattern.length != path.length) return null;
    final found = <String, String>{};
    for (var i = 0; i < pattern.length; i++) {
      if (pattern[i].startsWith(':')) {
        found[pattern[i].substring(1)] = path[i];
      } else if (pattern[i] != path[i]) {
        return null;
      }
    }
    return found;
  }

  /// What a list route answers without parameters, for another area that shows the same things.
  Object? answer(String path) => _find('GET', path.split('/'))!.handler(Ask(const {}, const {'offset': '0'}, const {}, Uint8List(0)));

  /// Fixed words come before names, so /rooms/mine is not the room "mine".
  ({Handler handler, Map<String, String> found})? _find(String method, List<String> path) {
    var best = -1;
    ({Handler handler, Map<String, String> found})? hit;
    for (final route in _routes) {
      if (route.method != method) continue;
      final found = _match(route.path, path), fixed = path.length - (found?.length ?? 0);
      if (found != null && fixed > best) (best, hit) = (fixed, (handler: route.handler, found: found));
    }
    return hit;
  }

  Future<http.Response> handle(http.Request r) async {
    http.Response json(Object? v, int status) => http.Response.bytes(utf8.encode(jsonEncode(v)), status, headers: {'content-type': 'application/json'});
    http.Response refuse(Refuse e) => json({'error': {'code': e.code, 'message': e.message}}, e.status);
    final path = r.url.path.replaceFirst(RegExp('^/api'), '').split('/'), picture = const {'image/jpeg', 'audio/mp4'}.contains(r.headers['content-type']);
    final hit = _find(r.method, path);
    if (hit == null) return refuse(const Refuse(503, 'unavailable', 'This needs the live server. You are viewing a preview.'));
    try {
      final answer = hit.handler(Ask(hit.found, r.url.queryParameters, picture || r.body.isEmpty ? {} : Map<String, dynamic>.from(jsonDecode(r.body) as Map), picture ? r.bodyBytes : Uint8List(0)));
      return answer == null ? http.Response('', 204) : answer is Uint8List ? http.Response.bytes(answer, 200) : json(answer, 200);
    } on Refuse catch (e) {
      return refuse(e);
    }
  }

  static final _nothing = Uint8List(0);

  // ---- Live connections

  final _links = <SampleLink>{};
  Future<LiveLink> open(Uri _) async => SampleLink(this);

  /// To everybody watching [room]; to the person's own connection when it is null.
  void tell(Json event, {String? room}) {
    for (final l in _links.toList()) {
      if (l.ready && l.room == room) l.push(event);
    }
  }

  static ImageProvider _art(String url, double scale) => ExactAssetImage('assets/sample/${url.split('/').last}.webp', scale: scale);

  /// To whichever room is open.
  void tellRooms(Json event) {
    for (final l in _links.toList()) {
      if (l.ready && l.room != null) l.push(event);
    }
  }

  /// What the app starts with when it is built without a server. [art] finds the artwork elsewhere than in the app, for recordings.
  List<Override> overrides({bool signedIn = false, ImageProvider Function(String url, double scale) art = _art}) => [
    ...apiOverrides(Api('https://preview.invalid/api', SampleStore(signedIn: signedIn), client: MockClient(handle)), 'preview', googleToken: () async => 'preview', voice: PreviewVoice(), photo: (url) => url.startsWith('/v1/artwork/') ? art(url, 1) : MemoryImage(money.pictures[url.split('/').last] ?? _nothing)),
    liveOpenProvider.overrideWithValue(open), mailOpenProvider.overrideWithValue(open),
    artImage.overrideWithValue(art),
    artLoader.overrideWithValue((url, missing) => Image(image: art(url, 1), fit: BoxFit.contain, gaplessPlayback: true, errorBuilder: (_, _, _) => missing)),
  ];
}

/// Forgets everything when the app closes.
class SampleStore implements SessionStore {
  SampleStore({bool signedIn = false}) : _value = signedIn ? jsonEncode({'userId': 'me', 'accessToken': 'preview', 'refreshToken': 'preview'}) : null;
  String? _value;
  @override
  Future<String?> read() async => _value;
  @override
  Future<void> write(String? value) async => _value = value;
}

class SampleLink implements LiveLink {
  SampleLink(this._sample) {
    _sample._links.add(this);
  }
  final Sample _sample;
  final _in = StreamController<String>();
  String? room;
  bool ready = false;
  void push(Json e) => _in.isClosed ? null : _in.add(jsonEncode(e));
  @override
  Stream<String> get messages => _in.stream;
  @override
  void send(String text) {
    room = (jsonDecode(text) as Map)['roomId'] as String?;
    ready = true;
    if (room == null && _sample.lively) {
      Timer(const Duration(seconds: 25), () => push({'type': 'global_banner', 'banner': {'id': 'banner1', 'body': 'Rose Week is on! Send roses and win the event badge.', 'bodyUr': 'گلاب ہفتہ جاری ہے! گلاب بھیجیں اور ایونٹ کا بیج جیتیں۔', 'eventId': 'e1'}}));
    }
    room == null ? push({'type': 'ready'}) : _sample.rooms.watch(this, room!);
  }

  @override
  Future<void> close() async {
    _sample._links.remove(this);
    if (room != null) _sample.rooms.unwatch(room!);
    if (!_in.isClosed) unawaited(_in.close());
  }
}
