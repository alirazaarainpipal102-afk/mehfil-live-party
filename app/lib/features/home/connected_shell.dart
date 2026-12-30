import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/api.dart';
import '../../core/providers.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../auth/login.dart';
import '../live/rooms_home.dart';
import '../profile/profile.dart';

/// Main tabs while modules move to the new server: only what really works is shown.
class ConnectedShell extends ConsumerStatefulWidget {
  const ConnectedShell({super.key});
  @override
  ConsumerState<ConnectedShell> createState() => _ConnectedShellState();
}

class _ConnectedShellState extends ConsumerState<ConnectedShell> {
  int _tab = 0;
  @override
  Widget build(BuildContext context) {
    final t = context.t, state = ref.watch(meProvider), u = state.value;
    if (u == null) {
      return MehfilPage(
        body: state.hasError
            ? Empty(friendly(context, state.error!), icon: Icons.cloud_off, action: Column(children: [
                FilledButton(onPressed: () => ref.invalidate(meProvider), child: Text(t.retry)),
                TextButton(onPressed: () => ref.read(authProvider).signOut(), child: Text(t.signOut)),
              ]))
            : const Center(child: Logo(size: 110)),
      );
    }
    Future<void> reload() async {
      ref.invalidate(apiWalletProvider);
      ref.invalidate(meProvider);
      try {
        await ref.read(meProvider.future);
      } catch (_) {} // The page shows the error itself.
    }

    return DecoratedBox(
      decoration: const BoxDecoration(gradient: C.page),
      child: Scaffold(
        backgroundColor: Colors.transparent,
        body: SafeArea(child: _tab == 1 ? RefreshIndicator(onRefresh: reload, child: const MeTab()) : const RoomsHome()),
        floatingActionButton: _tab == 1 ? null : FloatingActionButton.extended(backgroundColor: C.gold, foregroundColor: C.ink, onPressed: () => sheet<void>(context, const OpenMyRoom()), icon: const Icon(Icons.mic), label: Text(t.createRoom)),
        bottomNavigationBar: NavigationBar(
          backgroundColor: C.night, selectedIndex: _tab, onDestinationSelected: (i) => setState(() => _tab = i),
          destinations: [
            NavigationDestination(icon: const Icon(Icons.celebration_outlined), selectedIcon: const Icon(Icons.celebration), label: t.home),
            NavigationDestination(icon: const Icon(Icons.person_outline), selectedIcon: const Icon(Icons.person), label: t.me),
          ],
        ),
      ),
    );
  }
}
