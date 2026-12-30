import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/models.dart';
import '../../core/providers.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import 'boards.dart';

Map<String, (String, IconData, List<Color>)> gameKinds(BuildContext c) => {
  'ludo': (c.t.ludo, Icons.casino, const [Color(0xFF9A3B2B), Color(0xFF3B1410)]), 'cards': (c.t.rangCards, Icons.style, const [Color(0xFF115E67), Color(0xFF0B2230)]),
  'domino': (c.t.domino, Icons.view_module, const [Color(0xFF4A1D9E), Color(0xFF1C0B3D)]), 'truth': (c.t.truthDare, Icons.theater_comedy, const [Color(0xFF7A2E5C), Color(0xFF2A0E26)]),
};

class GamesLobby extends ConsumerWidget {
  const GamesLobby({super.key, this.roomId});
  final String? roomId;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t, kinds = gameKinds(context), uid = ref.watch(myUid);
    return MehfilPage(
      title: t.games,
      body: ListView(padding: const EdgeInsets.all(16), children: [
        Text(roomId == null ? t.gamesOpenHint : t.gamesRoomHint, style: const TextStyle(color: C.muted)), const SizedBox(height: 12),
        GridView.count(
          crossAxisCount: 2, shrinkWrap: true, physics: const NeverScrollableScrollPhysics(), mainAxisSpacing: 12, crossAxisSpacing: 12, childAspectRatio: 1.35,
          children: [
            for (final e in kinds.entries)
              Panel(
                gradient: LinearGradient(colors: e.value.$3, begin: Alignment.topLeft, end: Alignment.bottomRight),
                onTap: () => run(context, () async {
                  final r = await ref.read(backendProvider).call('createGame', {'kind': e.key, 'roomId': roomId});
                  if (context.mounted) unawaited(context.push('/game/${r['gameId']}'));
                }),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [Icon(e.value.$2, size: 36, color: C.gold), Text(e.value.$1, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600))]),
              ),
          ],
        ),
        Section(t.openTables),
        LiveList(
          shrink: true, padding: EdgeInsets.zero, empty: t.noTables,
          stream: () => ref.read(dbProvider).collection('games').where('roomId', isEqualTo: roomId, isNull: roomId == null ? true : null).where('status', isEqualTo: 'waiting').orderBy('createdAt', descending: true).limit(20).snapshots().map(docs),
          item: (c, d) => ListTile(
            contentPadding: EdgeInsets.zero, leading: Icon(kinds[d.s('kind')]?.$2, color: C.gold), title: Text(kinds[d.s('kind')]?.$1 ?? ''), subtitle: Text(d.l('uids').map((u) => Doc('', d.m('names')).sub(u).s('name')).join('، '), maxLines: 1),
            trailing: Text('${d.l('uids').length}/${d.i('max')}'),
            onTap: () => run(c, () async {
              if (!d.l('uids').contains(uid)) await ref.read(backendProvider).call('gameAction', {'gameId': d.id, 'op': 'join'});
              if (c.mounted) unawaited(c.push('/game/${d.id}'));
            }),
          ),
        ),
      ]),
    );
  }
}

class GameScreen extends ConsumerWidget {
  const GameScreen({super.key, required this.id});
  final String id;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t, uid = ref.watch(myUid), value = ref.watch(docProvider('games/$id')), g = value.value;
    if (g == null) return MehfilPage(title: t.games, body: Async(value, (_) => Empty(t.gameOver)));
    final uids = g.l('uids'), names = Doc('', g.m('names')), st = g.sub('state'), status = g.s('status');
    String name(String u) => names.sub(u).s('name');
    Future<void> act(String op, [Json? move]) => run(context, () => ref.read(backendProvider).call('gameAction', {'gameId': id, 'op': op, 'move': ?move}));
    final turnUid = status == 'playing' && st.l('players').isNotEmpty ? st.l('players')[st.i('turn')] : '', myTurn = turnUid == uid;
    List<String> hand() => ref.watch(docProvider('games/$id/hands/$uid')).value?.l('items') ?? const [];
    Future<void> leave() async {
      if (status == 'playing' && uids.contains(uid) && !await confirm(context, t.leaveGameTitle)) return;
      if (status != 'finished' && uids.contains(uid) && context.mounted) await act('leave');
      if (context.mounted) context.pop();
    }
    return PopScope(
      canPop: status == 'finished', onPopInvokedWithResult: (did, _) => did ? null : unawaited(leave()),
      child: MehfilPage(
        title: gameKinds(context)[g.s('kind')]?.$1,
        body: Column(children: [
          SizedBox(
            height: 78,
            child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 12), children: [
              for (final (i, u) in uids.indexed)
                SizedBox(width: 74, child: Column(children: [
                  Avatar(names.sub(u).s('photo'), name: name(u), size: 46, ring: u == turnUid ? C.gold : g.s('kind') == 'ludo' ? ludoColors[uids.length == 2 ? i * 2 : i] : C.line),
                  Text(name(u), maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 11.5, color: u == turnUid ? C.gold : C.muted)),
                ])),
            ]),
          ),
          Expanded(child: switch (status) {
            'waiting' => Center(child: Column(mainAxisSize: MainAxisSize.min, children: [
              Text(t.waitingPlayers(uids.length, g.i('max')), style: const TextStyle(color: C.muted)), const SizedBox(height: 16),
              if (g.s('ownerId') == uid) BusyButton(label: t.startGame, onPressed: uids.length < 2 ? null : () => act('start')) else const CircularProgressIndicator(),
            ])),
            'finished' => Center(child: Column(mainAxisSize: MainAxisSize.min, children: [
              const Icon(Icons.emoji_events, size: 72, color: C.gold), const SizedBox(height: 10),
              Text(st.s('winner').isEmpty ? t.gameDraw : t.winner(name(st.s('winner'))), style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w600)), const SizedBox(height: 16), FilledButton(onPressed: () => context.pop(), child: Text(t.back)),
            ])),
            _ => switch (g.s('kind')) {
              'ludo' => LudoTable(st, myTurn: myTurn, me: uid, move: (m) => act('move', m)), 'domino' => DominoTable(st, hand: hand(), myTurn: myTurn, move: (m) => act('move', m)),
              'cards' => CardsTable(st, hand: hand(), myTurn: myTurn, move: (m) => act('move', m)), _ => TruthTable(st, myTurn: myTurn, name: name(turnUid), move: (m) => act('move', m)),
            },
          }),
          if (status == 'playing') _TurnBar(text: myTurn ? t.yourTurn : t.turnOf(name(turnUid)), deadline: g.t('deadline'), canSkip: uids.contains(uid) && !myTurn, onSkip: () => act('timeout')),
        ]),
      ),
    );
  }
}

class _TurnBar extends StatefulWidget {
  const _TurnBar({required this.text, required this.deadline, required this.canSkip, required this.onSkip});
  final String text;
  final DateTime? deadline;
  final bool canSkip;
  final Future<void> Function() onSkip;
  @override
  State<_TurnBar> createState() => _TurnBarState();
}

class _TurnBarState extends State<_TurnBar> {
  late final Timer _t;
  @override
  void initState() {
    super.initState();
    _t = Timer.periodic(const Duration(seconds: 1), (_) => setState(() {}));
  }

  @override
  void dispose() {
    _t.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final left = widget.deadline?.difference(DateTime.now()).inSeconds ?? 0;
    return Container(
      color: C.night, padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
      child: Row(children: [Expanded(child: Text(widget.text, style: const TextStyle(fontWeight: FontWeight.w600))), if (left > 0) Text('${left}s', style: const TextStyle(color: C.gold)) else if (widget.canSkip) BusyButton(small: true, label: context.t.skipPlayer, onPressed: widget.onSkip)]),
    );
  }
}
