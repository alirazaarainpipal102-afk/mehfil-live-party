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

/// The same pictures for places that need more than a widget, such as a bubble that stretches. A picture has [scale] pixels for each point.
final artImage = Provider<ImageProvider Function(String url, double scale)>((ref) => (url, scale) => CachedNetworkImageProvider('${ref.read(apiProvider).base}$url', scale: scale));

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

/// The colour of a level: the light behind its emblem and the member's name.
Color levelColor(String track, int level) => _stones[track]![level.clamp(1, 10) - 1];

/// A member's name in the colours of the level; SVIP names shine. Everybody else's is plain.
class MemberName extends StatelessWidget {
  const MemberName(this.name, {super.key, this.vip = 0, this.svip = 0, required this.on, this.style = const TextStyle()});
  final String name;
  final int vip, svip;

  /// The level gives this benefit.
  final bool on;
  final TextStyle style;
  @override
  Widget build(BuildContext context) {
    final text = Text(name, maxLines: 1, overflow: TextOverflow.ellipsis, style: on ? style.copyWith(color: Colors.white) : style);
    if (!on || (vip < 1 && svip < 1)) return on ? Text(name, maxLines: 1, overflow: TextOverflow.ellipsis, style: style.copyWith(color: C.gold)) : text;
    final stone = levelColor(svip > 0 ? 'svip' : 'vip', svip > 0 ? svip : vip), light = Color.lerp(stone, Colors.white, .62)!;
    Widget shine(double t, Widget child) => ShaderMask(
      blendMode: BlendMode.srcIn,
      shaderCallback: (r) => LinearGradient(
        colors: svip > 0 ? [const Color(0xFFFFE2A0), light, Colors.white, light, const Color(0xFFFFE2A0)] : [light, Color.lerp(stone, Colors.white, .30)!, light],
        begin: Alignment(-3 + 4 * t, 0), end: Alignment(-1 + 4 * t, 0), tileMode: TileMode.mirror,
      ).createShader(r),
      child: child,
    );
    return svip > 0 ? Moving(seconds: 3, builder: (_, t, child) => shine(t, child!), child: text) : shine(.5, text);
  }
}

/// A chat bubble that stretches round [child]. Its corners keep their ornaments. The numbers belong to tools/artwork/pack_designs.py.
class WornBubble extends ConsumerWidget {
  const WornBubble({super.key, required this.url, required this.child, this.plain, this.scale = 3.4});
  final String url;
  final double scale;
  final Widget child;

  /// Shown when the person wears no bubble.
  final Widget? plain;
  @override
  Widget build(BuildContext context, WidgetRef ref) => url.isEmpty ? plain ?? child : Container(
    constraints: BoxConstraints(minWidth: 124 * 2 / scale, minHeight: 100 * 2 / scale),
    padding: EdgeInsets.symmetric(horizontal: 54 / scale, vertical: 42 / scale),
    decoration: BoxDecoration(image: DecorationImage(image: ref.watch(artImage)(url, scale), centerSlice: Rect.fromLTRB(120 / scale, 96 / scale, 180 / scale, 120 / scale), onError: (_, _) {})),
    child: child,
  );
}

/// A name on a tag that grows with it.
class NameTag extends ConsumerWidget {
  const NameTag({super.key, required this.url, required this.child, this.height = 44});
  final String url;
  final double height;
  final Widget child;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (url.isEmpty) return child;
    final scale = 96 / height;
    return Container(
      height: height, constraints: BoxConstraints(minWidth: 236 / scale), padding: EdgeInsets.symmetric(horizontal: 90 / scale),
      decoration: BoxDecoration(image: DecorationImage(image: ref.watch(artImage)(url, scale), centerSlice: Rect.fromLTRB(130 / scale, 44 / scale, 200 / scale, 52 / scale), onError: (_, _) {})),
      child: Center(widthFactor: 1, child: child),
    );
  }
}

/// The wave round a photo of [size] while its owner speaks. It reaches beyond the photo on every side.
class WornWave extends ConsumerWidget {
  const WornWave({super.key, required this.url, required this.size, required this.child, this.speaking = true});
  final String url;
  final double size;
  final bool speaking;
  final Widget child;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    // The empty middle of the picture is .56 of its width.
    final over = -size * (1 / .56 - 1) / 2;
    return SizedBox.square(dimension: size, child: Stack(clipBehavior: Clip.none, fit: StackFit.expand, children: [
      if (speaking && url.isNotEmpty) Positioned(left: over, right: over, top: over, bottom: over, child: IgnorePointer(child: ref.watch(artLoader)(url, const SizedBox.shrink()))),
      child,
    ]));
  }
}

/// The banner behind a profile, three times as wide as high.
class ProfileBanner extends ConsumerWidget {
  const ProfileBanner(this.url, {super.key});
  final String url;
  @override
  Widget build(BuildContext context, WidgetRef ref) => url.isEmpty ? const SizedBox.shrink() : AspectRatio(aspectRatio: 3, child: DecoratedBox(decoration: BoxDecoration(
    borderRadius: BorderRadius.circular(18), image: DecorationImage(image: ref.watch(artImage)(url, 1), fit: BoxFit.cover, onError: (_, _) {}),
  )));
}

/// An item as it looks in use, on me.
class TryOn extends ConsumerWidget {
  const TryOn(this.item, this.kind, {super.key, required this.name, required this.photo});
  final Doc item;
  final String kind, name, photo;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final url = item.s('assetUrl'), style = const TextStyle(fontWeight: FontWeight.w600, fontSize: 15);
    if (url.isEmpty) return DecorArt(item, kind, size: 160);
    return switch (kind) {
      'frames' => Padding(padding: const EdgeInsets.all(34), child: FramedAvatar(photo, frame: url, name: name, size: 150)),
      'mic_waves' => Padding(padding: const EdgeInsets.all(48), child: WornWave(url: url, size: 120, child: Avatar(photo, name: name, size: 120))),
      'bubbles' => Padding(padding: const EdgeInsets.symmetric(vertical: 24), child: WornBubble(url: url, scale: 2.4, child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(name, style: const TextStyle(fontSize: 12.5, color: C.cream, fontWeight: FontWeight.w600)), Text(context.t.tryOnText, style: style),
      ]))),
      'name_tags' => Padding(padding: const EdgeInsets.symmetric(vertical: 36), child: NameTag(url: url, height: 62, child: Text(name, style: style.copyWith(fontSize: 18)))),
      'banners' => Padding(padding: const EdgeInsets.symmetric(vertical: 18), child: ProfileBanner(url)),
      'backgrounds' => ClipRRect(borderRadius: BorderRadius.circular(22), child: SizedBox(width: 196, height: 348, child: Image(image: ref.watch(artImage)(url, 1), fit: BoxFit.cover, errorBuilder: (_, _, _) => const SizedBox.shrink()))),
      _ => DecorArt(item, kind, size: 260),
    };
  }
}

IconData decorIcon(String kind) => switch (kind) {
  'frames' => Icons.filter_frames_outlined, 'entrances' => Icons.auto_awesome, 'bubbles' => Icons.chat_bubble_outline, 'banners' => Icons.panorama_outlined, 'name_tags' => Icons.label_outline,
  'mic_waves' => Icons.graphic_eq, 'backgrounds' => Icons.wallpaper, _ => Icons.military_tech_outlined,
};

/// The artwork of an item, or a plain sign when it has none yet.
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
