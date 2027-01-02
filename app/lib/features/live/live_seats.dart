import 'dart:async';
import 'dart:collection';
import 'dart:math' as math;

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/models.dart';
import '../../core/providers.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../membership/look.dart';
import '../room/gifts.dart' show SeatGift;
import 'live_api.dart';

/// The host's seat in the middle, and the others in rows of four below it.
class LiveSeats extends ConsumerWidget {
  const LiveSeats({super.key, required this.seats, required this.emoji, required this.onTap, this.gifts});

  /// Small gifts play on the seat of whoever got them.
  final Stream<Doc>? gifts;
  final List<Seat> seats;
  final Map<String, String> emoji;
  final void Function(Seat) onTap;
  @override
  Widget build(BuildContext context, WidgetRef ref) => ValueListenableBuilder(
    valueListenable: ref.read(voiceProvider).speaking,
    builder: (_, speaking, _) {
      if (seats.isEmpty) return const SizedBox.shrink();
      Widget tile(Seat s, {bool host = false}) => LiveSeat(s, host: host, small: seats.length > 9, emoji: emoji[s.uid], talking: !s.empty && !s.muted && speaking.contains(s.agoraUid), onTap: () => onTap(s), gifts: gifts);
      final others = seats.sublist(1);
      return ListView(padding: const EdgeInsets.fromLTRB(8, 8, 8, 0), children: [
        Center(child: SizedBox(width: 130, child: tile(seats.first, host: true))),
        for (var i = 0; i < others.length; i += 4)
          Row(crossAxisAlignment: CrossAxisAlignment.start, children: [for (var k = i; k < i + 4; k++) Expanded(child: k < others.length ? tile(others[k]) : const SizedBox())]),
      ]);
    },
  );
}

/// One microphone: who sits there, whether they speak, and what they received in this room.
class LiveSeat extends StatelessWidget {
  const LiveSeat(this.seat, {super.key, required this.talking, required this.onTap, this.host = false, this.small = false, this.emoji, this.gifts});
  final Stream<Doc>? gifts;
  final Seat seat;
  final bool talking, host;

  /// In rooms with many microphones, so that more of them fit.
  final bool small;
  final String? emoji;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) {
    final size = host ? (small ? 54.0 : 62.0) : small ? 43.0 : 50.0, box = size * 1.4, p = seat.empty ? null : Person.of(seat.d.data['person']);
    final wave = p == null ? C.gold : p.svip > 0 ? const Color(0xFFFF7AA8) : p.vip > 0 ? C.gold : C.violet;
    return Semantics(
      button: true,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque, onTap: onTap,
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          SizedBox(width: box, height: box, child: Stack(alignment: Alignment.center, clipBehavior: Clip.none, children: [
            if (talking) p!.wear('mic_wave').isEmpty ? SpeakingWave(size: size, color: wave) : WornWave(url: p.wear('mic_wave'), size: size, child: const SizedBox.shrink()),
            if (p == null)
              Container(
                width: size, height: size, decoration: BoxDecoration(shape: BoxShape.circle, color: Colors.white.withValues(alpha: .08), border: Border.all(color: host ? C.gold.withValues(alpha: .7) : Colors.white24)),
                child: Icon(seat.locked ? Icons.lock : host ? Icons.star_rounded : Icons.mic_none, color: host ? C.gold : Colors.white54, size: size * .42),
              )
            else
              FramedAvatar(seat.photo, frame: seat.frame, name: seat.name, size: size, ring: host ? C.gold : null),
            if (p != null && seat.muted) PositionedDirectional(bottom: box * .1, end: box * .08, child: const CircleAvatar(radius: 9, backgroundColor: C.danger, child: Icon(Icons.mic_off, size: 11, color: Colors.white))),
            if (p != null && gifts != null) Positioned.fill(child: SeatGift(key: ValueKey(seat.uid), events: gifts!, uid: seat.uid)),
            if (emoji case final e?) _Face(e, key: ValueKey(e), size: size * .86),
          ])),
          Row(mainAxisSize: MainAxisSize.min, children: [
            if (host) const Padding(padding: EdgeInsetsDirectional.only(end: 3), child: Icon(Icons.star_rounded, size: 13, color: C.gold)),
            if (p != null && (p.svip > 0 || p.vip > 0)) Padding(padding: const EdgeInsetsDirectional.only(end: 2), child: LevelEmblem(p.svip > 0 ? 'svip' : 'vip', p.svip > 0 ? p.svip : p.vip, size: 16)),
            Flexible(child: p == null
              ? Text(host ? context.t.hostSeat : '${seat.index}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11.5, height: 1.3, color: C.muted))
              : MemberName(seat.name, vip: p.vip, svip: p.svip, on: p.goldName, style: const TextStyle(fontSize: 11.5, height: 1.3, color: Colors.white))),
          ]),
          SizedBox(height: 19, child: p == null ? null : Tooltip(message: context.t.seatReceived, child: Container(
            margin: const EdgeInsets.only(top: 2), padding: const EdgeInsets.symmetric(horizontal: 6), decoration: BoxDecoration(color: Colors.black.withValues(alpha: .35), borderRadius: BorderRadius.circular(10)),
            child: Row(mainAxisSize: MainAxisSize.min, children: [const CoinIcon(size: 11), const SizedBox(width: 3), Text(compact(seat.gifts), style: const TextStyle(fontSize: 10.5, height: 1.4, fontWeight: FontWeight.w600, color: C.cream))]),
          ))),
        ]),
      ),
    );
  }
}

/// Rings that spread from somebody who is speaking.
class SpeakingWave extends StatelessWidget {
  const SpeakingWave({super.key, required this.size, required this.color});
  final double size;
  final Color color;
  @override
  Widget build(BuildContext context) => SizedBox.square(dimension: size * 1.7, child: OverflowBox(
    maxWidth: size * 1.7, maxHeight: size * 1.7,
    child: Moving(seconds: 2, builder: (_, t, _) => CustomPaint(size: Size.square(size * 1.7), painter: _Rings(t, color, size / 2))),
  ));
}

class _Rings extends CustomPainter {
  const _Rings(this.t, this.color, this.from);
  final double t, from;
  final Color color;
  @override
  void paint(Canvas canvas, Size size) {
    final c = size.center(Offset.zero), room = size.width / 2 - from;
    for (var i = 0; i < 3; i++) {
      final v = (t + i / 3) % 1;
      canvas.drawCircle(c, from + room * v, Paint()..style = PaintingStyle.stroke..strokeWidth = 3 * (1 - v) + .6..color = color.withValues(alpha: (1 - v) * .85));
    }
  }

  @override
  bool shouldRepaint(_Rings old) => old.t != t || old.color != color;
}

class _Face extends StatelessWidget {
  const _Face(this.emoji, {super.key, required this.size});
  final String emoji;
  final double size;
  @override
  Widget build(BuildContext context) => TweenAnimationBuilder(
    tween: Tween(begin: 0.0, end: 1.0), duration: const Duration(milliseconds: 700), curve: Curves.elasticOut,
    builder: (_, v, child) => Transform.scale(scale: v, child: child),
    child: Text(emoji, textScaler: TextScaler.noScaling, style: TextStyle(fontSize: size, height: 1.1)),
  );
}

/// The feelings to choose from.
class EmojiSheet extends StatelessWidget {
  const EmojiSheet({super.key, required this.send});
  final void Function(String) send;
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.fromLTRB(16, 0, 16, 24),
    child: Wrap(alignment: WrapAlignment.center, spacing: 6, runSpacing: 6, children: [
      for (final e in emojis.entries)
        Semantics(button: true, label: e.key, child: InkWell(borderRadius: BorderRadius.circular(16), onTap: () { Navigator.pop(context); send(e.key); }, child: SizedBox.square(dimension: 68, child: Center(child: Text(e.value, textScaler: TextScaler.noScaling, style: const TextStyle(fontSize: 36, height: 1.2)))))),
    ]),
  );
}

/// A strip that glides over the chat when somebody comes in. The higher the level, the richer it looks.
class EntryBanner extends StatefulWidget {
  const EntryBanner({super.key, required this.people});
  final Stream<Person> people;
  @override
  State<EntryBanner> createState() => _EntryBannerState();
}

class _EntryBannerState extends State<EntryBanner> with SingleTickerProviderStateMixin {
  late final _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 3200))..addStatusListener((s) => s == AnimationStatus.completed ? _next() : null);
  late final StreamSubscription<Person> _sub;
  final _waiting = Queue<Person>();
  Person? _now;
  @override
  void initState() {
    super.initState();
    _sub = widget.people.listen((p) {
      if (_waiting.length < 10) _waiting.add(p);
      if (_now == null) _next();
    });
  }

  void _next() {
    if (!mounted) return;
    setState(() => _now = _waiting.isEmpty ? null : _waiting.removeFirst());
    if (_now != null) unawaited(_c.forward(from: 0));
  }

  @override
  void dispose() {
    unawaited(_sub.cancel());
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final p = _now;
    if (p == null) return const SizedBox.shrink();
    final high = p.svip > 0, member = high || p.vip > 0, side = Directionality.of(context) == TextDirection.rtl ? -1 : 1;
    final strip = Container(
      margin: const EdgeInsets.symmetric(horizontal: 10), padding: const EdgeInsets.fromLTRB(5, 4, 16, 4),
      decoration: BoxDecoration(
        gradient: LinearGradient(colors: high ? const [Color(0xFF8E1C4E), Color(0xFFC98A1B), Color(0xFF4B0F2E)] : member ? const [Color(0xFF8A5A12), Color(0xFFF3C04B), Color(0xFF6B430A)] : const [Color(0xFF4A1D9E), Color(0xFF7B3FF2)]),
        borderRadius: BorderRadius.circular(30), border: Border.all(color: member ? C.cream : C.violet, width: member ? 1.2 : .6), boxShadow: member ? [BoxShadow(color: (high ? const Color(0xFFFF4F8B) : C.gold).withValues(alpha: .5), blurRadius: 16)] : null,
      ),
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        FramedAvatar(p.photo, frame: p.frame, name: p.name, size: 30), const SizedBox(width: 6),
        if (member) ...[LevelEmblem(high ? 'svip' : 'vip', high ? p.svip : p.vip, size: 28), const SizedBox(width: 4)],
        Flexible(child: Text(p.d.s('enteredRoom').isEmpty ? context.t.entered(p.name) : context.t.entryBanner(p.name, p.d.s('enteredRoom')), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, shadows: [Shadow(blurRadius: 4)]))),
      ]),
    );
    return IgnorePointer(child: LayoutBuilder(builder: (context, box) => AnimatedBuilder(
      animation: _c, child: strip,
      builder: (_, child) {
        // Comes in fast, rests, and leaves on the other side.
        final v = _c.value, x = v < .2 ? 1 - Curves.easeOutCubic.transform(v / .2) : v > .85 ? -Curves.easeInCubic.transform(math.min(1, (v - .85) / .15)) : math.sin((v - .2) * 9) * .004;
        return Transform.translate(offset: Offset(x * box.maxWidth * side, 0), child: Align(alignment: AlignmentDirectional.centerStart, child: child));
      },
    )));
  }
}
