import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/models.dart';
import '../../core/providers.dart';
import '../../core/services.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../home/rankings.dart' show boardPeriods;
import '../social/report.dart';

class FamiliesScreen extends ConsumerWidget {
  const FamiliesScreen({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t, my = ref.watch(me);
    return MehfilPage(
      title: t.families,
      fab: my.familyId.isEmpty ? FloatingActionButton.extended(onPressed: () => sheet<void>(context, const _Create()), icon: const Icon(Icons.add), label: Text(t.createFamily)) : null,
      body: LiveList(
        empty: t.noFamilies, padding: const EdgeInsets.fromLTRB(16, 8, 16, 90),
        stream: () => ref.read(dbProvider).collection('families').orderBy('exp', descending: true).limit(50).snapshots().map(docs),
        item: (c, d) => Panel(
          margin: const EdgeInsets.only(bottom: 10), onTap: () => c.push('/family/${d.id}'), gradient: d.id == my.familyId ? C.royal : null,
          child: Row(children: [
            _Crest(d.s('tag')), const SizedBox(width: 12),
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(d.s('name'), style: const TextStyle(fontWeight: FontWeight.w600)), Text(d.s('motto'), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: C.muted))])),
            Column(crossAxisAlignment: CrossAxisAlignment.end, children: [Text('${compact(d.i('exp'))} EXP', style: const TextStyle(color: C.gold, fontWeight: FontWeight.w600)), Text(t.memberCount(d.i('memberCount')), style: const TextStyle(fontSize: 12, color: C.muted))]),
          ]),
        ),
      ),
    );
  }
}

class _Crest extends StatelessWidget {
  const _Crest(this.tag);
  final String tag;
  @override
  Widget build(BuildContext context) => Container(
    width: 52, height: 52, alignment: Alignment.center, decoration: BoxDecoration(gradient: C.goldGradient, borderRadius: BorderRadius.circular(16)),
    child: FittedBox(child: Padding(padding: const EdgeInsets.all(6), child: Text(tag, style: const TextStyle(color: C.ink, fontWeight: FontWeight.w700)))),
  );
}

class _Create extends ConsumerStatefulWidget {
  const _Create();
  @override
  ConsumerState<_Create> createState() => _CreateState();
}

class _CreateState extends ConsumerState<_Create> {
  final _name = TextEditingController(), _tag = TextEditingController(), _motto = TextEditingController(), _id = newRequestId();
  @override
  void dispose() {
    for (final c in [_name, _tag, _motto]) {
      c.dispose();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final t = context.t, cost = ref.watch(settingsProvider).i('familyCreateCost');
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        TextField(controller: _name, maxLength: 24, decoration: InputDecoration(labelText: t.familyName)),
        TextField(controller: _tag, maxLength: 5, textCapitalization: TextCapitalization.characters, decoration: InputDecoration(labelText: t.familyTag, hintText: 'LHR')),
        TextField(controller: _motto, maxLength: 100, decoration: InputDecoration(labelText: t.motto)),
        Row(mainAxisAlignment: MainAxisAlignment.center, children: [Text('${t.cost}  '), Amount(cost)]), const SizedBox(height: 10),
        BusyButton(label: t.createFamily, onPressed: () async {
          final r = GoRouter.of(context), nav = Navigator.of(context);
          await run(context, () async {
            final f = await ref.read(backendProvider).call('createFamily', {'name': _name.text.trim(), 'tag': _tag.text.trim(), 'motto': _motto.text.trim(), 'requestId': _id});
            nav.pop();
            r.push('/family/${f['familyId']}').ignore();
          });
        }),
      ]),
    );
  }
}

class FamilyScreen extends ConsumerWidget {
  const FamilyScreen({super.key, required this.id});
  final String id;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t, uid = ref.watch(myUid), db = ref.read(dbProvider), value = ref.watch(docProvider('families/$id')), f = value.value, mine = ref.watch(docProvider('families/$id/members/$uid')).value;
    if (f == null) return MehfilPage(title: '', body: Async(value, (_) => Empty(t.errorNotFound)));
    final role = mine?.s('role') ?? '', officer = role == 'owner' || role == 'elder', s = ref.watch(settingsProvider), weekly = Doc('', f.m('weekly')).i(boardPeriods(DateTime.now()).week), goal = s.i('familyWeeklyGoal');
    Future<void> act(String op, [Json d = const {}, String? done]) => run(context, () => ref.read(backendProvider).call('familyAction', {'op': op, 'familyId': id, ...d}), done: done ?? t.done);
    final tabs = <String, Widget>{
      if (mine != null) t.chat: _FamilyChat(id),
      t.members: LiveList(
        empty: t.noOne, stream: () => db.collection('families/$id/members').orderBy('contribution', descending: true).limit(200).snapshots().map(docs),
        item: (c, d) => ListTile(
          contentPadding: EdgeInsets.zero, leading: Avatar(d.s('photo'), name: d.s('name')), title: Text(d.s('name')), subtitle: Text('${t.contribution} ${compact(d.i('contribution'))}'), onTap: () => c.push('/user/${d.id}'),
          trailing: Row(mainAxisSize: MainAxisSize.min, children: [
            if (d.s('role') != 'member') Pill(d.s('role') == 'owner' ? t.owner : t.elder, gold: d.s('role') == 'owner'),
            if (officer && d.id != uid && d.s('role') != 'owner') PopupMenuButton<String>(
              itemBuilder: (_) => [if (role == 'owner') PopupMenuItem(value: 'elder', child: Text(d.s('role') == 'elder' ? t.removeElder : t.makeElder)), PopupMenuItem(value: 'remove', child: Text(t.remove))],
              onSelected: (v) => act(v, {'targetUid': d.id, if (v == 'elder') 'on': d.s('role') != 'elder'}),
            ),
          ]),
        ),
      ),
      t.events: Column(children: [
        if (officer) Padding(padding: const EdgeInsets.only(top: 12), child: OutlinedButton.icon(onPressed: () async {
          final title = await ask(context, t.eventTitle, max: 60);
          if (title == null || title.isEmpty || !context.mounted) return;
          final day = await showDatePicker(context: context, firstDate: DateTime.now(), lastDate: DateTime.now().add(const Duration(days: 59)));
          if (day == null || !context.mounted) return;
          final time = await showTimePicker(context: context, initialTime: const TimeOfDay(hour: 21, minute: 0));
          if (time == null || !context.mounted) return;
          await act('event', {'title': title, 'startsAt': DateTime(day.year, day.month, day.day, time.hour, time.minute).millisecondsSinceEpoch});
        }, icon: const Icon(Icons.event), label: Text(t.addEvent))),
        Expanded(child: LiveList(empty: t.noEvents, stream: () => db.collection('families/$id/events').orderBy('startsAt', descending: true).limit(30).snapshots().map(docs), item: (_, d) => ListTile(leading: const Icon(Icons.event, color: C.gold), title: Text(d.s('title')), subtitle: Text(when(d.t('startsAt')))))),
      ]),
      if (officer) t.requests: LiveList(
        empty: t.noRequests, stream: () => db.collection('families/$id/requests').limit(100).snapshots().map(docs),
        item: (c, d) => ListTile(contentPadding: EdgeInsets.zero, leading: Avatar(d.s('photo'), name: d.s('name')), title: Text(d.s('name')), subtitle: Text('Lv.${d.i('level')}'), trailing: Row(mainAxisSize: MainAxisSize.min, children: [
          IconButton(tooltip: t.accept, onPressed: () => act('accept', {'targetUid': d.id}), icon: const Icon(Icons.check_circle, color: C.ok)), IconButton(tooltip: t.decline, onPressed: () => act('decline', {'targetUid': d.id}), icon: const Icon(Icons.cancel, color: C.danger)),
        ])),
      ),
    };
    return DefaultTabController(
      key: ValueKey(tabs.length), length: tabs.length,
      child: MehfilPage(
        title: f.s('name'),
        actions: [if (mine != null) IconButton(tooltip: t.leave, icon: const Icon(Icons.logout), onPressed: () async { if (await confirm(context, t.leaveFamilyTitle) && context.mounted) await act('leave'); })],
        body: Column(children: [
          Panel(
            margin: const EdgeInsets.symmetric(horizontal: 16), gradient: C.royal,
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [_Crest(f.s('tag')), const SizedBox(width: 12), Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(f.s('motto'), maxLines: 2), Text('${compact(f.i('exp'))} EXP · ${t.memberCount(f.i('memberCount'))}', style: const TextStyle(fontSize: 12, color: C.cream))]))]),
              const SizedBox(height: 12), Text('${t.weeklyGoal}: ${compact(weekly)} / ${compact(goal)}', style: const TextStyle(fontSize: 12)), const SizedBox(height: 6),
              LinearProgressIndicator(value: goal == 0 ? 0 : (weekly / goal).clamp(0, 1).toDouble(), color: C.gold, backgroundColor: Colors.black26, borderRadius: BorderRadius.circular(6)), const SizedBox(height: 10),
              if (mine != null) BusyButton(small: true, label: t.claimReward, onPressed: weekly >= goal && goal > 0 ? () => act('claim') : null)
              else if (ref.watch(me).familyId.isEmpty) BusyButton(small: true, label: t.joinFamily, onPressed: () => act('request', {}, t.requestSent)),
            ]),
          ),
          TabBar(isScrollable: true, tabAlignment: TabAlignment.start, tabs: [for (final k in tabs.keys) Tab(text: k)]),
          Expanded(child: TabBarView(children: tabs.values.toList())),
        ]),
      ),
    );
  }
}

class _FamilyChat extends ConsumerStatefulWidget {
  const _FamilyChat(this.id);
  final String id;
  @override
  ConsumerState<_FamilyChat> createState() => _FamilyChatState();
}

class _FamilyChatState extends ConsumerState<_FamilyChat> {
  final _c = TextEditingController();
  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final path = 'families/${widget.id}/messages', blocked = ref.watch(blocksProvider).value ?? const {};
    return Column(children: [
      Expanded(child: LiveList(
        reverse: true, empty: context.t.startChat, stream: () => ref.read(dbProvider).collection(path).orderBy('createdAt', descending: true).limit(100).snapshots().map(docs),
        item: (c, d) => blocked.contains(d.s('uid')) ? const SizedBox.shrink() : ListTile(contentPadding: EdgeInsets.zero, leading: Avatar(d.s('photo'), name: d.s('name'), size: 36), title: Text(d.s('name'), style: const TextStyle(fontSize: 12.5, color: C.violet)), subtitle: UserText(d.s('text'), style: const TextStyle(fontSize: 14, color: Colors.white)), onLongPress: () => reportDialog(c, ref, 'message', '$path/${d.id}')),
      )),
      Padding(padding: const EdgeInsets.all(10), child: Row(children: [
        Expanded(child: TextField(controller: _c, maxLength: 500, decoration: InputDecoration(hintText: context.t.typeMessage, counterText: ''))),
        IconButton(tooltip: context.t.send, icon: const Icon(Icons.send, color: C.gold), onPressed: () async {
          final u = ref.read(me), v = _c.text.trim();
          if (v.isEmpty) return;
          if (await run(context, () => postContent(ref, path, {'type': 'text', 'name': u.name, 'photo': u.photo, 'text': v}))) _c.clear();
        }),
      ])),
    ]);
  }
}
