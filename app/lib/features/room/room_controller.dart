import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/models.dart';
import '../../core/providers.dart';
import '../../core/services.dart';
import '../../core/voice.dart';

final roomProvider = Provider.autoDispose.family<Room?, String>((ref, id) {
  final d = ref.watch(docProvider('rooms/$id')).value;
  return d == null ? null : Room(d);
});

enum Phase { joining, inside, left }

class RoomState {
  const RoomState({this.phase = Phase.joining, this.seats = const [], this.invite, this.error, this.removed = false});
  final Phase phase;
  final List<Seat> seats;
  final int? invite;
  final Object? error;
  final bool removed;
  RoomState copy({Phase? phase, List<Seat>? seats, int? Function()? invite, Object? error, bool? removed}) => RoomState(
    phase: phase ?? this.phase, seats: seats ?? this.seats, invite: invite == null ? this.invite : invite(), error: error ?? this.error, removed: removed ?? this.removed,
  );
  Seat? seatOf(String uid) => seats.where((s) => s.uid == uid).firstOrNull;
}

/// Owns everything that lives as long as the user is in the room: membership, presence and audio.
class RoomController extends Notifier<RoomState> {
  RoomController(this.arg);
  final ({String id, String? password}) arg;
  final _subs = <StreamSubscription<Object?>>[];
  Timer? _beat;
  bool _closed = false;

  Backend get _api => ref.read(backendProvider);
  Voice get _voice => ref.read(voiceProvider);
  String get _uid => ref.read(myUid);

  @override
  RoomState build() {
    final voice = ref.read(voiceProvider), api = ref.read(backendProvider);
    ref.onDispose(() {
      final joined = !_closed;
      _stop();
      unawaited(voice.leave().catchError((_) {}));
      if (joined) unawaited(api.call('leaveRoom', {'roomId': arg.id}).then((_) {}, onError: (_) {}));
    });
    unawaited(Future.microtask(_join));
    return const RoomState();
  }

  void _stop() {
    _closed = true;
    _beat?.cancel();
    for (final s in _subs) {
      unawaited(s.cancel());
    }
    _subs.clear();
  }

  Future<void> _join() async {
    try {
      await _api.call('joinRoom', {'roomId': arg.id, if (arg.password != null) 'password': arg.password});
      if (!ref.mounted) return;
      final db = ref.read(dbProvider), member = db.doc('room_members/${arg.id}/members/$_uid');
      _voice.tokenSource = () => _api.call('agoraToken', {'roomId': arg.id});
      _subs
        ..add(db.doc('room_seats/${arg.id}').snapshots().listen((s) => _onSeats(seatsOf(Doc.of(s))), onError: (_) {}))
        ..add(member.snapshots().listen(_onMember, onError: (_) {}))
        ..add(db.doc('rooms/${arg.id}').snapshots().listen((s) => _onRoom(Room(Doc.of(s))), onError: (_) {}));
      _beat = Timer.periodic(const Duration(seconds: 60), (_) => unawaited(member.update({'lastSeen': FieldValue.serverTimestamp()}).catchError((_) {})));
      state = state.copy(phase: Phase.inside);
    } catch (e) {
      _closed = true;
      if (ref.mounted) state = state.copy(phase: Phase.left, error: e);
    }
  }

  void _onSeats(List<Seat> seats) {
    if (!ref.mounted) return;
    state = state.copy(seats: seats);
    final mine = state.seatOf(_uid);
    unawaited(_syncVoice(mine));
  }

  Future<void> _syncVoice(Seat? mine) async {
    try {
      await _voice.setMuted(mine?.muted ?? true);
      await _voice.sync(speaker: mine != null);
    } catch (_) {
      // Voice.status shows the failure; chat, seats and gifts keep working.
    }
  }

  Future<void> retryVoice() => _syncVoice(state.seatOf(_uid));

  void _onMember(DocumentSnapshot<Json> s) {
    if (!ref.mounted || s.metadata.isFromCache) return;
    if (!s.exists) return _exit(removed: true);
    final i = s.data()?['seatInvite'];
    state = state.copy(invite: () => i is int ? i : null);
  }

  void _onRoom(Room r) {
    if (!ref.mounted) return;
    if (!r.live) return _exit(removed: true);
    // The person who started a track plays it into the channel for everyone.
    final song = [r.karaoke, r.music].nonNulls.where((m) => m.s('uid') == _uid).firstOrNull;
    unawaited(_voice.playTrack(song?.s('url')).catchError((_) {}));
  }

  void _exit({bool removed = false}) {
    _stop();
    state = state.copy(phase: Phase.left, removed: removed);
  }

  Future<void> seat(String op, [Json data = const {}]) async {
    if (op == 'take' && !await _voice.askMicrophone()) throw const AppError('microphone', 'Microphone permission is needed to speak.');
    if (op == 'mute') unawaited(_voice.setMuted(data['muted'] == true).catchError((_) {})); // instant feedback
    await _api.call('seatAction', {'roomId': arg.id, 'op': op, ...data});
  }

  Future<void> leave() async {
    _stop();
    await _api.call('leaveRoom', {'roomId': arg.id}).then((_) {}, onError: (_) {});
  }
}

final roomControllerProvider = NotifierProvider.autoDispose.family<RoomController, RoomState, ({String id, String? password})>(RoomController.new);
