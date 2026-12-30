import 'dart:math' as math;

import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/api.dart';
import '../../core/models.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';

/// Shows a picture from our server. Only the screenshots put another one here.
typedef ArtLoader = Widget Function(String url, Widget missing);
final artLoader = Provider<ArtLoader>((ref) => (url, missing) => CachedNetworkImage(imageUrl: '${ref.read(apiProvider).base}$url', fit: BoxFit.contain, placeholder: (_, _) => missing, fadeInDuration: Duration.zero, fadeOutDuration: Duration.zero, errorWidget: (_, _, _) => missing));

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

/// The emblem of a level in motion. Until it has arrived, or when the phone asks for less movement, the still one is shown.
class MovingEmblem extends ConsumerWidget {
  const MovingEmblem(this.track, this.level, {super.key, required this.urls, required this.size, this.rays = false});
  final String track;
  final int level;
  final List<String> urls;
  final double size;
  final bool rays;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final still = LevelEmblem(track, level, size: size), url = level <= urls.length ? urls[level - 1] : '';
    if (url.isEmpty || MediaQuery.disableAnimationsOf(context)) return still;
    return SizedBox.square(dimension: size, child: Moving(
      seconds: 5,
      builder: (context, t, child) => CustomPaint(painter: _Halo(t, _stones[track]![level.clamp(1, 10) - 1], rays: rays), child: child),
      child: ref.watch(artLoader)(url, still),
    ));
  }
}

/// The colour of each level's stone, for the light behind its emblem.
const _gold = Color(0xFFFFC65C), _ruby = Color(0xFFFF3B4E), _emerald = Color(0xFF2BE08A), _sapphire = Color(0xFF3D7BFF), _amethyst = Color(0xFFA95CFF), _pink = Color(0xFFFF6FAE), _turquoise = Color(0xFF35E0DC), _ice = Color(0xFFBFE3FF);
const _stones = {
  'vip': [Color(0xFFFF9A3D), _sapphire, _turquoise, _emerald, _sapphire, _ruby, _pink, _amethyst, _ice, _ruby],
  'svip': [_amethyst, _sapphire, _emerald, _ruby, _pink, _turquoise, _amethyst, _ruby, _ice, _gold],
};

/// Runs [builder] with a value going round from 0 to 1, again and again. Stands still when the phone asks for less movement.
class Moving extends StatefulWidget {
  const Moving({super.key, required this.seconds, required this.builder, this.child});
  final int seconds;
  final Widget Function(BuildContext context, double t, Widget? child) builder;
  final Widget? child;
  @override
  State<Moving> createState() => _MovingState();
}

class _MovingState extends State<Moving> with SingleTickerProviderStateMixin {
  late final _c = AnimationController(vsync: this, duration: Duration(seconds: widget.seconds));
  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    MediaQuery.disableAnimationsOf(context) ? _c.stop() : _c.repeat();
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => RepaintBoundary(child: AnimatedBuilder(animation: _c, builder: (context, child) => widget.builder(context, _c.value, child), child: widget.child));
}

/// Breathing light, with slowly turning rays when [rays] is set.
class _Halo extends CustomPainter {
  const _Halo(this.t, this.color, {required this.rays});
  final double t;
  final Color color;
  final bool rays;
  @override
  void paint(Canvas canvas, Size size) {
    final c = size.center(Offset.zero), r = size.width * .56, turn = t * 2 * math.pi, breath = .30 + .10 * math.sin(turn * 2), all = Rect.fromCircle(center: c, radius: r);
    canvas.drawCircle(c, r, Paint()..shader = RadialGradient(colors: [color.withValues(alpha: breath), color.withValues(alpha: breath * .35), color.withValues(alpha: 0)], stops: const [.25, .62, 1]).createShader(all));
    if (!rays) return;
    final beam = Paint()..shader = RadialGradient(colors: [_gold.withValues(alpha: .26), _gold.withValues(alpha: 0)], stops: const [.3, 1]).createShader(all);
    // Twelve rays, and the picture repeats after one twelfth of a turn, so the loop has no jump.
    for (var i = 0; i < 12; i++) {
      final a = (i + t) * math.pi / 6;
      const w = .09;
      canvas.drawPath(Path()..moveTo(c.dx, c.dy)..lineTo(c.dx + r * math.cos(a - w), c.dy + r * math.sin(a - w))..lineTo(c.dx + r * math.cos(a + w), c.dy + r * math.sin(a + w))..close(), beam);
    }
  }

  @override
  bool shouldRepaint(_Halo old) => old.t != t || old.color != color;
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
