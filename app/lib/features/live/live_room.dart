import 'dart:async';
import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api.dart';
import '../../core/models.dart';
import '../../core/providers.dart';
import '../../core/services.dart';
import '../../core/voice.dart';
import 'gifts.dart' show giftShow;
import 'live_api.dart';

/// One line in the room chat. [joined], [gift] and [game] lines are not messages.
class ChatLine {
  const ChatLine(this.id, this.from, this.body, {this.joined = false, this.gift, this.game, this.emoji});
  ChatLine.of(Json m) : this(m['id'] as int, Person.of(m['sender']), '${m['body']}');
  final int id;
  final Person from;
  final String body;
  final bool joined;

  /// Set when the line tells about a gift.
  final Doc? gift;

  /// Set when somebody who is not on a microphone sent an emoji.
  final String? emoji;

  /// Set when somebody opened a game table: game and mode.
  final Doc? game;
}

class LiveState {
  const LiveState({this.room, this.seats = const [], this.requests = const [], this.lines = const [], this.invited = false, this.asked = false, this.online = false, this.voiceOff = false, this.emoji = const {}, this.left, this.error});
  final Room? room;
  final List<Seat> seats;

  /// People asking for the microphone.
  final List<Person> requests;
  final List<ChatLine> lines;

  /// I was invited to the microphone, or asked for it.
  final bool invited, asked;

  /// The emoji shown over a person's seat right now.
  final Map<String, String> emoji;

  /// The live connection is up.
  final bool online;

  /// The server has no voice service.
  final bool voiceOff;

  /// Why I am out: a reason from the server, or 'error' with [error].
  final String? left;
  final Object? error;

  LiveState copy({Room? room, List<Seat>? seats, List<Person>? requests, List<ChatLine>? lines, bool? invited, bool? asked, bool? online, bool? voiceOff, Map<String, String>? emoji, String? left, Object? error}) => LiveState(
    room: room ?? this.room, seats: seats ?? this.seats, requests: requests ?? this.requests, lines: lines ?? this.lines, invited: invited ?? this.invited, asked: asked ?? this.asked,
    online: online ?? this.online, voiceOff: voiceOff ?? this.voiceOff, emoji: emoji ?? this.emoji, left: left ?? this.left, error: error ?? this.error,
  );
  Seat? seatOf(String uid) => seats.where((s) => s.uid == uid).firstOrNull;
}

/// Everything that lives as long as I am in the room: the stay, the live connection and the sound.
class LiveRoom extends Notifier<LiveState> {
  LiveRoom(this.arg);
  final ({String id, String? password}) arg;
  bool _closed = false, _hostSeatTried = false;
  int _joinLine = 0;
  LiveLink? _link;
  final _gifts = StreamController<Doc>.broadcast();

  /// Gifts and entrances to animate, as they arrive.
  Stream<Doc> get gifts => _gifts.stream;
  final _entries = StreamController<Person>.broadcast();
  final _faces = <String, Timer>{};

  /// People as they come in, for the entry banner.
  Stream<Person> get entries => _entries.stream;
  final _banners = StreamController<Doc>.broadcast();

  /// Big gifts of every room, and lucky draws of this one.
  Stream<Doc> get banners => _banners.stream;
  Completer<void>? _wait;
  Timer? _timer;

  RoomsApi get _api => ref.read(roomsApi);
  Voice get _voice => ref.read(voiceProvider);
  String get _uid => ref.read(myUid);

  @override
  LiveState build() {
    final voice = ref.read(voiceProvider), api = ref.read(roomsApi);
    ref.onDispose(() {
      final inside = !_closed;
      unawaited(_gifts.close());
      unawaited(_entries.close());
      unawaited(_banners.close());
      _stop();
      unawaited(voice.leave().catchError((_) {}));
      if (inside) unawaited(api.leave(arg.id).catchError((_) {}));
    });
    voice.tokenSource = _voicePass;
    unawaited(Future.microtask(_run));
    return const LiveState();
  }

  void _stop() {
    _closed = true;
    _timer?.cancel();
    for (final t in _faces.values) {
      t.cancel();
    }
    if (!(_wait?.isCompleted ?? true)) _wait!.complete();
    unawaited(_link?.close().catchError((_) {}));
    _link = null;
  }

  /// Joins and stays connected. Joining again after a break is safe: it only renews the stay.
  Future<void> _run() async {
    var failures = 0;
    while (!_closed) {
      try {
        final room = await _api.join(arg.id, arg.password);
        if (_closed) return;
        _onRoom(room);
        final link = await ref.read(liveOpenProvider)(liveUri(ref.read(apiProvider).base));
        if (_closed) return unawaited(link.close().catchError((_) {}));
        _link = link;
        link.send(jsonEncode({'token': ref.read(apiProvider).accessToken, 'roomId': arg.id}));
        await for (final text in link.messages) {
          if (_closed) return;
          failures = 0;
          _on(Map<String, dynamic>.from(jsonDecode(text) as Map));
        }
      } catch (e) {
        if (_closed) return;
        if (!passing(e) || state.room == null) return _exit('error', e);
      }
      if (_closed) return;
      _link = null;
      state = state.copy(online: false);
      await _pause(Duration(seconds: 1 << (failures++).clamp(0, 4)));
    }
  }

  Future<void> _pause(Duration d) {
    final c = _wait = Completer<void>();
    _timer = Timer(d, () => c.isCompleted ? null : c.complete());
    return c.future;
  }

  void _on(Json e) {
    switch (e['type']) {
      case 'room':
        _onRoom(Map<String, dynamic>.from(e['room'] as Map));
        state = state.copy(online: true);
      case 'messages':
        state = state.copy(lines: [for (final m in e['messages'] as List) ChatLine.of(Map<String, dynamic>.from(m as Map))]);
      case 'message':
        _add(ChatLine.of(Map<String, dynamic>.from(e['message'] as Map)));
      case 'message_deleted':
        state = state.copy(lines: [for (final l in state.lines) if (l.id != e['id']) l]);
      case 'entry_banner':
        // A high SVIP came into some room. This one has heard of it already.
        final room = Map<String, dynamic>.from(e['room'] as Map);
        if (room['id'] != arg.id) _entries.add(Person(Doc(Person.of(e['person']).id, {...Person.of(e['person']).d.data, 'enteredRoom': '${room['title']}'})));
      case 'joined':
        final person = Person.of(e['person']), entrance = e['entrance'] is Map ? Doc('', Map<String, dynamic>.from(e['entrance'] as Map)) : null;
        if (entrance != null && entrance.s('assetUrl').isNotEmpty) {
          _gifts.add(Doc('entrance$_joinLine', {'entrance': true, 'name': person.name, 'asset': entrance.s('assetUrl'), 'ms': entrance.i('animationMs'), 'effect': 'fullscreen'}));
        }
        _entries.add(person);
        _add(ChatLine(--_joinLine, person, '', joined: true));
      case 'gift':
        final show = giftShow(e, ref.read(apiProvider).base, seated: state.seatOf(Person.of(e['receiver']).id) != null);
        _gifts.add(show);
        // From 500 on the server tells every room, this one too.
        if (show.i('luckyBest') >= 50 && show.i('luckyBest') < 500) _banners.add(show);
        _add(ChatLine(--_joinLine, Person.of(e['sender']), '', gift: show));
        final room = state.room, to = Person.of(e['receiver']).id;
        if (room != null && e['roomCoins'] != null) {
          state = state.copy(
            room: Room(Doc(room.id, {...room.d.data, 'giftCoins': e['roomCoins']})),
            seats: [for (final s in state.seats) if (s.uid == to) Seat(Doc(s.d.id, {...s.d.data, 'giftCoins': e['receiverCoins']})) else s],
          );
        }
      case 'emoji':
        _face(Person.of(e['person']), '${e['emoji']}');
      case 'gift_banner':
        final place = e['room'] is Map ? Doc('${(e['room'] as Map)['id']}', Map<String, dynamic>.from(e['room'] as Map)) : null;
        final show = giftShow(e, ref.read(apiProvider).base);
        _banners.add(Doc(show.id, {...show.data, if (place != null) ...{'roomId': place.id, 'roomTitle': place.s('title')}}));
      case 'game_table':
        _add(ChatLine(--_joinLine, Person.of(e['person']), '', game: Doc('${e['id']}', e)));
      case 'left':
        _exit('${e['reason']}');
    }
  }

  void _face(Person p, String emoji) {
    if (!emojis.containsKey(emoji)) return; // from a newer server
    if (state.seatOf(p.id) == null) return _add(ChatLine(--_joinLine, p, '', emoji: emojis[emoji]));
    state = state.copy(emoji: {...state.emoji, p.id: emojis[emoji]!});
    _faces[p.id]?.cancel();
    _faces[p.id] = Timer(const Duration(milliseconds: 2600), () => state = state.copy(emoji: {...state.emoji}..remove(p.id)));
  }

  void _add(ChatLine l) {
    if (state.lines.any((x) => x.id == l.id)) return;
    final all = [...state.lines, l];
    state = state.copy(lines: all.length > 200 ? all.sublist(all.length - 200) : all);
  }

  void _onRoom(Json m) {
    final requests = [for (final q in m['micRequests'] as List? ?? const []) Map<String, dynamic>.from(q as Map)];
    bool has(String kind) => requests.any((q) => q['kind'] == kind && Person.of(q['user']).id == _uid);
    state = state.copy(
      room: roomOf(m), seats: seatsFrom(m['seats']), invited: has('invite'), asked: has('request'),
      requests: [for (final q in requests) if (q['kind'] == 'request') Person.of(q['user'])],
    );
    unawaited(_syncVoice());
    // The owner sits down on their own place, once.
    if (!_hostSeatTried && state.room!.hostId == _uid) {
      _hostSeatTried = true;
      final first = state.seats.firstOrNull;
      if (first != null && first.empty && !first.locked && state.seatOf(_uid) == null) unawaited(seat({'action': 'take', 'position': 1}).catchError((_) {}));
    }
  }

  Future<Json> _voicePass() async {
    try {
      final v = await _api.voice(arg.id);
      return {...v, 'agoraUid': v['uid']};
    } on AppError catch (e) {
      if (e.code == 'unavailable' && !_closed) state = state.copy(voiceOff: true);
      rethrow;
    }
  }

  Future<void> _syncVoice() async {
    if (_closed || state.voiceOff) return;
    final mine = state.seatOf(_uid);
    try {
      await _voice.setMuted(mine?.muted ?? true);
      await _voice.sync(speaker: mine != null);
    } catch (_) {
      // Voice.status shows the failure; chat and seats keep working.
    }
  }

  Future<void> retryVoice() {
    state = state.copy(voiceOff: false);
    return _syncVoice();
  }

  void _exit(String reason, [Object? error]) {
    _stop();
    unawaited(_voice.leave().catchError((_) {}));
    state = state.copy(left: reason, error: error);
  }

  Future<void> seat(Json action) async {
    final op = action['action'];
    if ((op == 'take' || op == 'request' || op == 'accept_invite') && !await _voice.askMicrophone()) throw const AppError('microphone', 'Allow the microphone in your phone settings to speak.');
    if (op == 'mute') unawaited(_voice.setMuted(true).catchError((_) {})); // silent at once, before the server answers
    await _api.seat(arg.id, action);
  }

  Future<void> say(String body) async => _add(ChatLine.of(await _api.say(arg.id, body)));

  Future<void> leave() async {
    _stop();
    await _api.leave(arg.id).catchError((_) {});
  }
}

final liveRoomProvider = NotifierProvider.autoDispose.family<LiveRoom, LiveState, ({String id, String? password})>(LiveRoom.new);
