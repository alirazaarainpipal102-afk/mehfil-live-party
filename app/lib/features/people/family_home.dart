import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/models.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import 'families.dart' show changeFamily;
import 'people_api.dart';

/// The colours of a family's level: bronze, silver, gold, royal, and the last level.
List<Color> levelColors(int level) => switch (level) {
  < 5 => const [Color(0xFFFFDCC2), Color(0xFFD08B5B), Color(0xFF7C4522)],
  < 10 => const [Color(0xFFFFFFFF), Color(0xFFC3CBDA), Color(0xFF7D879C)],
  < 20 => const [Color(0xFFFFF1C2), Color(0xFFF3C04B), Color(0xFFA86E0C)],
  < 30 => const [Color(0xFFE9D5FF), Color(0xFFB48CFF), Color(0xFF7B3FF2)],
  _ => const [Color(0xFFFFF1C2), Color(0xFFFF9EC4), Color(0xFFB48CFF)],
};

/// The badge of a family's level, for lists and beside its name.
class FamilyLevel extends StatelessWidget {
  const FamilyLevel(this.level, {super.key});
  final int level;
  @override
  Widget build(BuildContext context) => level < 1 ? const SizedBox.shrink() : Semantics(
    label: context.t.familyLevel(level), excludeSemantics: true,
    child: Container(
      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2), decoration: BoxDecoration(gradient: LinearGradient(colors: levelColors(level), begin: Alignment.topLeft, end: Alignment.bottomRight), borderRadius: BorderRadius.circular(20)),
      child: Row(mainAxisSize: MainAxisSize.min, children: [Icon(level >= 20 ? Icons.workspace_premium : Icons.shield, size: 11, color: C.ink), const SizedBox(width: 3), Text('Lv.$level', style: const TextStyle(fontSize: 10.5, fontWeight: FontWeight.w700, color: C.ink))]),
    ),
  );
}

/// How far the family is on the way to its next level.
class FamilyProgress extends StatelessWidget {
  const FamilyProgress(this.f, {super.key});
  final Doc f;
  @override
  Widget build(BuildContext context) {
    final t = context.t, level = f.i('level'), points = f.i('points'), from = f.i('levelAt'), next = f.data['nextAt'] as int?;
    if (level < 1) return const SizedBox.shrink();
    final colors = levelColors(level);
    return Panel(padding: const EdgeInsets.all(12), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Row(children: [
        FamilyLevel(level), const SizedBox(width: 8), Expanded(child: Text(t.familyLevel(level), style: const TextStyle(fontWeight: FontWeight.w600))),
        IconButton(tooltip: t.familyTasks, visualDensity: VisualDensity.compact, icon: const Icon(Icons.info_outline, size: 18, color: C.muted), onPressed: () => sheet<void>(context, Padding(padding: const EdgeInsets.fromLTRB(24, 4, 24, 28), child: Text(t.familyLevelNote, textAlign: TextAlign.center)))),
      ]),
      const SizedBox(height: 4),
      _Bar(next == null ? 1 : (points - from) / (next - from), colors),
      const SizedBox(height: 6),
      Text(next == null ? t.familyLevelTop(full(points)) : t.familyLevelNext(full(points), full(next)), style: const TextStyle(fontSize: 12, color: C.muted)),
    ]));
  }
}

class _Bar extends StatelessWidget {
  const _Bar(this.part, this.colors);
  final double part;
  final List<Color> colors;
  @override
  Widget build(BuildContext context) => Container(
    height: 7, width: double.infinity, alignment: AlignmentDirectional.centerStart, decoration: BoxDecoration(color: C.line, borderRadius: BorderRadius.circular(9)),
    child: FractionallySizedBox(widthFactor: part.clamp(0, 1).toDouble(), child: DecoratedBox(decoration: BoxDecoration(gradient: LinearGradient(colors: colors.skip(1).toList().reversed.toList()), borderRadius: BorderRadius.circular(9)), child: const SizedBox(height: 7, width: double.infinity))),
  );
}

/// The family's own voice room. The leader makes it; any member opens it.
class FamilyRoom extends ConsumerWidget {
  const FamilyRoom(this.f, {super.key, required this.open});
  final Doc f;
  final bool open;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t, role = f.s('myRole'), room = f.data['room'] is Map ? Doc('', f.m('room')) : null, private = room?.s('visibility') == 'invite';
    if (!open || (room == null ? role.isEmpty : role.isEmpty && (private || room.s('status') != 'live'))) return const SizedBox.shrink();
    final online = room?.i('online') ?? 0;
    return Panel(
      margin: const EdgeInsets.only(top: 12), padding: const EdgeInsets.all(12), gradient: room == null ? null : C.royal, onTap: room == null ? null : () => context.push('/room/${room.s('id')}'),
      child: Row(children: [
        Icon(Icons.mic, color: room == null ? C.muted : C.gold), const SizedBox(width: 12),
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [Flexible(child: Text(t.familyRoom, style: const TextStyle(fontWeight: FontWeight.w600))), if (private) Padding(padding: const EdgeInsetsDirectional.only(start: 6), child: Tooltip(message: t.familyRoomMembers, child: const Icon(Icons.lock, size: 14, color: C.cream)))]),
          Text(room == null ? (role == 'owner' ? t.familyRoomMakeBody : t.familyRoomNone) : online > 0 ? t.familyRoomOnline(online) : t.familyRoomQuiet, style: TextStyle(fontSize: 12, color: room == null ? C.muted : C.cream)),
        ])),
        const SizedBox(width: 8),
        if (room != null) const Icon(Icons.chevron_right, color: C.cream)
        else if (role == 'owner') IconButton.filled(tooltip: t.familyRoomMake, icon: const Icon(Icons.add), onPressed: () => sheet<void>(context, _MakeRoom(f.s('id')))),
      ]),
    );
  }
}

class _MakeRoom extends ConsumerStatefulWidget {
  const _MakeRoom(this.id);
  final String id;
  @override
  ConsumerState<_MakeRoom> createState() => _MakeRoomState();
}

class _MakeRoomState extends ConsumerState<_MakeRoom> {
  String _who = 'invite';
  @override
  Widget build(BuildContext context) {
    final t = context.t;
    return Padding(padding: const EdgeInsets.fromLTRB(20, 0, 20, 24), child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Text(t.familyRoom, textAlign: TextAlign.center, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700)), const SizedBox(height: 6),
      Text(t.familyRoomMakeBody, textAlign: TextAlign.center, style: const TextStyle(fontSize: 13, color: C.muted)),
      Section(t.privacy), Choices(options: {'invite': t.familyRoomMembers, 'public': t.familyRoomAll}, value: _who, onChanged: (v) => setState(() => _who = v)),
      const SizedBox(height: 16),
      BusyButton(label: t.familyRoomMake, onPressed: () async {
        final router = GoRouter.of(context), nav = Navigator.of(context);
        var room = '';
        if (!await changeFamily(context, ref, (api) async => room = await api.openFamilyRoom(widget.id, everybody: _who == 'public'))) return;
        nav.pop();
        unawaited(router.push('/room/$room'));
      }),
    ]));
  }
}

/// What the family does together today and this week, and checking in.
class FamilyTasks extends ConsumerWidget {
  const FamilyTasks(this.id, {super.key});
  final String id;

  static (IconData, String) _words(BuildContext c, String key, int n) => switch (key) {
    'checkin' => (Icons.event_available, c.t.familyTaskCheckin(n)), 'checkin_week' => (Icons.date_range, c.t.familyTaskCheckinWeek(n)), 'chat' => (Icons.forum_outlined, c.t.familyTaskChat(n)), 'room' => (Icons.meeting_room_outlined, c.t.familyTaskRoom(n)),
    'mic' || 'mic_week' => (Icons.mic_none, c.t.familyTaskMic(n)), 'gifts_week' => (Icons.card_giftcard, c.t.familyTaskGifts(n)), _ => (Icons.task_alt, key),
  };

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t, d = ref.watch(familyTasksProvider(id)).value;
    if (d == null) return const SizedBox.shrink();
    final all = [for (final x in d.data['tasks'] as List) Doc('', Map<String, dynamic>.from(x as Map))], here = d.b('checkedIn');
    Widget row(Doc x) {
      final (icon, words) = _words(context, x.s('key'), x.i('goal'));
      final done = x.i('done').clamp(0, x.i('goal')), ready = x.i('done') >= x.i('goal'), taken = x.b('collected');
      return Padding(padding: const EdgeInsets.symmetric(vertical: 8), child: Row(children: [
        Icon(icon, size: 20, color: taken ? C.ok : ready ? C.gold : C.violet), const SizedBox(width: 10),
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(words, style: const TextStyle(fontSize: 13)), const SizedBox(height: 5),
          _Bar(done / x.i('goal'), taken || ready ? const [C.ok, C.ok, C.ok] : const [C.violet, C.violet, C.purple]), const SizedBox(height: 3),
          Text('\u2066${full(done)} / ${full(x.i('goal'))}\u2069', style: const TextStyle(fontSize: 11, color: C.muted)),
        ])),
        const SizedBox(width: 10),
        if (taken) Tooltip(message: t.collectedDone, child: const Icon(Icons.check_circle, color: C.ok))
        else if (ready) SizedBox(width: 104, child: BusyButton(small: true, label: t.collectPoints(x.i('points')), onPressed: () async {
          var level = 0;
          if (!await changeFamily(context, ref, (api) async { final r = await api.collect(id, x.s('key')); if (r.levelUp) level = r.level; }) || !context.mounted) return;
          toast(context, level > 0 ? t.familyLevelUp(level) : t.collectedToast(x.i('points')));
        }))
        else Text('+${x.i('points')}', textDirection: TextDirection.ltr, style: const TextStyle(fontWeight: FontWeight.w600, color: C.gold)),
      ]));
    }

    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Section(t.familyTasks),
      BusyButton(small: true, outlined: here, label: here ? t.familyCheckedIn : t.familyCheckIn, onPressed: here ? null : () => changeFamily(context, ref, (api) => api.checkIn(id), done: t.familyCheckedIn)),
      const SizedBox(height: 10),
      Panel(padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        for (final (per, name) in [('day', t.daily), ('week', t.weekly)])
          if (all.any((x) => x.s('per') == per)) ...[Padding(padding: const EdgeInsets.only(top: 6), child: Text(name, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: C.cream))), for (final x in all) if (x.s('per') == per) row(x)],
        Padding(padding: const EdgeInsets.symmetric(vertical: 6), child: Text(t.tasksEnd, style: const TextStyle(fontSize: 11.5, color: C.muted))),
      ])),
    ]);
  }
}
