import 'dart:math';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/models.dart';
import '../../core/providers.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../home/rankings.dart' show boardPeriods;

/// Daily tasks and the free daily wheel.
class RewardsScreen extends ConsumerStatefulWidget {
  const RewardsScreen({super.key});
  @override
  ConsumerState<RewardsScreen> createState() => _RewardsState();
}

class _RewardsState extends ConsumerState<RewardsScreen> with SingleTickerProviderStateMixin {
  late final _spin = AnimationController(vsync: this, duration: const Duration(milliseconds: 4200));
  double _target = 0;

  @override
  void dispose() {
    _spin.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final t = context.t, uid = ref.watch(myUid), s = ref.watch(settingsProvider), my = ref.watch(me), api = ref.read(backendProvider);
    final day = ref.watch(docProvider('daily_progress/${uid}_${boardPeriods(DateTime.now()).day}')).value ?? const Doc('', {});
    final counts = Doc('', day.m('counts')), claimed = Doc('', day.m('claimed')), spun = day.b('spun');
    List<Doc> list(String k) => [for (final x in (s.data[k] as List? ?? const [])) Doc('', Map<String, dynamic>.from(x as Map))];
    final prizes = [for (final w in list('wheel')) w.i('points')];
    return MehfilPage(
      title: t.rewards,
      body: ListView(padding: const EdgeInsets.all(16), children: [
        if (prizes.length > 1) Panel(
          gradient: C.royal,
          child: Column(children: [
            Text(t.luckyWheel, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w600)), Text(t.freeSpin, style: const TextStyle(fontSize: 12, color: C.cream)), const SizedBox(height: 12),
            SizedBox.square(
              dimension: 230,
              child: Stack(alignment: Alignment.center, children: [
                AnimatedBuilder(animation: _spin, builder: (_, _) => Transform.rotate(angle: Curves.easeOutQuart.transform(_spin.value) * _target, child: CustomPaint(size: const Size.square(220), painter: _WheelPainter(prizes)))),
                const Align(alignment: Alignment.topCenter, child: Icon(Icons.arrow_drop_down, size: 46, color: C.gold)),
              ]),
            ),
            const SizedBox(height: 8),
            BusyButton(label: spun ? t.comeTomorrow : t.spin, onPressed: spun ? null : () => run(context, () async {
              final r = Doc('', await api.call('spinWheel')), arc = 2 * pi / prizes.length;
              setState(() => _target = 2 * pi * 6 - arc * (r.i('index') + .5));
              await _spin.forward(from: 0);
              if (context.mounted) toast(context, r.i('points') > 0 ? t.wonPoints(r.i('points')) : t.noLuck);
            })),
          ]),
        ),
        Section(t.dailyTasks),
        for (final x in list('tasks').where((x) => !x.b('hostOnly') || my.isHost))
          Builder(builder: (context) {
            final id = x.s('id'), metric = x.s('metric'), target = x.i('target'), have = metric == 'checkin' ? 1 : min(counts.i(metric), target), done = claimed.b(id);
            return Panel(
              margin: const EdgeInsets.only(bottom: 8),
              child: Row(children: [
                Icon(switch (metric) { 'checkin' => Icons.event_available, 'join_room' => Icons.meeting_room, 'seat_minutes' => Icons.mic, _ => Icons.card_giftcard }, color: C.gold), const SizedBox(width: 12),
                Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(switch (metric) { 'checkin' => t.taskCheckin, 'join_room' => t.taskJoin(target), 'seat_minutes' => t.taskMic(target), 'send_gift' => t.taskGift(target), _ => t.taskReceive(target) }, style: const TextStyle(fontWeight: FontWeight.w500)),
                  Text('$have/$target · ${t.plusPoints(x.i('points'))}', style: const TextStyle(fontSize: 12, color: C.muted)),
                ])),
                if (done) const Icon(Icons.check_circle, color: C.ok) else BusyButton(small: true, label: t.claim, onPressed: have < target ? null : () => run(context, () => api.call('dailyTask', {'taskId': id}), done: t.plusPoints(x.i('points')))),
              ]),
            );
          }),
      ]),
    );
  }
}

class _WheelPainter extends CustomPainter {
  _WheelPainter(this.prizes);
  final List<int> prizes;
  @override
  void paint(Canvas canvas, Size size) {
    final c = size.center(Offset.zero), r = size.width / 2, arc = 2 * pi / prizes.length, rect = Rect.fromCircle(center: c, radius: r);
    for (var i = 0; i < prizes.length; i++) {
      final a = -pi / 2 + arc * i;
      canvas.drawArc(rect, a, arc, true, Paint()..color = i.isEven ? const Color(0xFF2A1055) : const Color(0xFFC98A1B));
      final tp = TextPainter(text: TextSpan(text: prizes[i] == 0 ? '–' : '${prizes[i]}', style: const TextStyle(fontFamily: 'Poppins', color: Colors.white, fontSize: 17, fontWeight: FontWeight.w700)), textDirection: TextDirection.ltr)..layout();
      canvas..save()..translate(c.dx, c.dy)..rotate(a + arc / 2 + pi / 2);
      tp.paint(canvas, Offset(-tp.width / 2, -r * .82));
      canvas.restore();
    }
    canvas..drawCircle(c, r, Paint()..style = PaintingStyle.stroke..strokeWidth = 5..color = C.gold)..drawCircle(c, 20, Paint()..color = C.gold);
  }

  @override
  bool shouldRepaint(_WheelPainter old) => old.prizes != prizes;
}
