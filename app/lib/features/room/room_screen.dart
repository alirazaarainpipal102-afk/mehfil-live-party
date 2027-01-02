import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/models.dart';
import '../../core/providers.dart';
import '../../core/theme.dart';
import '../../core/voice.dart';
import '../../core/widgets.dart';
import '../home/home.dart' show frameColor;
import '../social/report.dart';
import '../membership/look.dart';
import 'gifts.dart';
import 'room_controller.dart';
import 'room_sheets.dart';

class RoomScreen extends ConsumerStatefulWidget {
  const RoomScreen({super.key, required this.roomId, this.password});
  final String roomId;
  final String? password;
  @override
  ConsumerState<RoomScreen> createState() => _RoomScreenState();
}

class _RoomScreenState extends ConsumerState<RoomScreen> {
  late final _arg = (id: widget.roomId, password: widget.password);
  final _gifts = StreamController<Doc>.broadcast();
  int? _asked;

  @override
  void dispose() {
    unawaited(_gifts.close());
    super.dispose();
  }

  RoomController get _ctl => ref.read(roomControllerProvider(_arg).notifier);

  Future<void> _exit() async {
    if (!await confirm(context, context.t.leaveRoomTitle, yes: context.t.leave) || !mounted) return;
    unawaited(_ctl.leave());
    context.pop();
  }

  void _person(String uid, String name, List<Seat> seats) => unawaited(sheet<void>(context, PersonSheet(roomId: widget.roomId, uid: uid, name: name, act: _ctl.seat, seats: seats)));

  Future<void> _seatTap(Seat s, List<Seat> seats, bool manager) async {
    final t = context.t;
    if (!s.empty) return _person(s.uid, s.name, seats);
    if (!manager) { await run(context, () => _ctl.seat('take', {'index': s.index})); return; }
    final op = await showModalBottomSheet<String>(context: context, builder: (c) => SafeArea(child: Column(mainAxisSize: MainAxisSize.min, children: [
      ListTile(leading: const Icon(Icons.mic), title: Text(t.takeSeat), onTap: () => Navigator.pop(c, 'take')),
      ListTile(leading: Icon(s.locked ? Icons.lock_open : Icons.lock_outline), title: Text(s.locked ? t.unlockSeat : t.lockSeat), onTap: () => Navigator.pop(c, 'lock')),
    ])));
    if (op == null || !mounted) return;
    await run(context, () => _ctl.seat(op, {'index': s.index, if (op == 'lock') 'locked': !s.locked}));
  }

  @override
  Widget build(BuildContext context) {
    final t = context.t, st = ref.watch(roomControllerProvider(_arg)), room = ref.watch(roomProvider(widget.roomId)), my = ref.watch(me);
    ref.listen(roomControllerProvider(_arg), (_, s) async {
      if (s.invite != null && s.invite != _asked) {
        _asked = s.invite;
        final yes = await confirm(context, t.micInviteTitle, yes: t.takeSeat);
        if (yes && context.mounted) await run(context, () => _ctl.seat('take', {'index': s.invite}));
      } else if (s.invite == null) {
        _asked = null;
      }
    });
    if (st.phase == Phase.left) {
      return MehfilPage(title: '', body: Empty(st.error != null ? friendly(context, st.error!) : st.removed ? t.roomEnded : t.youLeft, icon: Icons.meeting_room_outlined, action: FilledButton(onPressed: () => context.pop(), child: Text(t.back))));
    }
    if (st.phase == Phase.joining || room == null) return MehfilPage(title: '', body: Center(child: Column(mainAxisSize: MainAxisSize.min, children: [const CircularProgressIndicator(), const SizedBox(height: 14), Text(t.joining)])));

    final manager = room.manages(my.uid) || my.isStaff, mine = st.seatOf(my.uid);
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (did, _) => did ? null : unawaited(_exit()),
      child: DecoratedBox(
        decoration: const BoxDecoration(gradient: LinearGradient(colors: [Color(0xFF35166F), Color(0xFF170A2E), C.ink], begin: Alignment.topCenter, end: Alignment.bottomCenter)),
        child: Scaffold(
          backgroundColor: Colors.transparent,
          body: SafeArea(
            child: Stack(children: [
              Column(children: [
                _header(room, st),
                _VoiceBar(onRetry: _ctl.retryVoice),
                if (room.announcement.isNotEmpty)
                  Padding(padding: const EdgeInsets.fromLTRB(16, 6, 16, 0), child: Row(children: [
                    const Icon(Icons.campaign, size: 16, color: C.gold), const SizedBox(width: 6),
                    Expanded(child: UserText(room.announcement, maxLines: 2, style: const TextStyle(fontSize: 12.5, color: C.cream))),
                  ])),
                if (room.karaoke != null) KaraokeStage(song: room.karaoke!),
                Flexible(flex: 6, child: SeatGrid(seats: st.seats, onTap: (s) => _seatTap(s, st.seats, manager))),
                Expanded(flex: 5, child: RoomChat(roomId: widget.roomId, onGift: _gifts.add, onPerson: (u, n) => _person(u, n, st.seats))),
                _bar(room, st, mine),
              ]),
              Positioned.fill(child: GiftOverlay(events: _gifts.stream)),
            ]),
          ),
        ),
      ),
    );
  }

  Widget _header(Room room, RoomState st) => Padding(
    padding: const EdgeInsets.fromLTRB(12, 8, 4, 0),
    child: Row(children: [
      Avatar(room.cover, name: room.hostName, size: 44, ring: frameColor(room.frame)),
      const SizedBox(width: 10),
      Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(room.title, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15.5)),
        Row(children: [
          Text('ID ${room.id.substring(1)}', style: const TextStyle(fontSize: 11, color: C.muted)), const SizedBox(width: 6), Pill('Lv.${room.level}', gold: room.level >= 5),
        ]),
      ])),
      ActionChip(
        avatar: const Icon(Icons.groups, size: 17, color: C.violet), label: Text(compact(room.online)),
        onPressed: () => sheet<void>(context, MembersSheet(roomId: widget.roomId, onTap: (u, n) { Navigator.pop(context); _person(u, n, st.seats); }), tall: true),
      ),
      IconButton(tooltip: context.t.leave, onPressed: _exit, icon: const Icon(Icons.power_settings_new)),
    ]),
  );

  Widget _bar(Room room, RoomState st, Seat? mine) {
    final t = context.t;
    Widget round(IconData i, String tip, VoidCallback f, {Color? bg, Color color = Colors.white}) => Padding(
      padding: const EdgeInsetsDirectional.only(start: 6),
      child: IconButton(tooltip: tip, onPressed: f, icon: Icon(i, color: color), style: IconButton.styleFrom(backgroundColor: bg ?? C.card, minimumSize: const Size(44, 44))),
    );
    return Padding(
      padding: const EdgeInsets.fromLTRB(12, 6, 12, 10),
      child: Row(children: [
        Expanded(
          child: InkWell(
            onTap: () => sheet<void>(context, _ChatInput(roomId: widget.roomId)),
            child: Container(
              height: 44, alignment: AlignmentDirectional.centerStart, padding: const EdgeInsets.symmetric(horizontal: 14),
              decoration: BoxDecoration(color: C.card, borderRadius: BorderRadius.circular(24)), child: Text(t.sayHi, maxLines: 1, style: const TextStyle(color: C.muted)),
            ),
          ),
        ),
        if (mine != null) round(mine.muted ? Icons.mic_off : Icons.mic, mine.muted ? t.unmute : t.mute, () => run(context, () => _ctl.seat('mute', {'muted': !mine.muted})), bg: mine.muted ? C.danger : C.purple),
        if (mine != null) round(Icons.arrow_downward, t.leaveSeat, () => run(context, () => _ctl.seat('leave'))),
        round(Icons.card_giftcard, t.gift, () => sheet<void>(context, GiftPanel(roomId: widget.roomId, targets: {for (final s in st.seats) if (!s.empty && s.uid != ref.read(myUid)) s.uid: s.name})), bg: C.gold, color: C.ink),
        round(Icons.more_horiz, t.more, () => _menu(room)),
      ]),
    );
  }

  void _menu(Room room) {
    final t = context.t, manager = room.manages(ref.read(myUid)) || ref.read(me).isStaff;
    unawaited(showModalBottomSheet<void>(context: context, builder: (c) => SafeArea(
      child: Column(mainAxisSize: MainAxisSize.min, children: [
        ListTile(leading: const Icon(Icons.queue_music), title: Text(t.karaokeMusic), onTap: () { Navigator.pop(c); unawaited(sheet<void>(context, MusicSheet(roomId: widget.roomId), tall: true)); }),
        ListTile(leading: const Icon(Icons.sports_esports), title: Text(t.games), onTap: () { Navigator.pop(c); unawaited(context.push('/games?room=${widget.roomId}')); }),
        if (manager) ListTile(leading: const Icon(Icons.tune), title: Text(t.roomSettings), onTap: () { Navigator.pop(c); unawaited(sheet<void>(context, RoomSettings(roomId: widget.roomId, onClose: () => Navigator.of(context).pop()))); }),
        ListTile(leading: const Icon(Icons.flag_outlined), title: Text(t.reportRoom), onTap: () { Navigator.pop(c); unawaited(reportDialog(context, ref, 'room', widget.roomId)); }),
      ]),
    )));
  }
}

class _VoiceBar extends ConsumerWidget {
  const _VoiceBar({required this.onRetry});
  final Future<void> Function() onRetry;
  @override
  Widget build(BuildContext context, WidgetRef ref) => ValueListenableBuilder(
    valueListenable: ref.read(voiceProvider).status,
    builder: (c, s, _) {
      final text = switch (s) { VoiceStatus.connecting => c.t.voiceConnecting, VoiceStatus.reconnecting => c.t.voiceReconnecting, VoiceStatus.failed => c.t.voiceFailed, _ => null };
      if (text == null) return const SizedBox.shrink();
      return InkWell(
        onTap: s == VoiceStatus.failed ? onRetry : null,
        child: Container(
          margin: const EdgeInsets.fromLTRB(16, 6, 16, 0), padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
          decoration: BoxDecoration(color: C.card, borderRadius: BorderRadius.circular(12)),
          child: Row(children: [Icon(s == VoiceStatus.failed ? Icons.refresh : Icons.wifi_tethering, size: 15, color: C.gold), const SizedBox(width: 8), Expanded(child: Text(text, style: const TextStyle(fontSize: 12)))]),
        ),
      );
    },
  );
}

class SeatGrid extends ConsumerWidget {
  const SeatGrid({super.key, required this.seats, required this.onTap, this.gifts});

  /// Small gifts play on the seat of whoever got them.
  final Stream<Doc>? gifts;
  final List<Seat> seats;
  final void Function(Seat) onTap;
  @override
  Widget build(BuildContext context, WidgetRef ref) => ValueListenableBuilder(
    valueListenable: ref.read(voiceProvider).speaking,
    builder: (_, speaking, _) => GridView.builder(
      padding: const EdgeInsets.fromLTRB(12, 12, 12, 0),
      gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(crossAxisCount: seats.length > 12 ? 5 : 4, mainAxisExtent: seats.any((s) => s.d.data['giftCoins'] != null) ? 104 : 92, crossAxisSpacing: 4),
      itemCount: seats.length,
      itemBuilder: (_, i) => SeatTile(seats[i], talking: !seats[i].empty && !seats[i].muted && speaking.contains(seats[i].agoraUid), onTap: () => onTap(seats[i]), gifts: gifts),
    ),
  );
}

class SeatTile extends StatelessWidget {
  const SeatTile(this.seat, {super.key, required this.talking, required this.onTap, this.gifts});
  final Seat seat;
  final Stream<Doc>? gifts;
  final bool talking;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => Semantics(
    button: true,
    child: GestureDetector(
      behavior: HitTestBehavior.opaque, onTap: onTap,
      child: Column(children: [
        SizedBox(
          width: 64, height: 64,
          child: Stack(alignment: Alignment.center, children: [
            AnimatedContainer(
              duration: const Duration(milliseconds: 250), width: talking ? 64 : 54, height: talking ? 64 : 54,
              decoration: BoxDecoration(shape: BoxShape.circle, border: Border.all(color: talking ? C.gold : Colors.transparent, width: 2), boxShadow: talking ? const [BoxShadow(color: Color(0x88F3C04B), blurRadius: 14)] : null),
            ),
            if (seat.empty)
              Container(width: 54, height: 54, decoration: BoxDecoration(shape: BoxShape.circle, color: Colors.white.withValues(alpha: .07), border: Border.all(color: Colors.white24)), child: Icon(seat.locked ? Icons.lock : seat.index == 0 ? Icons.star_outline : Icons.mic_none, color: seat.index == 0 ? C.gold : Colors.white54, size: 22))
            else
              FramedAvatar(seat.photo, frame: seat.frame, name: seat.name, size: 54, ring: seat.index == 0 ? C.gold : null),
            if (!seat.empty && seat.muted) const PositionedDirectional(bottom: 2, end: 2, child: CircleAvatar(radius: 10, backgroundColor: C.danger, child: Icon(Icons.mic_off, size: 12, color: Colors.white))),
            if (!seat.empty && gifts != null) Positioned.fill(child: SeatGift(key: ValueKey(seat.uid), events: gifts!, uid: seat.uid)),
          ]),
        ),
        Text(seat.empty ? '${seat.index + 1}' : seat.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 11.5, height: 1.4, color: seat.empty ? C.muted : Colors.white)),
        // Coins of the gifts this person received here today.
        if (!seat.empty && seat.d.data['giftCoins'] != null) Semantics(label: context.t.seatReceived, child: Amount(seat.d.i('giftCoins'), size: 10.5)),
      ]),
    ),
  );
}

class RoomChat extends ConsumerStatefulWidget {
  const RoomChat({super.key, required this.roomId, required this.onGift, required this.onPerson});
  final String roomId;
  final void Function(Doc) onGift;
  final void Function(String uid, String name) onPerson;
  @override
  ConsumerState<RoomChat> createState() => _RoomChatState();
}

class _RoomChatState extends ConsumerState<RoomChat> {
  List<Doc> _list = const [];
  Set<String>? _seen;
  late final StreamSubscription<List<Doc>> _sub;

  @override
  void initState() {
    super.initState();
    _sub = ref.read(dbProvider).collection('rooms/${widget.roomId}/messages').orderBy('createdAt', descending: true).limit(60).snapshots().map(docs).listen((l) {
      // Only gifts that arrive after joining are animated.
      final seen = _seen;
      if (seen != null) {
        for (final m in l.reversed) {
          if (m.s('type') == 'gift' && !seen.contains(m.id)) widget.onGift(m);
        }
      }
      _seen = l.map((m) => m.id).toSet();
      if (mounted) setState(() => _list = l);
    }, onError: (_) {});
  }

  @override
  void dispose() {
    unawaited(_sub.cancel());
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final blocked = ref.watch(blocksProvider).value ?? const {};
    final list = _list.where((m) => !blocked.contains(m.s('uid'))).toList();
    return ShaderMask(
      shaderCallback: (r) => const LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: [Colors.transparent, Colors.white], stops: [0, .12]).createShader(r),
      blendMode: BlendMode.dstIn,
      child: ListView.builder(
        reverse: true, padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6), itemCount: list.length,
        itemBuilder: (c, i) {
          final m = list[i], type = m.s('type');
          if (type == 'join') return Padding(padding: const EdgeInsets.symmetric(vertical: 3), child: Text(c.t.joined(m.s('name')), style: const TextStyle(fontSize: 12, color: C.muted)));
          final gift = type == 'gift';
          return Align(
            alignment: AlignmentDirectional.centerStart,
            child: GestureDetector(
              onTap: () => widget.onPerson(m.s('uid'), m.s('name')),
              onLongPress: () => reportDialog(c, ref, 'message', 'rooms/${widget.roomId}/messages/${m.id}'),
              child: Container(
                margin: const EdgeInsets.symmetric(vertical: 3), padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
                decoration: BoxDecoration(color: gift ? null : Colors.black.withValues(alpha: .32), gradient: gift ? C.royal : null, borderRadius: BorderRadius.circular(16)),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Row(mainAxisSize: MainAxisSize.min, children: [
                    LevelBadges(level: m.i('level'), vip: m.i('vip')), const SizedBox(width: 6),
                    Flexible(child: Text(m.s('name'), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: C.violet, fontWeight: FontWeight.w600))),
                  ]),
                  const SizedBox(height: 2),
                  gift
                      ? Row(mainAxisSize: MainAxisSize.min, children: [
                          GiftArt(m.s('giftId'), size: 24), const SizedBox(width: 6),
                          Flexible(child: Text('${c.urdu ? m.s('giftNameUr') : m.s('giftName')} ×${m.i('count')} · ${m.l('toNames').join('، ')}', style: const TextStyle(fontSize: 13, color: C.cream))),
                        ])
                      : UserText(m.s('text'), style: const TextStyle(fontSize: 13.5)),
                ]),
              ),
            ),
          );
        },
      ),
    );
  }
}

class _ChatInput extends ConsumerStatefulWidget {
  const _ChatInput({required this.roomId});
  final String roomId;
  @override
  ConsumerState<_ChatInput> createState() => _ChatInputState();
}

class _ChatInputState extends ConsumerState<_ChatInput> {
  final _c = TextEditingController();
  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    final text = _c.text.trim(), u = ref.read(me);
    if (text.isEmpty) return;
    _c.clear();
    final ok = await run(context, () => postContent(ref, 'rooms/${widget.roomId}/messages', {'type': 'text', 'name': u.name, 'photo': u.photo, 'level': u.level, 'vip': u.vip, 'text': text}));
    if (!ok && mounted) _c.text = text;
  }

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.fromLTRB(12, 0, 12, 12),
    child: Row(children: [
      Expanded(child: TextField(controller: _c, autofocus: true, maxLength: 500, onSubmitted: (_) => _send(), textInputAction: TextInputAction.send, decoration: InputDecoration(hintText: context.t.sayHi, counterText: ''))),
      const SizedBox(width: 8),
      IconButton.filled(tooltip: context.t.send, onPressed: _send, icon: const Icon(Icons.send)),
    ]),
  );
}
