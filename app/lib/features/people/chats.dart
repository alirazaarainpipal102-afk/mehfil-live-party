import 'dart:async';

import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/models.dart';
import '../../core/providers.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../help/help_api.dart';
import '../help/help_widgets.dart';
import '../help/reports.dart';
import '../live/live_api.dart';
import 'people.dart';
import 'people_api.dart';
import 'voice_note.dart';

/// The Messages tab: my family's chat, then private chats, newest first.
class ChatsTab extends ConsumerWidget {
  const ChatsTab({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t, v = ref.watch(mailbox.select((m) => m.chats)), api = ref.read(peopleApi), family = ref.watch(myFamilyProvider).value?.family, unread = ref.watch(unreadChatsProvider).value, asking = ref.watch(requestCountProvider).value ?? 0;
    Widget badge(int n) => n == 0 ? const SizedBox.shrink() : Badge.count(count: n, backgroundColor: C.gold, textColor: C.ink);
    return PagedList(
      version: v, load: api.chats, empty: t.noMessages, onRefresh: () => ref.read(mailbox.notifier).changed(people: true, families: true),
      header: [
        Padding(padding: const EdgeInsetsDirectional.only(start: 8, bottom: 6), child: Row(children: [
          Expanded(child: Text(t.messages, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700))),
          IconButton(tooltip: t.findUser, onPressed: () => findPerson(context, ref), icon: const Icon(Icons.person_search)),
          IconButton(tooltip: t.friends, onPressed: () => context.push(asking > 0 ? '/friends?tab=requests' : '/friends'), icon: Badge.count(count: asking, isLabelVisible: asking > 0, child: const Icon(Icons.group_outlined))),
        ])),
        if (family != null) Panel(
          margin: const EdgeInsets.fromLTRB(8, 0, 8, 8), padding: const EdgeInsets.all(12), gradient: C.royal, onTap: () => context.push('/family/${family.id}/chat'),
          child: Row(children: [Crest(family.s('tag'), logo: family.s('logoUrl'), size: 44), const SizedBox(width: 12), Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [UserText(family.s('name'), maxLines: 1, style: const TextStyle(fontWeight: FontWeight.w600)), Text(t.familyChat, style: const TextStyle(fontSize: 12, color: C.cream))])), badge(unread?.family ?? 0)]),
        ),
      ],
      item: (c, m) {
        final p = Person.of(m['person']), last = Doc('', Map<String, dynamic>.from(m['last'] as Map)), n = m['unread'] as int;
        final text = last.s('body').isNotEmpty ? last.s('body').replaceAll('\n', ' ') : last.s('kind') == 'voice' ? '🎤 ${t.voiceMessage}' : t.photo;
        return ListTile(
          leading: Avatar(p.photo, name: p.name, size: 48), title: Text(p.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontWeight: n > 0 ? FontWeight.w700 : FontWeight.w500)),
          subtitle: Row(children: [
            if (last.b('mine')) Padding(padding: const EdgeInsetsDirectional.only(end: 4), child: Ticks(read: last.b('read'))),
            Expanded(child: UserText(text, maxLines: 1, align: c.urdu ? TextAlign.right : TextAlign.left, style: TextStyle(fontSize: 13, color: n > 0 ? C.cream : C.muted))),
          ]),
          trailing: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.end, children: [Text(when(time(last, 'createdAt')), style: const TextStyle(fontSize: 11, color: C.muted)), const SizedBox(height: 4), badge(n)]),
          onTap: () => c.push('/chat/${p.id}'),
        );
      },
    );
  }
}

/// The family's logo, or its tag on gold.
class Crest extends StatelessWidget {
  const Crest(this.tag, {super.key, this.logo = '', this.size = 52});
  final String tag, logo;
  final double size;
  @override
  Widget build(BuildContext context) {
    final words = Center(child: FittedBox(child: Padding(padding: const EdgeInsets.all(6), child: Text(tag, textScaler: TextScaler.noScaling, style: TextStyle(fontSize: size * .3, color: C.ink, fontWeight: FontWeight.w700)))));
    return Container(
      width: size, height: size, padding: logo.isEmpty ? null : EdgeInsets.all(size * .035), decoration: BoxDecoration(gradient: C.goldGradient, borderRadius: BorderRadius.circular(size * .3)),
      child: logo.isEmpty ? words : ClipRRect(borderRadius: BorderRadius.circular(size * .27), child: Photo(logo, cacheWidth: 256, missing: words)),
    );
  }
}

/// One tick: sent. Two: read.
class Ticks extends StatelessWidget {
  const Ticks({super.key, required this.read});
  final bool read;
  @override
  Widget build(BuildContext context) => Icon(read ? Icons.done_all : Icons.done, size: 15, color: read ? C.gold : Colors.white60, semanticLabel: read ? context.t.seen : context.t.sent);
}

class PrivateChatScreen extends ConsumerStatefulWidget {
  const PrivateChatScreen({super.key, required this.id});
  final String id;
  @override
  ConsumerState<PrivateChatScreen> createState() => _PrivateChatState();
}

class _PrivateChatState extends ConsumerState<PrivateChatScreen> {
  Doc? _about;
  @override
  Widget build(BuildContext context) {
    final t = context.t, name = _about == null ? '' : Person.of(_about!.data['person']).name;
    return MehfilPage(
      title: name,
      actions: [
        if (_about != null) IconButton(tooltip: t.profile, onPressed: () => context.push('/user/${widget.id}'), icon: const Icon(Icons.person_outline)),
        if (_about != null) PopupMenuButton<String>(
          itemBuilder: (_) => [PopupMenuItem(value: 'report', child: Text(t.report)), if (!_about!.b('iBlocked')) PopupMenuItem(value: 'block', child: Text(t.block))],
          onSelected: (v) => v == 'report' ? openReport(context, ReportedPerson(widget.id)) : askToBlock(context, ref, widget.id, name),
        ),
      ],
      body: TalkView(Talk.person(widget.id), onAbout: (d) => setState(() => _about = d)),
    );
  }
}

class FamilyChatScreen extends ConsumerWidget {
  const FamilyChatScreen({super.key, required this.id});
  final String id;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t, f = ref.watch(familyProvider(id)).value;
    return MehfilPage(
      title: f?.s('name') ?? t.familyChat,
      actions: [IconButton(tooltip: t.members, onPressed: () => context.push('/family/$id'), icon: const Icon(Icons.groups_outlined))],
      body: TalkView(Talk.family(id), closed: f?.s('status') == 'suspended' ? t.familySuspended : null, moderates: f?.s('myRole') == 'owner' || f?.s('myRole') == 'elder'),
    );
  }
}

/// Messages and the writing line of one chat.
class TalkView extends ConsumerStatefulWidget {
  const TalkView(this.talk, {super.key, this.onAbout, this.closed, this.moderates = false});
  final Talk talk;
  final ValueChanged<Doc>? onAbout;

  /// Why nobody can write here at the moment.
  final String? closed;

  /// I may delete other people's messages; the server checks whose.
  final bool moderates;
  @override
  ConsumerState<TalkView> createState() => _TalkViewState();
}

class _TalkViewState extends ConsumerState<TalkView> with WidgetsBindingObserver {
  AsyncValue<List<Doc>> _lines = const AsyncLoading();
  Doc _about = const Doc('', {});
  bool _more = false, _sending = false;
  int _seen = 0;
  final _text = TextEditingController();
  late final StreamSubscription<Json> _live;

  /// The message being sent. Trying the same message again uses the same id, so it is never stored twice.
  ({String body, String? file, String id})? _draft;

  /// Since when a voice note is being recorded.
  DateTime? _since;
  Timer? _clock;
  bool _preparing = false;
  int get _recorded => DateTime.now().difference(_since!).inSeconds;

  PeopleApi get _api => ref.read(peopleApi);

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _live = ref.read(mailbox.notifier).events.listen(_on);
    unawaited(_load());
  }

  @override
  void dispose() {
    _clock?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    unawaited(_live.cancel());
    _text.dispose();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) unawaited(_load());
  }

  void _on(Json e) {
    switch (e['type']) {
      case 'ready': unawaited(_load());
      case 'people' when !widget.talk.family: unawaited(_load());
      case 'chat' when widget.talk.owns(e):
        final m = Map<String, dynamic>.from(e['message'] as Map);
        _add(Doc('${m['id']}', m));
        // Their first answer lifts the limit for strangers.
        if (_about.data['messagesLeft'] != null) unawaited(_load());
      case 'chat_deleted' when widget.talk.owns(e): _drop('${e['id']}');
      case 'chat_read' when widget.talk.owns(e) && e['upTo'] != null:
        setState(() => _lines = _lines.whenData((l) => [for (final m in l) _mine(m) && _n(m) <= (e['upTo'] as int) ? Doc(m.id, {...m.data, 'read': true}) : m]));
    }
  }

  static int _n(Doc m) => int.parse(m.id);
  Person _from(Doc m) => Person.of(m.data['sender']);
  bool _mine(Doc m) => _from(m).id == ref.read(myUid);

  void _add(Doc m) {
    if (!_lines.hasValue || _lines.value!.any((x) => x.id == m.id)) return;
    setState(() => _lines = AsyncData([..._lines.value!, m]..sort((a, b) => _n(a).compareTo(_n(b)))));
    unawaited(_markRead());
  }

  void _drop(String id) => setState(() => _lines = _lines.whenData((l) => [for (final m in l) if (m.id != id) m]));

  Future<void> _load({bool older = false}) async {
    if (_lines.hasError) setState(() => _lines = const AsyncLoading());
    final had = _lines.value ?? const <Doc>[];
    try {
      final p = await _api.open(widget.talk, before: older ? _n(had.first) : null);
      if (!mounted) return;
      final now = _lines.value ?? const <Doc>[], first = p.messages.firstOrNull, full = p.messages.length == pageSize;
      setState(() {
        if (older) {
          _lines = AsyncData([...p.messages, ...now]);
          _more = full;
          return;
        }
        // Older pages stay only when the newest page joins on to them without a gap.
        final joins = full && now.isNotEmpty && _n(now.last) >= _n(first!);
        if (!joins) _more = full;
        final latest = p.messages.isEmpty ? 0 : _n(p.messages.last);
        _lines = AsyncData([if (joins) ...now.where((m) => _n(m) < _n(first)), ...p.messages, ...now.where((m) => _n(m) > latest && latest > 0)]);
      });
      if (!widget.talk.family) {
        _about = p.about;
        widget.onAbout?.call(p.about);
      }
      unawaited(_markRead());
    } catch (e, s) {
      if (!mounted) return;
      _lines.hasValue ? (older ? toast(context, friendly(context, e), top: true) : null) : setState(() => _lines = AsyncError(e, s));
    }
  }

  /// Only what is on the screen counts as read.
  Future<void> _markRead() async {
    final last = _lines.value?.where((m) => !_mine(m)).lastOrNull, state = WidgetsBinding.instance.lifecycleState;
    if (last == null || _n(last) <= _seen || (state != null && state != AppLifecycleState.resumed) || !(ModalRoute.of(context)?.isCurrent ?? true)) return;
    final before = _seen, mail = ref.read(mailbox.notifier);
    _seen = _n(last);
    try {
      await _api.read(widget.talk, _seen);
      mail.changed(chats: true);
      if (mounted) ref.invalidate(unreadProvider);
    } catch (_) {
      _seen = before; // tried again with the next message or reload
    }
  }

  Future<void> _send({String? picture, String? voice, int? seconds}) async {
    final body = picture == null && voice == null ? _text.text.trim() : '', file = picture ?? voice;
    if ((body.isEmpty && file == null) || _sending) return;
    if (_draft?.body != body || _draft?.file != file) _draft = (body: body, file: file, id: newUuid());
    final mail = ref.read(mailbox.notifier);
    setState(() => _sending = true);
    final ok = await run(context, () async {
      final m = await _api.say(widget.talk, requestId: _draft!.id, body: body, picture: picture, voice: voice, seconds: seconds);
      mail.changed(chats: true);
      if (!mounted) return;
      _draft = null;
      if (file == null) _text.clear();
      _add(m);
    }, top: true);
    if (!mounted) return;
    setState(() => _sending = false);
    if (!ok || _about.data['messagesLeft'] != null) await _load();
  }

  Future<void> _picture() async {
    Uint8List? bytes;
    String? id;
    final ok = await run(context, () async {
      bytes = await ref.read(choosePicture)();
      if (bytes != null) id = await ref.read(helpApi).upload(bytes!);
    }, top: true);
    if (ok && id != null && mounted) await _send(picture: id);
  }

  /// Starts recording, or stops and sends it. [cancel] throws it away.
  Future<void> _voice({bool cancel = false}) async {
    final since = _since, recorder = ref.read(noteRecorder);
    if (since == null) {
      if (_sending || _preparing) return;
      _preparing = true;
      var may = false;
      final ok = await run(context, () async => may = await recorder.start(), top: true);
      _preparing = false;
      if (!mounted || !ok) return;
      if (!may) return toast(context, context.t.micNeeded, top: true);
      _since = DateTime.now();
      _clock = Timer.periodic(const Duration(seconds: 1), (_) => _recorded >= maxNote ? unawaited(_voice()) : setState(() {}));
      return setState(() {});
    }
    final seconds = _recorded;
    _clock?.cancel();
    setState(() => _since = null);
    Uint8List? sound;
    String? id;
    final ok = await run(context, () async {
      sound = await recorder.stop();
      if (!cancel && seconds > 0 && sound != null) id = await _api.uploadVoice(sound!);
    }, top: true);
    if (ok && id != null && mounted) await _send(voice: id, seconds: seconds.clamp(1, maxNote));
  }

  Future<void> _options(Doc m) async {
    final t = context.t, mine = _mine(m), body = m.s('body');
    final what = await sheet<String>(context, Builder(builder: (c) => Column(mainAxisSize: MainAxisSize.min, children: [
      if (body.isNotEmpty) ListTile(leading: const Icon(Icons.copy), title: Text(t.copy), onTap: () => Navigator.pop(c, 'copy')),
      if (!mine && widget.talk.family) ListTile(leading: const Icon(Icons.person_outline), title: Text(t.profile), onTap: () => Navigator.pop(c, 'profile')),
      if (mine || widget.moderates) ListTile(leading: const Icon(Icons.delete_outline, color: C.danger), title: Text(t.deleteForAll), onTap: () => Navigator.pop(c, 'delete')),
      if (!mine) ListTile(leading: const Icon(Icons.flag_outlined), title: Text(t.report), onTap: () => Navigator.pop(c, 'report')),
      const SizedBox(height: 12),
    ])));
    if (what == null || !mounted) return;
    switch (what) {
      case 'copy':
        await Clipboard.setData(ClipboardData(text: body));
        if (mounted) toast(context, t.copiedText, top: true);
      case 'profile': unawaited(context.push('/user/${_from(m).id}'));
      case 'report': await openReport(context, ReportedMessage(_n(m)));
      case 'delete':
        final mail = ref.read(mailbox.notifier);
        if (await run(context, () => _api.unsay(widget.talk, m.id), top: true) && mounted) { _drop(m.id); mail.changed(chats: true); }
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = context.t, left = _about.data['messagesLeft'] as int?, blocked = _about.b('iBlocked');
    final stop = widget.closed ?? (_about.b('gone') ? t.chatGone : blocked ? t.youBlocked : left == 0 ? t.chatWait : null);
    return Column(children: [
      Expanded(child: switch (_lines) {
        AsyncValue(:final value?) when value.isEmpty => Empty(stop == null ? t.startChat : ''),
        AsyncValue(:final value?) => ListView.builder(
          reverse: true, padding: const EdgeInsets.fromLTRB(12, 8, 12, 8), itemCount: value.length + (_more ? 1 : 0),
          itemBuilder: (_, i) => i == value.length ? Center(child: Padding(padding: const EdgeInsets.all(8), child: BusyButton(small: true, outlined: true, label: t.loadMore, onPressed: () => _load(older: true)))) : _bubble(value[value.length - 1 - i]),
        ),
        AsyncValue(:final error?) => Empty(friendly(context, error), icon: Icons.cloud_off, action: FilledButton(onPressed: _load, child: Text(t.retry))),
        _ => const Center(child: CircularProgressIndicator()),
      }),
      if (_lines.hasValue && stop != null)
        Container(width: double.infinity, color: C.card, padding: const EdgeInsets.all(14), child: Column(children: [Text(stop, textAlign: TextAlign.center, style: const TextStyle(color: C.cream)), if (blocked) TextButton(onPressed: () => setBond(context, ref, widget.talk.id, 'block', on: false, done: t.done), child: Text(t.unblock))]))
      else if (_lines.hasValue) ...[
        if (left != null) Padding(padding: const EdgeInsets.fromLTRB(16, 4, 16, 0), child: Text(t.chatLeft(left), textAlign: TextAlign.center, style: const TextStyle(fontSize: 12, color: C.muted))),
        Padding(padding: const EdgeInsets.fromLTRB(6, 6, 6, 10), child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
          if (_since != null) const SizedBox.shrink() else if (widget.talk.family || _about.b('picturesAllowed')) IconButton(tooltip: t.sendPicture, onPressed: _sending ? null : _picture, icon: const Icon(Icons.photo_outlined, color: C.violet)) else const SizedBox(width: 6),
          if (_since != null) Expanded(child: Row(children: [IconButton(tooltip: t.cancel, onPressed: () => _voice(cancel: true), icon: const Icon(Icons.delete_outline, color: C.danger)), Expanded(child: Text(t.recording(_recorded), style: const TextStyle(color: C.danger)))]))
          else Expanded(child: TextField(controller: _text, minLines: 1, maxLines: 5, maxLength: 1000, textCapitalization: TextCapitalization.sentences, decoration: InputDecoration(hintText: t.typeMessage, counterText: ''))),
          if (!_sending && (widget.talk.family || _about.b('picturesAllowed'))) IconButton(tooltip: t.voiceMessage, onPressed: _voice, icon: Icon(_since == null ? Icons.mic_none : Icons.send, color: _since == null ? C.violet : C.gold)),
          if (_since == null) _sending ? const Padding(padding: EdgeInsets.all(14), child: SizedBox.square(dimension: 20, child: CircularProgressIndicator(strokeWidth: 2))) : IconButton(tooltip: t.send, onPressed: _send, icon: const Icon(Icons.send, color: C.gold)),
        ])),
      ],
    ]);
  }

  Widget _bubble(Doc m) {
    final mine = _mine(m), from = _from(m), picture = m.s('pictureId'), body = m.s('body');
    final bubble = Material(
      color: mine ? C.purple : C.card,
      borderRadius: BorderRadiusDirectional.only(topStart: const Radius.circular(16), topEnd: const Radius.circular(16), bottomStart: Radius.circular(mine ? 16 : 4), bottomEnd: Radius.circular(mine ? 4 : 16)).resolve(Directionality.of(context)),
      child: InkWell(
        onTap: () => _options(m), borderRadius: BorderRadius.circular(16),
        child: Padding(padding: const EdgeInsets.fromLTRB(12, 8, 12, 6), child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
          if (widget.talk.family && !mine) Text(from.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: C.gold, fontWeight: FontWeight.w600)),
          if (picture.isNotEmpty) Padding(padding: const EdgeInsets.symmetric(vertical: 4), child: Attachment(picture)),
          if (m.s('voiceId').isNotEmpty) VoiceBubble(m.s('voiceId'), seconds: m.i('voiceSeconds')),
          if (body.isNotEmpty) UserText(body),
          const SizedBox(height: 2),
          Row(mainAxisSize: MainAxisSize.min, children: [Text(when(time(m, 'createdAt')), style: const TextStyle(fontSize: 10.5, color: Colors.white70)), if (mine && !widget.talk.family) ...[const SizedBox(width: 4), Ticks(read: m.b('read'))]]),
        ])),
      ),
    );
    return Padding(
      key: ValueKey(m.id), padding: const EdgeInsets.symmetric(vertical: 3),
      child: Row(mainAxisAlignment: mine ? MainAxisAlignment.end : MainAxisAlignment.start, crossAxisAlignment: CrossAxisAlignment.end, children: [
        if (widget.talk.family && !mine) Padding(padding: const EdgeInsetsDirectional.only(end: 6), child: GestureDetector(onTap: () => context.push('/user/${from.id}'), child: Avatar(from.photo, name: from.name, size: 30))),
        Flexible(child: ConstrainedBox(constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * .78), child: bubble)),
      ]),
    );
  }
}
