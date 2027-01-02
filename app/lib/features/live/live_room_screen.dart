import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/models.dart';
import '../../core/providers.dart';
import '../../core/theme.dart';
import '../../core/voice.dart';
import '../../core/widgets.dart';
import '../games/games_api.dart' show playName;
import '../room/gifts.dart' show GiftBanners, GiftOverlay;
import '../help/reports.dart';
import 'gifts.dart';
import 'live_api.dart';
import 'live_room.dart';
import 'live_seats.dart';
import 'live_sheets.dart';
import '../membership/look.dart' show MemberName, WornBubble;
import 'lucky.dart';

class LiveRoomScreen extends ConsumerStatefulWidget {
  const LiveRoomScreen({super.key, required this.id, this.password});
  final String id;
  final String? password;
  @override
  ConsumerState<LiveRoomScreen> createState() => _LiveRoomScreenState();
}

class _LiveRoomScreenState extends ConsumerState<LiveRoomScreen> {
  late final _room = liveRoomProvider((id: widget.id, password: widget.password));
  LiveRoom get _ctl => ref.read(_room.notifier);

  /// The rooms on the home page are out of date after a visit.
  void _back() {
    ref.invalidate(liveRoomsProvider);
    ref.invalidate(myRoomsProvider);
    context.pop();
  }

  Future<void> _exit() async {
    if (!await confirm(context, context.t.leaveRoomTitle, yes: context.t.leave) || !mounted) return;
    unawaited(_ctl.leave());
    _back();
  }

  /// To the room a banner tells about. Only open rooms are named there.
  Future<void> _visit(String id, String title) async {
    if (!await confirm(context, context.t.goToRoom(title), yes: context.t.confirm) || !mounted) return;
    unawaited(_ctl.leave());
    ref.invalidate(liveRoomsProvider);
    context.pushReplacement('/room/$id');
  }

  Future<void> _act(Json action, {String? done}) => run(context, () => _ctl.seat(action), done: done);
  void _person(Person p) => unawaited(sheet<void>(context, LivePersonSheet(room: _room, person: p)));

  Future<void> _seatTap(Seat s, LiveState st, bool manager) async {
    final t = context.t, position = s.index + 1;
    if (!s.empty) return _person(Person.of(s.d.data['person']));
    if (manager) {
      final op = await showModalBottomSheet<String>(context: context, builder: (c) => SafeArea(child: Column(mainAxisSize: MainAxisSize.min, children: [
        if (!s.locked) ListTile(leading: const Icon(Icons.mic), title: Text(t.takeSeat), onTap: () => Navigator.pop(c, 'take')),
        ListTile(leading: Icon(s.locked ? Icons.lock_open : Icons.lock_outline), title: Text(s.locked ? t.unlockSeat : t.lockSeat), onTap: () => Navigator.pop(c, s.locked ? 'unlock' : 'lock')),
      ])));
      if (op != null && mounted) await _act({'action': op, 'position': position});
      return;
    }
    final rule = st.room!.d.s('seatPermission'), seated = st.seatOf(ref.read(myUid)) != null;
    if (seated || rule == 'open') return _act({'action': 'take', 'position': position});
    if (rule == 'moderators') return toast(context, t.micChosen);
    if (st.asked) return toast(context, t.micAsked);
    await _act({'action': 'request'}, done: t.micAsked);
  }

  @override
  Widget build(BuildContext context) {
    final t = context.t, st = ref.watch(_room), room = st.room, uid = ref.watch(myUid);
    ref.listen(_room.select((s) => s.invited), (_, invited) async {
      if (!invited) return;
      final yes = await confirm(context, t.micInviteTitle, yes: t.takeSeat);
      if (mounted) await _act({'action': yes ? 'accept_invite' : 'cancel_request'});
    });
    if (st.left != null) {
      final why = switch (st.left) {
        'kicked' || 'banned' => t.leftKicked, 'closed' => t.leftClosed, 'locked' => t.leftLocked, 'elsewhere' => t.leftElsewhere, 'blocked' => t.leftBlocked,
        'error' => friendly(context, st.error!), _ => t.roomEnded,
      };
      return PopScope(
        canPop: false, onPopInvokedWithResult: (did, _) => did ? null : _back(),
        child: MehfilPage(title: '', body: Empty(why, icon: Icons.meeting_room_outlined, action: FilledButton(onPressed: _back, child: Text(t.back)))),
      );
    }
    if (room == null) return MehfilPage(title: '', body: Center(child: Column(mainAxisSize: MainAxisSize.min, children: [const CircularProgressIndicator(), const SizedBox(height: 14), Text(t.joining)])));

    final manager = room.manages(uid), mine = st.seatOf(uid), picture = room.d.s('backgroundUrl');
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (did, _) => did ? null : unawaited(_exit()),
      child: DecoratedBox(
        decoration: BoxDecoration(
          gradient: const LinearGradient(colors: [Color(0xFF35166F), Color(0xFF170A2E), C.ink], begin: Alignment.topCenter, end: Alignment.bottomCenter),
          image: picture.isEmpty ? null : DecorationImage(image: ref.watch(photos)(picture), fit: BoxFit.cover, colorFilter: ColorFilter.mode(Colors.black.withValues(alpha: .38), BlendMode.darken), onError: (_, _) {}),
        ),
        child: Scaffold(
          backgroundColor: Colors.transparent,
          body: SafeArea(child: Stack(children: [Column(children: [
            _header(room, st, manager),
            _earning(room),
            if (!st.online) _Notice(t.liveReconnecting, icon: Icons.wifi_off) else if (st.voiceOff) _Notice(t.voiceOff, icon: Icons.volume_off, onTap: _ctl.retryVoice) else _VoiceNotice(onRetry: _ctl.retryVoice),
            if (room.announcement.isNotEmpty)
              Padding(padding: const EdgeInsets.fromLTRB(16, 6, 16, 0), child: Row(children: [
                const Icon(Icons.campaign, size: 16, color: C.gold), const SizedBox(width: 6),
                Expanded(child: UserText(room.announcement, maxLines: 2, style: const TextStyle(fontSize: 12.5, color: C.cream))),
              ])),
            Expanded(flex: 6, child: LiveSeats(seats: st.seats, emoji: st.emoji, onTap: (s) => _seatTap(s, st, manager), gifts: _ctl.gifts)),
            Expanded(flex: 4, child: Stack(children: [
              _Chat(lines: st.lines, onPerson: _person, onHold: (l) => _lineMenu(l, manager), onGame: (g) => context.push('/game/${g.id}')),
              // Beside the chat, because the bar below is full on a small phone.
              PositionedDirectional(end: 12, bottom: 6, child: Column(mainAxisSize: MainAxisSize.min, spacing: 6, children: [
                _side(t.emoji, const Icon(Icons.emoji_emotions_outlined, color: C.gold), () => sheet<void>(context, EmojiSheet(send: (e) => run(context, () => ref.read(roomsApi).emoji(widget.id, e))))),
                _side(t.luckyPlay, const GiftArt('lucky_clover', size: 28), () => unawaited(sheet<void>(context, LuckySheet(onSend: () { Navigator.pop(context); _gift(ref.read(_room), tab: 'lucky'); }), tall: true))),
                _side(t.games, const Icon(Icons.casino, color: C.gold), () => context.push('/games?room=${widget.id}')),
              ])),
              Positioned(left: 0, right: 0, top: 0, child: EntryBanner(people: _ctl.entries)),
            ])),
            _bar(room, st, mine, manager),
          ]), Positioned.fill(child: GiftOverlay(events: _ctl.gifts)), Positioned(top: 58, left: 10, right: 10, child: GiftBanners(events: _ctl.banners, here: widget.id, onRoom: _visit))])),
        ),
      ),
    );
  }


  Future<void> _lineMenu(ChatLine l, bool manager) async {
    final t = context.t, mine = l.from.id == ref.read(myUid);
    final op = await showModalBottomSheet<String>(context: context, builder: (c) => SafeArea(child: Column(mainAxisSize: MainAxisSize.min, children: [
      Padding(padding: const EdgeInsets.fromLTRB(20, 16, 20, 8), child: UserText(l.body, maxLines: 2, style: const TextStyle(color: C.muted))),
      if (mine || manager) ListTile(leading: const Icon(Icons.delete_outline, color: C.danger), title: Text(t.delete), onTap: () => Navigator.pop(c, 'delete')),
      if (!mine) ListTile(leading: const Icon(Icons.flag_outlined), title: Text(t.report), onTap: () => Navigator.pop(c, 'report')),
    ])));
    if (!mounted) return;
    if (op == 'delete') await run(context, () => ref.read(roomsApi).unsay(widget.id, l.id));
    if (op == 'report' && mounted) await openReport(context, ReportedMessage(l.id));
  }

  Widget _side(String tip, Widget icon, VoidCallback f) => IconButton(tooltip: tip, onPressed: f, icon: icon, style: IconButton.styleFrom(backgroundColor: C.card, side: const BorderSide(color: C.line), minimumSize: const Size(44, 44)));

  /// The coin value of all gifts sent in this room.
  Widget _earning(Room room) => Align(alignment: AlignmentDirectional.centerStart, child: Padding(
    padding: const EdgeInsetsDirectional.fromSTEB(12, 6, 12, 0),
    child: Semantics(button: true, child: InkWell(
      borderRadius: BorderRadius.circular(20), onTap: () => sheet<void>(context, RoomGiftsSheet(roomId: widget.id), tall: true),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 5),
        decoration: BoxDecoration(color: Colors.black.withValues(alpha: .32), borderRadius: BorderRadius.circular(20), border: Border.all(color: C.gold.withValues(alpha: .5))),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          Text(context.t.roomEarning, style: const TextStyle(fontSize: 12, color: C.cream)), const SizedBox(width: 8), Amount(room.d.i('giftCoins'), size: 13), const Icon(Icons.chevron_right, size: 16, color: C.gold),
        ]),
      ),
    )),
  ));

  void _gift(LiveState st, {String tab = 'hot'}) {
    final my = ref.read(myUid), people = {for (final s in st.seats) if (!s.empty && s.uid != my) s.uid: Person(Doc(s.uid, {'name': s.name, 'photoUrl': s.photo}))};
    if (people.isEmpty) return toast(context, context.t.giftNobody);
    unawaited(sheet<void>(context, LiveGifts(roomId: widget.id, people: people, tab: tab)));
  }

  Widget _header(Room room, LiveState st, bool manager) => Padding(
    padding: const EdgeInsets.fromLTRB(12, 8, 4, 0),
    child: Row(children: [
      Avatar(room.cover, name: room.hostName, size: 44, ring: C.gold), const SizedBox(width: 10),
      Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        UserText(room.title, maxLines: 1, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15.5)),
        Text('ID ${room.d.i('publicId')}', style: const TextStyle(fontSize: 11, color: C.muted)),
      ])),
      if (manager && st.requests.isNotEmpty) Badge.count(count: st.requests.length, child: IconButton(tooltip: context.t.micRequests, onPressed: () => sheet<void>(context, MicRequestsSheet(room: _room), tall: true), icon: const Icon(Icons.pan_tool_outlined, color: C.gold))),
      ActionChip(avatar: const Icon(Icons.groups, size: 17, color: C.violet), label: Text(compact(room.online)), onPressed: () => sheet<void>(context, PeopleSheet(id: widget.id, onTap: (p) { Navigator.pop(context); _person(p); }), tall: true)),
      if (room.hostId != ref.read(myUid)) IconButton(tooltip: context.t.reportRoom, onPressed: () => openReport(context, ReportedRoom(widget.id)), icon: const Icon(Icons.flag_outlined)),
      IconButton(tooltip: context.t.leave, onPressed: _exit, icon: const Icon(Icons.power_settings_new)),
    ]),
  );

  Widget _bar(Room room, LiveState st, Seat? mine, bool manager) {
    final t = context.t;
    Widget round(IconData i, String tip, VoidCallback f, {Color? bg, Color color = Colors.white}) => Padding(
      padding: const EdgeInsetsDirectional.only(start: 6),
      child: IconButton(tooltip: tip, onPressed: f, icon: Icon(i, color: color), style: IconButton.styleFrom(backgroundColor: bg ?? C.card, minimumSize: const Size(44, 44))),
    );
    return Padding(
      padding: const EdgeInsets.fromLTRB(12, 6, 12, 10),
      child: Row(children: [
        Expanded(child: InkWell(
          onTap: () => sheet<void>(context, _ChatInput(send: _ctl.say)),
          child: Container(
            height: 44, alignment: AlignmentDirectional.centerStart, padding: const EdgeInsets.symmetric(horizontal: 14),
            decoration: BoxDecoration(color: C.card, borderRadius: BorderRadius.circular(24)), child: Text(t.sayHi, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: C.muted)),
          ),
        )),
        if (mine != null) ...[
          round(mine.muted ? Icons.mic_off : Icons.mic, mine.muted ? t.unmute : t.mute, () => _act({'action': mine.muted ? 'unmute' : 'mute'}), bg: mine.muted ? C.danger : C.purple),
          round(Icons.arrow_downward, t.leaveSeat, () => _act({'action': 'leave'})),
        ] else if (!manager && room.d.s('seatPermission') == 'request')
          round(Icons.pan_tool_outlined, st.asked ? t.cancelMicRequest : t.askMic, () => _act({'action': st.asked ? 'cancel_request' : 'request'}, done: st.asked ? null : t.micAsked), bg: st.asked ? C.gold : null, color: st.asked ? C.ink : Colors.white),
        round(Icons.card_giftcard, t.gift, () => _gift(st), bg: C.gold, color: C.ink),
        if (manager) round(Icons.tune, t.roomManage, () => unawaited(sheet<void>(context, LiveSettings(room: _room)))),
      ]),
    );
  }
}

class _Notice extends StatelessWidget {
  const _Notice(this.text, {required this.icon, this.onTap});
  final String text;
  final IconData icon;
  final VoidCallback? onTap;
  @override
  Widget build(BuildContext context) => InkWell(
    onTap: onTap,
    child: Container(
      margin: const EdgeInsets.fromLTRB(16, 6, 16, 0), padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
      decoration: BoxDecoration(color: C.card, borderRadius: BorderRadius.circular(12)),
      child: Row(children: [Icon(icon, size: 15, color: C.gold), const SizedBox(width: 8), Expanded(child: Text(text, style: const TextStyle(fontSize: 12)))]),
    ),
  );
}

class _VoiceNotice extends ConsumerWidget {
  const _VoiceNotice({required this.onRetry});
  final VoidCallback onRetry;
  @override
  Widget build(BuildContext context, WidgetRef ref) => ValueListenableBuilder(
    valueListenable: ref.read(voiceProvider).status,
    builder: (c, s, _) => switch (s) {
      VoiceStatus.connecting => _Notice(c.t.voiceConnecting, icon: Icons.wifi_tethering),
      VoiceStatus.reconnecting => _Notice(c.t.voiceReconnecting, icon: Icons.wifi_tethering),
      VoiceStatus.failed => _Notice(c.t.voiceFailed, icon: Icons.refresh, onTap: onRetry),
      _ => const SizedBox.shrink(),
    },
  );
}

class _Chat extends StatelessWidget {
  const _Chat({required this.lines, required this.onPerson, required this.onHold, required this.onGame});
  final List<ChatLine> lines;
  final void Function(Doc) onGame;
  final void Function(Person) onPerson;
  final void Function(ChatLine) onHold;
  @override
  Widget build(BuildContext context) => ListView.builder(
    reverse: true, padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6), itemCount: lines.length,
    itemBuilder: (c, i) {
      final l = lines[lines.length - 1 - i];
      if (l.joined) return Padding(key: ValueKey(l.id), padding: const EdgeInsets.symmetric(vertical: 3), child: Text(c.t.joined(l.from.name), style: const TextStyle(fontSize: 12, color: C.muted)));
      if (l.emoji case final e?) return Padding(key: ValueKey(l.id), padding: const EdgeInsets.symmetric(vertical: 3), child: Text('${l.from.name}  $e', style: const TextStyle(fontSize: 13, color: C.muted)));
      if (l.game case final g?) {
        return Align(key: ValueKey(l.id), alignment: AlignmentDirectional.centerStart, child: ActionChip(avatar: const Icon(Icons.casino, size: 16, color: C.gold), label: Text(c.t.gameOpened(l.from.name, playName(c, g.s('game'), g.s('mode'))), overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12.5)), onPressed: () => onGame(g)));
      }
      if (l.gift case final g?) {
        return Padding(key: ValueKey(l.id), padding: const EdgeInsets.symmetric(vertical: 3), child: Text(giftText(c, g), style: const TextStyle(fontSize: 12.5, color: C.gold)));
      }
      return Align(
        key: ValueKey(l.id), alignment: AlignmentDirectional.centerStart,
        child: GestureDetector(
          onTap: () => onPerson(l.from), onLongPress: () => onHold(l),
          child: _Said(from: l.from, child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              // A long name goes under the badges.
              Wrap(spacing: 6, runSpacing: 2, crossAxisAlignment: WrapCrossAlignment.center, children: [
                LevelBadges(level: l.from.level, vip: l.from.vip, svip: l.from.svip),
                MemberName(l.from.name, vip: l.from.vip, svip: l.from.svip, on: l.from.goldName, style: const TextStyle(fontSize: 12, color: C.violet, fontWeight: FontWeight.w600)),
              ]),
              const SizedBox(height: 2),
              UserText(l.body, style: const TextStyle(fontSize: 13.5)),
            ])),
        ),
      );
    },
  );
}

/// What somebody said, in the bubble they wear.
class _Said extends StatelessWidget {
  const _Said({required this.from, required this.child});
  final Person from;
  final Widget child;
  @override
  Widget build(BuildContext context) => WornBubble(
    url: from.wear('bubble'),
    plain: Container(margin: const EdgeInsets.symmetric(vertical: 3), padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7), decoration: _bubble(from), child: child),
    child: child,
  );
}

/// Members speak in a richer bubble.
BoxDecoration _bubble(Person p) {
  const round = BorderRadiusDirectional.only(topStart: Radius.circular(4), topEnd: Radius.circular(16), bottomStart: Radius.circular(16), bottomEnd: Radius.circular(16));
  if (p.svip > 0) return BoxDecoration(borderRadius: round, border: Border.all(color: C.gold), gradient: const LinearGradient(colors: [Color(0xE05A1238), Color(0xE0230A2B)]), boxShadow: const [BoxShadow(color: Color(0x55FF4F8B), blurRadius: 8)]);
  if (p.vip > 0) return BoxDecoration(borderRadius: round, border: Border.all(color: C.gold.withValues(alpha: .55)), gradient: const LinearGradient(colors: [Color(0xCC4A3208), Color(0xCC1D1206)]));
  return BoxDecoration(color: Colors.black.withValues(alpha: .32), borderRadius: round);
}

class _ChatInput extends StatefulWidget {
  const _ChatInput({required this.send});
  final Future<void> Function(String) send;
  @override
  State<_ChatInput> createState() => _ChatInputState();
}

class _ChatInputState extends State<_ChatInput> {
  final _c = TextEditingController();
  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    final text = _c.text.trim();
    if (text.isEmpty) return;
    _c.clear();
    if (!await run(context, () => widget.send(text)) && mounted && _c.text.isEmpty) _c.text = text;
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
