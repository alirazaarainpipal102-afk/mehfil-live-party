import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/models.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import 'help_api.dart';
import 'help_widgets.dart';

/// The bell with the number of unread notifications.
class InboxButton extends ConsumerWidget {
  const InboxButton({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final n = ref.watch(unreadProvider).value ?? 0;
    return IconButton(tooltip: context.t.notifications, onPressed: () => context.push('/notifications'), icon: Badge.count(count: n, isLabelVisible: n > 0, child: const Icon(Icons.notifications_none)));
  }
}

/// Where a notification leads. Null when there is no page for it in the app yet.
String? inboxTarget(Doc n) {
  final data = Doc('', n.m('data'));
  return switch (n.s('kind')) {
    'room_invite' when data.s('roomId').isNotEmpty => '/room/${data.s('roomId')}',
    'support' when data.s('ticketId').isNotEmpty => '/support/${data.s('ticketId')}',
    'report' => '/reports',
    'follow' || 'friend_accepted' when data.s('userId').isNotEmpty => '/user/${data.s('userId')}',
    'game_invite' when data.s('gameId').isNotEmpty => '/game/${data.s('gameId')}',
    'moment_like' || 'moment_comment' when data.s('momentId').isNotEmpty => '/moment/${data.s('momentId')}',
    'friend_request' => '/friends?tab=requests',
    'message' when data.s('userId').isNotEmpty => '/chat/${data.s('userId')}',
    'family' || 'family_request' || 'family_invite' when data.s('familyId').isNotEmpty => '/family/${data.s('familyId')}',
    'event' when data.s('ranking').isNotEmpty => '/rankings?board=${data.s('ranking')}${data.s('period').isEmpty ? '' : '&period=${data.s('period')}'}',
    'event' => data.s('eventId').isEmpty ? '/events' : '/event/${data.s('eventId')}',
    'recharge' when data.s('orderId').isNotEmpty => '/recharge/${data.s('orderId')}',
    'recharge' => '/wallet',
    'withdrawal' => '/withdraw',
    'seller' => '/seller',
    'membership' => '/vip',
    'golden_glory' => '/bag',
    // News for the owner of an agency opens the agency panel, everything else the host page.
    'partner' => const {'agency_request', 'agency_new_host', 'agency_left', 'agency_approved', 'agency_rejected', 'agency_suspended', 'agency_owner', 'agency_terms', 'agency_paid'}.contains(data.s('code')) ? '/host?tab=agency' : '/host',
    _ => null,
  };
}

IconData _icon(String kind) => switch (kind) {
  'room_invite' => Icons.mic, 'game_invite' => Icons.casino, 'support' => Icons.support_agent, 'report' => Icons.flag_outlined, 'warning' => Icons.warning_amber, 'golden_glory' => Icons.workspace_premium,
  'recharge' || 'withdrawal' || 'seller' => Icons.payments_outlined, 'partner' => Icons.verified_outlined, 'follow' || 'friend_request' || 'friend_accepted' => Icons.group_outlined, 'moment_like' => Icons.favorite_border, 'moment_comment' => Icons.mode_comment_outlined, 'message' => Icons.chat_bubble_outline, 'event' => Icons.emoji_events_outlined, 'family' || 'family_request' || 'family_invite' => Icons.diversity_3, _ => Icons.campaign_outlined,
};

class InboxScreen extends ConsumerStatefulWidget {
  const InboxScreen({super.key});
  @override
  ConsumerState<InboxScreen> createState() => _InboxScreenState();
}

class _InboxScreenState extends ConsumerState<InboxScreen> {
  AsyncValue<List<Doc>> _list = const AsyncLoading();
  bool _more = false;
  static const _page = 30;

  @override
  void initState() {
    super.initState();
    unawaited(_load());
  }

  Future<void> _load({bool next = false}) async {
    final api = ref.read(helpApi), old = next ? _list.value! : const <Doc>[];
    if (_list.hasError) setState(() => _list = const AsyncLoading());
    try {
      final p = await api.inbox(before: next ? int.parse(old.last.id) : null, limit: _page);
      if (!mounted) return;
      setState(() {
        _list = AsyncData([...old, ...p.items]);
        _more = p.items.length == _page;
      });
      // Seen now. The dots stay until the page is opened again.
      if (!next && p.unread > 0) {
        await api.read(int.parse(p.items.first.id));
        if (mounted) ref.invalidate(unreadProvider);
      }
    } catch (e, s) {
      if (!mounted) return;
      _list.hasValue ? toast(context, friendly(context, e)) : setState(() => _list = AsyncError(e, s));
    }
  }

  @override
  Widget build(BuildContext context) => MehfilPage(
    title: context.t.notifications,
    body: Refreshed(value: _list, reload: _load, builder: (list) => list.isEmpty ? emptyList(context.t.noNotifications) : ListView(padding: const EdgeInsets.only(bottom: 24), children: [
      for (final n in list) _row(n),
      if (_more) Padding(padding: const EdgeInsets.all(16), child: BusyButton(label: context.t.loadMore, outlined: true, onPressed: () => _load(next: true))),
    ])),
  );

  Widget _row(Doc n) {
    final to = inboxTarget(n), fresh = !n.b('read'), body = n.s('body');
    return ListTile(
      leading: CircleAvatar(backgroundColor: C.card, child: Icon(_icon(n.s('kind')), color: fresh ? C.gold : C.muted)),
      title: UserText(n.s('title'), align: context.urdu ? TextAlign.right : TextAlign.left, style: TextStyle(fontWeight: fresh ? FontWeight.w600 : FontWeight.w400)),
      subtitle: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        if (body.isNotEmpty) UserText(body, align: context.urdu ? TextAlign.right : TextAlign.left, style: const TextStyle(color: C.cream, fontSize: 13)),
        Text(when(time(n, 'createdAt')), style: const TextStyle(fontSize: 11.5, color: C.muted)),
      ]),
      trailing: to == null ? null : const Icon(Icons.chevron_right, color: C.muted),
      onTap: to == null ? null : () => context.push(to),
    );
  }
}
