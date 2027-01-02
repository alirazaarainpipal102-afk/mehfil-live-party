import 'dart:async';

import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/models.dart';
import '../../core/providers.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../help/help_widgets.dart';
import '../help/reports.dart';
import '../help/help_api.dart' show choosePicture;
import '../live/live_api.dart';
import 'chats.dart';
import 'family_home.dart';
import 'people.dart';
import 'people_api.dart';

/// Runs a change to a family and lets open pages load again.
Future<bool> changeFamily(BuildContext context, WidgetRef ref, Future<void> Function(PeopleApi) f, {String? done}) {
  final mail = ref.read(mailbox.notifier), api = ref.read(peopleApi);
  return run(context, () async {
    await f(api);
    mail.changed(families: true, chats: true);
  }, done: done);
}

/// Finding a family, my own, and my invitations.
class FamilyListScreen extends ConsumerStatefulWidget {
  const FamilyListScreen({super.key});
  @override
  ConsumerState<FamilyListScreen> createState() => _FamilyListState();
}

class _FamilyListState extends ConsumerState<FamilyListScreen> {
  final _search = TextEditingController();
  String _q = '';
  Timer? _wait;
  @override
  void dispose() {
    _wait?.cancel();
    _search.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final t = context.t, v = ref.watch(mailbox.select((m) => m.families)), mine = ref.watch(myFamilyProvider).value;
    return MehfilPage(
      title: t.families,
      actions: [TextButton.icon(onPressed: () => context.push('/families/ranking'), icon: const Icon(Icons.emoji_events_outlined), label: Text(t.rankings))],
      fab: mine != null && mine.family == null ? FloatingActionButton.extended(backgroundColor: C.gold, foregroundColor: C.ink, onPressed: () => sheet<void>(context, const FamilyForm()), icon: const Icon(Icons.add), label: Text(t.createFamily)) : null,
      body: Column(children: [
        Padding(padding: const EdgeInsets.fromLTRB(16, 4, 16, 8), child: TextField(
          controller: _search, maxLength: 30, textInputAction: TextInputAction.search,
          decoration: InputDecoration(hintText: t.searchFamilies, prefixIcon: const Icon(Icons.search), counterText: ''),
          onChanged: (x) { _wait?.cancel(); _wait = Timer(const Duration(milliseconds: 400), () => setState(() => _q = x.trim())); },
        )),
        Expanded(child: PagedList(
          version: (v, _q), load: (o) => ref.read(peopleApi).families(_q, o), empty: t.noFamilies, padding: const EdgeInsets.fromLTRB(16, 0, 16, 90),
          onRefresh: () => ref.invalidate(myFamilyProvider),
          header: [
            if (mine != null && _q.isEmpty) ...[
              if (mine.family case final f?) ...[Section(t.myFamily), FamilyCard(f, mine: true)],
              for (final p in mine.pending) _Pending(p),
              Section(t.families),
            ],
          ],
          item: (_, m) => m['id'] == mine?.family?.id && _q.isEmpty ? const SizedBox.shrink() : FamilyCard(familyOf(m)),
        )),
      ]),
    );
  }
}

class FamilyCard extends StatelessWidget {
  const FamilyCard(this.f, {super.key, this.mine = false});
  final Doc f;
  final bool mine;
  @override
  Widget build(BuildContext context) => Panel(
    margin: const EdgeInsets.only(bottom: 10), padding: const EdgeInsets.all(12), gradient: mine ? C.royal : null, onTap: () => context.push('/family/${f.id}'),
    child: Row(children: [
      Crest(f.s('tag'), logo: f.s('logoUrl')), const SizedBox(width: 12),
      Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [Flexible(child: Text(f.s('name'), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600))), const SizedBox(width: 6), FamilyLevel(f.i('level'))]),
        Text('${context.t.memberCount(f.i('members'))} · ${joinModes(context)[f.s('joinMode')]}', maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12, color: mine ? C.cream : C.muted)),
      ])),
      const Icon(Icons.chevron_right, color: C.muted),
    ]),
  );
}

Map<String, String> joinModes(BuildContext c) => {'open': c.t.joinOpen, 'request': c.t.joinRequest, 'invite': c.t.inviteOnly};

/// An invitation, or my own request that is still waiting.
class _Pending extends ConsumerWidget {
  const _Pending(this.p);
  final Json p;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t, f = familyOf(p['family']), invited = p['kind'] == 'invite';
    return Panel(margin: const EdgeInsets.only(bottom: 10), padding: const EdgeInsets.all(12), onTap: () => context.push('/family/${f.id}'), child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Row(children: [Crest(f.s('tag'), logo: f.s('logoUrl'), size: 40), const SizedBox(width: 10), Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(f.s('name'), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600)), Text(invited ? t.familyInvited('${p['invitedBy'] ?? ''}') : t.familyAsked, style: const TextStyle(fontSize: 12, color: C.muted)),
      ]))]),
      const SizedBox(height: 10),
      Row(children: [
        if (invited) ...[Expanded(child: BusyButton(small: true, label: t.accept, onPressed: () => joinFamily(context, ref, f.id))), const SizedBox(width: 8)],
        Expanded(child: BusyButton(small: true, outlined: true, label: invited ? t.decline : t.cancelRequest, onPressed: () => changeFamily(context, ref, (api) => api.withdraw(f.id)))),
      ]),
    ]));
  }
}

Future<void> joinFamily(BuildContext context, WidgetRef ref, String id) async {
  final t = context.t;
  var inside = false;
  if (await changeFamily(context, ref, (api) async => inside = await api.join(id)) && context.mounted) toast(context, inside ? t.nFamilyOk : t.requestSent);
}

/// Making a family, or changing one. An elder changes only the notice.
class FamilyForm extends ConsumerStatefulWidget {
  const FamilyForm({super.key, this.family});
  final Doc? family;
  @override
  ConsumerState<FamilyForm> createState() => _FamilyFormState();
}

class _FamilyFormState extends ConsumerState<FamilyForm> {
  final _form = GlobalKey<FormState>();
  late final _name = TextEditingController(text: widget.family?.s('name')), _tag = TextEditingController(text: widget.family?.s('tag')), _notice = TextEditingController(text: widget.family?.s('notice'));
  late String _mode = widget.family?.s('joinMode') ?? 'request', _logo = widget.family?.s('logoUrl') ?? '';
  @override
  void dispose() {
    for (final c in [_name, _tag, _notice]) {
      c.dispose();
    }
    super.dispose();
  }

  /// Sends the picture now; others see it once the form is saved.
  Future<void> _choose() => run(context, () async {
    final bytes = await ref.read(choosePicture)();
    if (bytes == null) return;
    final url = await ref.read(roomsApi).picture(bytes);
    if (mounted) setState(() => _logo = url);
  });

  Future<void> _save() async {
    if (!_form.currentState!.validate()) return;
    final f = widget.family, nav = Navigator.of(context), router = GoRouter.of(context);
    final all = {'name': _name.text.trim(), 'tag': _tag.text.trim().toUpperCase(), 'notice': _notice.text.trim(), 'joinMode': _mode, 'logoUrl': _logo};
    // Only what was changed is sent: an elder may not send the rest.
    final change = {for (final e in all.entries) if (f == null ? e.key != 'logoUrl' || _logo.isNotEmpty : f.s(e.key) != e.value) e.key: e.value};
    if (change.isEmpty) return nav.pop();
    var id = f?.id ?? '';
    if (!await changeFamily(context, ref, (api) async => f == null ? id = await api.create(change) : await api.update(id, change), done: f == null ? null : context.t.saved)) return;
    nav.pop();
    if (f == null) unawaited(router.push('/family/$id'));
  }

  @override
  Widget build(BuildContext context) {
    final t = context.t, all = widget.family == null || widget.family!.s('myRole') == 'owner';
    return Form(key: _form, child: Padding(
      padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        if (all) ...[
          Center(child: Semantics(button: true, label: t.familyLogo, child: GestureDetector(onTap: _choose, child: Stack(children: [
            Crest(_tag.text.trim().isEmpty ? '✦' : _tag.text.trim().toUpperCase(), logo: _logo, size: 84),
            const PositionedDirectional(end: 0, bottom: 0, child: CircleAvatar(radius: 14, backgroundColor: C.purple, child: Icon(Icons.camera_alt, size: 15))),
          ])))),
          Center(child: _logo.isEmpty ? Padding(padding: const EdgeInsets.all(8), child: Text(t.familyLogo, style: const TextStyle(fontSize: 12, color: C.muted))) : TextButton(onPressed: () => setState(() => _logo = ''), child: Text(t.remove))),
          TextFormField(controller: _name, maxLength: 30, validator: (v) => (v ?? '').trim().characters.length < 3 ? t.familyNameShort : null, decoration: InputDecoration(labelText: t.familyName)),
          TextFormField(
            controller: _tag, maxLength: 5, textCapitalization: TextCapitalization.characters, textDirection: TextDirection.ltr, inputFormatters: [FilteringTextInputFormatter.allow(RegExp('[A-Za-z0-9]'))],
            validator: (v) => (v ?? '').trim().length < 2 ? t.familyTagHint : null, decoration: InputDecoration(labelText: t.familyTagHint, hintText: 'LHR'),
          ),
        ],
        TextFormField(controller: _notice, maxLength: 500, minLines: 2, maxLines: 5, decoration: InputDecoration(labelText: t.familyNotice, alignLabelWithHint: true)),
        if (all) ...[Section(t.privacy), Choices(options: joinModes(context), value: _mode, onChanged: (v) => setState(() => _mode = v))],
        const SizedBox(height: 16), BusyButton(label: widget.family == null ? t.createFamily : t.save, onPressed: _save),
      ]),
    ));
  }
}

class FamilyPage extends ConsumerWidget {
  const FamilyPage({super.key, required this.id});
  final String id;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t, value = ref.watch(familyProvider(id)), f = value.value, role = f?.s('myRole') ?? '', owner = role == 'owner', elder = owner || role == 'elder', open = f?.s('status') == 'active';
    final unread = role.isEmpty ? 0 : ref.watch(unreadChatsProvider).value?.family ?? 0, asking = f?.i('requests') ?? 0;
    return MehfilPage(
      title: t.catFamily,
      actions: [
        if (f != null) PopupMenuButton<String>(
          itemBuilder: (_) => [
            if (elder && open) PopupMenuItem(value: 'edit', child: Text(t.editFamily)),
            if (role.isNotEmpty && !owner) PopupMenuItem(value: 'leave', child: Text(t.leaveFamily)),
            if (!owner) PopupMenuItem(value: 'report', child: Text(t.report)),
            if (owner && open) PopupMenuItem(value: 'close', child: Text(t.closeFamily, style: const TextStyle(color: C.danger))),
          ],
          onSelected: (v) async {
            final router = GoRouter.of(context);
            switch (v) {
              case 'edit': await sheet<void>(context, FamilyForm(family: f));
              case 'report': await openReport(context, ReportedFamily(id));
              case 'leave':
                if (await confirm(context, t.leaveFamilyTitle, yes: t.leave) && context.mounted) await changeFamily(context, ref, (api) => api.leave(id), done: t.done);
              case 'close':
                if (!await confirm(context, t.closeFamilyTitle, body: t.closeFamilyBody, yes: t.closeFamily) || !context.mounted) return;
                if (await changeFamily(context, ref, (api) => api.close(id), done: t.done)) router.go('/');
            }
          },
        ),
      ],
      body: Refreshed(value: value, reload: () => ref.refresh(familyProvider(id).future).then<void>((_) {}, onError: (_) {}), builder: (f) {
        final week = f.data['week'] is Map ? Doc('', f.m('week')) : null, pending = f.s('pending');
        return ListView(padding: const EdgeInsets.fromLTRB(16, 4, 16, 24), children: [
          Center(child: Crest(f.s('tag'), logo: f.s('logoUrl'), size: 84)), const SizedBox(height: 10),
          Text(f.s('name'), textAlign: TextAlign.center, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700)),
          Center(child: InkWell(
            onTap: () { unawaited(Clipboard.setData(ClipboardData(text: '${f.i('publicId')}'))); toast(context, t.copied); },
            child: Padding(padding: const EdgeInsets.all(4), child: Text('ID ${f.i('publicId')}', style: const TextStyle(color: C.muted, fontSize: 12.5))),
          )),
          const SizedBox(height: 6),
          Wrap(spacing: 6, runSpacing: 6, alignment: WrapAlignment.center, children: [
            Pill(t.membersOf(f.i('members'), f.i('maxMembers')), icon: Icons.groups), Pill(joinModes(context)[f.s('joinMode')] ?? '', icon: Icons.lock_open),
            if (role.isNotEmpty) Pill(roleName(context, role), gold: true),
          ]),
          const SizedBox(height: 12), FamilyProgress(f),
          if (!open) Padding(padding: const EdgeInsets.only(top: 12), child: Text(t.familySuspended, textAlign: TextAlign.center, style: const TextStyle(color: C.danger))),
          if (f.s('notice').isNotEmpty) Panel(margin: const EdgeInsets.only(top: 14), padding: const EdgeInsets.all(12), child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [const Icon(Icons.campaign_outlined, size: 20, color: C.gold), const SizedBox(width: 10), Expanded(child: UserText(f.s('notice')))])),
          const SizedBox(height: 12),
          Panel(padding: const EdgeInsets.all(12), onTap: () => context.push('/families/ranking'), child: Row(children: [
            const Icon(Icons.emoji_events, color: C.gold), const SizedBox(width: 10), Expanded(child: Text(week == null ? t.noRankYet : t.rankThisWeek(week.i('rank')))), if (week != null) Amount(week.i('coins')), const Icon(Icons.chevron_right, color: C.muted),
          ])),
          const SizedBox(height: 14),
          if (role.isNotEmpty) FilledButton.icon(onPressed: () => context.push('/family/$id/chat'), icon: Badge.count(count: unread, isLabelVisible: unread > 0, child: const Icon(Icons.forum_outlined, size: 20)), label: Text(t.familyChat))
          else if (pending == 'invite') Row(children: [Expanded(child: BusyButton(label: t.accept, onPressed: () => joinFamily(context, ref, id))), const SizedBox(width: 8), Expanded(child: BusyButton(outlined: true, label: t.decline, onPressed: () => changeFamily(context, ref, (api) => api.withdraw(id))))])
          else if (pending == 'request') ...[Text(t.familyAsked, textAlign: TextAlign.center, style: const TextStyle(color: C.muted)), const SizedBox(height: 8), BusyButton(outlined: true, label: t.cancelRequest, onPressed: () => changeFamily(context, ref, (api) => api.withdraw(id)))]
          else if (f.b('inFamily')) Text(t.errorInFamily, textAlign: TextAlign.center, style: const TextStyle(color: C.muted))
          else if (f.s('joinMode') == 'invite') Text(t.errorFamilyInvite, textAlign: TextAlign.center, style: const TextStyle(color: C.muted))
          else if (f.i('members') >= f.i('maxMembers')) Text(t.errorFamilyFull, textAlign: TextAlign.center, style: const TextStyle(color: C.muted))
          else BusyButton(label: f.s('joinMode') == 'open' ? t.joinNow : t.joinFamily, onPressed: () => joinFamily(context, ref, id)),
          FamilyRoom(f, open: open),
          if (elder && open) Padding(padding: const EdgeInsets.only(top: 8), child: Wrap(spacing: 8, runSpacing: 8, alignment: WrapAlignment.center, children: [
            ActionChip(avatar: const Icon(Icons.person_add_alt, size: 18, color: C.violet), label: Text(t.invitePerson), onPressed: () async {
              final n = await ask(context, t.enterUserId, max: 10, keyboard: TextInputType.number);
              if (n == null || n.isEmpty || !context.mounted) return;
              final person = int.tryParse(n);
              if (person == null) return toast(context, t.errorInput);
              await changeFamily(context, ref, (api) => api.invite(id, person), done: t.inviteSent);
            }),
            ActionChip(avatar: Badge.count(count: asking, isLabelVisible: asking > 0, child: const Icon(Icons.how_to_reg, size: 18, color: C.violet)), label: Text(t.requests), onPressed: () => sheet<void>(context, _Requests(id), tall: true)),
          ])),
          if (role.isNotEmpty && open) FamilyTasks(id),
          Section(t.members),
          for (final m in f.data['people'] as List) _member(context, ref, Map<String, dynamic>.from(m as Map), role, open),
        ]);
      }),
    );
  }

  Widget _member(BuildContext context, WidgetRef ref, Json m, String myRole, bool open) {
    final t = context.t, p = Person.of(m['person']), role = '${m['role']}', me = p.id == ref.watch(myUid);
    final owner = myRole == 'owner', may = open && !me && role != 'owner' && (owner || (myRole == 'elder' && role == 'member'));
    Future<void> act(String action, String title, {String? body}) async {
      if (await confirm(context, title, body: body) && context.mounted) await changeFamily(context, ref, (api) => api.member(id, p.id, action), done: t.done);
    }

    return PersonTile(p, trailing: Row(mainAxisSize: MainAxisSize.min, children: [
      if (role != 'member') Pill(roleName(context, role), gold: role == 'owner'),
      if (may) PopupMenuButton<String>(
        itemBuilder: (_) => [
          if (owner) PopupMenuItem(value: role == 'elder' ? 'remove_elder' : 'make_elder', child: Text(role == 'elder' ? t.removeElder : t.makeElder)),
          if (owner) PopupMenuItem(value: 'make_owner', child: Text(t.makeOwner)),
          PopupMenuItem(value: 'remove', child: Text(t.remove, style: const TextStyle(color: C.danger))),
        ],
        onSelected: (v) => switch (v) {
          'make_owner' => act(v, t.makeOwnerTitle(p.name), body: t.makeOwnerBody),
          'remove' => act(v, t.removeMemberTitle(p.name)),
          'make_elder' => act(v, '${t.makeElder}: ${p.name}', body: t.elderCan),
          _ => act(v, '${t.removeElder}: ${p.name}'),
        },
      ),
    ]));
  }
}

String roleName(BuildContext c, String role) => switch (role) { 'owner' => c.t.owner, 'elder' => c.t.elder, _ => c.t.member };

/// People asking to join, and invitations nobody has answered yet.
class _Requests extends ConsumerStatefulWidget {
  const _Requests(this.id);
  final String id;
  @override
  ConsumerState<_Requests> createState() => _RequestsState();
}

class _RequestsState extends ConsumerState<_Requests> {
  @override
  Widget build(BuildContext context) {
    final t = context.t;
    Future<bool> answer(String user, bool accept, String done) => changeFamily(context, ref, (api) => api.answer(widget.id, user, accept: accept), done: done);
    return PagedList(
      // The server sends them all at once.
      version: ref.watch(mailbox.select((m) => m.families)), load: (o) async => o > 0 ? const [] : ref.read(peopleApi).requests(widget.id), empty: t.noRequests,
      item: (_, m) {
        final p = Person.of(m['person']), asked = m['kind'] == 'request';
        return PersonTile(p, subtitle: asked ? 'ID ${p.publicId}' : t.invitedWaiting, onTap: () {
          final router = GoRouter.of(context);
          Navigator.pop(context);
          unawaited(router.push('/user/${p.id}'));
        }, trailing: Row(mainAxisSize: MainAxisSize.min, children: [
          if (asked) IconButton.filled(tooltip: t.accept, icon: const Icon(Icons.check), onPressed: () => answer(p.id, true, t.done)),
          IconButton(tooltip: asked ? t.decline : t.cancel, icon: const Icon(Icons.close, color: C.danger), onPressed: () => answer(p.id, false, t.done)),
        ]));
      },
    );
  }
}

/// Families by the coins their members spent on gifts.
class FamilyRankingScreen extends ConsumerStatefulWidget {
  const FamilyRankingScreen({super.key});
  @override
  ConsumerState<FamilyRankingScreen> createState() => _FamilyRankingState();
}

class _FamilyRankingState extends ConsumerState<FamilyRankingScreen> {
  String _period = 'week';
  @override
  Widget build(BuildContext context) {
    final t = context.t, key = rankingProvider(_period);
    return MehfilPage(
      title: t.familyRanking,
      body: Column(children: [
        Padding(padding: const EdgeInsets.symmetric(horizontal: 16), child: Choices(options: {'week': t.weekly, 'last_week': t.lastWeek, 'month': t.thisMonth}, value: _period, onChanged: (v) => setState(() => _period = v))),
        Expanded(child: Refreshed(value: ref.watch(key), reload: () => ref.refresh(key.future).then<void>((_) {}, onError: (_) {}), builder: (d) {
          final all = [for (final f in d.data['families'] as List) familyOf(f)], mine = d.data['mine'] is Map ? Doc('', d.m('mine')) : null;
          return Column(children: [
            Expanded(child: all.isEmpty ? emptyList(t.noFamilyRanked) : ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 16), children: [
              for (final f in all) _Row(f, mine: f.id == mine?.s('familyId')),
              Padding(padding: const EdgeInsets.only(top: 8), child: Text(t.rankNote, textAlign: TextAlign.center, style: const TextStyle(fontSize: 12, color: C.muted))),
            ])),
            if (mine != null) Container(
              width: double.infinity, padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12), decoration: const BoxDecoration(gradient: C.royal),
              child: Row(children: [Expanded(child: Text(mine.data['rank'] == null ? t.myFamilyNoRank : t.myFamilyRank(mine.i('rank')), style: const TextStyle(fontWeight: FontWeight.w600))), if (mine.data['rank'] != null) Amount(mine.i('coins'))]),
            ),
          ]);
        })),
      ]),
    );
  }
}

/// One family in the ranking. The first three stand out in gold, silver and bronze.
class _Row extends StatelessWidget {
  const _Row(this.f, {required this.mine});
  final Doc f;
  final bool mine;
  static const _metal = {1: [Color(0xFFFFF1C2), Color(0xFFF3C04B), Color(0xFFA86E0C)], 2: [Color(0xFFFFFFFF), Color(0xFFC3CBDA), Color(0xFF7D879C)], 3: [Color(0xFFFFDCC2), Color(0xFFD08B5B), Color(0xFF7C4522)]};
  @override
  Widget build(BuildContext context) {
    final rank = f.i('rank'), metal = _metal[rank];
    return Container(
      margin: const EdgeInsets.only(bottom: 10), padding: const EdgeInsets.all(1.5),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(19), gradient: metal == null ? null : LinearGradient(colors: metal, begin: Alignment.topLeft, end: Alignment.bottomRight), color: metal == null ? (mine ? C.violet : C.card) : null,
        boxShadow: rank == 1 ? [BoxShadow(color: C.gold.withValues(alpha: .35), blurRadius: 18)] : null,
      ),
      child: Material(color: C.night, borderRadius: BorderRadius.circular(18), child: InkWell(
        borderRadius: BorderRadius.circular(18), onTap: () => context.push('/family/${f.id}'),
        child: Padding(padding: const EdgeInsets.all(12), child: Row(children: [
          Container(
            width: 36, height: 36, alignment: Alignment.center, decoration: BoxDecoration(shape: BoxShape.circle, color: metal == null ? C.line : null, gradient: metal == null ? null : LinearGradient(colors: metal, begin: Alignment.topLeft, end: Alignment.bottomRight)),
            child: FittedBox(child: Padding(padding: const EdgeInsets.all(4), child: Text('$rank', style: TextStyle(fontWeight: FontWeight.w700, color: metal == null ? Colors.white : C.ink)))),
          ),
          const SizedBox(width: 10), Crest(f.s('tag'), logo: f.s('logoUrl'), size: 44), const SizedBox(width: 10),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(f.s('name'), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600)), const SizedBox(height: 2),
            Row(children: [FamilyLevel(f.i('level')), const SizedBox(width: 6), Flexible(child: Text(context.t.memberCount(f.i('members')), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: C.muted)))]),
          ])),
          const SizedBox(width: 6), Amount(f.i('coins')),
        ])),
      )),
    );
  }
}
