import 'dart:async';

import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api.dart';
import '../../core/models.dart';
import '../../core/services.dart';
import '../../core/widgets.dart';
import '../people/people_api.dart' show newUuid;

Json _map(Object? v) => Map<String, dynamic>.from(v! as Map);
String chanceName(BuildContext c, String game) => switch (game) { 'lucky_wheel' => c.t.luckyWheel, 'dice' => c.t.diceGame, 'sher_baaz' => c.t.sherBaaz, 'andar_bahar' => c.t.andarBahar, 'saat' => c.t.saatGame, 'phal' => c.t.phalChakkar, 'gaari' => c.t.gaariRace, 'ghora' => c.t.ghoraRace, 'teen_haath' => c.t.teenHaath, 'dawat' => c.t.dawat, 'dawat_pro' => c.t.dawatPro, _ => c.t.dawatLine };

/// Games of chance with free play points. They have nothing to do with coins.
class PlayApi {
  PlayApi(this._api);
  final Api _api;
  Future<Doc> home() async => Doc('', _map(await _api.call('GET', '/v1/play')));
  Future<void> daily() => _api.call('POST', '/v1/play/daily');
  Future<Round> round(String game) async => Round(_map(await _api.call('GET', '/v1/play/rounds/$game')));
  Future<Round> bet(String game, int number, String spot, int amount, String requestId) async =>
      Round(_map(await _api.call('POST', '/v1/play/rounds/$game/bets', {'number': number, 'spot': spot, 'amount': amount, 'requestId': requestId})));
  Future<Doc> line() async => Doc('', _map(await _api.call('GET', '/v1/play/line')));
  Future<Doc> spin(int amount, int lines, String requestId) async => Doc('', _map(await _api.call('POST', '/v1/play/line', {'amount': amount, 'lines': lines, 'requestId': requestId})));
}

final playApi = Provider<PlayApi>((ref) => PlayApi(ref.watch(apiProvider)));
final playProvider = FutureProvider.autoDispose<Doc>((ref) => ref.watch(playApi).home());
final lineProvider = FutureProvider.autoDispose<Doc>((ref) => ref.watch(playApi).line());

/// One round as the server tells it. The result is only there once nobody can choose any more.
class Round {
  Round(Json data) : d = Doc('', data), received = DateTime.now();
  final Doc d;
  final DateTime received;
  int get number => d.i('number');
  bool get open => d.s('phase') == 'open';
  DateTime get ends => received.add(Duration(milliseconds: d.i('remainingMs')));
  int get balance => d.i('balance');
  List<Spot> get spots => [for (final s in d.data['spots'] as List? ?? const []) Spot(Doc('${(s as Map)['id']}', _map(s)))];
  Map<String, int> amounts(String k) => {for (final e in d.m(k).entries) e.key: (e.value as num).toInt()};
  List<String> get winners => d.sub('result').l('win');
  Doc get show => d.sub('result').sub('show');
  int get won => d.i('won');
}

extension type Spot(Doc d) {
  String get id => d.id;
  int get pay => d.i('pay');
  double get chance => (d.data['chance'] as num? ?? 0).toDouble();

  /// "×5" or "×2.9".
  String get times => '\u2066×${(pay / 100).toString().replaceFirst(RegExp(r'\.0$'), '')}\u2069';
}

String percent(double chance) => '\u2066${(chance * 100).toStringAsFixed(chance < .001 ? 3 : 2).replaceFirst(RegExp(r'\.?0+$'), '')}%\u2069';

/// Follows the rounds of one game: asks again when choosing ends, when the next round opens, and now and then in between.
class RoundControl extends Notifier<AsyncValue<Round>> {
  RoundControl(this.game);
  final String game;
  Timer? _next;
  bool _closed = false;
  Future<void> _last = Future.value();

  @override
  AsyncValue<Round> build() {
    ref.onDispose(() {
      _closed = true;
      _next?.cancel();
    });
    unawaited(Future.microtask(reload));
    return const AsyncLoading();
  }

  void _show(Round r) {
    final now = state.value;
    if (_closed || (now != null && (r.number < now.number || (r.number == now.number && r.open && !now.open)))) return;
    state = AsyncData(r);
    _plan();
  }

  void _plan() {
    _next?.cancel();
    final r = state.value;
    if (_closed || r == null) return;
    final left = r.ends.difference(DateTime.now()) + const Duration(milliseconds: 250), often = Duration(seconds: r.open ? 4 : 20);
    _next = Timer(left < const Duration(milliseconds: 500) ? const Duration(milliseconds: 500) : left < often ? left : often, reload);
  }

  Future<void> reload() async {
    try {
      _show(await ref.read(playApi).round(game));
    } catch (e, s) {
      if (_closed) return;
      if (state.hasValue && e is AppError && const ['offline', 'unavailable'].contains(e.code)) {
        _next = Timer(const Duration(seconds: 3), reload);
      } else {
        state = AsyncError(e, s);
      }
    }
  }

  Future<void> retry() {
    state = const AsyncLoading();
    return reload();
  }

  /// Quick taps are sent one after another, each once.
  Future<void> bet(String spot, int amount) {
    final number = state.value!.number, id = newUuid();
    final mine = _last.then((_) async => _show(await ref.read(playApi).bet(game, number, spot, amount, id)));
    _last = mine.then((_) {}, onError: (_) {});
    return mine;
  }
}

final roundProvider = NotifierProvider.autoDispose.family<RoundControl, AsyncValue<Round>, String>(RoundControl.new);
