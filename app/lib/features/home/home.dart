import 'dart:async';
import 'dart:io';

import 'package:cloud_firestore/cloud_firestore.dart' show FieldPath;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/models.dart';
import '../../core/providers.dart';
import '../../core/services.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../auth/login.dart';
import '../profile/profile.dart';
import '../social/chat.dart';
import '../social/moments.dart';

/// Main tabs. Also handles profile loading and suspended accounts.
class Shell extends ConsumerStatefulWidget {
  const Shell({super.key});
  @override
  ConsumerState<Shell> createState() => _ShellState();
}

class _ShellState extends ConsumerState<Shell> {
  int _tab = 0;
  @override
  Widget build(BuildContext context) {
    final t = context.t, state = ref.watch(meProvider);
    if (!state.hasValue || state.value == null) {
      return MehfilPage(
        body: state.hasError
            ? Empty(friendly(context, state.error!), icon: Icons.cloud_off, action: Column(children: [
                FilledButton(onPressed: () => ref.invalidate(meProvider), child: Text(t.retry)),
                TextButton(onPressed: () => ref.read(authProvider).signOut(), child: Text(t.signOut)),
              ]))
            : const Center(child: Logo(size: 110)),
      );
    }
    if (state.value!.d.s('status') != 'active') {
      return MehfilPage(body: Empty(t.accountSuspended, icon: Icons.block, action: TextButton(onPressed: () => ref.read(authProvider).signOut(), child: Text(t.signOut))));
    }
    return DecoratedBox(
      decoration: const BoxDecoration(gradient: C.page),
      child: Scaffold(
        backgroundColor: Colors.transparent,
        body: SafeArea(child: IndexedStack(index: _tab, children: const [HomeTab(), MomentsTab(), InboxTab(), MeTab()])),
        floatingActionButtonLocation: FloatingActionButtonLocation.centerDocked,
        floatingActionButton: CreateRoomButton(onTap: () => sheet<void>(context, const CreateRoom())),
        bottomNavigationBar: BottomAppBar(
          color: C.night, padding: EdgeInsets.zero, height: 66, shape: const CircularNotchedRectangle(), notchMargin: 7,
          child: Row(children: [
            _item(0, Icons.celebration_outlined, Icons.celebration, t.home),
            _item(1, Icons.auto_awesome_outlined, Icons.auto_awesome, t.moments),
            const SizedBox(width: 72),
            _item(2, Icons.chat_bubble_outline, Icons.chat_bubble, t.messages),
            _item(3, Icons.person_outline, Icons.person, t.me),
          ]),
        ),
      ),
    );
  }

  Widget _item(int i, IconData icon, IconData on, String label) => Expanded(
    child: InkResponse(
      onTap: () => setState(() => _tab = i),
      child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
        Icon(_tab == i ? on : icon, color: _tab == i ? C.gold : C.muted, size: 24),
        Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 11, height: 1.5, color: _tab == i ? C.gold : C.muted)),
      ]),
    ),
  );
}

/// The gold microphone in the middle of the main bar.
class CreateRoomButton extends StatelessWidget {
  const CreateRoomButton({super.key, required this.onTap});
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => Semantics(
    button: true, label: context.t.createRoom,
    child: GestureDetector(
      onTap: onTap,
      child: Container(
        width: 60, height: 60,
        decoration: const BoxDecoration(shape: BoxShape.circle, gradient: C.goldGradient, boxShadow: [BoxShadow(color: Color(0x66F3C04B), blurRadius: 18)]),
        child: const Icon(Icons.mic, color: C.ink, size: 30),
      ),
    ),
  );
}

Map<String, String> categoryNames(BuildContext c) => {
  'music': c.t.catMusic, 'game': c.t.catGame, 'poetry': c.t.catPoetry, 'friendship': c.t.catFriendship, 'funny': c.t.catFunny, 'family': c.t.catFamily,
};
const categoryIcons = {
  'music': Icons.music_note, 'game': Icons.casino, 'poetry': Icons.menu_book, 'friendship': Icons.handshake, 'funny': Icons.theater_comedy, 'family': Icons.diversity_3,
};

final roomsProvider = StreamProvider.autoDispose.family<List<Doc>, ({String category, bool newest})>((ref, a) {
  var q = ref.watch(dbProvider).collection('rooms').where('status', isEqualTo: 'live').where('type', whereIn: ['public', 'password']);
  if (a.category.isNotEmpty) q = q.where('category', isEqualTo: a.category);
  return q.orderBy(a.newest ? 'createdAt' : 'heat', descending: true).limit(40).snapshots().map(docs);
});

class HomeTab extends ConsumerStatefulWidget {
  const HomeTab({super.key});
  @override
  ConsumerState<HomeTab> createState() => _HomeTabState();
}

class _HomeTabState extends ConsumerState<HomeTab> {
  String _category = '';
  @override
  Widget build(BuildContext context) {
    final t = context.t, my = ref.watch(me), names = categoryNames(context);
    final popular = ref.watch(roomsProvider((category: _category, newest: false)));
    final fresh = ref.watch(roomsProvider((category: '', newest: true))).value ?? const [];
    // Recommended: new rooms from my country that people are already in.
    final forYou = [...fresh]..sort((a, b) => _score(b, my).compareTo(_score(a, my)));
    return CustomScrollView(slivers: [
      SliverToBoxAdapter(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
          child: Row(children: [
            const Logo(size: 38, words: false),
            const SizedBox(width: 10),
            Expanded(child: Text(t.appName, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w700))),
            IconButton(tooltip: t.search, onPressed: () => showSearch<void>(context: context, delegate: RoomSearch(ref, t.searchRooms)), icon: const Icon(Icons.search)),
            IconButton(tooltip: t.notifications, onPressed: () => context.push('/notifications'), icon: const Icon(Icons.notifications_none)),
          ]),
        ),
      ),
      SliverToBoxAdapter(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16),
          child: Row(children: [
            _tile(Icons.emoji_events, t.rankings, '/rankings'), _tile(Icons.diversity_3, t.families, '/families'),
            _tile(Icons.sports_esports, t.games, '/games'), _tile(Icons.redeem, t.rewards, '/rewards'),
          ]),
        ),
      ),
      if (forYou.isNotEmpty) ...[
        SliverToBoxAdapter(child: Padding(padding: const EdgeInsets.symmetric(horizontal: 16), child: Section(t.recommended))),
        SliverToBoxAdapter(
          child: SizedBox(
            height: 150,
            child: ListView.separated(
              scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 16), itemCount: forYou.length.clamp(0, 10),
              separatorBuilder: (_, _) => const SizedBox(width: 12), itemBuilder: (_, i) => SizedBox(width: 210, child: RoomCard(Room(forYou[i]), wide: true)),
            ),
          ),
        ),
      ],
      SliverToBoxAdapter(child: Padding(padding: const EdgeInsets.symmetric(horizontal: 16), child: Section(t.popular))),
      SliverToBoxAdapter(
        child: SizedBox(
          height: 42,
          child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 16), children: [
            for (final e in {'': t.all, ...names}.entries)
              Padding(
                padding: const EdgeInsetsDirectional.only(end: 8),
                child: ChoiceChip(
                  label: Text(e.value, style: TextStyle(color: _category == e.key ? C.ink : Colors.white, fontWeight: FontWeight.w500)),
                  selected: _category == e.key, onSelected: (_) => setState(() => _category = e.key),
                ),
              ),
          ]),
        ),
      ),
      SliverPadding(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 90),
        sliver: popular.hasValue && popular.value!.isNotEmpty
            ? SliverGrid.builder(
                gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(maxCrossAxisExtent: 240, mainAxisSpacing: 12, crossAxisSpacing: 12, childAspectRatio: .92),
                itemCount: popular.value!.length, itemBuilder: (_, i) => RoomCard(Room(popular.value![i])),
              )
            : SliverToBoxAdapter(child: SizedBox(height: 220, child: Async(popular, (_) => Empty(t.noRooms, icon: Icons.mic_off)))),
      ),
    ]);
  }

  static int _score(Doc r, User my) => (r.s('country') == my.country ? 1000 : 0) + r.i('onlineCount');

  Widget _tile(IconData icon, String label, String path) => Expanded(
    child: InkWell(
      onTap: () => context.push(path), borderRadius: BorderRadius.circular(16),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 8),
        child: Column(children: [
          Container(width: 50, height: 50, decoration: BoxDecoration(gradient: C.royal, borderRadius: BorderRadius.circular(17)), child: Icon(icon, color: C.cream)),
          const SizedBox(height: 6),
          Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11.5)),
        ]),
      ),
    ),
  );
}

/// Opens a room, asking for its password when needed.
Future<void> openRoom(BuildContext context, WidgetRef ref, Room r) async {
  String? pw;
  // myRole comes from the new server: owners, moderators and invited people need no password.
  if (r.type == 'password' && r.hostId != ref.read(myUid) && r.d.s('myRole').isEmpty) {
    pw = await ask(context, context.t.roomPassword, max: 20, obscure: true);
    if (pw == null) return;
  }
  if (context.mounted) unawaited(context.push('/room/${r.id}', extra: pw));
}

Color frameColor(String f) => switch (f) { 'royal' => C.violet, 'gold' => C.gold, 'silver' => const Color(0xFFC9D3E6), _ => C.line };

class RoomCard extends ConsumerWidget {
  const RoomCard(this.room, {super.key, this.wide = false});
  final Room room;
  final bool wide;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final frame = frameColor(room.frame), tone = _tones[room.category] ?? _tones['music']!;
    return Semantics(
      button: true,
      child: GestureDetector(
        onTap: () => openRoom(context, ref, room),
        child: Container(
          clipBehavior: Clip.antiAlias,
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(20), border: Border.all(color: frame, width: room.frame == 'classic' || room.frame.isEmpty ? 1 : 2),
            gradient: LinearGradient(colors: tone, begin: Alignment.topLeft, end: Alignment.bottomRight),
          ),
          child: Stack(children: [
            if (room.d.s('coverUrl').isNotEmpty) ...[
              Positioned.fill(child: Photo(room.d.s('coverUrl'), cacheWidth: 480)),
              const Positioned.fill(child: DecoratedBox(decoration: BoxDecoration(gradient: LinearGradient(colors: [Color(0x55000000), Color(0x22000000), Color(0xDD0A0612)], stops: [0, .4, 1], begin: Alignment.topCenter, end: Alignment.bottomCenter)))),
            ] else PositionedDirectional(end: -14, top: 18, child: Icon(categoryIcons[room.category], size: 96, color: Colors.white.withValues(alpha: .08))),
            Padding(
              padding: const EdgeInsets.all(12),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  Expanded(child: FittedBox(fit: BoxFit.scaleDown, alignment: AlignmentDirectional.centerStart, child: Pill(categoryNames(context)[room.category] ?? ''))),
                  if (room.type == 'password') const Icon(Icons.lock, size: 15, color: C.cream),
                  const SizedBox(width: 4),
                  const Icon(Icons.graphic_eq, size: 15, color: C.ok), const SizedBox(width: 2),
                  Text(compact(room.online), style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600)),
                ]),
                const Spacer(),
                if (!wide) Avatar(room.d.s('hostPhoto'), name: room.hostName, size: 52, ring: C.gold),
                const SizedBox(height: 8),
                Text(room.title, maxLines: wide ? 2 : 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600, height: 1.3)),
                Row(children: [
                  Expanded(child: Text(room.hostName, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: Color(0xFFD6CBEA)))),
                  if (room.d.data['level'] != null) Pill('Lv.${room.level}', gold: room.level >= 5),
                ]),
              ]),
            ),
          ]),
        ),
      ),
    );
  }

  static const _tones = {
    'music': [Color(0xFF4A1D9E), Color(0xFF1C0B3D)], 'game': [Color(0xFF115E67), Color(0xFF0B2230)], 'poetry': [Color(0xFF7A2E5C), Color(0xFF2A0E26)],
    'friendship': [Color(0xFF8A5A12), Color(0xFF2C1B08)], 'funny': [Color(0xFF9A3B2B), Color(0xFF2F110D)], 'family': [Color(0xFF1F6B47), Color(0xFF0B2419)],
  };
}

class RoomSearch extends SearchDelegate<void> {
  RoomSearch(this.ref, String hint) : super(searchFieldLabel: hint);
  final WidgetRef ref;
  @override
  List<Widget> buildActions(BuildContext context) => [IconButton(onPressed: () => query = '', icon: const Icon(Icons.clear))];
  @override
  Widget buildLeading(BuildContext context) => BackButton(onPressed: () => close(context, null));
  @override
  Widget buildSuggestions(BuildContext context) => Empty(context.t.searchHint, icon: Icons.search);
  @override
  Widget buildResults(BuildContext context) {
    final q = query.trim().toLowerCase(), db = ref.read(dbProvider);
    if (q.isEmpty) return buildSuggestions(context);
    return LiveList(
      key: ValueKey(q), empty: context.t.noRooms,
      stream: () {
        final asId = int.tryParse(q);
        if (asId != null) return db.collection('rooms').where(FieldPath.documentId, isEqualTo: 'r$asId').where('type', whereIn: ['public', 'password']).snapshots().map(docs);
        return db.collection('rooms').where('status', isEqualTo: 'live').where('type', whereIn: ['public', 'password'])
            .orderBy('titleLower').startAt([q]).endAt(['$q\uf8ff']).limit(30).snapshots().map(docs);
      },
      item: (c, d) => ListTile(
        leading: Avatar(Room(d).cover, name: Room(d).hostName), title: Text(Room(d).title), subtitle: Text(Room(d).hostName),
        trailing: Text(compact(Room(d).online)), onTap: () => openRoom(c, ref, Room(d)),
      ),
    );
  }
}

class CreateRoom extends ConsumerStatefulWidget {
  const CreateRoom({super.key});
  @override
  ConsumerState<CreateRoom> createState() => _CreateRoomState();
}

class _CreateRoomState extends ConsumerState<CreateRoom> {
  final _title = TextEditingController(), _pw = TextEditingController();
  String _category = 'music', _type = 'public';
  double _seats = 8;
  File? _cover;

  @override
  void dispose() {
    _title.dispose();
    _pw.dispose();
    super.dispose();
  }

  Future<void> _create() async {
    final uid = ref.read(myUid), router = GoRouter.of(context), nav = Navigator.of(context);
    await run(context, () async {
      final cover = _cover == null ? '' : await ref.read(uploaderProvider).upload('rooms/$uid', _cover!, 'image/jpeg');
      final r = await ref.read(backendProvider).call('createRoom', {
        'title': _title.text.trim(), 'category': _category, 'type': _type, 'seatCount': _seats.round(), 'coverUrl': cover, if (_type == 'password') 'password': _pw.text,
      });
      nav.pop();
      unawaited(router.push('/room/${r['roomId']}'));
    });
  }

  @override
  Widget build(BuildContext context) {
    final t = context.t, uid = ref.watch(myUid);
    final mine = ref.watch(docProvider('rooms/r${ref.watch(me).publicId}'));
    final existing = mine.value;
    if (existing != null && Room(existing).live && Room(existing).hostId == uid) {
      return Padding(
        padding: const EdgeInsets.fromLTRB(20, 0, 20, 28),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(t.yourRoom, textAlign: TextAlign.center, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600)),
          const SizedBox(height: 8),
          Text(Room(existing).title, textAlign: TextAlign.center, style: const TextStyle(color: C.muted)),
          const SizedBox(height: 18),
          FilledButton(onPressed: () { final r = GoRouter.of(context); Navigator.pop(context); unawaited(r.push('/room/${existing.id}')); }, child: Text(t.openRoom)),
        ]),
      );
    }
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 0, 20, 28),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(t.createRoom, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600)),
        const SizedBox(height: 14),
        Row(children: [
          InkWell(
            onTap: () async { final f = await pickPhoto(max: 800); if (f != null && mounted) setState(() => _cover = f); },
            child: Container(width: 54, height: 54, decoration: BoxDecoration(color: C.card, borderRadius: BorderRadius.circular(16)), child: Icon(_cover == null ? Icons.add_photo_alternate_outlined : Icons.check, color: C.gold)),
          ),
          const SizedBox(width: 12),
          Expanded(child: TextField(controller: _title, maxLength: 40, decoration: InputDecoration(hintText: t.roomTitle, counterText: ''))),
        ]),
        Section(t.category),
        Choices(options: categoryNames(context), value: _category, onChanged: (v) => setState(() => _category = v)),
        Section(t.privacy),
        Choices(options: {'public': t.public, 'password': t.password, 'private': t.inviteOnly}, value: _type, onChanged: (v) => setState(() => _type = v)),
        if (_type == 'password') Padding(padding: const EdgeInsets.only(top: 10), child: TextField(controller: _pw, maxLength: 20, decoration: InputDecoration(hintText: t.passwordRule, counterText: ''))),
        Section(t.micSeats, trailing: Text('${_seats.round()}', style: const TextStyle(color: C.gold, fontWeight: FontWeight.w600))),
        Slider(value: _seats, min: 8, max: 12, divisions: 4, onChanged: (v) => setState(() => _seats = v)),
        const SizedBox(height: 8),
        SizedBox(width: double.infinity, child: BusyButton(label: t.startMehfil, onPressed: _create)),
      ]),
    );
  }
}
