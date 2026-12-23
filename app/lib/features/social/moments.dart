import 'dart:io';

import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/models.dart';
import '../../core/providers.dart';
import '../../core/services.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import 'report.dart';

class MomentsTab extends ConsumerWidget {
  const MomentsTab({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t, blocked = ref.watch(blocksProvider).value ?? const {};
    return Column(children: [
      Padding(
        padding: const EdgeInsets.fromLTRB(16, 14, 8, 4),
        child: Row(children: [
          Expanded(child: Text(t.moments, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700))),
          TextButton.icon(onPressed: () => sheet<void>(context, const _Compose()), icon: const Icon(Icons.add_circle_outline), label: Text(t.post)),
        ]),
      ),
      Expanded(
        child: LiveList(
          empty: t.noMoments, padding: const EdgeInsets.fromLTRB(16, 8, 16, 90),
          stream: () => ref.read(dbProvider).collection('moments').where('hidden', isEqualTo: false).orderBy('createdAt', descending: true).limit(50).snapshots().map(docs),
          item: (_, d) => blocked.contains(d.s('uid')) ? const SizedBox.shrink() : MomentCard(d),
        ),
      ),
    ]);
  }
}

class MomentCard extends ConsumerWidget {
  const MomentCard(this.d, {super.key});
  final Doc d;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t, uid = ref.watch(myUid), db = ref.read(dbProvider), liked = ref.watch(docProvider('moments/${d.id}/likes/$uid')).value != null;
    return Panel(
      margin: const EdgeInsets.only(bottom: 12),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          GestureDetector(onTap: () => context.push('/user/${d.s('uid')}'), child: Avatar(d.s('photo'), name: d.s('name'))),
          const SizedBox(width: 10),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(d.s('name'), style: const TextStyle(fontWeight: FontWeight.w600)), Text(when(d.t('createdAt')), style: const TextStyle(fontSize: 11, color: C.muted))])),
          PopupMenuButton<String>(
            itemBuilder: (_) => [if (d.s('uid') == uid) PopupMenuItem(value: 'del', child: Text(t.delete)) else PopupMenuItem(value: 'rep', child: Text(t.report))],
            onSelected: (v) => v == 'del' ? run(context, () => db.doc('moments/${d.id}').delete()) : reportDialog(context, ref, 'moment', d.id),
          ),
        ]),
        if (d.s('text').isNotEmpty) Padding(padding: const EdgeInsets.only(top: 10), child: UserText(d.s('text'))),
        if (d.s('imageUrl').isNotEmpty)
          Padding(padding: const EdgeInsets.only(top: 10), child: ClipRRect(borderRadius: BorderRadius.circular(14), child: AspectRatio(aspectRatio: 4 / 3, child: CachedNetworkImage(imageUrl: d.s('imageUrl'), fit: BoxFit.cover, memCacheWidth: 900, errorWidget: (_, _, _) => const Icon(Icons.broken_image))))),
        Row(children: [
          TextButton.icon(onPressed: () => run(context, () => ref.read(backendProvider).call('toggleLike', {'momentId': d.id})), icon: Icon(liked ? Icons.favorite : Icons.favorite_border, color: liked ? C.danger : C.muted), label: Text(compact(d.i('likes')))),
          TextButton.icon(onPressed: () => sheet<void>(context, _Comments(d.id), tall: true), icon: const Icon(Icons.mode_comment_outlined, color: C.muted), label: Text(compact(d.i('comments')))),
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
  final _c = TextEditingController();
  File? _img;
  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final t = context.t;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 0, 16, 20),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        TextField(controller: _c, autofocus: true, maxLength: 1000, minLines: 3, maxLines: 6, decoration: InputDecoration(hintText: t.shareMoment)),
        Row(children: [
          OutlinedButton.icon(onPressed: () async { final f = await pickPhoto(); if (f != null && mounted) setState(() => _img = f); }, icon: Icon(_img == null ? Icons.image_outlined : Icons.check), label: Text(t.photo)),
          const Spacer(),
          BusyButton(label: t.post, onPressed: () async {
            final u = ref.read(me), text = _c.text.trim(), nav = Navigator.of(context);
            if (text.isEmpty && _img == null) return;
            final ok = await run(context, () async {
              final url = _img == null ? '' : await ref.read(uploaderProvider).upload('moments/${u.uid}', _img!, 'image/jpeg');
              await postContent(ref, 'moments', {'name': u.name, 'photo': u.photo, 'text': text, 'imageUrl': url, 'likes': 0, 'comments': 0, 'hidden': false});
            });
            if (ok) nav.pop();
          }),
        ]),
      ]),
    );
  }
}

class _Comments extends ConsumerStatefulWidget {
  const _Comments(this.id);
  final String id;
  @override
  ConsumerState<_Comments> createState() => _CommentsState();
}

class _CommentsState extends ConsumerState<_Comments> {
  final _c = TextEditingController();
  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final t = context.t, path = 'moments/${widget.id}/comments';
    return Column(children: [
      Expanded(child: LiveList(empty: t.noComments, stream: () => ref.read(dbProvider).collection(path).orderBy('createdAt').limit(100).snapshots().map(docs), item: (_, d) => ListTile(leading: Avatar(d.s('photo'), name: d.s('name'), size: 36), title: Text(d.s('name'), style: const TextStyle(fontSize: 13, color: C.violet)), subtitle: UserText(d.s('text'), style: const TextStyle(fontSize: 14, color: Colors.white))))),
      Padding(
        padding: const EdgeInsets.all(12),
        child: Row(children: [
          Expanded(child: TextField(controller: _c, maxLength: 300, decoration: InputDecoration(hintText: t.addComment, counterText: ''))),
          IconButton(tooltip: t.send, icon: const Icon(Icons.send, color: C.gold), onPressed: () async {
            final u = ref.read(me), text = _c.text.trim();
            if (text.isEmpty) return;
            if (await run(context, () => postContent(ref, path, {'name': u.name, 'photo': u.photo, 'text': text}))) _c.clear();
          }),
        ]),
      ),
    ]);
  }
}
