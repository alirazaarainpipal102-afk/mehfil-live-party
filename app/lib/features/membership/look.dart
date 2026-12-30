import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/api.dart';
import '../../core/models.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';

/// Shows a picture from our server. Only the screenshots put another one here.
typedef ArtLoader = Widget Function(String url, Widget missing);
final artLoader = Provider<ArtLoader>((ref) => (url, missing) => CachedNetworkImage(imageUrl: '${ref.read(apiProvider).base}$url', fit: BoxFit.contain, errorWidget: (_, _, _) => missing));

/// A photo inside the frame the person wears. [frame] is the path of the artwork on our server, empty for none.
class FramedAvatar extends ConsumerWidget {
  const FramedAvatar(this.photo, {super.key, required this.frame, this.name = '', this.size = 44, this.ring});
  final String photo, frame, name;
  final double size;
  final Color? ring;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (frame.isEmpty) return Avatar(photo, name: name, size: size, ring: ring);
    // The artwork is a square with an empty middle, 1.4 times as wide as the photo: room for a crown and wings.
    final over = -size * .2;
    return SizedBox.square(dimension: size, child: Stack(clipBehavior: Clip.none, fit: StackFit.expand, children: [
      Avatar(photo, name: name, size: size),
      Positioned(left: over, right: over, top: over, bottom: over, child: IgnorePointer(child: ref.watch(artLoader)(frame, const SizedBox.shrink()))),
    ]));
  }
}

IconData decorIcon(String kind) => switch (kind) { 'frames' => Icons.filter_frames_outlined, 'entrances' => Icons.auto_awesome, _ => Icons.military_tech_outlined };

/// The artwork of a frame, entrance or badge, or a plain sign when it has none yet.
class DecorArt extends ConsumerWidget {
  const DecorArt(this.item, this.kind, {super.key, this.size = 56});
  final Doc item;
  final String kind;
  final double size;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final icon = Icon(decorIcon(kind), size: size * .6, color: C.gold), path = item.s('assetUrl');
    return SizedBox.square(dimension: size, child: path.isEmpty ? Center(child: icon) : ref.watch(artLoader)(path, icon));
  }
}
