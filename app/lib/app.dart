import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import 'core/env.dart';
import 'core/providers.dart';
import 'core/theme.dart';
import 'core/widgets.dart';
import 'features/admin/admin.dart';
import 'features/auth/login.dart';
import 'features/events/events.dart';
import 'features/events/global_banner.dart';
import 'features/events/standings.dart';
import 'features/family/family.dart';
import 'features/family/host_center.dart';
import 'features/games/blind_box.dart';
import 'features/games/chance.dart';
import 'features/games/games.dart';
import 'features/games/patti_lobby.dart';
import 'features/games/lobby.dart';
import 'features/games/table.dart';
import 'features/games/rewards.dart';
import 'features/help/inbox.dart';
import 'features/help/reports.dart';
import 'features/help/tickets.dart';
import 'features/home/connected_shell.dart';
import 'features/home/home.dart';
import 'features/home/rankings.dart';
import 'features/partner/host_work.dart';
import 'features/people/chats.dart';
import 'features/people/families.dart';
import 'features/people/moments.dart';
import 'features/people/people.dart';
import 'features/profile/profile.dart';
import 'features/profile/settings.dart';
import 'features/live/live_room_screen.dart';
import 'features/membership/levels.dart';
import 'features/membership/store.dart';
import 'features/money/payouts.dart';
import 'features/money/play_store.dart';
import 'features/money/recharge.dart';
import 'features/money/seller_panel.dart';
import 'features/money/sellers.dart';
import 'features/room/room_screen.dart';
import 'features/social/chat.dart';
import 'features/wallet/sellers.dart';
import 'features/wallet/api_wallet.dart';
import 'features/wallet/wallet.dart';
import 'features/wallet/withdraw.dart';
import 'l10n/gen/app_localizations.dart';

/// Screens that work with server/ today. The others open again as their modules move there.
const _onServer = {'/', '/wallet', '/edit-profile', '/settings', '/notifications', '/reports', '/support', '/recharge', '/withdraw', '/sellers', '/seller', '/vip', '/store', '/bag', '/friends', '/families', '/families/ranking', '/rankings', '/events', '/games', '/games/history', '/blind-box', '/host', '/moments'};
const _onServerPrefixes = ['/room/', '/support/', '/recharge/', '/user/', '/chat/', '/family/', '/event/', '/game/', '/play/', '/patti/', '/moment/'];

final routerProvider = Provider<GoRouter>((ref) {
  final changed = ValueNotifier(0);
  ref.listen(uidProvider, (_, _) => changed.value++);
  final r = GoRouter(
    refreshListenable: changed,
    redirect: (_, s) {
      final uid = ref.read(uidProvider);
      if (!uid.hasValue) return s.matchedLocation == '/splash' ? null : '/splash';
      final open = s.matchedLocation == '/login' || s.matchedLocation == '/splash';
      if (uid.value == null) return s.matchedLocation == '/login' ? null : '/login';
      if (ref.read(connectedProvider) && !_onServer.contains(s.matchedLocation) && !_onServerPrefixes.any(s.matchedLocation.startsWith)) return '/';
      if (ref.read(playBuildProvider) && const {'/sellers', '/seller', '/trades'}.contains(s.matchedLocation)) return '/wallet';
      return open ? '/' : null;
    },
    routes: [
      GoRoute(path: '/splash', builder: (_, _) => const Splash()),
      GoRoute(path: '/login', builder: (_, _) => const LoginScreen()),
      GoRoute(path: '/', builder: (_, _) => ref.read(connectedProvider) ? const ConnectedShell() : const Shell()),
      GoRoute(path: '/room/:id', builder: (_, s) => ref.read(connectedProvider) ? LiveRoomScreen(id: s.pathParameters['id']!, password: s.extra as String?) : RoomScreen(roomId: s.pathParameters['id']!, password: s.extra as String?)),
      GoRoute(path: '/user/:id', builder: (_, s) => ref.read(connectedProvider) ? PersonScreen(id: s.pathParameters['id']!) : UserScreen(uid: s.pathParameters['id']!)),
      GoRoute(path: '/edit-profile', builder: (_, _) => const EditProfile()),
      GoRoute(path: '/chat/:uid', builder: (_, s) => ref.read(connectedProvider) ? PrivateChatScreen(id: s.pathParameters['uid']!) : ChatScreen(other: s.pathParameters['uid']!)),
      GoRoute(path: '/friends', builder: (_, s) => ref.read(connectedProvider) ? PeopleScreen(tab: s.uri.queryParameters['tab']) : const FriendsScreen()),
      GoRoute(path: '/notifications', builder: (_, _) => ref.read(connectedProvider) ? const InboxScreen() : const NotificationsScreen()),
      // Only in the connected app; nothing in the preview links here.
      GoRoute(path: '/reports', builder: (_, _) => const ReportsScreen()),
      GoRoute(path: '/support', builder: (_, _) => const SupportScreen()),
      GoRoute(path: '/support/new', builder: (_, _) => const NewTicketScreen()),
      GoRoute(path: '/support/:id', builder: (_, s) => TicketScreen(id: s.pathParameters['id']!)),
      GoRoute(path: '/wallet', builder: (_, _) => ref.read(connectedProvider) ? const ApiWalletScreen() : const WalletScreen()),
      GoRoute(path: '/sellers', builder: (_, _) => ref.read(connectedProvider) ? const CoinSellersScreen() : const SellersScreen()),
      GoRoute(path: '/seller', builder: (_, _) => const SellerPanelScreen()),
      GoRoute(path: '/trades', builder: (_, _) => const TradesScreen()),
      GoRoute(path: '/withdraw', builder: (_, _) => ref.read(connectedProvider) ? const PayoutsScreen() : const WithdrawScreen()),
      GoRoute(path: '/recharge', builder: (_, _) => ref.read(playBuildProvider) ? const PlayRechargeScreen() : const RechargeScreen()),
      GoRoute(path: '/recharge/:id', builder: (_, s) => OrderScreen(id: s.pathParameters['id']!)),
      GoRoute(path: '/vip', builder: (_, _) => const LevelsScreen()),
      GoRoute(path: '/store', builder: (_, _) => const StoreScreen()),
      GoRoute(path: '/bag', builder: (_, _) => const BagScreen()),
      GoRoute(path: '/rankings', builder: (_, s) => ref.read(connectedProvider) ? StandingsScreen(board: s.uri.queryParameters['board'], period: s.uri.queryParameters['period']) : const RankingsScreen()),
      GoRoute(path: '/events', builder: (_, _) => const EventsScreen()),
      GoRoute(path: '/event/:id', builder: (_, s) => EventScreen(id: s.pathParameters['id']!)),
      GoRoute(path: '/rewards', builder: (_, _) => const RewardsScreen()),
      GoRoute(path: '/families', builder: (_, _) => ref.read(connectedProvider) ? const FamilyListScreen() : const FamiliesScreen()),
      GoRoute(path: '/families/ranking', builder: (_, _) => const FamilyRankingScreen()),
      GoRoute(path: '/family/:id', builder: (_, s) => ref.read(connectedProvider) ? FamilyPage(id: s.pathParameters['id']!) : FamilyScreen(id: s.pathParameters['id']!)),
      GoRoute(path: '/family/:id/chat', builder: (_, s) => FamilyChatScreen(id: s.pathParameters['id']!)),
      GoRoute(path: '/host', builder: (_, s) => ref.read(connectedProvider) ? PartnerScreen(tab: s.uri.queryParameters['tab']) : const HostCenter()),
      GoRoute(path: '/games', builder: (_, s) => ref.read(connectedProvider) ? GamesScreen(roomId: s.uri.queryParameters['room']) : GamesLobby(roomId: s.uri.queryParameters['room'])),
      GoRoute(path: '/games/history', builder: (_, _) => const GameHistoryScreen()),
      GoRoute(path: '/blind-box', builder: (_, _) => const BlindBoxScreen()),
      GoRoute(path: '/patti/:mode', builder: (_, s) => PattiLobbyScreen(mode: s.pathParameters['mode']!, roomId: s.uri.queryParameters['room'])),
      GoRoute(path: '/play/:game', builder: (_, s) => ChanceScreen(game: s.pathParameters['game']!)),
      GoRoute(path: '/game/:id', builder: (_, s) => ref.read(connectedProvider) ? TableScreen(id: s.pathParameters['id']!) : GameScreen(id: s.pathParameters['id']!)),
      GoRoute(path: '/moments', builder: (_, s) => MomentsScreen(person: s.uri.queryParameters['person'] ?? '')),
      GoRoute(path: '/moment/:id', builder: (_, s) => MomentScreen(id: s.pathParameters['id']!)),
      GoRoute(path: '/settings', builder: (_, _) => const SettingsScreen()),
      GoRoute(path: '/admin', builder: (_, _) => const AdminScreen()),
    ],
  );
  ref.onDispose(r.dispose);
  return r;
});

class MehfilApp extends ConsumerWidget {
  const MehfilApp({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final locale = ref.watch(localeProvider);
    return MaterialApp.router(
      onGenerateTitle: (c) => c.t.appName,
      debugShowCheckedModeBanner: false,
      theme: buildTheme(locale),
      locale: locale,
      supportedLocales: L.supportedLocales,
      localizationsDelegates: const [L.delegate, ...GlobalMaterialLocalizations.delegates],
      routerConfig: ref.watch(routerProvider),
      builder: (c, child) => MediaQuery.withClampedTextScaling(
        maxScaleFactor: 1.3,
        child: Env.preview
            ? Column(children: [
                // A strip, not a ribbon: it must never cover a button.
                Material(color: C.purple, child: SafeArea(bottom: false, child: SizedBox(width: double.infinity, height: 20, child: Center(child: Text(c.t.preview, style: const TextStyle(fontSize: 11, height: 1.2, fontWeight: FontWeight.w600)))))),
                Expanded(child: MediaQuery.removePadding(context: c, removeTop: true, child: GlobalBannerHost(child: child!))),
              ])
            : GlobalBannerHost(child: child!),
      ),
    );
  }
}

class Splash extends StatelessWidget {
  const Splash({super.key});
  @override
  Widget build(BuildContext context) => const MehfilPage(body: Center(child: Logo(size: 120)));
}
