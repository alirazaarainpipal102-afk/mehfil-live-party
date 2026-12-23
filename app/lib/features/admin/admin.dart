import 'dart:convert';

import 'package:cloud_firestore/cloud_firestore.dart' show Query;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/models.dart';
import '../../core/providers.dart';
import '../../core/services.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../wallet/sellers.dart' show statusColor, statusLabel;
import '../wallet/withdraw.dart' show WithdrawalCard;

/// Staff console. Hiding it is only convenience: every read is checked by security rules and every action by the server.
class AdminScreen extends ConsumerWidget {
  const AdminScreen({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t, u = ref.watch(me);
    if (!u.isStaff) return MehfilPage(title: t.admin, body: Empty(t.errorNotAllowed, icon: Icons.lock));
    final tabs = <String, Widget>{
      t.users: const _Users(), t.reports: const _Reports(), t.rooms: const _Rooms(),
      if (u.isAdmin) ...{t.withdraw: const _Withdrawals(), t.sellers: const _Review('seller', 'seller_applications'), t.trades: const _Trades(), t.hosts: const _Review('host', 'host_applications'), t.agency: const _Review('agency', 'agencies'), t.salary: const _Salaries(), t.gifts: const _Gifts(), t.songs: const _Tracks(), t.settings: const _Settings(), t.auditLog: const _Audit()},
    };
    return DefaultTabController(length: tabs.length, child: MehfilPage(title: t.admin, bottom: TabBar(isScrollable: true, tabAlignment: TabAlignment.start, tabs: [for (final k in tabs.keys) Tab(text: k)]), body: TabBarView(children: tabs.values.toList())));
  }
}

Future<void> _call(BuildContext c, WidgetRef ref, String fn, Json d) => run(c, () => ref.read(backendProvider).call(fn, d), done: c.t.done);

class _Users extends ConsumerStatefulWidget {
  const _Users();
  @override
  ConsumerState<_Users> createState() => _UsersState();
}

class _UsersState extends ConsumerState<_Users> {
  final _q = TextEditingController();
  Query<Json>? _query;
  int _n = 0;
  @override
  void dispose() {
    _q.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final t = context.t, admin = ref.watch(me).isAdmin, users = ref.read(dbProvider).collection('users');
    return Column(children: [
      Padding(padding: const EdgeInsets.all(16), child: TextField(controller: _q, decoration: InputDecoration(hintText: t.searchUserHint, prefixIcon: const Icon(Icons.search)), onSubmitted: (v) => setState(() {
        _n++;
        final id = int.tryParse(v.trim());
        _query = v.trim().isEmpty ? null : id != null ? users.where('publicId', isEqualTo: id) : users.where('username', isEqualTo: v.trim().toLowerCase());
      }))),
      Expanded(child: LiveList(
        key: ValueKey(_n), empty: t.errorNotFound, stream: () => (_query ?? users.orderBy('createdAt', descending: true)).limit(30).snapshots().map(docs),
        item: (c, d) {
          final u = User(d), banned = d.s('status') == 'banned';
          return ListTile(
            contentPadding: EdgeInsets.zero, leading: Avatar(u.photo, name: u.name), title: Text(u.name), subtitle: Text('ID ${u.publicId} · ${d.s('role')} · ${d.s('status')}'), onTap: () => c.push('/user/${u.uid}'),
            trailing: PopupMenuButton<String>(
              itemBuilder: (_) => [PopupMenuItem(value: banned ? 'unban' : 'ban', child: Text(banned ? t.unban : t.ban)), if (admin) ...[PopupMenuItem(value: 'wallet', child: Text(t.adjustWallet)), for (final r in const ['user', 'moderator', 'admin']) if (r != d.s('role')) PopupMenuItem(value: 'role:$r', child: Text(t.setRole(r)))]],
              onSelected: (v) async {
                if (v == 'wallet') { await sheet<void>(c, _Adjust(u)); return; }
                if (v == 'ban') { final r = await ask(c, t.reason); return r == null || !c.mounted ? null : await _call(c, ref, 'adminUser', {'op': 'ban', 'targetUid': u.uid, 'reason': r}); }
                if (v == 'unban') return _call(c, ref, 'adminUser', {'op': 'unban', 'targetUid': u.uid});
                final role = v.split(':').last;
                if (await confirm(c, t.setRole(role), body: u.name) && c.mounted) await _call(c, ref, 'adminUser', {'op': 'role', 'targetUid': u.uid, 'role': role});
              },
            ),
          );
        },
      )),
    ]);
  }
}

class _Adjust extends ConsumerStatefulWidget {
  const _Adjust(this.u);
  final User u;
  @override
  ConsumerState<_Adjust> createState() => _AdjustState();
}

class _AdjustState extends ConsumerState<_Adjust> {
  final _n = TextEditingController(), _why = TextEditingController(), _id = newRequestId();
  String _cur = 'coins';
  @override
  void dispose() {
    _n.dispose();
    _why.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final t = context.t, w = ref.watch(docProvider('wallets/${widget.u.uid}')).value ?? const Doc('', {});
    return Padding(padding: const EdgeInsets.fromLTRB(20, 0, 20, 24), child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Text('${t.adjustWallet} · ${widget.u.name}', style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w600)), const SizedBox(height: 12),
      Choices(options: {for (final k in const ['coins', 'diamonds', 'points']) k: '$k ${compact(w.i(k))}'}, value: _cur, onChanged: (v) => setState(() => _cur = v)), const SizedBox(height: 10),
      TextField(controller: _n, keyboardType: const TextInputType.numberWithOptions(signed: true), decoration: InputDecoration(labelText: t.amountSigned)), const SizedBox(height: 10), TextField(controller: _why, decoration: InputDecoration(labelText: t.reason)), const SizedBox(height: 14),
      BusyButton(label: t.confirm, onPressed: () async {
        final nav = Navigator.of(context);
        if (await run(context, () => ref.read(backendProvider).call('adminAdjustWallet', {'targetUid': widget.u.uid, 'currency': _cur, 'amount': int.tryParse(_n.text) ?? 0, 'reason': _why.text.trim(), 'requestId': _id}), done: t.done)) nav.pop();
      }),
    ]));
  }
}

class _Reports extends ConsumerWidget {
  const _Reports();
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t;
    return LiveList(
      empty: t.noReports, stream: () => ref.read(dbProvider).collection('reports').where('status', isEqualTo: 'open').orderBy('createdAt', descending: true).limit(50).snapshots().map(docs),
      item: (c, d) => Panel(margin: const EdgeInsets.only(bottom: 10), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('${d.s('kind')} · ${d.s('reason')}', style: const TextStyle(fontWeight: FontWeight.w600)), SelectableText(d.s('targetId'), style: const TextStyle(fontSize: 12, color: C.muted)), Text(when(d.t('createdAt')), style: const TextStyle(fontSize: 11, color: C.muted)), const SizedBox(height: 8),
        Wrap(spacing: 8, children: [
          if (d.s('kind') == 'user') OutlinedButton(onPressed: () => c.push('/user/${d.s('targetId')}'), child: Text(t.profile)),
          BusyButton(small: true, label: d.s('kind') == 'moment' ? t.hidePost : t.actionTaken, onPressed: () => _call(c, ref, 'resolveReport', {'reportId': d.id, 'status': 'actioned', 'hideMoment': d.s('kind') == 'moment'})),
          BusyButton(small: true, outlined: true, label: t.dismiss, onPressed: () => _call(c, ref, 'resolveReport', {'reportId': d.id, 'status': 'dismissed'})),
        ]),
      ])),
    );
  }
}

class _Rooms extends ConsumerWidget {
  const _Rooms();
  @override
  Widget build(BuildContext context, WidgetRef ref) => LiveList(
    empty: context.t.noRooms, stream: () => ref.read(dbProvider).collection('rooms').orderBy('onlineCount', descending: true).limit(100).snapshots().map(docs),
    item: (c, d) => ListTile(contentPadding: EdgeInsets.zero, title: Text(d.s('title')), subtitle: Text('${d.s('hostName')} · ${d.s('type')} · ${d.s('status')} · ${d.i('onlineCount')}'), trailing: d.s('status') != 'live' ? null : IconButton(tooltip: c.t.closeRoom, icon: const Icon(Icons.power_settings_new, color: C.danger), onPressed: () async { if (await confirm(c, c.t.closeRoomTitle) && c.mounted) await _call(c, ref, 'updateRoom', {'roomId': d.id, 'close': true}); })),
  );
}

class _Withdrawals extends ConsumerWidget {
  const _Withdrawals();
  @override
  Widget build(BuildContext context, WidgetRef ref) => LiveList(empty: context.t.noRequests, stream: () => ref.read(dbProvider).collection('withdrawal_requests').where('status', whereIn: ['pending_admin', 'approved', 'pending_seller']).orderBy('createdAt', descending: true).limit(100).snapshots().map(docs), item: (_, d) => WithdrawalCard(d, admin: true));
}

class _Review extends ConsumerWidget {
  const _Review(this.kind, this.collection);
  final String kind, collection;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t;
    return LiveList(
      empty: t.noRequests, stream: () => ref.read(dbProvider).collection(collection).where('status', isEqualTo: 'pending').limit(100).snapshots().map(docs),
      item: (c, d) => Panel(margin: const EdgeInsets.only(bottom: 10), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(d.s('name'), style: const TextStyle(fontWeight: FontWeight.w600)), Text([d.i('publicId') == 0 ? '' : 'ID ${d.i('publicId')}', d.s('city'), d.s('whatsapp'), d.s('note'), d.s('talent'), d.s('ownerName')].where((x) => x.isNotEmpty).join(' · '), style: const TextStyle(fontSize: 12.5, color: C.muted)), const SizedBox(height: 8),
        Wrap(spacing: 8, children: [
          BusyButton(small: true, label: t.approve, onPressed: () => _call(c, ref, 'adminReview', {'kind': kind, 'docId': d.id, 'approve': true})),
          BusyButton(small: true, outlined: true, label: t.reject, onPressed: () async { final r = await ask(c, t.reason); if (r != null && c.mounted) await _call(c, ref, 'adminReview', {'kind': kind, 'docId': d.id, 'approve': false, 'reason': r}); }),
        ]),
      ])),
    );
  }
}

class _Trades extends ConsumerWidget {
  const _Trades();
  @override
  Widget build(BuildContext context, WidgetRef ref) => LiveList(
    empty: context.t.noTrades, stream: () => ref.read(dbProvider).collection('coin_requests').orderBy('createdAt', descending: true).limit(60).snapshots().map(docs),
    item: (c, d) => ListTile(
      contentPadding: EdgeInsets.zero, title: Text('${d.s('userName')} ⇄ ${d.s('sellerName')}'), subtitle: Text('${d.s('kind')} · ${compact(d.i('coins'))} · ${pkr(d.i('paisa'))} · ${statusLabel(c, d.s('status'))}', style: TextStyle(color: statusColor(d.s('status')))),
      trailing: d.s('status') != 'accepted' ? null : PopupMenuButton<String>(itemBuilder: (_) => [PopupMenuItem(value: 'complete', child: Text(c.t.releaseCoins)), PopupMenuItem(value: 'cancel', child: Text(c.t.cancel))], onSelected: (op) async { final r = await ask(c, c.t.reason); if (r != null && c.mounted) await _call(c, ref, 'adminResolveTrade', {'requestDocId': d.id, 'op': op, 'reason': r}); }),
    ),
  );
}

class _Salaries extends ConsumerWidget {
  const _Salaries();
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t;
    return Column(children: [
      Padding(padding: const EdgeInsets.only(top: 12), child: OutlinedButton(onPressed: () async { final m = await ask(context, t.monthFormat, initial: DateTime.now().subtract(const Duration(days: 28)).toIso8601String().substring(0, 7), max: 7); if (m != null && context.mounted) await _call(context, ref, 'adminBuildSalaries', {'month': m}); }, child: Text(t.prepareSalaries))),
      Expanded(child: LiveList(
        empty: t.noRecords, stream: () => ref.read(dbProvider).collection('salary_records').where('status', isEqualTo: 'pending').orderBy('month', descending: true).limit(100).snapshots().map(docs),
        item: (c, d) => ListTile(contentPadding: EdgeInsets.zero, title: Text('${d.s('name')} · ${d.s('month')}'), subtitle: Text('${d.i('minutes') ~/ 60}h · ${compact(d.i('diamonds'))} → ${compact(d.i('salary'))}'), trailing: Row(mainAxisSize: MainAxisSize.min, children: [IconButton(tooltip: t.approve, icon: const Icon(Icons.check_circle, color: C.ok), onPressed: () => _call(c, ref, 'adminReview', {'kind': 'salary', 'docId': d.id, 'approve': true})), IconButton(tooltip: t.reject, icon: const Icon(Icons.cancel, color: C.danger), onPressed: () => _call(c, ref, 'adminReview', {'kind': 'salary', 'docId': d.id, 'approve': false}))])),
      )),
    ]);
  }
}

class _Gifts extends ConsumerWidget {
  const _Gifts();
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t;
    Future<void> save(BuildContext c, Doc d, Json x) => _call(c, ref, 'adminCatalog', {'op': 'gift', 'id': d.id, 'name': d.s('name'), 'nameUr': d.s('nameUr'), 'price': d.i('price'), 'effect': d.s('effect'), 'imageUrl': d.s('imageUrl'), 'enabled': d.b('enabled'), ...x});
    return Column(children: [
      Padding(padding: const EdgeInsets.only(top: 12), child: OutlinedButton(onPressed: () => _call(context, ref, 'adminCatalog', {'op': 'seed'}), child: Text(t.loadDefaults))),
      Expanded(child: LiveList(
        empty: t.noGifts, stream: () => ref.read(dbProvider).collection('gifts').orderBy('price').snapshots().map(docs),
        item: (c, d) => ListTile(contentPadding: EdgeInsets.zero, leading: GiftArt(d.id, url: d.s('imageUrl'), size: 44), title: Text('${d.s('name')} · ${d.s('nameUr')}'), subtitle: Text(full(d.i('price'))), onTap: () async { final v = int.tryParse(await ask(c, t.price, initial: '${d.i('price')}', keyboard: TextInputType.number, max: 10) ?? ''); if (v != null && c.mounted) await save(c, d, {'price': v}); }, trailing: Switch(value: d.b('enabled'), onChanged: (v) => save(c, d, {'enabled': v}))),
      )),
    ]);
  }
}

class _Tracks extends ConsumerWidget {
  const _Tracks();
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t;
    return Column(children: [
      Padding(padding: const EdgeInsets.only(top: 12), child: OutlinedButton.icon(icon: const Icon(Icons.add), label: Text(t.addTrack), onPressed: () async {
        final title = await ask(context, t.trackTitle, max: 80); if (title == null || !context.mounted) return;
        final artist = await ask(context, t.artist, max: 80); if (artist == null || !context.mounted) return;
        final url = await ask(context, t.audioUrl, max: 1000); if (url == null || !context.mounted) return;
        final lic = await ask(context, t.licenceProof, max: 300); if (lic == null || !context.mounted) return;
        await _call(context, ref, 'adminCatalog', {'op': 'track', 'id': newRequestId(), 'title': title, 'artist': artist, 'url': url, 'license': lic, 'enabled': true});
      })),
      Expanded(child: LiveList(empty: t.noTracks, stream: () => ref.read(dbProvider).collection('music_tracks').orderBy('title').limit(200).snapshots().map(docs), item: (c, d) => ListTile(contentPadding: EdgeInsets.zero, title: Text(d.s('title')), subtitle: Text(d.s('license')), trailing: Switch(value: d.b('enabled'), onChanged: (v) => _call(c, ref, 'adminCatalog', {'op': 'track', 'id': d.id, 'title': d.s('title'), 'artist': d.s('artist'), 'url': d.s('url'), 'license': d.s('license'), 'lyrics': d.data['lyrics'] ?? const <Object>[], 'enabled': v}))))),
    ]);
  }
}

class _Settings extends ConsumerWidget {
  const _Settings();
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t, s = ref.watch(settingsProvider), w = s.sub('withdrawals'), p = s.sub('payments');
    Future<void> save(Json patch) => _call(context, ref, 'adminSettings', {'patch': patch});
    Future<void> risky(bool on, Json patch) async { if (!on || await confirm(context, t.riskTitle, body: t.riskBody)) { if (context.mounted) await save(patch); } }
    return ListView(padding: const EdgeInsets.all(16), children: [
      Panel(child: Text(t.economyNote, style: const TextStyle(fontSize: 12.5, color: C.cream))),
      Section(t.paymentMode), Choices(options: const {'disabled': 'Disabled', 'mock': 'Mock', 'sandbox': 'Sandbox', 'live': 'Live'}, value: p.s('mode').isEmpty ? 'disabled' : p.s('mode'), onChanged: (v) => risky(v == 'live', {'payments': {'mode': v, 'legalApproved': p.b('legalApproved')}})),
      SwitchListTile(title: Text(t.legalApproved), value: p.b('legalApproved'), onChanged: (v) => risky(v, {'payments': {'mode': p.s('mode').isEmpty ? 'disabled' : p.s('mode'), 'legalApproved': v}})),
      SwitchListTile(title: Text(t.coinTrading), value: s.b('coinTradingEnabled'), onChanged: (v) => risky(v, {'coinTradingEnabled': v})),
      SwitchListTile(title: Text(t.withdraw), value: w.b('enabled'), onChanged: (v) => risky(v, {'withdrawals': {...w.data, 'enabled': v}})),
      Section(t.rates),
      for (final k in const ['coinsPerUsd', 'diamondsPerUsd', 'pkrPerUsd', 'hostShareBps', 'agencyCommissionBps', 'coinsPerExp', 'pointsToCoins', 'diamondsToCoinsBps', 'familyCreateCost', 'familyWeeklyGoal', 'familyWeeklyRewardPoints'])
        ListTile(contentPadding: EdgeInsets.zero, title: Text(k, textDirection: TextDirection.ltr), trailing: Text('${s.data[k] ?? '—'}', style: const TextStyle(color: C.gold)), onTap: () async { final v = num.tryParse(await ask(context, k, initial: '${s.data[k] ?? ''}', keyboard: TextInputType.number, max: 14) ?? ''); if (v != null && context.mounted) await save({k: v}); }),
      Section(t.advanced),
      for (final k in const ['packages', 'tasks', 'salaryTiers', 'wheel', 'blockedWords'])
        ListTile(contentPadding: EdgeInsets.zero, title: Text(k, textDirection: TextDirection.ltr), trailing: const Icon(Icons.data_object), onTap: () async {
          final v = await ask(context, '$k (JSON)', initial: jsonEncode(s.data[k] ?? const <Object>[]), max: 8000);
          if (v == null || !context.mounted) return;
          try { await save({k: jsonDecode(v)}); } on FormatException { if (context.mounted) toast(context, t.errorInput); }
        }),
    ]);
  }
}

class _Audit extends ConsumerWidget {
  const _Audit();
  @override
  Widget build(BuildContext context, WidgetRef ref) => LiveList(empty: context.t.noRecords, stream: () => ref.read(dbProvider).collection('audit_logs').orderBy('at', descending: true).limit(100).snapshots().map(docs), item: (_, d) => ListTile(dense: true, contentPadding: EdgeInsets.zero, title: Text('${d.s('action')} → ${d.s('target')}'), subtitle: Text('${d.s('actor')} · ${when(d.t('at'))}\n${d.data['detail']}', maxLines: 3)));
}
