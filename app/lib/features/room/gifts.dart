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

/// Plays gifts and entrances one at a time above the room.
class GiftOverlay extends StatefulWidget {
  const GiftOverlay({super.key, required this.events});
  final Stream<Doc> events;
  @override
  State<GiftOverlay> createState() => _GiftOverlayState();
}

class _GiftOverlayState extends State<GiftOverlay> with SingleTickerProviderStateMixin {
  late final _anim = AnimationController(vsync: this)..addStatusListener((s) => s == AnimationStatus.completed ? _next() : null);
  late final StreamSubscription<Doc> _sub;
  final _queue = Queue<Doc>();
  Doc? _now;

  @override
  void initState() {
    super.initState();
    _sub = widget.events.listen((d) {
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
            final entrance = g.s('asset'); // The way in of a member: its picture brings its own light and movement.
            final size = entrance.isNotEmpty ? min(w * .96, h * .6) : big ? w * .62 : effect == 'burst' ? 150.0 : 96.0;
            final pop = Curves.elasticOut.transform((v * 2.2).clamp(0.0, 1.0));
            final pos = switch (effect) {
              'drive' => Offset(-size + (w + size * 2) * Curves.easeInOut.transform(v) - size / 2 + size / 2, h * .38),
              'float' => Offset(w / 2 - size / 2 + sin(v * 9) * 18, h * (.62 - v * .3)),
              _ => Offset(w / 2 - size / 2, entrance.isNotEmpty ? h * .18 : h * .3),
            };
            return Stack(children: [
              if (big) Positioned.fill(child: ColoredBox(color: C.ink.withValues(alpha: .6 * fade))),
              if (effect != 'float') Positioned.fill(child: CustomPaint(painter: _Sparks(v, g.id.hashCode, Offset(w / 2, pos.dy + size / 2), big ? 70 : 34))),
              if (entrance.isNotEmpty)
                Positioned(left: pos.dx, top: pos.dy, width: size, height: size, child: Consumer(builder: (_, ref, _) => ref.watch(artLoader)(entrance, const SizedBox.shrink())))
              else Positioned(left: pos.dx, top: pos.dy, child: Opacity(opacity: effect == 'drive' ? 1 : fade, child: Transform.scale(scale: effect == 'drive' ? 1 : .4 + .6 * pop, child: GiftArt(g.s('giftId'), url: g.s('url'), size: size)))),
              // Who came in is said by the entry banner.
              if (!g.b('entrance')) Positioned(
                left: 24, right: 24, top: big ? pos.dy + size + 14 : h * .2,
                child: Opacity(
                  opacity: fade,
                  child: Center(
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 8),
                      decoration: BoxDecoration(gradient: C.royal, borderRadius: BorderRadius.circular(30), border: Border.all(color: C.gold)),
                      child: Text(
                        context.t.giftSent(g.s('name'), context.urdu ? g.s('giftNameUr') : g.s('giftName'), g.i('count'), g.l('toNames').join('، ')),
                        maxLines: 2, overflow: TextOverflow.ellipsis, textAlign: TextAlign.center, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13),
                      ),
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
