import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/models.dart';
import '../../core/providers.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../social/report.dart';
import 'gifts.dart';
import 'room_controller.dart';

typedef SeatFn = Future<void> Function(String op, [Json data]);

/// Card for a person in the room with every action the viewer may take.
class PersonSheet extends ConsumerWidget {
  const PersonSheet({super.key, required this.roomId, required this.uid, required this.name, required this.act, required this.seats});
  final String roomId, uid, name;
  final SeatFn act;
  final List<Seat> seats;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t, my = ref.watch(me), room = ref.watch(roomProvider(roomId)), u = ref.watch(userProvider(uid)).value;
    if (room == null) return const SizedBox(height: 80);
    final self = uid == my.uid, manager = room.manages(my.uid) || my.isStaff, owner = room.hostId == my.uid || my.isStaff;
    final target = !self && uid != room.hostId, isCo = room.d.l('coHosts').contains(uid);
    final seat = seats.where((s) => s.uid == uid).firstOrNull;
    final api = ref.read(backendProvider);
    Future<void> mod(String op) => run(context, () => api.call('roomModeration', {'roomId': roomId, 'targetUid': uid, 'op': op}), done: t.done);
    Widget btn(IconData i, String label, Future<void> Function() f, {bool danger = false}) => ActionChip(
      avatar: Icon(i, size: 18, color: danger ? C.danger : C.violet), label: Text(label),
      onPressed: () async { await f(); if (context.mounted) Navigator.pop(context); },
    );
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 0, 20, 28),
      child: Column(mainAxisSize: MainAxisSize.min, children: [
        Avatar(u?.photo ?? '', name: u?.name ?? name, size: 84, ring: C.gold),
        const SizedBox(height: 10),
        Text(u?.name ?? name, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600)),
        if (u != null) ...[Text('ID ${u.publicId}', style: const TextStyle(color: C.muted, fontSize: 12)), const SizedBox(height: 6), LevelBadges(level: u.level, vip: u.vip)],
        const SizedBox(height: 16),
        Wrap(spacing: 8, runSpacing: 4, alignment: WrapAlignment.center, children: [
          ActionChip(avatar: const Icon(Icons.person, size: 18, color: C.violet), label: Text(t.profile), onPressed: () { final r = GoRouter.of(context); Navigator.pop(context); unawaited(r.push('/user/$uid')); }),
          if (!self) ...[
            ActionChip(avatar: const Icon(Icons.card_giftcard, size: 18, color: C.gold), label: Text(t.gift), onPressed: () {
              final nav = Navigator.of(context)..pop();
              unawaited(sheet<void>(nav.context, GiftPanel(roomId: roomId, targets: {uid: u?.name ?? name}, initial: uid)));
            }),
            btn(Icons.person_add_alt, t.follow, () => run(context, () => api.call('toggleFollow', {'targetUid': uid}), done: t.done)),
            btn(Icons.flag_outlined, t.report, () => reportDialog(context, ref, 'user', uid)),
          ],
          if (manager && target) ...[
            if (seat != null) ...[
              btn(seat.hostMuted ? Icons.mic : Icons.mic_off, seat.hostMuted ? t.allowMic : t.mute, () => run(context, () => act('hostMute', {'targetUid': uid, 'muted': !seat.hostMuted}))),
              btn(Icons.event_seat, t.removeFromSeat, () => run(context, () => act('remove', {'targetUid': uid}))),
            ] else if (seats.any((s) => s.empty))
              btn(Icons.mic_external_on, t.inviteToMic, () => run(context, () => act('invite', {'targetUid': uid, 'index': (seats.where((s) => s.empty && s.index > 0).firstOrNull ?? seats.firstWhere((s) => s.empty)).index}), done: t.inviteSent)),
            if (owner) btn(Icons.shield_outlined, isCo ? t.removeCohost : t.makeCohost, () => mod(isCo ? 'uncohost' : 'cohost')),
            btn(Icons.logout, t.kick, () => mod('kick'), danger: true),
            btn(Icons.block, t.ban, () async { if (await confirm(context, t.banTitle(u?.name ?? name)) && context.mounted) await mod('ban'); }, danger: true),
          ],
        ]),
      ]),
    );
  }
}

class MembersSheet extends ConsumerWidget {
  const MembersSheet({super.key, required this.roomId, required this.onTap});
  final String roomId;
  final void Function(String uid, String name) onTap;
  @override
  Widget build(BuildContext context, WidgetRef ref) => LiveList(
    empty: context.t.noOne,
    stream: () => ref.read(dbProvider).collection('room_members/$roomId/members').limit(200).snapshots().map(docs),
    item: (c, d) => ListTile(
      leading: Avatar(d.s('photo'), name: d.s('name')), title: Text(d.s('name')), subtitle: Align(alignment: AlignmentDirectional.centerStart, child: LevelBadges(level: d.i('level'), vip: d.i('vip'))),
      trailing: d.b('isHost') ? Pill(c.t.host, gold: true) : null, onTap: () => onTap(d.id, d.s('name')),
    ),
  );
}

class RoomSettings extends ConsumerWidget {
  const RoomSettings({super.key, required this.roomId, required this.onClose});
  final String roomId;
  final VoidCallback onClose;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t, room = ref.watch(roomProvider(roomId)), my = ref.watch(me);
    if (room == null) return const SizedBox(height: 80);
    final owner = room.hostId == my.uid || my.isStaff, api = ref.read(backendProvider);
    Future<void> up(Json d) => run(context, () => api.call('updateRoom', {'roomId': roomId, ...d}), done: t.saved);
    final next = 100 * room.level * room.level;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 0, 16, 24),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Panel(gradient: C.royal, child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(t.roomLevel(room.level), style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 16)),
          const SizedBox(height: 8),
          LinearProgressIndicator(value: (room.exp / next).clamp(0, 1).toDouble(), color: C.gold, backgroundColor: Colors.black26, borderRadius: BorderRadius.circular(6)),
          const SizedBox(height: 6),
          Text('${full(room.exp)} / ${full(next)} EXP · ${t.seatsUnlocked(room.maxSeats)}', style: const TextStyle(fontSize: 12)),
        ])),
        const SizedBox(height: 8),
        ListTile(leading: const Icon(Icons.campaign_outlined), title: Text(t.announcement), subtitle: Text(room.announcement, maxLines: 1), onTap: () async {
          final v = await ask(context, t.announcement, initial: room.announcement, max: 300);
          if (v != null && context.mounted) await up({'announcement': v});
        }),
        if (owner) ...[
          ListTile(leading: const Icon(Icons.edit_outlined), title: Text(t.roomTitle), subtitle: Text(room.title), onTap: () async {
            final v = await ask(context, t.roomTitle, initial: room.title, max: 40);
            if (v != null && v.isNotEmpty && context.mounted) await up({'title': v});
          }),
          ListTile(leading: const Icon(Icons.lock_outline), title: Text(t.privacy), subtitle: Text({'public': t.public, 'password': t.password, 'private': t.inviteOnly}[room.type] ?? ''), onTap: () async {
            final v = await showDialog<String>(context: context, builder: (d) => SimpleDialog(title: Text(t.privacy), children: [
              for (final e in {'public': t.public, 'password': t.password, 'private': t.inviteOnly}.entries) SimpleDialogOption(onPressed: () => Navigator.pop(d, e.key), child: Text(e.value)),
            ]));
            if (v == null || !context.mounted) return;
            final pw = v == 'password' ? await ask(context, t.passwordRule, max: 20) : null;
            if ((v == 'password' && pw == null) || !context.mounted) return;
            await up({'type': v, 'password': ?pw});
          }),
          ListTile(leading: const Icon(Icons.event_seat_outlined), title: Text(t.micSeats), subtitle: Wrap(spacing: 6, children: [
            for (final n in const [8, 10, 12, 15, 20, 25, 30])
              ChoiceChip(avatar: n > room.maxSeats ? const Icon(Icons.lock, size: 14, color: C.muted) : null, label: Text('$n', style: TextStyle(color: room.seatCount == n ? C.ink : Colors.white)), selected: room.seatCount == n, onSelected: n > room.maxSeats ? null : (_) => up({'seatCount': n})),
          ])),
          ListTile(leading: const Icon(Icons.power_settings_new, color: C.danger), title: Text(t.closeRoom, style: const TextStyle(color: C.danger)), onTap: () async {
            if (!await confirm(context, t.closeRoomTitle) || !context.mounted) return;
            await up({'close': true});
            onClose();
          }),
        ],
      ]),
    );
  }
}

/// Karaoke queue and background music. Lists only tracks with a recorded licence.
class MusicSheet extends ConsumerWidget {
  const MusicSheet({super.key, required this.roomId});
  final String roomId;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t, room = ref.watch(roomProvider(roomId)), uid = ref.watch(myUid), db = ref.read(dbProvider);
    if (room == null) return const SizedBox(height: 80);
    final manager = room.manages(uid) || ref.watch(me).isStaff, now = room.karaoke ?? room.music;
    Future<void> act(String op, [Json d = const {}]) => run(context, () => ref.read(backendProvider).call('roomMedia', {'roomId': roomId, 'op': op, ...d}), done: t.done);
    return DefaultTabController(
      length: 2,
      child: Column(children: [
        if (now != null) Panel(margin: const EdgeInsets.symmetric(horizontal: 16), gradient: C.royal, child: Row(children: [
          const Icon(Icons.graphic_eq, color: C.gold), const SizedBox(width: 10),
          Expanded(child: Text('${now.s('title')} — ${now.s('name')}', maxLines: 1, overflow: TextOverflow.ellipsis)),
          if (manager || now.s('uid') == uid) IconButton(onPressed: () => act(room.karaoke != null ? 'stopSong' : 'stopMusic'), icon: const Icon(Icons.stop_circle_outlined)),
        ])),
        TabBar(tabs: [Tab(text: t.songs), Tab(text: t.singQueue)]),
        Expanded(child: TabBarView(children: [
          LiveList(
            empty: t.noTracks, stream: () => db.collection('music_tracks').where('enabled', isEqualTo: true).orderBy('title').limit(100).snapshots().map(docs),
            item: (c, d) => ListTile(
              title: Text(d.s('title')), subtitle: Text('${d.s('artist')} · ${d.s('license')}', maxLines: 1),
              trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                IconButton(tooltip: t.sing, onPressed: () => act('queue', {'trackId': d.id}), icon: const Icon(Icons.mic, color: C.gold)),
                if (manager) IconButton(tooltip: t.playMusic, onPressed: () => act('playMusic', {'trackId': d.id}), icon: const Icon(Icons.play_arrow)),
              ]),
            ),
          ),
          Column(children: [
            if (manager) Padding(padding: const EdgeInsets.all(12), child: FilledButton.icon(onPressed: () => act('next'), icon: const Icon(Icons.skip_next), label: Text(t.nextSinger))),
            Expanded(child: LiveList(
              empty: t.queueEmpty, stream: () => db.collection('rooms/$roomId/karaoke_queue').orderBy('createdAt').snapshots().map(docs),
              item: (c, d) => ListTile(title: Text(d.s('title')), subtitle: Text(d.s('name')), trailing: manager || d.s('uid') == uid ? IconButton(onPressed: () => act('unqueue', {'entryId': d.id}), icon: const Icon(Icons.close)) : null),
            )),
          ]),
        ])),
      ]),
    );
  }
}

/// Timed lyrics for the current singer, driven by the server start time.
class KaraokeStage extends ConsumerStatefulWidget {
  const KaraokeStage({super.key, required this.song});
  final Doc song;
  @override
  ConsumerState<KaraokeStage> createState() => _KaraokeStageState();
}

class _KaraokeStageState extends ConsumerState<KaraokeStage> {
  late final Timer _tick = Timer.periodic(const Duration(milliseconds: 250), (_) => setState(() {}));
  @override
  void initState() {
    super.initState();
    _tick;
  }

  @override
  void dispose() {
    _tick.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final track = ref.watch(docProvider('music_tracks/${widget.song.s('trackId')}')).value;
    final lines = [for (final l in (track?.data['lyrics'] as List? ?? const [])) Doc('', Map<String, dynamic>.from(l as Map))];
    final start = widget.song.t('startedAt') ?? DateTime.now();
    final at = DateTime.now().difference(start).inMilliseconds / 1000;
    var i = lines.lastIndexWhere((l) => (l.data['t'] as num) <= at);
    if (i < 0) i = 0;
    return Panel(
      margin: const EdgeInsets.fromLTRB(12, 6, 12, 0), gradient: C.royal, padding: const EdgeInsets.all(12),
      child: Column(children: [
        Row(children: [const Icon(Icons.mic, color: C.gold, size: 18), const SizedBox(width: 6), Expanded(child: Text('${widget.song.s('name')} · ${widget.song.s('title')}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12.5)))]),
        if (lines.isNotEmpty) ...[
          const SizedBox(height: 6),
          Text(lines[i].s('line'), textAlign: TextAlign.center, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600, color: C.cream)),
          if (i + 1 < lines.length) Text(lines[i + 1].s('line'), textAlign: TextAlign.center, style: const TextStyle(fontSize: 12.5, color: C.muted)),
        ],
      ]),
    );
  }
}
