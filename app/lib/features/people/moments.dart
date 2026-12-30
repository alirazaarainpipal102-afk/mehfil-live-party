import 'dart:async';
import 'dart:typed_data';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/api.dart';
import '../../core/models.dart';
import '../../core/providers.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../help/help_api.dart' show choosePicture, time;
import '../help/help_widgets.dart' show Refreshed;
import '../help/reports.dart';
import '../live/live_api.dart';
import '../membership/look.dart';
import 'people.dart' show PagedList;
import 'people_api.dart' show newUuid, pageSize;

Json _map(Object? v) => Map<String, dynamic>.from(v! as Map);

/// Moments of server/: short posts with a picture, likes and comments.
class MomentsApi {
  MomentsApi(this._api);
  final Api _api;
  Future<List<Json>> list({bool following = false, String userId = '', int? before, int limit = pageSize}) async => [
    for (final m in (await _api.call('GET', '/v1/moments${Uri(queryParameters: {'limit': '$limit', if (following) 'from': 'following', if (userId.isNotEmpty) 'userId': userId, if (before != null) 'before': '$before'})}'))! as List) _map(m),
  ];
  Future<Json> one(String id) async => _map(await _api.call('GET', '/v1/moments/$id'));
  Future<void> post(String body, {String? picture, required String requestId}) => _api.call('POST', '/v1/moments', {'body': body, 'pictureId': ?picture, 'requestId': requestId});
  Future<void> remove(int id) => _api.call('DELETE', '/v1/moments/$id');
  Future<void> like(int id, {required bool on}) => _api.call(on ? 'PUT' : 'DELETE', '/v1/moments/$id/like');
  Future<List<Json>> comments(int id, {int? before}) async => [for (final m in (await _api.call('GET', '/v1/moments/$id/comments?limit=$pageSize${before == null ? '' : '&before=$before'}'))! as List) _map(m)];
  Future<void> comment(int id, String body) => _api.call('POST', '/v1/moments/$id/comments', {'body': body});
  Future<void> uncomment(int id, int comment) => _api.call('DELETE', '/v1/moments/$id/comments/$comment');
}

final momentsApi = Provider<MomentsApi>((ref) => MomentsApi(ref.watch(apiProvider)));

/// Goes up when I post, remove or comment, so that open lists load again.
class _Version extends Notifier<int> {
  @override
  int build() => 0;
  void changed() => state++;
}

final momentsVersion = NotifierProvider<_Version, int>(_Version.new);

/// The newest two, for the Discover page.
final newestMoments = FutureProvider.autoDispose<List<Json>>((ref) {
  ref.watch(momentsVersion);
  return ref.watch(momentsApi).list(limit: 2);
});
final _oneMoment = FutureProvider.autoDispose.family<Json, String>((ref, id) => ref.watch(momentsApi).one(id));

class MomentsScreen extends ConsumerWidget {
  const MomentsScreen({super.key, this.person = ''});

  /// Only the moments of this person.
  final String person;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t, v = ref.watch(momentsVersion), api = ref.read(momentsApi);
    Widget list({bool following = false}) => PagedList(
      key: PageStorageKey(following), version: v, after: (last) => api.list(following: following, userId: person, before: last?['id'] as int?), empty: t.noMoments, padding: const EdgeInsets.fromLTRB(16, 12, 16, 90),
      item: (_, m) => MomentCard(m, key: ValueKey(m['id'])),
    );
    final post = FloatingActionButton.extended(backgroundColor: C.gold, foregroundColor: C.ink, onPressed: () => sheet<void>(context, const _Compose()), icon: const Icon(Icons.edit), label: Text(t.post));
    if (person.isNotEmpty) return MehfilPage(title: t.moments, fab: person == ref.watch(myUid) ? post : null, body: list());
    return DefaultTabController(length: 2, child: MehfilPage(
      title: t.moments, fab: post, bottom: TabBar(tabs: [Tab(text: t.all), Tab(text: t.following)]),
      body: TabBarView(children: [list(), list(following: true)]),
    ));
  }
}

/// One moment by itself, opened from a notification.
class MomentScreen extends ConsumerWidget {
  const MomentScreen({super.key, required this.id});
  final String id;
  @override
  Widget build(BuildContext context, WidgetRef ref) => MehfilPage(
    title: context.t.moments,
    body: Refreshed(value: ref.watch(_oneMoment(id)), reload: () => ref.refresh(_oneMoment(id).future).then<void>((_) {}, onError: (_) {}), builder: (m) => ListView(padding: const EdgeInsets.all(16), children: [MomentCard(m)])),
  );
}

class MomentCard extends ConsumerStatefulWidget {
  const MomentCard(this.m, {super.key});
  final Json m;
  @override
  ConsumerState<MomentCard> createState() => _MomentCardState();
}

class _MomentCardState extends ConsumerState<MomentCard> {
  late bool _like = widget.m['iLike'] == true;
  late int _likes = widget.m['likes'] as int;
  bool _busy = false;
  @override
  void didUpdateWidget(MomentCard old) {
    super.didUpdateWidget(old);
    if (!identical(old.m, widget.m) && !_busy) {
      _like = widget.m['iLike'] == true;
      _likes = widget.m['likes'] as int;
    }
  }

  /// Shown at once, and taken back when the server refuses.
  Future<void> _toggle(int id) async {
    if (_busy) return;
    final on = !_like;
    void show(bool v) => setState(() { _like = v; _likes += v ? 1 : -1; });
    _busy = true;
    show(on);
    final ok = await run(context, () => ref.read(momentsApi).like(id, on: on));
    _busy = false;
    if (!ok && mounted) show(!on);
  }

  @override
  Widget build(BuildContext context) {
    final t = context.t, m = Doc('${widget.m['id']}', widget.m), id = widget.m['id'] as int, p = Person.of(widget.m['person']), mine = p.id == ref.watch(myUid);
    return Panel(
      margin: const EdgeInsets.only(bottom: 12), padding: const EdgeInsets.fromLTRB(14, 12, 6, 4),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          GestureDetector(onTap: () => context.push('/user/${p.id}'), child: FramedAvatar(p.photo, frame: p.frame, name: p.name, size: 42)), const SizedBox(width: 10),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(p.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontWeight: FontWeight.w600, color: p.goldName ? C.gold : null)),
            Text(when(time(m, 'createdAt')), style: const TextStyle(fontSize: 11, color: C.muted)),
          ])),
          if (p.vip > 0 || p.svip > 0) LevelEmblem(p.svip > 0 ? 'svip' : 'vip', p.svip > 0 ? p.svip : p.vip, size: 30),
          PopupMenuButton<String>(
            itemBuilder: (_) => [if (mine) PopupMenuItem(value: 'del', child: Text(t.delete)) else PopupMenuItem(value: 'rep', child: Text(t.report))],
            onSelected: (v) async {
              if (v == 'rep') return openReport(context, ReportedMoment(id));
              final version = ref.read(momentsVersion.notifier);
              if (await confirm(context, t.deleteMoment, yes: t.delete) && context.mounted) await run(context, () async { await ref.read(momentsApi).remove(id); version.changed(); }, done: t.done);
            },
          ),
        ]),
        if (m.s('body').isNotEmpty) Padding(padding: const EdgeInsets.only(top: 10, right: 8), child: UserText(m.s('body'))),
        if (m.s('pictureUrl').isNotEmpty) Padding(padding: const EdgeInsetsDirectional.only(top: 10, end: 8), child: GestureDetector(
          onTap: () => showDialog<void>(context: context, builder: (c) => GestureDetector(onTap: () => Navigator.pop(c), child: InteractiveViewer(child: Image(image: ref.read(photos)(m.s('pictureUrl')), errorBuilder: (_, _, _) => const Icon(Icons.broken_image, color: C.muted))))),
          child: ClipRRect(borderRadius: BorderRadius.circular(14), child: AspectRatio(aspectRatio: 4 / 3, child: Photo(m.s('pictureUrl'), cacheWidth: 900, missing: const ColoredBox(color: C.line, child: Icon(Icons.image_outlined, color: C.muted))))),
        )),
        Row(children: [
          TextButton.icon(onPressed: () => _toggle(id), icon: Icon(_like ? Icons.favorite : Icons.favorite_border, color: _like ? C.danger : C.muted), label: Text(compact(_likes))),
          TextButton.icon(onPressed: () => sheet<void>(context, _Comments(id, mine: mine), tall: true), icon: const Icon(Icons.mode_comment_outlined, color: C.muted), label: Text(compact(m.i('comments')))),
        ]),
      ]),
    );
  }
}

class _Compose extends ConsumerStatefulWidget {
  const _Compose();
  @override
  ConsumerState<_Compose> createState() => _ComposeState();
}

class _ComposeState extends ConsumerState<_Compose> {
  final _text = TextEditingController(), _request = newUuid();
  Uint8List? _picture;
  String? _sent;
  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  Future<void> _post() async {
    final body = _text.text.trim(), nav = Navigator.of(context), version = ref.read(momentsVersion.notifier);
    if (body.isEmpty && _picture == null) return;
    if (await run(context, () async {
      if (_picture != null) _sent ??= (await ref.read(roomsApi).picture(_picture!)).split('/').last;
      await ref.read(momentsApi).post(body, picture: _sent, requestId: _request);
    }, done: context.t.done)) {
      version.changed();
      nav.pop();
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = context.t;
    return Padding(padding: const EdgeInsets.fromLTRB(16, 0, 16, 20), child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      TextField(controller: _text, autofocus: true, maxLength: 1000, minLines: 3, maxLines: 6, decoration: InputDecoration(hintText: t.shareMoment)),
      if (_picture case final p?) Padding(padding: const EdgeInsets.only(bottom: 10), child: ClipRRect(borderRadius: BorderRadius.circular(14), child: SizedBox(height: 150, child: Stack(fit: StackFit.expand, children: [
        Image.memory(p, fit: BoxFit.cover, cacheWidth: 900),
        PositionedDirectional(top: 4, end: 4, child: IconButton.filled(tooltip: t.remove, onPressed: () => setState(() => _picture = _sent = null), icon: const Icon(Icons.close, size: 18))),
      ])))),
      Row(children: [
        OutlinedButton.icon(onPressed: () => run(context, () async {
          final p = await ref.read(choosePicture)();
          if (p != null && mounted) setState(() { _picture = p; _sent = null; });
        }), icon: const Icon(Icons.image_outlined), label: Text(t.photo)),
        const Spacer(), BusyButton(label: t.post, onPressed: _post),
      ]),
    ]));
  }
}

class _Comments extends ConsumerStatefulWidget {
  const _Comments(this.id, {required this.mine});
  final int id;

  /// It is my moment, so I may remove what others wrote.
  final bool mine;
  @override
  ConsumerState<_Comments> createState() => _CommentsState();
}

class _CommentsState extends ConsumerState<_Comments> {
  final _text = TextEditingController();
  int _version = 0;
  bool _sending = false;
  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  Future<void> _change(Future<void> Function(MomentsApi) what) async {
    final version = ref.read(momentsVersion.notifier);
    if (await run(context, () => what(ref.read(momentsApi)), top: true)) {
      version.changed();
      if (mounted) setState(() => _version++);
    }
  }

  Future<void> _send() async {
    final body = _text.text.trim();
    if (body.isEmpty || _sending) return;
    _sending = true;
    await _change((api) async { await api.comment(widget.id, body); if (mounted) _text.clear(); });
    _sending = false;
  }

  @override
  Widget build(BuildContext context) {
    final t = context.t, my = ref.watch(myUid);
    return Column(children: [
      Expanded(child: PagedList(version: _version, after: (last) => ref.read(momentsApi).comments(widget.id, before: last?['id'] as int?), empty: t.noComments, padding: const EdgeInsets.fromLTRB(4, 0, 4, 8), item: (c, m) {
        final p = Person.of(m['person']);
        return ListTile(
          leading: Avatar(p.photo, name: p.name, size: 36), title: Text(p.name, style: const TextStyle(fontSize: 13, color: C.violet)), subtitle: UserText('${m['body']}', style: const TextStyle(fontSize: 14, color: Colors.white)),
          trailing: PopupMenuButton<String>(
            itemBuilder: (_) => [if (p.id == my || widget.mine) PopupMenuItem(value: 'del', child: Text(t.delete)), if (p.id != my) PopupMenuItem(value: 'rep', child: Text(t.report))],
            onSelected: (v) => v == 'del' ? _change((api) => api.uncomment(widget.id, m['id'] as int)) : openReport(context, ReportedMoment(m['id'] as int, comment: true)),
          ),
        );
      })),
      Padding(padding: const EdgeInsets.fromLTRB(12, 4, 4, 12), child: Row(children: [
        Expanded(child: TextField(controller: _text, maxLength: 300, decoration: InputDecoration(hintText: t.addComment, counterText: ''))),
        IconButton(tooltip: t.send, icon: const Icon(Icons.send, color: C.gold), onPressed: _send),
      ])),
    ]);
  }
}
