import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/models.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../auth/login.dart';
import '../events/events.dart' show HomeDoors;
import '../events/events_api.dart' show standingProvider;
import '../help/help_api.dart' show unreadProvider;
import '../help/inbox.dart';
import '../home/banners.dart';
import '../home/home.dart' show RoomCard, categoryIcons, categoryNames, openRoom;
import 'live_api.dart';

/// Home of the connected app: my rooms, and the open rooms of the server.
class RoomsHome extends ConsumerStatefulWidget {
  const RoomsHome({super.key});
  @override
  ConsumerState<RoomsHome> createState() => _RoomsHomeState();
}

class _RoomsHomeState extends ConsumerState<RoomsHome> {
  /// hot, new, or a category.
  String _shown = 'hot';
  late final Timer _tick;
  ({String category, String q, bool newest}) get _key => (category: _shown == 'hot' || _shown == 'new' ? '' : _shown, q: '', newest: _shown == 'new');

  @override
  void initState() {
    super.initState();
    _tick = Timer.periodic(const Duration(seconds: 20), (_) {
      // Only while this page is the one on the screen.
      if (mounted && (ModalRoute.of(context)?.isCurrent ?? false)) unawaited(_reload(all: false));
    });
  }

  @override
  void dispose() {
    _tick.cancel();
    super.dispose();
  }

  Future<void> _reload({bool all = true}) async {
    final key = liveRoomsProvider(_key);
    ref.invalidate(unreadProvider);
    ref.invalidate(myRoomsProvider);
    if (all) ref.invalidate(standingProvider); // counting a ranking is heavier, so not every 20 seconds
    ref.invalidate(key);
    try {
      await ref.read(key.future);
    } catch (_) {} // The list shows the error itself.
  }

  @override
  Widget build(BuildContext context) {
    final t = context.t, rooms = ref.watch(liveRoomsProvider(_key)), mine = ref.watch(myRoomsProvider).value ?? const <Room>[];
    return RefreshIndicator(
      onRefresh: _reload,
      child: CustomScrollView(physics: const AlwaysScrollableScrollPhysics(), slivers: [
        SliverToBoxAdapter(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 8, 8),
            child: Row(children: [
              const Logo(size: 38, words: false), const SizedBox(width: 10),
              Expanded(child: Text(t.appName, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w700))),
              IconButton(tooltip: t.search, onPressed: () => showSearch<void>(context: context, delegate: _Search(ref, t.searchRooms)), icon: const Icon(Icons.search)),
              const InboxButton(),
            ]),
          ),
        ),
        const SliverToBoxAdapter(child: HomeBanners()),
        const SliverToBoxAdapter(child: Padding(padding: EdgeInsets.fromLTRB(16, 12, 16, 0), child: HomeDoors())),
        const SliverToBoxAdapter(child: TopThree()),
        if (mine.isNotEmpty) SliverPadding(
          padding: const EdgeInsets.symmetric(horizontal: 16),
          sliver: SliverList.list(children: [Section(t.myRooms), for (final r in mine) RoomRow(r)]),
        ),
        SliverToBoxAdapter(child: Padding(padding: const EdgeInsets.symmetric(horizontal: 16), child: Section(_shown == 'new' ? t.newRooms : t.popular))),
        SliverToBoxAdapter(
          child: SizedBox(
            height: 42,
            child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 16), children: [
              for (final e in {'hot': t.hot, 'new': t.newRooms, 'music': t.catMusic, 'game': t.catGame, 'friendship': t.chatRooms, ...categoryNames(context)..remove('friendship')}.entries)
                Padding(
                  padding: const EdgeInsetsDirectional.only(end: 8),
                  child: ChoiceChip(label: Text(e.value, style: TextStyle(color: _shown == e.key ? C.ink : Colors.white, fontWeight: FontWeight.w500)), selected: _shown == e.key, onSelected: (_) => setState(() => _shown = e.key)),
                ),
            ]),
          ),
        ),
        SliverPadding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 90),
          sliver: rooms.value?.isNotEmpty ?? false
              ? SliverGrid.builder(
                  gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(maxCrossAxisExtent: 240, mainAxisSpacing: 12, crossAxisSpacing: 12, childAspectRatio: .92),
                  itemCount: rooms.value!.length, itemBuilder: (_, i) => RoomCard(rooms.value![i]),
                )
              : SliverToBoxAdapter(
                  child: rooms.hasError
                      ? Empty(friendly(context, rooms.error!), icon: Icons.cloud_off, action: FilledButton(onPressed: _reload, child: Text(t.retry)))
                      : rooms.hasValue ? Empty(t.noRooms, icon: Icons.mic_off) : const Center(child: Padding(padding: EdgeInsets.all(40), child: CircularProgressIndicator())),
                ),
        ),
      ]),
    );
  }
}

class RoomRow extends ConsumerWidget {
  const RoomRow(this.room, {super.key});
  final Room room;
  @override
  Widget build(BuildContext context, WidgetRef ref) => Panel(
    margin: const EdgeInsets.only(bottom: 8), padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10), onTap: () => openRoom(context, ref, room),
    child: Row(children: [
      Avatar(room.d.s('coverUrl').isEmpty ? room.d.s('hostPhoto') : room.d.s('coverUrl'), name: room.hostName, size: 42, ring: room.live ? C.gold : C.line), const SizedBox(width: 12),
      Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        UserText(room.title, maxLines: 1, style: const TextStyle(fontWeight: FontWeight.w600)),
        Text('ID ${room.d.i('publicId')} · ${room.live ? categoryNames(context)[room.category] : context.t.roomIdle}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: C.muted)),
      ])),
      if (room.type != 'public') const Icon(Icons.lock, size: 15, color: C.cream),
      if (room.live) ...[const SizedBox(width: 6), Icon(categoryIcons[room.category], size: 15, color: C.violet), const SizedBox(width: 4), Text(compact(room.online))],
    ]),
  );
}

class _Search extends SearchDelegate<void> {
  _Search(this.ref, String hint) : super(searchFieldLabel: hint);
  final WidgetRef ref;
  @override
  List<Widget> buildActions(BuildContext context) => [IconButton(onPressed: () => query = '', icon: const Icon(Icons.clear))];
  @override
  Widget buildLeading(BuildContext context) => BackButton(onPressed: () => close(context, null));
  @override
  Widget buildSuggestions(BuildContext context) => Empty(context.t.searchRooms, icon: Icons.search);
  @override
  Widget buildResults(BuildContext context) {
    final q = query.trim();
    if (q.isEmpty) return buildSuggestions(context);
    return Consumer(builder: (c, ref, _) {
      final found = ref.watch(liveRoomsProvider((category: '', q: q, newest: false)));
      if (found.hasError) return Empty(friendly(c, found.error!), icon: Icons.cloud_off);
      return Async(found, (list) => list.isEmpty ? Empty(c.t.noRooms, icon: Icons.mic_off) : ListView(padding: const EdgeInsets.all(16), children: [for (final r in list) RoomRow(r)]));
    });
  }
}

Map<String, String> seatRules(BuildContext c) => {'open': c.t.micOpen, 'request': c.t.micByRequest, 'moderators': c.t.micByInvite};
Map<String, String> visibilities(BuildContext c) => {'public': c.t.public, 'password': c.t.password, 'invite': c.t.inviteOnly};

/// Opens my room, or makes one when I have none.
class OpenMyRoom extends ConsumerWidget {
  const OpenMyRoom({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t, rooms = ref.watch(myRoomsProvider), own = rooms.value?.where((r) => r.d.s('myRole') == 'owner').firstOrNull;
    if (rooms.hasError) return Empty(friendly(context, rooms.error!), icon: Icons.cloud_off, action: FilledButton(onPressed: () => ref.invalidate(myRoomsProvider), child: Text(t.retry)));
    if (!rooms.hasValue) return const Padding(padding: EdgeInsets.all(60), child: Center(child: CircularProgressIndicator()));
    if (own == null) return const _CreateRoom();
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 0, 20, 28),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(own.title, textAlign: TextAlign.center, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600)),
        const SizedBox(height: 4),
        Text('ID ${own.d.i('publicId')}', textAlign: TextAlign.center, style: const TextStyle(color: C.muted)),
        const SizedBox(height: 18),
        FilledButton(onPressed: () { final r = GoRouter.of(context); Navigator.pop(context); unawaited(r.push('/room/${own.id}')); }, child: Text(t.openRoom)),
      ]),
    );
  }
}

class _CreateRoom extends ConsumerStatefulWidget {
  const _CreateRoom();
  @override
  ConsumerState<_CreateRoom> createState() => _CreateRoomState();
}

class _CreateRoomState extends ConsumerState<_CreateRoom> {
  final _title = TextEditingController(), _pw = TextEditingController();
  String _category = 'friendship', _who = 'public', _rule = 'open';
  int? _seats;

  @override
  void dispose() {
    _title.dispose();
    _pw.dispose();
    super.dispose();
  }

  Future<void> _create(int seats) async {
    final router = GoRouter.of(context), nav = Navigator.of(context);
    await run(context, () async {
      final id = await ref.read(roomsApi).create({'title': _title.text.trim(), 'category': _category, 'visibility': _who, 'seatCount': seats, 'seatPermission': _rule, if (_who == 'password') 'password': _pw.text});
      ref.invalidate(myRoomsProvider);
      nav.pop();
      unawaited(router.push('/room/$id'));
    });
  }

  @override
  Widget build(BuildContext context) {
    final t = context.t, layouts = ref.watch(layoutsProvider), seats = _seats ?? layouts.value?.firstOrNull;
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 0, 20, 28),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(t.createRoom, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600)),
        const SizedBox(height: 14),
        TextField(controller: _title, maxLength: 60, decoration: InputDecoration(hintText: t.roomTitle, counterText: '')),
        Section(t.category),
        Choices(options: categoryNames(context), value: _category, onChanged: (v) => setState(() => _category = v)),
        Section(t.privacy),
        Choices(options: visibilities(context), value: _who, onChanged: (v) => setState(() => _who = v)),
        if (_who == 'password') Padding(padding: const EdgeInsets.only(top: 10), child: TextField(controller: _pw, maxLength: 20, decoration: InputDecoration(hintText: t.passwordRule, counterText: ''))),
        Section(t.micSeats),
        if (layouts.hasError) TextButton(onPressed: () => ref.invalidate(layoutsProvider), child: Text(t.retry))
        else Choices(options: {for (final n in layouts.value ?? const <int>[]) '$n': t.micsAndHost('${n - 1}')}, value: '$seats', onChanged: (v) => setState(() => _seats = int.parse(v))),
        Section(t.micPermission),
        Choices(options: seatRules(context), value: _rule, onChanged: (v) => setState(() => _rule = v)),
        const SizedBox(height: 20),
        SizedBox(width: double.infinity, child: BusyButton(label: t.startMehfil, onPressed: seats == null ? null : () => _create(seats))),
      ]),
    );
  }
}
