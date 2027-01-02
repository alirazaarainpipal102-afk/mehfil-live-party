import 'dart:async';

import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api.dart';
import '../../core/models.dart';
import '../../core/widgets.dart';
import '../live/live_api.dart';
import '../people/people_api.dart';

Json _map(Object? v) => Map<String, dynamic>.from(v! as Map);
Doc _doc(Object? v) => Doc('${(v! as Map)['id'] ?? ''}', _map(v));
List<Doc> _docs(Object? v) => [for (final x in v as List? ?? const []) _doc(x)];

String gameName(BuildContext c, String game) => switch (game) { 'ludo' => c.t.ludo, 'trivia' => c.t.trivia, 'word' => c.t.wordGame, 'mini' => c.t.miniGames, 'teenpatti' => c.t.teenPatti, _ => c.t.games };
String modeName(BuildContext c, String mode) => switch (mode) {
  'classic' => c.t.modeClassic, 'quick' => c.t.modeQuick, 'easy' => c.t.modeEasy, 'hard' => c.t.modeHard, 'cards' => c.t.rangCards, 'domino' => c.t.domino, 'truth' => c.t.truthDare, 'carrom' => c.t.carrom, 'snakes' => c.t.snakes, 'tictac' => c.t.tictac, 'four' => c.t.four, 'rps' => c.t.rps, 'memory' => c.t.memoryGame, 'numbers' => c.t.numbersGame, 'tambola' => c.t.tambola, 'draughts' => c.t.draughts, 'shatranj' => c.t.shatranj, 'simple' => c.t.modeSimple, 'pro' => c.t.modePro, 'plus' => c.t.modePlus, _ => c.t.modeMixed,
};

/// "Ludo · Quick", or only the name of a mini game.
String playName(BuildContext c, String game, String mode) => game == 'mini' ? modeName(c, mode) : '${gameName(c, game)} · ${modeName(c, mode)}';

/// "+30", also inside Urdu, where the sign would otherwise change sides.
String plus(int n) => '\u2066+$n\u2069';
bool isQuiz(String game) => game == 'trivia' || game == 'word';

/// A table as the server lets me see it. Only the server knows the other hands and the coming answers.
class GameTable {
  GameTable(Object? v) : d = _doc(v), players = [for (final p in (v! as Map)['players'] as List) TablePlayer(_doc(p))], received = DateTime.now();
  final Doc d;
  final List<TablePlayer> players;
  final DateTime received;
  String get id => d.id;
  int get version => d.i('version');
  String get game => d.s('game');
  String get mode => d.s('mode');
  String get status => d.s('status');
  int get buyIn => d.i('buyIn');
  bool get sitting => d.b('sitting');
  Doc get state => d.sub('state');
  List<String> get hand => d.l('hand');

  /// When the turn, the question or the waiting ends, by this phone's clock.
  DateTime? get ends => d.data['remainingMs'] is num ? received.add(Duration(milliseconds: d.i('remainingMs'))) : null;
  String get turn => state.l('players').elementAtOrNull(state.i('turn')) ?? '';
  TablePlayer? player(String id) => players.where((p) => p.person.id == id).firstOrNull;
}

extension type TablePlayer(Doc d) {
  Person get person => Person.of(d.m('person'));
  bool get out => d.b('out');

  /// Null until the game is over, for those who left, and in games without a winner.
  int? get place => d.data['place'] is num ? d.i('place') : null;
  int get points => d.i('points');
  int get score => d.i('score');
}

/// Games and the blind box of server/.
class GamesApi {
  GamesApi(this._api);
  final Api _api;
  Future<Doc> home() async => _doc(await _api.call('GET', '/v1/games'));
  Future<List<Doc>> tables(String? roomId) async => _docs(await _api.call('GET', '/v1/games/tables${roomId == null ? '' : '?roomId=$roomId'}'));
  Future<List<Doc>> history() async => _docs(await _api.call('GET', '/v1/games/history'));
  Future<GameTable> open(String game, String mode, String language, {String? roomId}) async => GameTable(await _api.call('POST', '/v1/games/tables', {'game': game, 'mode': mode, 'language': language, 'roomId': ?roomId}));

  /// The next table that starts by itself.
  Future<GameTable> quick(String game, String mode, String language) async => GameTable(await _api.call('POST', '/v1/games/quick', {'game': game, 'mode': mode, 'language': language}));
  Future<GameTable> table(String id) async => GameTable(await _api.call('GET', '/v1/games/tables/$id'));
  Future<GameTable> join(String id) async => GameTable(await _api.call('POST', '/v1/games/tables/$id/join'));
  Future<GameTable> start(String id) async => GameTable(await _api.call('POST', '/v1/games/tables/$id/start'));
  Future<GameTable> move(String id, Json move) async => GameTable(await _api.call('POST', '/v1/games/tables/$id/move', move));
  Future<void> leave(String id) => _api.call('POST', '/v1/games/tables/$id/leave');
  Future<void> invite(String id, String friend) => _api.call('POST', '/v1/games/tables/$id/invite', {'userId': friend});
  Future<Doc> box() async => _doc(await _api.call('GET', '/v1/blind-box'));
  Future<Doc> openBox() async => _doc(await _api.call('POST', '/v1/blind-box/open'));
}

final gamesApi = Provider<GamesApi>((ref) => GamesApi(ref.watch(apiProvider)));
final gamesProvider = FutureProvider.autoDispose<Doc>((ref) => ref.watch(gamesApi).home());
final tablesProvider = FutureProvider.autoDispose.family<List<Doc>, String?>((ref, room) => ref.watch(gamesApi).tables(room));
final gameHistoryProvider = FutureProvider.autoDispose<List<Doc>>((ref) => ref.watch(gamesApi).history());
final blindBoxProvider = FutureProvider.autoDispose<Doc>((ref) => ref.watch(gamesApi).box());

/// One table, kept up to date by my own live connection. The server decides everything; this only shows it.
class TableControl extends Notifier<AsyncValue<GameTable>> {
  TableControl(this.id);
  final String id;
  Timer? _check;
  bool _closed = false;
  GamesApi get _api => ref.read(gamesApi);

  @override
  AsyncValue<GameTable> build() {
    ref.listen(mailbox, (_, _) {}); // keeps the connection open
    final live = ref.read(mailbox.notifier).events.listen((e) {
      if (e['type'] == 'game' && e['table'] is Map && (e['table'] as Map)['id'] == id) _show(GameTable(e['table']));
      if (e['type'] == 'ready') unawaited(reload());
    });
    ref.onDispose(() {
      _closed = true;
      _check?.cancel();
      unawaited(live.cancel());
    });
    unawaited(Future.microtask(reload));
    return const AsyncLoading();
  }

  void _show(GameTable t) {
    if (_closed || (state.value?.version ?? -1) > t.version) return; // an answer that was overtaken by a newer one
    state = AsyncData(t);
    _plan();
  }

  /// Nothing may depend on the live connection alone: asks again when something should have happened by now.
  void _plan() {
    _check?.cancel();
    final t = state.value;
    if (_closed || t == null || t.status == 'finished' || t.status == 'cancelled') return;
    final late = (t.ends?.difference(DateTime.now()) ?? Duration.zero) + const Duration(seconds: 3);
    final wait = t.status == 'waiting' && late > const Duration(seconds: 10) ? const Duration(seconds: 10) : late;
    _check = Timer(wait < const Duration(seconds: 3) ? const Duration(seconds: 3) : wait, reload);
  }

  Future<void> reload() async {
    try {
      _show(await _api.table(id));
    } catch (e, s) {
      if (_closed) return;
      state.hasValue ? _plan() : state = AsyncError(e, s);
    }
  }

  Future<void> retry() {
    state = const AsyncLoading();
    return reload();
  }

  Future<void> join() async => _show(await _api.join(id));
  Future<void> start() async => _show(await _api.start(id));
  Future<void> move(Json m) async => _show(await _api.move(id, m));
}

final tableProvider = NotifierProvider.autoDispose.family<TableControl, AsyncValue<GameTable>, String>(TableControl.new);
