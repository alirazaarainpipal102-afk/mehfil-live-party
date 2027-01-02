import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../app.dart' show routerProvider;
import '../../core/models.dart';
import '../../core/providers.dart';
import '../../core/theme.dart';
import '../people/people_api.dart';

/// Shows the banner Mehfil Live sends to everybody, across the top of whatever page is open.
class GlobalBannerHost extends ConsumerStatefulWidget {
  const GlobalBannerHost({super.key, required this.child});
  final Widget child;
  @override
  ConsumerState<GlobalBannerHost> createState() => _HostState();
}

class _HostState extends ConsumerState<GlobalBannerHost> {
  static const _shown = Duration(seconds: 10);
  Mailbox? _mail;
  StreamSubscription<Json>? _sub;
  Timer? _timer;
  Doc? _banner;

  /// A banner comes again after every reconnection, but is shown once.
  final _seen = <String>{};

  void _follow(Mailbox? m) {
    if (identical(m, _mail)) return;
    _mail = m;
    unawaited(_sub?.cancel());
    _sub = m?.events.listen(_on);
  }

  void _on(Json e) {
    if (e['type'] == 'global_banner_end' && '${e['id']}' == _banner?.id) _hide();
    if (e['type'] != 'global_banner') return;
    final b = Map<String, dynamic>.from(e['banner'] as Map);
    if (!_seen.add('${b['id']}')) return;
    _timer?.cancel();
    _timer = Timer(_shown, _hide);
    setState(() => _banner = Doc('${b['id']}', b));
  }

  void _hide() {
    _timer?.cancel();
    if (mounted) setState(() => _banner = null);
  }

  @override
  void dispose() {
    _timer?.cancel();
    unawaited(_sub?.cancel());
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    _follow(ref.watch(connectedProvider) && ref.watch(uidProvider).value != null ? ref.watch(mailbox.notifier) : null);
    final b = _banner;
    return Stack(children: [
      widget.child,
      Positioned(top: 0, left: 0, right: 0, child: SafeArea(bottom: false, child: AnimatedSwitcher(
        duration: const Duration(milliseconds: 350),
        transitionBuilder: (child, a) => SlideTransition(position: Tween(begin: const Offset(0, -1.3), end: Offset.zero).animate(CurvedAnimation(parent: a, curve: Curves.easeOutCubic)), child: child),
        child: b == null ? const SizedBox(width: double.infinity) : _Banner(b, key: ValueKey(b.id), onClose: _hide, onOpen: b.s('eventId').isEmpty ? null : () {
          _hide();
          unawaited(ref.read(routerProvider).push('/event/${b.s('eventId')}'));
        }),
      ))),
    ]);
  }
}

class _Banner extends StatelessWidget {
  const _Banner(this.b, {super.key, required this.onClose, this.onOpen});
  final Doc b;
  final VoidCallback onClose;
  final VoidCallback? onOpen;
  @override
  Widget build(BuildContext context) {
    final urdu = Localizations.localeOf(context).languageCode == 'ur' && b.s('bodyUr').isNotEmpty;
    return Semantics(liveRegion: true, container: true, child: Container(
      margin: const EdgeInsets.fromLTRB(10, 6, 10, 10), padding: const EdgeInsets.all(1.5),
      decoration: BoxDecoration(gradient: C.goldGradient, borderRadius: BorderRadius.circular(20), boxShadow: [BoxShadow(color: C.gold.withValues(alpha: .35), blurRadius: 22)]),
      child: Material(
        type: MaterialType.transparency,
        child: Ink(
          decoration: BoxDecoration(gradient: C.royal, borderRadius: BorderRadius.circular(18.5)),
          child: InkWell(borderRadius: BorderRadius.circular(18.5), onTap: onOpen, child: Padding(padding: const EdgeInsetsDirectional.fromSTEB(14, 6, 2, 6), child: Row(children: [
            const Icon(Icons.campaign, color: C.gold, size: 26), const SizedBox(width: 10),
            Expanded(child: Text(b.s(urdu ? 'bodyUr' : 'body'), maxLines: 3, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14, height: 1.3, fontWeight: FontWeight.w600, color: Colors.white))),
            if (onOpen != null) const Icon(Icons.chevron_right, color: C.cream),
            // No tooltip: this sits above the page's own overlay.
            Semantics(label: MaterialLocalizations.of(context).closeButtonLabel, child: IconButton(onPressed: onClose, icon: const Icon(Icons.close, size: 20, color: C.cream))),
          ]))),
        ),
      ),
    ));
  }
}
