import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/models.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../help/help_api.dart' show time;
import '../help/help_widgets.dart';
import '../live/live_api.dart';
import 'chance.dart';
import 'boards.dart' show DieFace;
import 'dishes.dart';
import 'games_api.dart';
import 'patti_table.dart';
import 'play_api.dart';

/// Icon, colours and the rules in one sentence. Mini games are shown by their mode.
({IconData icon, List<Color> colors, String how}) playLook(BuildContext c, String game, String mode) => switch (game == 'mini' ? mode : game) {
  'ludo' => (icon: Icons.casino, colors: const [Color(0xFF9A3B2B), Color(0xFF3B1410)], how: c.t.howLudo),
  'trivia' => (icon: Icons.lightbulb, colors: const [Color(0xFF8A6210), Color(0xFF2E1F06)], how: c.t.howTrivia),
  'word' => (icon: Icons.abc, colors: const [Color(0xFF1F6B45), Color(0xFF0A2618)], how: c.t.howWord),
  'cards' => (icon: Icons.style, colors: const [Color(0xFF115E67), Color(0xFF0B2230)], how: c.t.howCards),
  'domino' => (icon: Icons.view_module, colors: const [Color(0xFF4A1D9E), Color(0xFF1C0B3D)], how: c.t.howDomino),
  'carrom' => (icon: Icons.adjust, colors: const [Color(0xFF9A5A2A), Color(0xFF33190A)], how: c.t.howCarrom),
  'snakes' => (icon: Icons.stairs, colors: const [Color(0xFF2F7F46), Color(0xFF0B2A16)], how: c.t.howSnakes),
  'tictac' => (icon: Icons.tag, colors: const [Color(0xFF9C2F55), Color(0xFF2E0A1A)], how: c.t.howTictac),
  'four' => (icon: Icons.grid_on, colors: const [Color(0xFF2F5FC4), Color(0xFF0E1C45)], how: c.t.howFour),
  'rps' => (icon: Icons.content_cut, colors: const [Color(0xFF3B3FA0), Color(0xFF12103A)], how: c.t.howRps),
  'memory' => (icon: Icons.psychology, colors: const [Color(0xFF6A2FA0), Color(0xFF210D38)], how: c.t.howMemory),
  'numbers' => (icon: Icons.pin, colors: const [Color(0xFF1F6A7A), Color(0xFF0A2230)], how: c.t.howNumbers),
  'tambola' => (icon: Icons.confirmation_number, colors: const [Color(0xFFA0622A), Color(0xFF351B08)], how: c.t.howTambola),
  'draughts' => (icon: Icons.album, colors: const [Color(0xFF8A2433), Color(0xFF2A0A10)], how: c.t.howDraughts),
  'shatranj' => (icon: Icons.castle, colors: const [Color(0xFF4F4A63), Color(0xFF17141F)], how: c.t.howShatranj),
  'teenpatti' => (icon: Icons.chair, colors: const [Color(0xFF17613F), Color(0xFF07261A)], how: c.t.howTeenPatti),
  _ => (icon: Icons.theater_comedy, colors: const [Color(0xFF7A2E5C), Color(0xFF2A0E26)], how: c.t.howTruth),
};

/// All games, and the tables that wait for players. With a room: only tables of the people in it.
class GamesScreen extends ConsumerStatefulWidget {
  const GamesScreen({super.key, this.roomId});
  final String? roomId;
  @override
  ConsumerState<GamesScreen> createState() => _GamesState();
}

class _GamesState extends ConsumerState<GamesScreen> {
  late final Timer _timer;
  @override
  void initState() {
    super.initState();
    // Tables come and go quickly.
    _timer = Timer.periodic(const Duration(seconds: 8), (_) => ModalRoute.of(context)?.isCurrent ?? false ? _again() : null);
  }

  @override
  void dispose() {
    _timer.cancel();
    super.dispose();
  }

  void _again() {
    ref.invalidate(gamesProvider);
    ref.invalidate(playProvider);
    ref.invalidate(tablesProvider(widget.roomId));
  }

  Future<void> _reload() async {
    _again();
    await ref.read(gamesProvider.future).then<void>((_) {}, onError: (_) {});
  }

  Future<void> _go(String page) async {
    await context.push(page);
    if (mounted) _again();
  }

  Future<void> _choose(String game, List<Doc> modes, bool quiz) async {
    final id = await sheet<String>(context, _NewGame(game: game, modes: modes, quiz: quiz, roomId: widget.roomId));
    if (id != null && mounted) await _go('/game/$id');
  }

  @override
  Widget build(BuildContext context) {
    final t = context.t, inRoom = widget.roomId != null;
    return MehfilPage(title: t.games, actions: [
      IconButton(tooltip: t.playerRanking, onPressed: () => _go('/rankings?board=players'), icon: const Icon(Icons.leaderboard)),
      IconButton(tooltip: t.history, onPressed: () => _go('/games/history'), icon: const Icon(Icons.history)),
    ], body: Refreshed(value: ref.watch(gamesProvider), reload: _reload, builder: (home) {
      final current = home.data['current'] is Map ? home.sub('current') : null, tables = ref.watch(tablesProvider(widget.roomId));
      final games = [for (final g in home.data['games'] as List? ?? const []) Doc('', Map<String, dynamic>.from(g as Map))];
      final cards = [
        for (final g in games)
          if (g.s('game') == 'mini') for (final m in _modes(g)) (g.s('game'), [m]) else if (g.s('game') != 'teenpatti') (g.s('game'), _modes(g)),
      ];
      return ListView(padding: const EdgeInsets.fromLTRB(16, 0, 16, 24), children: [
        Text(inRoom ? t.gamesRoomHint : t.gamesFree, style: const TextStyle(color: C.muted, fontSize: 13)), const SizedBox(height: 12),
        if (current != null)
          Panel(margin: const EdgeInsets.only(bottom: 12), gradient: C.royal, onTap: () => _go('/game/${current.s('id')}'), child: Row(children: [
            const Icon(Icons.play_circle_fill, color: C.gold), const SizedBox(width: 10),
            Expanded(child: Text(t.backToTable(playName(context, current.s('game'), current.s('mode'))), style: const TextStyle(fontWeight: FontWeight.w600))),
          ])),
        if (home.b('blindBox') && !inRoom)
          Panel(margin: const EdgeInsets.only(bottom: 12), gradient: const LinearGradient(colors: [Color(0xFF8A5A0C), Color(0xFF3A2708)]), onTap: () => _go('/blind-box'), child: Row(children: [
            const Icon(Icons.redeem, color: C.cream, size: 30), const SizedBox(width: 12),
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(t.blindBox, style: const TextStyle(fontWeight: FontWeight.w600)), Text(t.boxDaily, style: const TextStyle(fontSize: 12, color: C.cream))])),
          ])),
        if (games.where((g) => g.s('game') == 'teenpatti').firstOrNull case final patti?) ...[
          Section(t.teenPatti),
          for (final m in _modes(patti)) PattiLobbyCard(m, onTap: () => _go('/patti/${m.id}${inRoom ? '?room=${widget.roomId}' : ''}')),
        ],
        if (games.isEmpty) Padding(padding: const EdgeInsets.symmetric(vertical: 40), child: Empty(t.gamesClosed, icon: Icons.casino)),
        GridView.count(crossAxisCount: 2, shrinkWrap: true, physics: const NeverScrollableScrollPhysics(), mainAxisSpacing: 12, crossAxisSpacing: 12, childAspectRatio: 1.35, children: [
          for (final (game, modes) in cards) _Card(game, modes, onTap: () => _choose(game, modes, isQuiz(game))),
        ]),
        if (ref.watch(playProvider).value case final play? when (play.data['games'] as List? ?? const []).isNotEmpty) ...[
          Section(t.chanceGames), const PointsBar(), const SizedBox(height: 12),
          GridView.count(crossAxisCount: 2, shrinkWrap: true, physics: const NeverScrollableScrollPhysics(), mainAxisSpacing: 12, crossAxisSpacing: 12, childAspectRatio: 1.35, children: [
            for (final x in play.data['games'] as List) _Chance('${(x as Map)['game']}', onTap: () => _go('/play/${x['game']}')),
          ]),
        ],
        Section(t.openTables),
        switch (tables) {
          AsyncValue(:final value?) when value.isEmpty => Text(t.noTables, style: const TextStyle(color: C.muted)),
          AsyncValue(:final value?) => Column(children: [for (final x in value) WaitingTable(x, onTap: () => _go('/game/${x.id}'))]),
          AsyncValue(:final error?) => Text(friendly(context, error), style: const TextStyle(color: C.muted)),
          _ => const Center(child: Padding(padding: EdgeInsets.all(12), child: CircularProgressIndicator())),
        },
      ]);
    }));
  }

  static List<Doc> _modes(Doc g) => [for (final m in g.data['modes'] as List? ?? const []) Doc('${(m as Map)['mode']}', {...Map<String, dynamic>.from(m), 'points': g.l('points'), 'counted': g.i('dailyCounted'), 'seconds': g.i('seconds')})];
}

class _Card extends StatelessWidget {
  const _Card(this.game, this.modes, {required this.onTap});
  final String game;
  final List<Doc> modes;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) {
    final look = playLook(context, game, modes.first.id), name = game == 'mini' ? modeName(context, modes.first.id) : gameName(context, game);
    return Panel(
      gradient: LinearGradient(colors: look.colors, begin: Alignment.topLeft, end: Alignment.bottomRight), onTap: onTap,
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
        Icon(look.icon, size: 34, color: C.gold),
        Flexible(child: FittedBox(fit: BoxFit.scaleDown, alignment: AlignmentDirectional.centerStart, child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(name, style: const TextStyle(fontWeight: FontWeight.w600)), Text(context.t.playersRange(modes.first.i('min'), modes.first.i('max')), style: const TextStyle(fontSize: 11.5, color: C.cream)),
        ]))),
      ]),
    );
  }
}

/// A game of chance, with its own picture.
class _Chance extends StatelessWidget {
  static const _looks = <String, ({List<Color> colors, IconData icon})>{
    'sher_baaz': (colors: [Color(0xFF9A5A14), Color(0xFF241022)], icon: Icons.compare_arrows), 'andar_bahar': (colors: [Color(0xFF1F6A7A), Color(0xFF0A2230)], icon: Icons.view_week), 'saat': (colors: [Color(0xFF274B8F), Color(0xFF0B1433)], icon: Icons.looks_one),
    'gaari': (colors: [Color(0xFF5A5F70), Color(0xFF1C1E27)], icon: Icons.directions_car_filled), 'ghora': (colors: [Color(0xFF4E8A3C), Color(0xFF1D3F1A)], icon: Icons.emoji_events),
  };
  const _Chance(this.game, {required this.onTap});
  final String game;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) {
    final t = context.t, cafe = game == 'teen_haath', how = switch (game) { 'lucky_wheel' => t.howWheel, 'dice' => t.howDice, 'sher_baaz' => t.howSher, 'andar_bahar' => t.howAndar, 'saat' => t.howSaat, 'phal' => t.howPhal, 'gaari' => t.howGaari, 'ghora' => t.howGhora, 'teen_haath' => t.howTeenHaath, 'dawat_line' => t.howLine, _ => t.howDawat };
    return Panel(
      gradient: LinearGradient(colors: cafe ? const [Color(0xFF17613F), Color(0xFF07261A)] : game == 'lucky_wheel' ? const [Color(0xFF3B3FA0), Color(0xFF12103A)] : game == 'dice' ? const [Color(0xFF8A1F4A), Color(0xFF2A0A18)] : _looks[game]?.colors ?? const [Color(0xFF8A3A12), Color(0xFF2E1006)], begin: Alignment.topLeft, end: Alignment.bottomRight), onTap: onTap, padding: const EdgeInsets.all(12),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
        SizedBox(height: 36, child: cafe ? const Icon(Icons.style, size: 34, color: C.gold) : game == 'lucky_wheel' ? const Icon(Icons.attractions, size: 36, color: C.gold) : game == 'dice' ? const Row(mainAxisSize: MainAxisSize.min, children: [DieFace(5, size: 30), SizedBox(width: 6), DieFace(2, size: 30)]) : _looks[game] != null ? Icon(_looks[game]!.icon, size: 36, color: C.gold) : Row(mainAxisSize: MainAxisSize.min, children: [for (final d in switch (game) { 'dawat' => const ['mango', 'jalebi'], 'phal' => const ['apple', 'grapes'], 'dawat_pro' => const ['sajji', 'biryani'], _ => const ['chai', 'chai', 'chai'] }) DishArt(d, size: 36)])),
        Text(chanceName(context, game), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600, height: 1.3)),
        Flexible(child: Text(how, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11, height: 1.25, color: C.cream))),
      ]),
    );
  }
}

/// A table that waits for players.
class WaitingTable extends StatelessWidget {
  const WaitingTable(this.table, {super.key, required this.onTap});
  final Doc table;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) {
    final people = [for (final p in table.data['players'] as List? ?? const []) Person.of(p)], game = table.s('game'), mode = table.s('mode');
    return ListTile(
      contentPadding: EdgeInsets.zero, onTap: onTap,
      leading: CircleAvatar(backgroundColor: C.card, child: Icon(playLook(context, game, mode).icon, color: C.gold)),
      title: Text('${playName(context, game, mode)}${isQuiz(game) ? ' · ${table.s('language') == 'ur' ? 'اردو' : 'English'}' : ''}', maxLines: 1, overflow: TextOverflow.ellipsis),
      subtitle: Text(people.map((p) => p.name).join(context.urdu ? '، ' : ', '), maxLines: 1, overflow: TextOverflow.ellipsis),
      trailing: Pill('${people.length}/${table.i('max')}', icon: Icons.person),
    );
  }
}

/// Chooses how to play. Closes with the id of the table.
class _NewGame extends ConsumerStatefulWidget {
  const _NewGame({required this.game, required this.modes, required this.quiz, this.roomId});
  final String game;
  final List<Doc> modes;
  final bool quiz;
  final String? roomId;
  @override
  ConsumerState<_NewGame> createState() => _NewGameState();
}

class _NewGameState extends ConsumerState<_NewGame> {
  late String _mode = widget.modes.first.id, _language = context.urdu ? 'ur' : 'en';

  Future<void> _begin({required bool quick}) async {
    await run(context, top: true, () async {
      final api = ref.read(gamesApi), nav = Navigator.of(context);
      final table = quick ? await api.quick(widget.game, _mode, _language) : await api.open(widget.game, _mode, _language, roomId: widget.roomId);
      if (mounted) nav.pop(table.id);
    });
  }

  @override
  Widget build(BuildContext context) {
    final t = context.t, look = playLook(context, widget.game, _mode), m = widget.modes.firstWhere((x) => x.id == _mode), points = m.l('points');
    return Padding(padding: const EdgeInsets.fromLTRB(20, 20, 20, 24), child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Row(children: [Icon(look.icon, color: C.gold, size: 30), const SizedBox(width: 10), Expanded(child: Text(widget.game == 'mini' ? modeName(context, _mode) : gameName(context, widget.game), style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600)))]),
      const SizedBox(height: 8), Text(look.how, style: const TextStyle(fontSize: 13, color: C.cream)),
      if (widget.game != 'mini') ...[const SizedBox(height: 12), Choices(options: {for (final x in widget.modes) x.id: modeName(context, x.id)}, value: _mode, onChanged: (v) => setState(() => _mode = v))],
      if (widget.game == 'ludo') Text(_mode == 'quick' ? t.howLudoQuick : t.howLudoClassic, style: const TextStyle(fontSize: 12, color: C.muted)),
      if (widget.quiz) ...[const SizedBox(height: 8), Choices(options: const {'en': 'English', 'ur': 'اردو'}, value: _language, onChanged: (v) => setState(() => _language = v))],
      const SizedBox(height: 12),
      if (_mode != 'truth' && points.length > 1) Text(t.pointsFor(points[0], points[1]), style: const TextStyle(fontSize: 12, color: C.muted)),
      const SizedBox(height: 14),
      if (widget.roomId == null) ...[
        BusyButton(label: t.playNow, icon: Icons.bolt, onPressed: () => _begin(quick: true)), const SizedBox(height: 4),
        Text(t.playNowHint, textAlign: TextAlign.center, style: const TextStyle(fontSize: 12, color: C.muted)), const SizedBox(height: 10),
      ],
      BusyButton(label: t.openTable, outlined: widget.roomId == null, onPressed: () => _begin(quick: false)),
    ]));
  }
}

class GameHistoryScreen extends ConsumerWidget {
  const GameHistoryScreen({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t;
    return MehfilPage(title: t.myGames, body: Refreshed(value: ref.watch(gameHistoryProvider), reload: () => ref.refresh(gameHistoryProvider.future).then<void>((_) {}, onError: (_) {}), builder: (list) => list.isEmpty ? emptyList(t.noGamesYet) : ListView(children: [
      for (final g in list)
        ListTile(
          onTap: () => context.push('/game/${g.id}'),
          leading: CircleAvatar(backgroundColor: C.card, child: Icon(playLook(context, g.s('game'), g.s('mode')).icon, color: g.i('place') == 1 && g.i('players') > 1 ? C.gold : C.muted)),
          title: Text(playName(context, g.s('game'), g.s('mode')), maxLines: 1, overflow: TextOverflow.ellipsis),
          subtitle: Text([when(time(g, 'finishedAt')), if (g.i('players') > 1 && g.i('place') > 0) t.eventPlace(g.i('place')), if (g.i('players') == 1) t.scoreIs(g.i('score'))].join(' · '), maxLines: 2),
          trailing: g.b('voided') ? Pill(t.voided) : g.i('points') > 0 ? Pill(plus(g.i('points')), icon: Icons.stars_rounded, gold: true) : null,
        ),
    ])));
  }
}
