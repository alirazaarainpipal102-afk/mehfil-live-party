import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/models.dart';
import '../../core/providers.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';

/// Board keys use Pakistan time and Monday-based weeks, exactly like the server.
({String day, String week}) boardPeriods(DateTime now) {
  final pk = now.toUtc().add(const Duration(hours: 5));
  String f(DateTime d) => '${d.year}-${'${d.month}'.padLeft(2, '0')}-${'${d.day}'.padLeft(2, '0')}';
  return (day: f(pk), week: 'w${f(pk.subtract(Duration(days: pk.weekday - 1)))}');
}

class RankingsScreen extends ConsumerStatefulWidget {
  const RankingsScreen({super.key});
  @override
  ConsumerState<RankingsScreen> createState() => _RankingsState();
}

class _RankingsState extends ConsumerState<RankingsScreen> {
  bool _weekly = false;
  @override
  Widget build(BuildContext context) {
    final t = context.t, p = boardPeriods(DateTime.now());
    final boards = {'gifters': t.topGifters, 'hosts': t.topHosts, 'rooms': t.topRooms, 'families': t.families};
    return DefaultTabController(
      length: boards.length,
      child: MehfilPage(
        title: t.rankings,
        bottom: TabBar(isScrollable: true, tabAlignment: TabAlignment.start, tabs: [for (final b in boards.values) Tab(text: b)]),
        body: Column(children: [
          Padding(padding: const EdgeInsets.all(12), child: Choices(options: {'d': t.daily, 'w': t.weekly}, value: _weekly ? 'w' : 'd', onChanged: (v) => setState(() => _weekly = v == 'w'))),
          Expanded(
            child: TabBarView(children: [
              for (final kind in boards.keys) _Board('${kind}_${_weekly ? 'weekly_${p.week}' : 'daily_${p.day}'}', kind, key: ValueKey('$kind$_weekly')),
            ]),
          ),
        ]),
      ),
    );
  }
}

class _Board extends ConsumerWidget {
  const _Board(this.id, this.kind, {super.key});
  final String id, kind;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    var rank = 0;
    final order = <String, int>{};
    return LiveList(
      stream: () => ref.read(dbProvider).collection('leaderboards/$id/entries').orderBy('score', descending: true).limit(50).snapshots().map((q) {
        final l = docs(q);
        rank = 0;
        order..clear()..addEntries(l.map((d) => MapEntry(d.id, ++rank)));
        return l;
      }),
      empty: context.t.noRankings,
      item: (c, Doc d) {
        final n = order[d.id] ?? 0, top = n <= 3;
        return Panel(
          margin: const EdgeInsets.only(bottom: 8), padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10), gradient: n == 1 ? C.royal : null,
          onTap: kind == 'gifters' || kind == 'hosts' ? () => c.push('/user/${d.id}') : kind == 'families' ? () => c.push('/family/${d.id}') : null,
          child: Row(children: [
            SizedBox(width: 34, child: top ? Icon(Icons.workspace_premium, color: [C.gold, const Color(0xFFC9D3E6), const Color(0xFFCF8B52)][n - 1]) : Text('$n', textAlign: TextAlign.center, style: const TextStyle(color: C.muted))),
            const SizedBox(width: 8),
            Avatar(d.s('photo'), name: d.s('name'), size: 42, ring: top ? C.gold : null),
            const SizedBox(width: 12),
            Expanded(child: Text(d.s('name'), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600))),
            Amount(d.i('score'), diamond: kind == 'hosts'),
          ]),
        );
      },
    );
  }
}
