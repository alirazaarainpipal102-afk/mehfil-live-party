import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/api.dart';
import '../../core/providers.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../auth/login.dart';
import '../live/rooms_home.dart';

import '../money/play_store.dart';
import '../people/chats.dart';
import '../people/people_api.dart';
import '../profile/profile.dart';
import 'discover.dart';
import 'home.dart' show CreateRoomButton;

/// Main tabs: Home, Discover, Create Room, Messages, Profile.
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
    // Open as long as somebody is signed in, whatever page is on top.
    if (u != null) ref.watch(mailbox);
    if (u != null && ref.watch(playBuildProvider)) ref.watch(playDesk);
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
      ref.read(mailbox.notifier).changed(families: true);
      try {
        await ref.read(meProvider.future);
      } catch (_) {} // The page shows the error itself.
    }

    final unread = ref.watch(unreadChatsProvider).value, waiting = (unread?.private ?? 0) + (unread?.family ?? 0) + (ref.watch(requestCountProvider).value ?? 0);
    Widget chat(IconData i) => Badge.count(count: waiting, isLabelVisible: waiting > 0, child: Icon(i));
    return DecoratedBox(
      decoration: const BoxDecoration(gradient: C.page),
      child: Scaffold(
        backgroundColor: Colors.transparent,
        body: SafeArea(child: switch (_tab) { 1 => const DiscoverTab(), 2 => const ChatsTab(), 3 => RefreshIndicator(onRefresh: reload, child: const MeTab()), _ => const RoomsHome() }),
        floatingActionButtonLocation: FloatingActionButtonLocation.centerDocked,
        floatingActionButton: MediaQuery.viewInsetsOf(context).bottom > 0 ? null : CreateRoomButton(onTap: () => sheet<void>(context, const OpenMyRoom())),
        bottomNavigationBar: BottomAppBar(
          color: C.night, padding: EdgeInsets.zero, height: 66, shape: const CircularNotchedRectangle(), notchMargin: 7,
          child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            _item(0, const Icon(Icons.celebration_outlined), const Icon(Icons.celebration), t.home),
            _item(1, const Icon(Icons.explore_outlined), const Icon(Icons.explore), t.discover),
            Expanded(child: ExcludeSemantics(child: GestureDetector(behavior: HitTestBehavior.opaque, onTap: () => sheet<void>(context, const OpenMyRoom()), child: Align(alignment: Alignment.bottomCenter, child: Padding(padding: const EdgeInsets.only(bottom: 9), child: Text(t.createRoom, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 10.5, height: 1.5, color: C.gold))))))),
            _item(2, chat(Icons.chat_bubble_outline), chat(Icons.chat_bubble), t.messages),
            _item(3, const Icon(Icons.person_outline), const Icon(Icons.person), t.profileTab, then: () => unawaited(reload())), // followers and family may have changed
          ]),
        ),
      ),
    );
  }

  Widget _item(int i, Widget icon, Widget on, String label, {VoidCallback? then}) => Expanded(
    child: Semantics(selected: _tab == i, button: true, child: InkResponse(
      onTap: () { setState(() => _tab = i); then?.call(); },
      child: IconTheme(data: IconThemeData(size: 24, color: _tab == i ? C.gold : C.muted), child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
        _tab == i ? on : icon,
        Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 10.5, height: 1.5, color: _tab == i ? C.gold : C.muted)),
      ])),
    )),
  );
}
