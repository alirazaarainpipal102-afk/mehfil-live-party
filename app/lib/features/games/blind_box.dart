import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/models.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../events/events_api.dart';
import '../help/help_api.dart' show time;
import '../help/help_widgets.dart';
import 'games_api.dart';

/// One free box a day. Every result and its chance is shown before opening, and the server draws.
class BlindBoxScreen extends ConsumerWidget {
  const BlindBoxScreen({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t;
    return MehfilPage(title: t.blindBox, body: Refreshed(value: ref.watch(blindBoxProvider), reload: () => ref.refresh(blindBoxProvider.future).then<void>((_) {}, onError: (_) {}), builder: (box) {
      final today = box.data['today'] is Map ? box.sub('today') : null, open = box.b('open'), total = box.i('total');
      if (!open && today == null) return emptyList(t.boxClosed);
      final list = [for (final r in box.data['rewards'] as List? ?? const []) Doc('${(r as Map)['id']}', Map<String, dynamic>.from(r))]..sort((a, b) => b.i('weight').compareTo(a.i('weight')));
      return ListView(padding: const EdgeInsets.fromLTRB(16, 4, 16, 24), children: [
        Panel(gradient: C.royal, padding: const EdgeInsets.all(20), child: Column(children: [
          SizedBox(height: 120, child: AnimatedSwitcher(
            duration: const Duration(milliseconds: 600), switchInCurve: Curves.elasticOut, transitionBuilder: (w, a) => ScaleTransition(scale: a, child: w),
            child: today == null ? ShaderMask(key: const ValueKey('box'), shaderCallback: C.goldGradient.createShader, child: const Icon(Icons.redeem, size: 110, color: Colors.white)) : _Art(today, size: 110, key: const ValueKey('won')),
          )),
          const SizedBox(height: 10),
          if (today == null) ...[
            Text(t.boxDaily, textAlign: TextAlign.center, style: const TextStyle(color: C.cream)), const SizedBox(height: 14),
            BusyButton(label: t.boxOpen, icon: Icons.auto_awesome, onPressed: () => run(context, () async {
              await ref.read(gamesApi).openBox();
              // The page is loaded again before the button wakes up, so it cannot be pressed twice.
              ref.invalidate(blindBoxProvider);
              await ref.read(blindBoxProvider.future);
            })),
          ] else ...[
            Text(t.boxToday, style: const TextStyle(fontSize: 12, color: C.cream)), const SizedBox(height: 4),
            UserText(today.s('name'), align: TextAlign.center, style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w700)),
            if (today.b('already')) Padding(padding: const EdgeInsets.only(top: 6), child: Text(t.boxAlready, textAlign: TextAlign.center, style: const TextStyle(fontSize: 12.5, color: C.cream))),
            if (today.s('kind').isNotEmpty) Padding(padding: const EdgeInsets.only(top: 12), child: BusyButton(small: true, label: t.boxBag, icon: Icons.backpack_outlined, onPressed: () async { await context.push('/bag'); })),
            const SizedBox(height: 10), Text(t.boxNext(when(time(box, 'nextAt'))), textAlign: TextAlign.center, style: const TextStyle(fontSize: 12, color: C.cream)),
          ],
        ])),
        if (list.isNotEmpty) ...[
          Section(t.boxChances),
          for (final r in list)
            Panel(margin: const EdgeInsets.only(bottom: 8), padding: const EdgeInsets.all(10), child: Row(children: [
              _Art(r, size: 44), const SizedBox(width: 10),
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                UserText(r.s('name'), maxLines: 2, style: const TextStyle(fontWeight: FontWeight.w600)),
                if (r.s('kind').isNotEmpty) Text('${switch (r.s('kind')) { 'frames' => t.itemFrame, 'entrances' => t.itemEntrance, _ => t.itemBadge }} · ${r.i('days') == 0 ? t.itemForever : t.itemDays(r.i('days'))}', style: const TextStyle(fontSize: 12, color: C.muted)),
              ])),
              const SizedBox(width: 8), Text(chance(r.i('weight'), total), style: const TextStyle(fontWeight: FontWeight.w600, color: C.gold)),
            ])),
          Padding(padding: const EdgeInsets.only(top: 6), child: Text(t.boxFair, style: const TextStyle(fontSize: 12, color: C.muted))),
        ],
      ]);
    }));
  }
}

/// 0.25% stays 0.25%; it is never rounded up to something better.
String chance(int weight, int total) {
  if (total <= 0) return '';
  final p = weight * 100 / total, text = p.toStringAsFixed(p < 1 ? 3 : 2).replaceFirst(RegExp(r'\.?0+$'), '');
  return '\u2066${text == '0' ? '<0.001' : text}%\u2069';
}

class _Art extends ConsumerWidget {
  const _Art(this.r, {super.key, required this.size});
  final Doc r;
  final double size;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final url = ref.watch(eventsApi).picture(r.s('assetUrl'));
    final icon = Icon(switch (r.s('kind')) { 'frames' => Icons.filter_frames, 'entrances' => Icons.auto_awesome, 'badges' => Icons.military_tech, _ => Icons.sentiment_satisfied_alt }, size: size * .7, color: r.s('kind').isEmpty ? C.muted : C.gold);
    return SizedBox.square(dimension: size, child: url.isEmpty ? icon : CachedNetworkImage(imageUrl: url, errorWidget: (_, _, _) => icon));
  }
}
