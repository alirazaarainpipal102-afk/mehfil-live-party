import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/models.dart';
import '../../core/providers.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../help/help_widgets.dart';
import '../help/reports.dart';
import '../live/gifts.dart' show BadgeRow, GloryRow;
import '../live/live_api.dart';
import '../profile/profile.dart' show GiftWall, ProfileHeader;
import 'people_api.dart';

/// A long list that loads more at the end, and loads again when [version] changes.
class PagedList extends StatefulWidget {
  const PagedList({super.key, this.load, this.after, required this.item, required this.empty, this.version, this.header = const [], this.padding = const EdgeInsets.fromLTRB(8, 8, 8, 90), this.onRefresh});
  final Future<List<Json>> Function(int offset)? load;

  /// In place of [load], for lists read on from the last row instead of by number.
  final Future<List<Json>> Function(Json? last)? after;
  final Widget Function(BuildContext, Json) item;
  final String empty;
  final Object? version;
  final List<Widget> header;
  final EdgeInsets padding;
  final VoidCallback? onRefresh;
  @override
  State<PagedList> createState() => _PagedListState();
}

class _PagedListState extends State<PagedList> {
  AsyncValue<List<Json>> _rows = const AsyncLoading();
  bool _more = false;
  int _turn = 0;

  @override
  void initState() {
    super.initState();
    unawaited(_load());
  }

  @override
  void didUpdateWidget(PagedList old) {
    super.didUpdateWidget(old);
    if (old.version != widget.version) unawaited(_load());
  }

  Future<void> _load({bool next = false}) async {
    final turn = ++_turn, old = next ? _rows.value! : const <Json>[];
    if (_rows.hasError) setState(() => _rows = const AsyncLoading());
    try {
      final rows = await (widget.after?.call(old.lastOrNull) ?? widget.load!(old.length));
      if (!mounted || turn != _turn) return;
      setState(() {
        _rows = AsyncData([...old, ...rows]);
        _more = rows.length == pageSize;
      });
    } catch (e, s) {
      if (!mounted || turn != _turn) return;
      // A failed refresh keeps what is already shown.
      _rows.hasValue ? (next ? toast(context, friendly(context, e)) : null) : setState(() => _rows = AsyncError(e, s));
    }
  }

  @override
  Widget build(BuildContext context) => RefreshIndicator(
    onRefresh: () { widget.onRefresh?.call(); return _load(); },
    child: ListView(physics: const AlwaysScrollableScrollPhysics(), padding: widget.padding, children: [
      ...widget.header,
      ...switch (_rows) {
        AsyncValue(:final value?) when value.isEmpty => [Padding(padding: const EdgeInsets.only(top: 40), child: Empty(widget.empty))],
        AsyncValue(:final value?) => [
          for (final r in value) widget.item(context, r),
          if (_more) Padding(padding: const EdgeInsets.all(12), child: BusyButton(label: context.t.loadMore, outlined: true, onPressed: () => _load(next: true))),
        ],
        AsyncValue(:final error?) => [Empty(friendly(context, error), icon: Icons.cloud_off, action: FilledButton(onPressed: _load, child: Text(context.t.retry)))],
        _ => const [Padding(padding: EdgeInsets.all(32), child: Center(child: CircularProgressIndicator()))],
      },
    ]),
  );
}

class PersonTile extends StatelessWidget {
  const PersonTile(this.person, {super.key, this.online = false, this.subtitle, this.trailing, this.onTap});
  final Person person;
  final bool online;
  final String? subtitle;
  final Widget? trailing;
  final VoidCallback? onTap;
  @override
  Widget build(BuildContext context) => ListTile(
    leading: Stack(children: [
      Avatar(person.photo, name: person.name),
      if (online) PositionedDirectional(end: 0, bottom: 0, child: Semantics(label: context.t.online, child: Container(width: 13, height: 13, decoration: BoxDecoration(color: C.ok, shape: BoxShape.circle, border: Border.all(color: C.night, width: 2))))),
    ]),
    title: Text(person.name, maxLines: 1, overflow: TextOverflow.ellipsis),
    subtitle: Text(subtitle ?? 'ID ${person.publicId}', maxLines: 1, overflow: TextOverflow.ellipsis),
    trailing: trailing, onTap: onTap ?? () => context.push('/user/${person.id}'),
  );
}

/// Asks for an ID or username and opens that person.
Future<void> findPerson(BuildContext context, WidgetRef ref) async {
  final q = await ask(context, context.t.searchUserHint, max: 21);
  if (q == null || q.isEmpty || !context.mounted) return;
  await run(context, () async {
    final p = await ref.read(peopleApi).find(q);
    if (!context.mounted) return;
    if (p == null) return toast(context, context.t.noPerson);
    unawaited(context.push('/user/${p.id}'));
  });
}

/// Changes a bond with somebody and lets open pages load again.
Future<bool> setBond(BuildContext context, WidgetRef ref, String id, String bond, {required bool on, String? done}) {
  final mail = ref.read(mailbox.notifier), api = ref.read(peopleApi);
  return run(context, () async {
    await api.bond(id, bond, on: on);
    mail.changed(people: true, chats: bond == 'block');
  }, done: done);
}

Future<void> askToBlock(BuildContext context, WidgetRef ref, String id, String name) async {
  if (await confirm(context, context.t.blockTitle(name), body: context.t.blockBody, yes: context.t.block) && context.mounted) await setBond(context, ref, id, 'block', on: true, done: context.t.done);
}

/// Friends, requests, and who follows whom.
class PeopleScreen extends ConsumerWidget {
  const PeopleScreen({super.key, this.tab});
  final String? tab;
  static const tabs = ['friends', 'requests', 'following', 'followers'];
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t, v = ref.watch(mailbox.select((m) => m.people)), api = ref.read(peopleApi), n = ref.watch(requestCountProvider).value ?? 0;
    Widget people(String list, String empty, {Widget Function(Json)? end, List<Widget> header = const []}) => PagedList(
      key: PageStorageKey(list), version: v, load: (o) => api.people(list, o), empty: empty, header: header,
      item: (_, m) => PersonTile(Person.of(m['person']), online: m['online'] == true, trailing: end?.call(m)),
    );
    IconButton say(Json m) => IconButton(tooltip: t.message, icon: const Icon(Icons.chat_bubble_outline), onPressed: () => context.push('/chat/${Person.of(m['person']).id}'));
    return DefaultTabController(
      length: tabs.length, initialIndex: tabs.indexOf(tab ?? 'friends').clamp(0, tabs.length - 1),
      child: MehfilPage(
        title: t.friends,
        actions: [IconButton(tooltip: t.findUser, onPressed: () => findPerson(context, ref), icon: const Icon(Icons.person_search))],
        bottom: TabBar(isScrollable: true, tabAlignment: TabAlignment.start, tabs: [Tab(text: t.friends), Tab(child: Badge.count(count: n, isLabelVisible: n > 0, offset: const Offset(14, -8), child: Text(t.requests))), Tab(text: t.following), Tab(text: t.followers)]),
        body: TabBarView(children: [
          people('friends', t.noFriends, end: say),
          people('received', t.noRequests, header: const [_SentRequests()], end: (m) => _Answer(Person.of(m['person']).id)),
          people('following', t.noFollowing),
          people('followers', t.noFollowers),
        ]),
      ),
    );
  }
}

/// Accept or decline a friend request.
class _Answer extends ConsumerWidget {
  const _Answer(this.id);
  final String id;
  @override
  Widget build(BuildContext context, WidgetRef ref) => Row(mainAxisSize: MainAxisSize.min, children: [
    IconButton.filled(tooltip: context.t.accept, icon: const Icon(Icons.check), onPressed: () => setBond(context, ref, id, 'friend', on: true, done: context.t.friendsNow)),
    IconButton(tooltip: context.t.decline, icon: const Icon(Icons.close, color: C.danger), onPressed: () => setBond(context, ref, id, 'friend', on: false)),
  ]);
}

/// Requests I sent, one tap away from the ones I received.
class _SentRequests extends ConsumerWidget {
  const _SentRequests();
  @override
  Widget build(BuildContext context, WidgetRef ref) => Align(
    alignment: AlignmentDirectional.centerStart,
    child: TextButton.icon(
      icon: const Icon(Icons.outbox_outlined, size: 18), label: Text(context.t.sentRequests),
      onPressed: () => sheet<void>(context, _PeopleSheet('sent', context.t.noRequests, (c, id) => TextButton(onPressed: () => setBond(c, ref, id, 'friend', on: false), child: Text(c.t.cancel))), tall: true),
    ),
  );
}

class _PeopleSheet extends ConsumerWidget {
  const _PeopleSheet(this.list, this.empty, this.end);
  final String list, empty;
  final Widget Function(BuildContext, String id) end;
  @override
  Widget build(BuildContext context, WidgetRef ref) => PagedList(
    version: ref.watch(mailbox.select((m) => m.people)), load: (o) => ref.read(peopleApi).people(list, o), empty: empty,
    item: (c, m) => PersonTile(Person.of(m['person']), trailing: end(c, Person.of(m['person']).id), onTap: () {
      final router = GoRouter.of(c);
      Navigator.pop(c);
      unawaited(router.push('/user/${Person.of(m['person']).id}'));
    }),
  );
}

/// People I blocked, in the settings.
class BlockedPeople extends ConsumerWidget {
  const BlockedPeople({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) =>
      _PeopleSheet('blocked', context.t.noBlocked, (c, id) => TextButton(onPressed: () => setBond(c, ref, id, 'block', on: false, done: c.t.done), child: Text(c.t.unblock)));
}

/// Somebody's profile.
class PersonScreen extends ConsumerWidget {
  const PersonScreen({super.key, required this.id});
  final String id;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t, value = ref.watch(personProvider(id)), d = value.value, mine = ref.watch(myUid) == id;
    final p = d == null ? null : Person.of(d.data['person']), bond = d?.s('friendship');
    final family = d?.data['family'] is Map ? familyOf(d!.data['family']) : null;
    Future<bool> set(String what, bool on, [String? done]) => setBond(context, ref, id, what, on: on, done: done);
    return MehfilPage(
      title: '',
      actions: [
        if (d != null && !mine) PopupMenuButton<String>(
          itemBuilder: (_) => [
            if (bond == 'friends') PopupMenuItem(value: 'unfriend', child: Text(t.unfriend)),
            PopupMenuItem(value: 'report', child: Text(t.report)),
            PopupMenuItem(value: 'block', child: Text(d.b('iBlocked') ? t.unblock : t.block)),
          ],
          onSelected: (v) async {
            switch (v) {
              case 'report': await openReport(context, ReportedPerson(id));
              case 'unfriend': if (await confirm(context, t.unfriendTitle(p!.name), yes: t.unfriend) && context.mounted) await set('friend', false, t.done);
              case _ when d.b('iBlocked'): await set('block', false, t.done);
              case _: await askToBlock(context, ref, id, p!.name);
            }
          },
        ),
      ],
      body: Refreshed(
        value: value, reload: () => ref.refresh(personProvider(id).future).then<void>((_) {}, onError: (_) {}),
        builder: (d) => ListView(padding: const EdgeInsets.fromLTRB(16, 0, 16, 24), children: [
          ProfileHeader(User(Doc(id, {...p!.d.data, ...d.data, 'vipLevel': p.vip, 'svipLevel': p.svip, 'displayName': p.name, 'familyTag': family?.s('tag')}))), BadgeRow(id), Center(child: GloryRow(id)), const SizedBox(height: 16),
          if (!mine && d.b('iBlocked')) ...[
            Text(t.youBlocked, textAlign: TextAlign.center, style: const TextStyle(color: C.muted)), const SizedBox(height: 10),
            BusyButton(label: t.unblock, outlined: true, onPressed: () => set('block', false, t.done)),
          ] else if (!mine) ...[
            if (bond == 'received') Panel(margin: const EdgeInsets.only(bottom: 12), child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Text(t.wantsFriend(p.name), textAlign: TextAlign.center), const SizedBox(height: 10),
              Row(children: [Expanded(child: BusyButton(small: true, label: t.accept, onPressed: () => set('friend', true, t.friendsNow))), const SizedBox(width: 8), Expanded(child: BusyButton(small: true, outlined: true, label: t.decline, onPressed: () => set('friend', false)))]),
            ])),
            FilledButton.icon(onPressed: () => context.push('/chat/$id'), icon: const Icon(Icons.chat_bubble_outline, size: 18), label: Text(t.message)), const SizedBox(height: 10),
            Row(children: [
              Expanded(child: BusyButton(small: true, outlined: true, icon: d.b('iFollow') ? Icons.check : null, label: d.b('iFollow') ? t.following : t.follow, onPressed: () => set('follow', !d.b('iFollow')))),
              if (bond == 'none' || bond == 'sent') ...[const SizedBox(width: 8), Expanded(child: BusyButton(small: true, outlined: true, label: bond == 'sent' ? t.cancelRequest : t.addFriend, onPressed: () => set('friend', bond == 'none', bond == 'none' ? t.requestSent : null)))],
            ]),
            if (bond == 'friends') Padding(padding: const EdgeInsets.only(top: 12), child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [const Icon(Icons.favorite, size: 16, color: C.gold), const SizedBox(width: 6), Text(t.friendsNow, style: const TextStyle(color: C.cream))])),
          ],
          if (family != null) Panel(margin: const EdgeInsets.only(top: 16), onTap: () => context.push('/family/${family.id}'), child: Row(children: [
            const Icon(Icons.diversity_3, color: C.gold), const SizedBox(width: 12),
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(t.catFamily, style: const TextStyle(fontSize: 12, color: C.muted)), Text(family.s('name'), style: const TextStyle(fontWeight: FontWeight.w600))])), const Icon(Icons.chevron_right, color: C.muted),
          ])),
          GiftWall(id),
          Panel(margin: const EdgeInsets.only(top: 16), onTap: () => context.push('/moments?person=$id'), child: Row(children: [const Icon(Icons.auto_awesome_mosaic, color: C.gold), const SizedBox(width: 12), Expanded(child: Text(t.moments, style: const TextStyle(fontWeight: FontWeight.w600))), const Icon(Icons.chevron_right, color: C.muted)])),
        ]),
      ),
    );
  }
}
