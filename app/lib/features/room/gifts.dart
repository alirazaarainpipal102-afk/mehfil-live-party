import 'dart:async';
import 'dart:collection';
import 'dart:math';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/models.dart';
import '../../core/providers.dart';
import '../../core/services.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../live/gifts.dart' show giftText;
import '../membership/look.dart' show artLoader;

class GiftPanel extends ConsumerStatefulWidget {
  const GiftPanel({super.key, required this.roomId, required this.targets, this.initial});
  final String roomId;

  /// uid -> name of people who can receive a gift.
  final Map<String, String> targets;
  final String? initial;
  @override
  ConsumerState<GiftPanel> createState() => _GiftPanelState();
}

class _GiftPanelState extends ConsumerState<GiftPanel> {
  late final Set<String> _to = {if (widget.initial != null) widget.initial! else if (widget.targets.isNotEmpty) widget.targets.keys.first};
  String? _gift;
  int _count = 1;
  // Kept across retries so an uncertain network failure can never charge twice.
  String _request = newRequestId();

  void _change(VoidCallback f) => setState(() {
    f();
    _request = newRequestId();
  });

  @override
  Widget build(BuildContext context) {
    final t = context.t, gifts = ref.watch(giftsProvider), wallet = ref.watch(walletProvider);
    final gift = gifts.value?.where((g) => g.id == _gift).firstOrNull;
    final total = (gift?.i('price') ?? 0) * _count * _to.length;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 0, 16, 20),
      child: Column(mainAxisSize: MainAxisSize.min, children: [
        SizedBox(
          height: 66,
          child: ListView(scrollDirection: Axis.horizontal, children: [
            for (final e in widget.targets.entries)
              GestureDetector(
                onTap: () => _change(() => _to.contains(e.key) ? _to.remove(e.key) : _to.add(e.key)),
                child: SizedBox(width: 62, child: Column(children: [
                  Avatar('', name: e.value, size: 42, ring: _to.contains(e.key) ? C.gold : C.line),
                  Text(e.value, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 11, color: _to.contains(e.key) ? C.gold : C.muted)),
                ])),
              ),
          ]),
        ),
        SizedBox(
          height: 232,
          child: Async(gifts, (list) => list.isEmpty ? Empty(t.noGifts) : GridView.builder(
            gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(crossAxisCount: 4, childAspectRatio: .76, mainAxisSpacing: 6, crossAxisSpacing: 6),
            itemCount: list.length,
            itemBuilder: (_, i) {
              final g = list[i], on = g.id == _gift;
              return Semantics(
                button: true, selected: on,
                child: GestureDetector(
                  onTap: () => _change(() => _gift = g.id),
                  child: AnimatedContainer(
                    duration: const Duration(milliseconds: 160), padding: const EdgeInsets.all(5),
                    decoration: BoxDecoration(color: on ? C.card : Colors.transparent, borderRadius: BorderRadius.circular(16), border: Border.all(color: on ? C.gold : Colors.transparent)),
                    child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                      Expanded(child: GiftArt(g.id, url: g.s('imageUrl'))),
                      Text(context.urdu ? g.s('nameUr') : g.s('name'), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11.5)),
                      FittedBox(child: Amount(g.i('price'), size: 11)),
                    ]),
                  ),
                ),
              );
            },
          )),
        ),
        const SizedBox(height: 10),
        Row(children: [
          for (final n in const [1, 5, 10, 99])
            Padding(padding: const EdgeInsetsDirectional.only(end: 6), child: ChoiceChip(label: Text('×$n', style: TextStyle(color: _count == n ? C.ink : Colors.white)), selected: _count == n, onSelected: (_) => _change(() => _count = n))),
        ]),
        const SizedBox(height: 10),
        Row(children: [
          Expanded(
            child: InkWell(
              onTap: () { final r = GoRouter.of(context); Navigator.pop(context); unawaited(r.push('/wallet')); },
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(t.balance, style: const TextStyle(fontSize: 11, color: C.muted)), Amount(wallet.i('coins'), size: 15)]),
            ),
          ),
          BusyButton(
            label: total == 0 ? t.send : '${t.send} · ${compact(total)}',
            onPressed: gift == null || _to.isEmpty ? null : () async {
              final ok = await run(context, () => ref.read(backendProvider).call('sendGift', {'roomId': widget.roomId, 'giftId': gift.id, 'count': _count, 'receivers': _to.toList(), 'requestId': _request}));
              if (ok && mounted) _change(() {});
            },
          ),
        ]),
      ]),
    );
  }
}

/// Plays gifts and entrances one at a time above the room. Small gifts for somebody on a seat play there instead.
class GiftOverlay extends StatefulWidget {
  const GiftOverlay({super.key, required this.events});
  final Stream<Doc> events;
  @override
  State<GiftOverlay> createState() => _GiftOverlayState();
}

/// The next gift of a combo takes the place of the one before it.
bool _continues(Doc? old, Doc d) => old != null && d.i('combo') > 1 && old.s('giftId') == d.s('giftId') && old.s('from') == d.s('from') && old.s('to') == d.s('to') && old.i('count') == d.i('count');

/// How a gift comes in: some drive or fly across, some rise, some come down from above, and the rest grow in the middle.
String _motion(String gift) => switch (gift) {
  'prime_car' || 'prime_jet' || 'prime_yacht' || 'prime_horse' || 'golden_glory_6' || 'golden_glory_8' => 'glide',
  'prime_phoenix' || 'prime_butterfly' || 'golden_glory_3' || 'golden_glory_5' || 'golden_glory_1' => 'rise',
  'golden_glory_4' || 'golden_glory_2' || 'prime_ring' => 'descend',
  _ => 'grow',
};

class _GiftOverlayState extends State<GiftOverlay> with SingleTickerProviderStateMixin {
  late final _anim = AnimationController(vsync: this)..addStatusListener((s) => s == AnimationStatus.completed ? _next() : null);
  late final StreamSubscription<Doc> _sub;
  final _queue = Queue<Doc>();
  Doc? _now;

  @override
  void initState() {
    super.initState();
    _sub = widget.events.listen((d) {
      if (d.s('effect') == 'seat') return;
      if (_queue.isEmpty && _continues(_now, d)) {
        setState(() => _now = d);
        if (_anim.value > .25) unawaited(_anim.forward(from: .25));
        return;
      }
      if (_queue.isNotEmpty && _continues(_queue.last, d)) _queue.removeLast();
      if (_queue.length < 20) _queue.add(d);
      if (_now == null) _next();
    });
  }

  void _next() {
    if (!mounted) return;
    setState(() => _now = _queue.isEmpty ? null : _queue.removeFirst());
    if (_now == null) return;
    final small = _now!.s('effect') == 'float';
    final ms = _now!.i('ms'); // An uploaded animation says how long it plays.
    _anim.duration = Duration(milliseconds: ms > 0 ? ms : small ? 1900 : 3400);
    unawaited(_anim.forward(from: 0));
  }

  @override
  void dispose() {
    unawaited(_sub.cancel());
    _anim.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final g = _now;
    if (g == null) return const SizedBox.shrink();
    return IgnorePointer(
      child: LayoutBuilder(
        builder: (context, box) => AnimatedBuilder(
          animation: _anim,
          builder: (context, _) {
            final v = _anim.value, effect = g.s('effect'), w = box.maxWidth, h = box.maxHeight;
            final fade = (v < .12 ? v / .12 : v > .85 ? (1 - v) / .15 : 1.0).clamp(0.0, 1.0);
            final big = effect == 'fullscreen' || effect == 'drive';
            final theme = _themes[g.s('theme')], motion = _motion(g.s('giftId'));
            final entrance = g.s('asset'); // The way in of a member: its picture brings its own light and movement.
            final size = entrance.isNotEmpty ? min(w * .96, h * .6) : big ? w * .62 : effect == 'burst' ? 150.0 : 96.0;
            // The long ones take the same time to come in as the short ones.
            final arrive = (v * (theme == null ? 2.2 : 4)).clamp(0.0, 1.0), pop = Curves.elasticOut.transform(arrive), near = 1 - Curves.easeOutCubic.transform(arrive);
            final pos = switch (effect) {
              'drive' => Offset(-size + (w + size * 2) * Curves.easeInOut.transform(v), h * .38),
              // Once there, it floats a little until the end.
              _ when theme != null => Offset(w / 2 - size / 2 - (motion == 'glide' ? near * w : 0), h * .3 + sin(v * 14) * 5 + switch (motion) { 'rise' => near * h * .6, 'descend' => -near * h * .5, _ => 0 }),
              'float' => Offset(w / 2 - size / 2 + sin(v * 9) * 18, h * (.62 - v * .3)),
              _ => Offset(w / 2 - size / 2, entrance.isNotEmpty ? h * .18 : h * .3),
            };
            return Stack(children: [
              if (big) Positioned.fill(child: ColoredBox(color: C.ink.withValues(alpha: .6 * fade))),
              if (theme != null) Positioned.fill(child: CustomPaint(painter: _Rays(v, fade, theme, Offset(w / 2, h * .3 + size / 2), size))),
              if (effect != 'float') Positioned.fill(child: CustomPaint(painter: _Sparks(v, g.id.hashCode, Offset(w / 2, pos.dy + size / 2), big ? 70 : 34))),
              if (entrance.isNotEmpty)
                Positioned(left: pos.dx, top: pos.dy, width: size, height: size, child: Consumer(builder: (_, ref, _) => ref.watch(artLoader)(entrance, const SizedBox.shrink())))
              else Positioned(left: pos.dx, top: pos.dy, child: Opacity(opacity: effect == 'drive' ? 1 : fade, child: Transform.scale(scale: effect == 'drive' || (theme != null && motion != 'grow') ? 1 : .4 + .6 * pop, child: GiftArt(g.s('giftId'), url: g.s('url'), size: size)))),
              // Who came in is said by the entry banner.
              if (!g.b('entrance')) Positioned(
                left: 24, right: 24, top: big ? pos.dy + size + 14 : h * .2,
                child: Opacity(
                  opacity: fade,
                  child: Center(
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 8),
                      decoration: BoxDecoration(gradient: theme == null ? C.royal : LinearGradient(colors: theme.banner), borderRadius: BorderRadius.circular(30), border: Border.all(color: C.gold)),
                      child: Column(mainAxisSize: MainAxisSize.min, children: [
                        if (theme != null) Text(g.s('theme') == 'gold' ? context.t.goldenGlory : context.t.tabPrime, style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800, color: theme.title)),
                        Text(
                          giftText(context, g),
                          maxLines: 3, overflow: TextOverflow.ellipsis, textAlign: TextAlign.center, style: TextStyle(fontWeight: FontWeight.w600, fontSize: 13, color: theme?.text),
                        ),
                      ]),
                    ),
                  ),
                ),
              ),
            ]);
          },
        ),
      ),
    );
  }
}

typedef _Theme = ({List<Color> banner, List<Color> rays, Color title, Color text});
/// Prime Set is purple with gold, Golden Glory all gold, lucky draws green.
const _themes = <String, _Theme>{
  'gold': (banner: [Color(0xFFFFE9A8), Color(0xFFF3C04B), Color(0xFFC98A1C)], rays: [Color(0xFFFFE9A8), Color(0xFFF3C04B)], title: Color(0xFF5B3200), text: Color(0xFF3A2000)),
  'prime': (banner: [Color(0xFF3D1391), Color(0xFF7B3FF2), Color(0xFF3D1391)], rays: [Color(0xFFB48CFF), Color(0xFFF3C04B)], title: Color(0xFFFFE9A8), text: Colors.white),
  'lucky': (banner: [Color(0xFF0C5A36), Color(0xFF1FA463), Color(0xFF0C5A36)], rays: [Color(0xFF7BE3A6), Color(0xFFF3C04B)], title: Color(0xFFFFE9A8), text: Colors.white),
};

/// Slowly turning light behind the greatest gifts, with a ring that opens once.
class _Rays extends CustomPainter {
  _Rays(this.v, this.fade, this.theme, this.center, this.size);
  final double v, fade, size;
  final _Theme theme;
  final Offset center;
  @override
  void paint(Canvas canvas, Size area) {
    final reach = area.longestSide * .75, p = Paint();
    for (var i = 0; i < 16; i++) {
      final a = i * pi / 8 + v * 1.6, wide = i.isEven ? .1 : .05;
      p.shader = RadialGradient(colors: [theme.rays[i % 2].withValues(alpha: .38 * fade), theme.rays[i % 2].withValues(alpha: 0)]).createShader(Rect.fromCircle(center: center, radius: reach));
      canvas.drawPath(Path()..moveTo(center.dx, center.dy)..lineTo(center.dx + cos(a - wide) * reach, center.dy + sin(a - wide) * reach)..lineTo(center.dx + cos(a + wide) * reach, center.dy + sin(a + wide) * reach)..close(), p);
    }
    final k = (v * 3).clamp(0.0, 1.0);
    if (k < 1) canvas.drawCircle(center, size * (.4 + k), Paint()..style = PaintingStyle.stroke..strokeWidth = 6 * (1 - k)..color = theme.rays.last.withValues(alpha: 1 - k));
  }

  @override
  bool shouldRepaint(_Rays old) => old.v != v;
}

/// A small gift on the seat of whoever got it: it lands on the picture, with the number beside it.
class SeatGift extends StatefulWidget {
  const SeatGift({super.key, required this.events, required this.uid});
  final Stream<Doc> events;
  final String uid;
  @override
  State<SeatGift> createState() => _SeatGiftState();
}

class _SeatGiftState extends State<SeatGift> with SingleTickerProviderStateMixin {
  late final _anim = AnimationController(vsync: this, duration: const Duration(milliseconds: 1700))..addStatusListener((s) => s == AnimationStatus.completed && mounted ? setState(() => _now = null) : null);
  late final StreamSubscription<Doc> _sub;
  Doc? _now;
  @override
  void initState() {
    super.initState();
    // The newest gift is shown at once: many small ones may come together.
    _sub = widget.events.listen((d) {
      if (d.s('effect') != 'seat' || d.s('to') != widget.uid) return;
      setState(() => _now = d);
      unawaited(_anim.forward(from: 0));
    });
  }

  @override
  void dispose() {
    unawaited(_sub.cancel());
    _anim.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final g = _now;
    if (g == null) return const SizedBox.shrink();
    return IgnorePointer(child: AnimatedBuilder(animation: _anim, builder: (_, _) {
      final v = _anim.value, land = Curves.bounceOut.transform((v * 2).clamp(0.0, 1.0)), fade = (v > .8 ? (1 - v) / .2 : 1.0).clamp(0.0, 1.0);
      return Opacity(opacity: fade, child: Stack(clipBehavior: Clip.none, alignment: Alignment.center, children: [
        Container(decoration: BoxDecoration(shape: BoxShape.circle, border: Border.all(color: C.gold.withValues(alpha: 1 - v), width: 2 + 4 * (1 - v)))),
        Transform.translate(offset: Offset(0, -34 * (1 - land)), child: GiftArt(g.s('giftId'), url: g.s('url'), size: 46)),
        Positioned(bottom: -2, child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1), decoration: BoxDecoration(color: C.gold, borderRadius: BorderRadius.circular(10)),
          child: Text('\u2066×${g.i('count')}${g.i('combo') > 1 ? ' · ${g.i('combo')}' : ''}\u2069', style: const TextStyle(fontSize: 10.5, fontWeight: FontWeight.w800, color: C.ink)),
        )),
      ]));
    }));
  }
}

/// A strip across the top of every room for the biggest gifts and lucky draws, one at a time. It opens the room, if that is another one people can visit.
class GiftBanners extends StatefulWidget {
  const GiftBanners({super.key, required this.events, required this.here, required this.onRoom});
  final Stream<Doc> events;

  /// The room I am in.
  final String here;
  final void Function(String id, String title) onRoom;
  @override
  State<GiftBanners> createState() => _GiftBannersState();
}

class _GiftBannersState extends State<GiftBanners> with SingleTickerProviderStateMixin {
  late final _anim = AnimationController(vsync: this, duration: const Duration(milliseconds: 6000))..addStatusListener((s) => s == AnimationStatus.completed ? _next() : null);
  late final StreamSubscription<Doc> _sub;
  final _queue = Queue<Doc>();
  Doc? _now;
  @override
  void initState() {
    super.initState();
    _sub = widget.events.listen((d) {
      if (_queue.length < 10) _queue.add(d);
      if (_now == null) _next();
    });
  }

  void _next() {
    if (!mounted) return;
    setState(() => _now = _queue.isEmpty ? null : _queue.removeFirst());
    if (_now != null) unawaited(_anim.forward(from: 0));
  }

  @override
  void dispose() {
    unawaited(_sub.cancel());
    _anim.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final g = _now;
    if (g == null) return const SizedBox.shrink();
    final theme = _themes[g.i('luckyPoints') > 0 ? 'lucky' : g.s('theme')] ?? _themes['prime']!, room = g.s('roomId'), title = g.s('roomTitle'), away = room.isNotEmpty && room != widget.here;
    final strip = Semantics(button: away, liveRegion: true, child: GestureDetector(
      onTap: away ? () => widget.onRoom(room, title) : null,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
        decoration: BoxDecoration(gradient: LinearGradient(colors: theme.banner), borderRadius: BorderRadius.circular(26), border: Border.all(color: C.gold, width: 1.5), boxShadow: [BoxShadow(color: theme.rays.last.withValues(alpha: .5), blurRadius: 16)]),
        child: Row(children: [
          GiftArt(g.s('giftId'), url: g.s('url'), size: 40), const SizedBox(width: 8),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
            Text(giftText(context, g), maxLines: 2, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700, color: theme.text)),
            if (title.isNotEmpty) Text(context.t.bannerIn(title), maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 11, color: theme.title)),
          ])),
          if (away) Icon(Icons.chevron_right, color: theme.title),
        ]),
      ),
    ));
    return AnimatedBuilder(animation: _anim, child: strip, builder: (context, child) {
      final v = _anim.value, side = Directionality.of(context) == TextDirection.rtl ? -1.0 : 1.0;
      final x = v < .08 ? 1 - Curves.easeOutCubic.transform(v / .08) : v > .93 ? -Curves.easeInCubic.transform((v - .93) / .07) : 0.0;
      return FractionalTranslation(translation: Offset(x * side * 1.1, 0), child: child);
    });
  }
}

class _Sparks extends CustomPainter {
  _Sparks(this.v, this.seed, this.center, this.n);
  final double v;
  final int seed, n;
  final Offset center;
  static const _colors = [C.gold, C.cream, C.violet, Color(0xFFFF8FB1)];
  @override
  void paint(Canvas canvas, Size size) {
    final r = Random(seed), p = Paint();
    for (var i = 0; i < n; i++) {
      final a = r.nextDouble() * pi * 2, speed = 90 + r.nextDouble() * size.width * .7, delay = r.nextDouble() * .35, s = 2 + r.nextDouble() * 4;
      final k = ((v - delay) / (1 - delay)).clamp(0.0, 1.0);
      if (k == 0) continue;
      final d = Curves.easeOutCubic.transform(k) * speed;
      final o = center + Offset(cos(a) * d, sin(a) * d + k * k * 120);
      p.color = _colors[i % _colors.length].withValues(alpha: 1 - k);
      if (i.isEven) {
        canvas.drawCircle(o, s, p);
      } else {
        canvas.drawPath(Path()..moveTo(o.dx, o.dy - s * 1.6)..lineTo(o.dx + s * .7, o.dy)..lineTo(o.dx, o.dy + s * 1.6)..lineTo(o.dx - s * .7, o.dy)..close(), p);
      }
    }
  }

  @override
  bool shouldRepaint(_Sparks old) => old.v != v;
}
