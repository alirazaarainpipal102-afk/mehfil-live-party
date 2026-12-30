import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/api.dart';
import '../../core/models.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../events/events_api.dart';
import '../events/standings.dart' show StandingPhoto, metal;
import '../live/rooms_home.dart' show OpenMyRoom;
import '../membership/look.dart' show Moving;

/// Banners from the admin panel, set for the home page.
final homeBannersProvider = FutureProvider.autoDispose<List<Doc>>((ref) async => [
  for (final b in (await ref.watch(apiProvider).call('GET', '/v1/banners?placement=home'))! as List) Doc('${(b as Map)['id']}', Map<String, dynamic>.from(b)),
]);

/// Slides that change by themselves: uploaded banners first, then running events, then our own.
class HomeBanners extends ConsumerStatefulWidget {
  const HomeBanners({super.key});
  @override
  ConsumerState<HomeBanners> createState() => _HomeBannersState();
}

class _HomeBannersState extends ConsumerState<HomeBanners> {
  final _pages = PageController();
  late final Timer _turn;
  int _page = 0, _count = 1;

  @override
  void initState() {
    super.initState();
    _turn = Timer.periodic(const Duration(seconds: 5), (_) {
      if (!mounted || !_pages.hasClients || _count < 2 || !(ModalRoute.of(context)?.isCurrent ?? false)) return;
      unawaited(_pages.animateToPage((_page + 1) % _count, duration: const Duration(milliseconds: 500), curve: Curves.easeInOut));
    });
  }

  @override
  void dispose() {
    _turn.cancel();
    _pages.dispose();
    super.dispose();
  }

  /// A banner may name a page of the app; anything else is only a picture.
  void _open(String to) => to.startsWith('/') ? unawaited(context.push(to)) : null;

  @override
  Widget build(BuildContext context) {
    final t = context.t, uploaded = ref.watch(homeBannersProvider).value ?? const <Doc>[], events = ref.watch(eventsProvider).value?.running ?? const <Event>[];
    final slides = <Widget>[
      for (final b in uploaded) GestureDetector(onTap: () => _open(b.s('destination')), child: Semantics(label: b.s('title'), button: true, child: Photo(b.s('imageUrl'), cacheWidth: 1000, missing: _Slide(b.s('title'), '', Icons.celebration, const [Color(0xFF4A1D9E), Color(0xFF1C0B3D)])))),
      for (final e in events.take(2)) _Slide(e.text('title', urdu: context.urdu), t.eventsNow, Icons.local_florist, const [Color(0xFFB0476E), Color(0xFF4B0F2E)], onTap: () => _open('/event/${e.id}')),
      _Slide(t.bannerVip, t.bannerVipBody, Icons.workspace_premium, const [Color(0xFF8A5A12), Color(0xFF2C1B08)], art: const LevelEmblem('svip', 10, size: 116), onTap: () => _open('/vip')),
      _Slide(t.bannerRooms, t.bannerRoomsBody, Icons.mic, const [Color(0xFF6A2DE0), Color(0xFF24104A)], onTap: () => sheet<void>(context, const OpenMyRoom())),
      _Slide(t.bannerRank, t.bannerRankBody, Icons.emoji_events, const [Color(0xFF1B6E78), Color(0xFF0B2230)], onTap: () => _open('/rankings')),
    ];
    _count = slides.length;
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16),
      child: ClipRRect(borderRadius: BorderRadius.circular(20), child: SizedBox(height: 128, child: Stack(children: [
        PageView(controller: _pages, onPageChanged: (i) => setState(() => _page = i), children: slides),
        PositionedDirectional(bottom: 9, start: 18, child: Row(children: [
          for (var i = 0; i < slides.length; i++) AnimatedContainer(duration: const Duration(milliseconds: 250), margin: const EdgeInsetsDirectional.only(end: 4), width: i == _page ? 16 : 5, height: 5, decoration: BoxDecoration(color: i == _page ? C.gold : Colors.white38, borderRadius: BorderRadius.circular(4))),
        ])),
      ]))),
    );
  }
}

class _Slide extends StatelessWidget {
  const _Slide(this.title, this.body, this.icon, this.colors, {this.art, this.onTap});
  final String title, body;
  final IconData icon;
  final List<Color> colors;
  final Widget? art;
  final VoidCallback? onTap;
  @override
  Widget build(BuildContext context) => Semantics(
    button: onTap != null,
    child: GestureDetector(
      onTap: onTap,
      child: Moving(
        seconds: 9,
        builder: (_, v, child) => DecoratedBox(
          // Light that passes over the slide from time to time.
          decoration: BoxDecoration(gradient: LinearGradient(colors: colors, begin: Alignment.topLeft, end: Alignment.bottomRight)),
          child: DecoratedBox(decoration: BoxDecoration(gradient: LinearGradient(begin: Alignment(-3 + v * 6, -1), end: Alignment(-2 + v * 6, 1), colors: const [Color(0x00FFFFFF), Color(0x1FFFFFFF), Color(0x00FFFFFF)])), child: child),
        ),
        child: Padding(padding: const EdgeInsetsDirectional.fromSTEB(18, 12, 12, 18), child: Row(children: [
          Expanded(child: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(title, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 18, height: 1.25, fontWeight: FontWeight.w700, color: C.cream)),
            if (body.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 4), child: Text(body, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12.5))),
          ])),
          const SizedBox(width: 8),
          art ?? ShaderMask(shaderCallback: C.goldGradient.createShader, child: Icon(icon, size: 78, color: Colors.white)),
        ])),
      ),
    ),
  );
}

/// The three best givers of the week, as an invitation to the rankings.
class TopThree extends ConsumerWidget {
  const TopThree({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final top = ref.watch(standingProvider(('givers', 'week'))).value?.items.take(3).toList() ?? const <Doc>[];
    if (top.isEmpty) return const SizedBox.shrink();
    return Panel(
      margin: const EdgeInsets.fromLTRB(16, 12, 16, 0), padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10), onTap: () => context.push('/rankings'),
      child: Row(children: [
        const Icon(Icons.emoji_events, color: C.gold), const SizedBox(width: 10),
        Expanded(child: Text(context.t.topThisWeek, maxLines: 2, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600))),
        for (final (i, x) in top.indexed) Padding(padding: const EdgeInsetsDirectional.only(start: 6), child: Tooltip(message: x.s('name'), child: StandingPhoto('givers', x, size: 38, ring: metal(i + 1)!.colors[1]))),
        const Icon(Icons.chevron_right, color: C.muted),
      ]),
    );
  }
}
