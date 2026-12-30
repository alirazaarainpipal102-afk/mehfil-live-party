import 'dart:typed_data';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/theme.dart';
import '../../core/widgets.dart';
import 'help_api.dart';

/// A provider's value with a retry button, and pulling down to load it again.
class Refreshed<T> extends StatelessWidget {
  const Refreshed({super.key, required this.value, required this.reload, required this.builder});
  final AsyncValue<T> value;
  final Future<void> Function() reload;
  final Widget Function(T) builder;
  @override
  Widget build(BuildContext context) => switch (value) {
    AsyncValue(:final value, hasValue: true) => RefreshIndicator(onRefresh: reload, child: builder(value as T)),
    AsyncValue(:final error?) => Empty(friendly(context, error), icon: Icons.cloud_off, action: FilledButton(onPressed: reload, child: Text(context.t.retry))),
    _ => const Center(child: CircularProgressIndicator()),
  };
}

/// An empty list that can still be pulled down.
Widget emptyList(String text) => ListView(children: [Padding(padding: const EdgeInsets.only(top: 80), child: Empty(text))]);

/// A few pictures, uploaded as soon as they are chosen.
class Pictures extends ConsumerStatefulWidget {
  const Pictures({super.key, required this.onChanged, this.max = 4, this.upload, this.label});
  final ValueChanged<List<String>> onChanged;
  final int max;

  /// Where the picture goes. Support and reports when null.
  final Future<String> Function(Uint8List)? upload;
  final String? label;
  @override
  ConsumerState<Pictures> createState() => _PicturesState();
}

class _PicturesState extends ConsumerState<Pictures> {
  final _added = <({String id, Uint8List bytes})>[];
  void _tell() => widget.onChanged([for (final p in _added) p.id]);

  Future<void> _add() => run(context, () async {
    final bytes = await ref.read(choosePicture)();
    if (bytes == null) return;
    final id = await (widget.upload ?? ref.read(helpApi).upload)(bytes);
    if (!mounted) return;
    setState(() => _added.add((id: id, bytes: bytes)));
    _tell();
  });

  @override
  Widget build(BuildContext context) => Wrap(spacing: 10, runSpacing: 10, crossAxisAlignment: WrapCrossAlignment.center, children: [
    for (final p in _added)
      Stack(clipBehavior: Clip.none, children: [
        ClipRRect(borderRadius: BorderRadius.circular(12), child: Image.memory(p.bytes, width: 72, height: 72, fit: BoxFit.cover, errorBuilder: (_, _, _) => const _Broken(72))),
        PositionedDirectional(top: -14, end: -14, child: IconButton(
          tooltip: context.t.removePicture, icon: const CircleAvatar(radius: 11, backgroundColor: C.danger, child: Icon(Icons.close, size: 14, color: Colors.white)),
          onPressed: () { setState(() => _added.remove(p)); _tell(); },
        )),
      ]),
    if (_added.length < widget.max) BusyButton(small: true, outlined: true, icon: Icons.add_photo_alternate_outlined, label: widget.label ?? context.t.addPicture, onPressed: _add),
  ]);
}

class _Broken extends StatelessWidget {
  const _Broken(this.size);
  final double size;
  @override
  Widget build(BuildContext context) => Container(width: size, height: size, color: C.line, child: const Icon(Icons.broken_image_outlined, color: C.muted));
}

class Attachment extends StatelessWidget {
  const Attachment(this.id, {super.key});
  final String id;
  @override
  Widget build(BuildContext context) => PrivatePicture(attachmentProvider(id));
}

/// A picture only its owner may load. Tap to see it in full.
class PrivatePicture extends ConsumerWidget {
  const PrivatePicture(this.source, {super.key});
  final FutureProvider<Uint8List> source;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final v = ref.watch(source), bytes = v.value;
    if (bytes == null) return v.hasError ? InkWell(onTap: () => ref.invalidate(source), child: const _Broken(96)) : const SizedBox.square(dimension: 96, child: Center(child: CircularProgressIndicator(strokeWidth: 2)));
    return Semantics(
      button: true, label: context.t.picture,
      child: InkWell(
        onTap: () => showDialog<void>(context: context, builder: (d) => Dialog(child: Stack(children: [
          InteractiveViewer(child: Image.memory(bytes, errorBuilder: (_, _, _) => const _Broken(200))),
          PositionedDirectional(top: 4, end: 4, child: IconButton.filledTonal(tooltip: context.t.back, onPressed: () => Navigator.pop(d), icon: const Icon(Icons.close))),
        ]))),
        child: ClipRRect(borderRadius: BorderRadius.circular(12), child: Image.memory(bytes, width: 96, height: 96, fit: BoxFit.cover, errorBuilder: (_, _, _) => const _Broken(96))),
      ),
    );
  }
}
