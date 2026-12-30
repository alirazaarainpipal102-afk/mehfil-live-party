import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/models.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import 'chance.dart' show PointsBar;
import 'games_api.dart';
import 'lobby.dart' show WaitingTable;
import 'patti_table.dart';
import 'play_api.dart';

/// The lobby of one kind of Teen Patti: Simple, Pro or Plus, each with its own table, boot and players.
class PattiLobbyScreen extends ConsumerStatefulWidget {
  const PattiLobbyScreen({super.key, required this.mode, this.roomId});
  final String mode;
  final String? roomId;
  @override
  ConsumerState<PattiLobbyScreen> createState() => _LobbyState();
}

class _LobbyState extends ConsumerState<PattiLobbyScreen> {
  late final Timer _timer;
  @override
  void initState() {
    super.initState();
    _timer = Timer.periodic(const Duration(seconds: 8), (_) => ModalRoute.of(context)?.isCurrent ?? false ? ref.invalidate(tablesProvider(widget.roomId)) : null);
  }

  @override
  void dispose() {
    _timer.cancel();
    super.dispose();
  }

  Future<void> _go(String id) async {
    await context.push('/game/$id');
    if (!mounted) return;
    ref.invalidate(playProvider);
    ref.invalidate(tablesProvider(widget.roomId));
  }

  Future<void> _begin({required bool quick}) => run(context, () async {
    final api = ref.read(gamesApi), language = context.urdu ? 'ur' : 'en';
    final table = quick ? await api.quick('teenpatti', widget.mode, language) : await api.open('teenpatti', widget.mode, language, roomId: widget.roomId);
    if (mounted) unawaited(_go(table.id));
  });

  @override
  Widget build(BuildContext context) {
    final t = context.t, home = ref.watch(gamesProvider), balance = ref.watch(playProvider).value?.i('balance');
    Widget page(Widget body) => MehfilPage(title: '${t.teenPatti} ${modeName(context, widget.mode)}', body: body);
    if (!home.hasValue) return page(home.hasError ? Empty(friendly(context, home.error!), icon: Icons.cloud_off, action: FilledButton(onPressed: () => ref.invalidate(gamesProvider), child: Text(t.retry))) : const Center(child: CircularProgressIndicator()));
    final m = [for (final g in home.value!.data['games'] as List? ?? const []) if ((g as Map)['game'] == 'teenpatti') for (final x in g['modes'] as List) if ((x as Map)['mode'] == widget.mode) Doc(widget.mode, Map<String, dynamic>.from(x))].firstOrNull;
    if (m == null) return page(Empty(t.errorGameClosed, icon: Icons.casino));
    final short = balance != null && balance < m.i('buyIn'), tables = [for (final x in ref.watch(tablesProvider(widget.roomId)).value ?? const <Doc>[]) if (x.s('game') == 'teenpatti' && x.s('mode') == widget.mode) x];
    return page(ListView(padding: const EdgeInsets.fromLTRB(16, 4, 16, 24), children: [
      SizedBox(height: 170, child: Center(child: AspectRatio(aspectRatio: 1.5, child: PattiSurface(widget.mode)))), const SizedBox(height: 14),
      Text(pattiLook(context, widget.mode).how, textAlign: TextAlign.center, style: const TextStyle(color: C.cream)),
      Text(t.bootIs(full(m.i('boot'))), textAlign: TextAlign.center, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700, color: C.gold)),
      Text('${t.bringsPoints(full(m.i('buyIn')))} ${t.playersRange(m.i('min'), m.i('max'))}', textAlign: TextAlign.center, style: const TextStyle(fontSize: 12.5, color: C.muted)), const SizedBox(height: 14),
      const PointsBar(), const SizedBox(height: 12),
      if (short) Panel(margin: const EdgeInsets.only(bottom: 12), child: Row(children: [const Icon(Icons.info_outline, color: C.danger), const SizedBox(width: 10), Expanded(child: Text(t.fewPointsFor(full(m.i('buyIn'))), style: const TextStyle(fontSize: 13)))])),
      if (widget.roomId == null) ...[BusyButton(label: t.playNow, icon: Icons.bolt, onPressed: short ? null : () => _begin(quick: true)), const SizedBox(height: 10)],
      BusyButton(label: t.openTable, outlined: widget.roomId == null, onPressed: short ? null : () => _begin(quick: false)),
      Section(t.openTables),
      if (tables.isEmpty) Text(t.noTables, style: const TextStyle(color: C.muted)) else for (final x in tables) WaitingTable(x, onTap: () => _go(x.id)),
      const SizedBox(height: 14), Text(t.howTeenPatti, style: const TextStyle(fontSize: 12.5, color: C.muted)), const SizedBox(height: 6), Text(t.playPointsNote, style: const TextStyle(fontSize: 12, color: C.muted)),
    ]));
  }
}
