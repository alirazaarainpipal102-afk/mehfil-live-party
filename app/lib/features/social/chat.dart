import 'dart:async';
import 'dart:io';

import 'package:audioplayers/audioplayers.dart';
import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:path_provider/path_provider.dart';
import 'package:record/record.dart';

import '../../core/models.dart';
import '../../core/providers.dart';
import '../../core/services.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import 'report.dart';

/// Conversation id is the two uids in order, so both people always open the same thread.
String conversationId(String a, String b) => a.compareTo(b) < 0 ? '${a}_$b' : '${b}_$a';
String mediaLabel(BuildContext c, Doc d, String textKey) => switch (d.s('lastType')) { 'photo' => c.t.photo, 'voice' => c.t.voiceMessage, _ => d.s(textKey) };

class InboxTab extends ConsumerWidget {
  const InboxTab({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t, uid = ref.watch(myUid);
    return Column(children: [
      Padding(
        padding: const EdgeInsets.fromLTRB(16, 14, 8, 4),
        child: Row(children: [
          Expanded(child: Text(t.messages, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700))),
          TextButton.icon(onPressed: () => context.push('/friends'), icon: const Icon(Icons.people_outline), label: Text(t.friends)),
        ]),
      ),
      Expanded(
        child: LiveList(
          key: ValueKey(uid), empty: t.noMessages,
          stream: () => ref.read(dbProvider).collection('messages').where('users', arrayContains: uid).orderBy('updatedAt', descending: true).limit(50).snapshots().map(docs),
          item: (c, d) {
            final other = d.l('users').firstWhere((u) => u != uid, orElse: () => uid), info = Doc('', d.m('info')).sub(other), n = Doc('', d.m('unread')).i(uid);
            return ListTile(
              contentPadding: const EdgeInsets.symmetric(vertical: 2), leading: Avatar(info.s('photo'), name: info.s('name'), size: 50),
              title: Text(info.s('name'), maxLines: 1), subtitle: Text(mediaLabel(c, d, 'last'), maxLines: 1, overflow: TextOverflow.ellipsis),
              trailing: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.end, children: [
                Text(when(d.t('updatedAt')), style: const TextStyle(fontSize: 10.5, color: C.muted)), if (n > 0) Pill('$n', gold: true),
              ]),
              onTap: () => c.push('/chat/$other'),
            );
          },
        ),
      ),
    ]);
  }
}

class ChatScreen extends ConsumerStatefulWidget {
  const ChatScreen({super.key, required this.other});
  final String other;
  @override
  ConsumerState<ChatScreen> createState() => _ChatState();
}

class _ChatState extends ConsumerState<ChatScreen> {
  final _text = TextEditingController();
  AudioRecorder? _recorder; // created on first use
  late final String _uid = ref.read(myUid), _cid = conversationId(_uid, widget.other);
  DateTime? _recording;
  Timer? _clock;

  @override
  void dispose() {
    _clock?.cancel();
    _text.dispose();
    unawaited(_recorder?.dispose());
    super.dispose();
  }

  Future<bool> _post(Json d) => run(context, () => postContent(ref, 'messages/$_cid/items', d));

  Future<void> _send() async {
    final v = _text.text.trim();
    if (v.isEmpty) return;
    _text.clear();
    if (!await _post({'type': 'text', 'text': v}) && mounted) _text.text = v;
  }

  Future<void> _photo() async {
    final f = await pickPhoto();
    if (f == null || !mounted) return;
    await run(context, () async => _post({'type': 'photo', 'url': await ref.read(uploaderProvider).upload('chat/$_cid/$_uid', f, 'image/jpeg')}));
  }

  Future<void> _voice() async {
    final started = _recording;
    if (started != null) {
      _clock?.cancel();
      final path = await _recorder!.stop(), sec = DateTime.now().difference(started).inSeconds;
      if (mounted) setState(() => _recording = null);
      if (path == null || sec < 1 || !mounted) return;
      final file = File(path);
      await run(context, () async => _post({'type': 'voice', 'seconds': sec, 'url': await ref.read(uploaderProvider).upload('chat/$_cid/$_uid', file, 'audio/mp4')}));
      if (file.existsSync()) file.deleteSync();
      return;
    }
    final recorder = _recorder ??= AudioRecorder();
    if (!await recorder.hasPermission()) return mounted ? toast(context, context.t.micNeeded) : null;
    final dir = await getTemporaryDirectory();
    await recorder.start(const RecordConfig(bitRate: 48000, sampleRate: 22050, numChannels: 1), path: '${dir.path}/${newRequestId()}.m4a');
    if (!mounted) return;
    setState(() => _recording = DateTime.now());
    _clock = Timer.periodic(const Duration(seconds: 1), (_) {
      if (DateTime.now().difference(_recording!).inSeconds >= 60) {
        unawaited(_voice());
      } else {
        setState(() {});
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final t = context.t, u = ref.watch(userProvider(widget.other)).value, db = ref.read(dbProvider), blocked = ref.watch(blocksProvider).value?.contains(widget.other) ?? false;
    ref.listen(docProvider('messages/$_cid'), (_, d) {
      if (Doc('', d.value?.m('unread') ?? const {}).i(_uid) > 0) unawaited(db.doc('messages/$_cid').update({'unread.$_uid': 0}).catchError((_) {}));
    });
    return MehfilPage(
      title: u?.name ?? '',
      actions: [
        IconButton(tooltip: t.profile, onPressed: () => context.push('/user/${widget.other}'), icon: Avatar(u?.photo ?? '', name: u?.name ?? '', size: 30)),
        IconButton(tooltip: t.report, onPressed: () => reportDialog(context, ref, 'user', widget.other), icon: const Icon(Icons.flag_outlined)),
      ],
      body: Column(children: [
        Expanded(
          child: LiveList(
            reverse: true, empty: t.startChat,
            stream: () => db.collection('messages/$_cid/items').orderBy('createdAt', descending: true).limit(100).snapshots().map(docs),
            item: (c, d) => _Bubble(d, mine: d.s('uid') == _uid, onReport: () => reportDialog(c, ref, 'message', 'messages/$_cid/items/${d.id}')),
          ),
        ),
        if (blocked)
          Padding(padding: const EdgeInsets.all(16), child: Text(t.youBlocked, style: const TextStyle(color: C.muted)))
        else
          Padding(
            padding: const EdgeInsets.fromLTRB(8, 4, 8, 10),
            child: Row(children: [
              if (_recording == null) IconButton(tooltip: t.photo, onPressed: _photo, icon: const Icon(Icons.image_outlined, color: C.violet)),
              Expanded(child: _recording == null
                  ? TextField(controller: _text, maxLength: 1000, minLines: 1, maxLines: 4, decoration: InputDecoration(hintText: t.typeMessage, counterText: ''))
                  : Center(child: Text(t.recording(DateTime.now().difference(_recording!).inSeconds), style: const TextStyle(color: C.danger)))),
              IconButton(tooltip: t.voiceMessage, onPressed: _voice, icon: Icon(_recording == null ? Icons.mic_none : Icons.stop_circle, color: _recording == null ? C.violet : C.danger)),
              if (_recording == null) IconButton.filled(tooltip: t.send, onPressed: _send, icon: const Icon(Icons.send, size: 20)),
            ]),
          ),
      ]),
    );
  }
}

class _Bubble extends StatelessWidget {
  const _Bubble(this.d, {required this.mine, required this.onReport});
  final Doc d;
  final bool mine;
  final VoidCallback onReport;
  @override
  Widget build(BuildContext context) => Align(
    alignment: mine ? AlignmentDirectional.centerEnd : AlignmentDirectional.centerStart,
    child: GestureDetector(
      onLongPress: mine ? null : onReport,
      child: Container(
        constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * .74),
        margin: const EdgeInsets.symmetric(vertical: 3), padding: EdgeInsets.all(d.s('type') == 'photo' ? 4 : 11),
        decoration: BoxDecoration(gradient: mine ? C.royal : null, color: mine ? null : C.card, borderRadius: BorderRadius.circular(18)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.end, mainAxisSize: MainAxisSize.min, children: [
          switch (d.s('type')) {
            'photo' => ClipRRect(borderRadius: BorderRadius.circular(14), child: CachedNetworkImage(imageUrl: d.s('url'), width: 220, height: 220, memCacheWidth: 660, fit: BoxFit.cover, errorWidget: (_, _, _) => const SizedBox(width: 220, height: 120, child: Icon(Icons.broken_image)))),
            'voice' => VoiceNote(url: d.s('url'), seconds: d.i('seconds')),
            _ => UserText(d.s('text')),
          },
          Padding(padding: const EdgeInsets.only(top: 2, left: 4, right: 4), child: Text(when(d.t('createdAt')), style: const TextStyle(fontSize: 9.5, color: Color(0xFFCDBFE6)))),
        ]),
      ),
    ),
  );
}

class VoiceNote extends StatefulWidget {
  const VoiceNote({super.key, required this.url, required this.seconds});
  final String url;
  final int seconds;
  @override
  State<VoiceNote> createState() => _VoiceNoteState();
}

class _VoiceNoteState extends State<VoiceNote> {
  AudioPlayer? _p;
  bool _on = false;
  Future<void> _toggle() async {
    final p = _p ??= AudioPlayer()..onPlayerComplete.listen((_) => mounted ? setState(() => _on = false) : null);
    try {
      _on ? await p.stop() : await p.play(UrlSource(widget.url));
      if (mounted) setState(() => _on = !_on);
    } catch (_) {
      if (mounted) toast(context, context.t.errorGeneric);
    }
  }

  @override
  void dispose() {
    unawaited(_p?.dispose());
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => InkWell(
    onTap: _toggle,
    child: Row(mainAxisSize: MainAxisSize.min, children: [Icon(_on ? Icons.stop : Icons.play_arrow, color: C.gold), const Icon(Icons.graphic_eq), const Icon(Icons.graphic_eq), const SizedBox(width: 8), Text('${widget.seconds}s')]),
  );
}

class FriendsScreen extends ConsumerWidget {
  const FriendsScreen({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t, uid = ref.watch(myUid), db = ref.read(dbProvider);
    return DefaultTabController(
      length: 3,
      child: MehfilPage(
        title: t.friends,
        actions: [IconButton(tooltip: t.findUser, icon: const Icon(Icons.person_search), onPressed: () => findUser(context, ref))],
        bottom: TabBar(tabs: [Tab(text: t.friends), Tab(text: t.requests), Tab(text: t.following)]),
        body: TabBarView(children: [
          for (final status in ['accepted', 'pending'])
            LiveList(
              empty: status == 'accepted' ? t.noFriends : t.noRequests,
              stream: () => db.collection('friendships').where('users', arrayContains: uid).where('status', isEqualTo: status).limit(100).snapshots().map(docs),
              item: (c, d) => UserRow(
                d.l('users').firstWhere((u) => u != uid, orElse: () => uid),
                trailing: status == 'pending' && d.s('requestedBy') != uid
                    ? BusyButton(small: true, label: t.accept, onPressed: () => run(c, () => ref.read(backendProvider).call('friendAction', {'targetUid': d.s('requestedBy'), 'op': 'accept'})))
                    : status == 'pending' ? Text(t.sent, style: const TextStyle(color: C.muted)) : null,
              ),
            ),
          LiveList(
            empty: t.noFollowing, stream: () => db.collection('follows').where('follower', isEqualTo: uid).limit(100).snapshots().map(docs),
            item: (c, d) => UserRow(d.s('target')),
          ),
        ]),
      ),
    );
  }
}

/// Looks up a person by their public ID.
Future<void> findUser(BuildContext context, WidgetRef ref) async {
  final v = await ask(context, context.t.enterUserId, keyboard: TextInputType.number, max: 8);
  final id = int.tryParse(v ?? '');
  if (id == null || !context.mounted) return;
  await run(context, () async {
    final q = await ref.read(dbProvider).collection('users').where('publicId', isEqualTo: id).limit(1).get();
    if (!context.mounted) return;
    q.docs.isEmpty ? toast(context, context.t.errorNotFound) : unawaited(context.push('/user/${q.docs.first.id}'));
  });
}

class UserRow extends ConsumerWidget {
  const UserRow(this.uid, {super.key, this.trailing, this.subtitle});
  final String uid;
  final Widget? trailing;
  final String? subtitle;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final u = ref.watch(userProvider(uid)).value;
    return ListTile(
      contentPadding: EdgeInsets.zero, leading: Avatar(u?.photo ?? '', name: u?.name ?? ''), title: Text(u?.name ?? '…'),
      subtitle: Text(subtitle ?? (u == null ? '' : 'ID ${u.publicId} · Lv.${u.level}')), trailing: trailing, onTap: () => context.push('/user/$uid'),
    );
  }
}

class NotificationsScreen extends ConsumerWidget {
  const NotificationsScreen({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t, col = ref.read(dbProvider).collection('users/${ref.watch(myUid)}/notifications');
    return MehfilPage(
      title: t.notifications,
      body: LiveList(
        empty: t.noNotifications, stream: () => col.orderBy('createdAt', descending: true).limit(60).snapshots().map(docs),
        item: (c, d) {
          final name = d.s('title'), type = d.s('type'), data = Doc('', d.m('data'));
          final (String text, IconData icon, String? to) = switch (type) {
            'follow' => (t.nFollow(name), Icons.person_add_alt, '/user/${data.s('uid')}'),
            'friend_request' => (t.nFriend(name), Icons.group_add, '/friends'),
            'friend_accepted' => (t.nFriendOk(name), Icons.handshake, '/user/${data.s('uid')}'),
            'room_invite' => (t.nRoom(name, data.s('title')), Icons.mic, '/room/${data.s('roomId')}'),
            'coin_request' => (t.nTrade(name), Icons.swap_horiz, '/trades'),
            'withdrawal' || 'withdrawal_request' => (t.nWithdraw, Icons.payments_outlined, '/withdraw'),
            'family_request' => (t.nFamily(name), Icons.diversity_3, '/family/${data.s('familyId')}'),
            'family_accepted' => (t.nFamilyOk, Icons.diversity_3, '/family/${data.s('familyId')}'),
            _ => (type.endsWith('_approved') ? t.nApproved : t.nReviewed, Icons.verified_outlined, null),
          };
          return ListTile(
            leading: CircleAvatar(backgroundColor: C.card, child: Icon(icon, color: d.b('read') ? C.muted : C.gold)), title: Text(text, style: TextStyle(color: d.b('read') ? C.muted : Colors.white)), subtitle: Text(when(d.t('createdAt'))),
            onTap: () { unawaited(col.doc(d.id).update({'read': true}).catchError((_) {})); if (to != null) unawaited(c.push(to)); },
          );
        },
      ),
    );
  }
}
