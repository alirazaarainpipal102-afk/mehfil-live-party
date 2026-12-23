import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/models.dart';
import '../../core/providers.dart';
import '../../core/services.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import 'sellers.dart';

class WithdrawScreen extends ConsumerStatefulWidget {
  const WithdrawScreen({super.key});
  @override
  ConsumerState<WithdrawScreen> createState() => _WithdrawState();
}

class _WithdrawState extends ConsumerState<WithdrawScreen> {
  final _amount = TextEditingController(), _name = TextEditingController(), _number = TextEditingController();
  String _method = 'jazzcash', _seller = '', _id = newRequestId();
  @override
  void dispose() {
    for (final c in [_amount, _name, _number]) {
      c.dispose();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final t = context.t, uid = ref.watch(myUid), s = ref.watch(settingsProvider), w = s.sub('withdrawals'), wallet = ref.watch(walletProvider);
    final n = int.tryParse(_amount.text) ?? 0, per = s.i('diamondsPerUsd'), rate = (s.data['pkrPerUsd'] as num?) ?? 0;
    final db = ref.read(dbProvider), isSeller = ref.watch(me).isSeller;
    Stream<List<Doc>> q(String field) => db.collection('withdrawal_requests').where(field, isEqualTo: uid).orderBy('createdAt', descending: true).limit(30).snapshots().map(docs);
    return DefaultTabController(
      length: isSeller ? 3 : 2,
      child: MehfilPage(
        title: t.withdraw,
        bottom: TabBar(tabs: [Tab(text: t.newRequest), Tab(text: t.history), if (isSeller) Tab(text: t.assigned)]),
        body: TabBarView(children: [
          ListView(padding: const EdgeInsets.all(16), children: [
            Panel(gradient: C.royal, child: Row(children: [Expanded(child: Text(t.diamonds)), Amount(wallet.i('diamonds'), diamond: true, size: 20, exact: true)])),
            const SizedBox(height: 14),
            if (!w.b('enabled'))
              Panel(child: Row(children: [const Icon(Icons.schedule, color: C.gold), const SizedBox(width: 12), Expanded(child: Text(t.withdrawalsClosed))]))
            else ...[
              TextField(controller: _amount, keyboardType: TextInputType.number, onChanged: (_) => setState(() {}), decoration: InputDecoration(labelText: t.diamonds, helperText: t.minimum(full(w.i('minDiamonds'))), suffixText: per > 0 && n > 0 ? pkr((n * rate * 100) ~/ per) : null)),
              Section(t.payTo), Choices(options: const {'jazzcash': 'JazzCash', 'easypaisa': 'Easypaisa'}, value: _method, onChanged: (v) => setState(() => _method = v)),
              const SizedBox(height: 12), TextField(controller: _name, decoration: InputDecoration(labelText: t.accountName)),
              const SizedBox(height: 10), TextField(controller: _number, keyboardType: TextInputType.phone, decoration: InputDecoration(labelText: t.accountNumber, hintText: '03001234567')),
              Section(t.payThroughSeller),
              StreamBuilder(
                stream: db.collection('coin_sellers').where('status', isEqualTo: 'approved').limit(20).snapshots().map(docs),
                builder: (_, snap) => Choices(options: {'': t.mehfilTeam, for (final d in snap.data ?? const <Doc>[]) if (d.id != uid) d.id: d.s('name')}, value: _seller, onChanged: (v) => setState(() => _seller = v)),
              ),
              const SizedBox(height: 18),
              BusyButton(label: t.requestWithdrawal, onPressed: n < w.i('minDiamonds') ? null : () async {
                if (await run(context, () => ref.read(backendProvider).call('requestWithdrawal', {'diamonds': n, 'method': _method, 'accountName': _name.text.trim(), 'accountNumber': _number.text.trim(), if (_seller.isNotEmpty) 'sellerId': _seller, 'requestId': _id}), done: t.requestSent) && mounted) {
                  setState(() { _amount.clear(); _id = newRequestId(); });
                }
              }),
            ],
          ]),
          LiveList(empty: t.noRequests, stream: () => q('uid'), item: (_, d) => WithdrawalCard(d)),
          if (isSeller) LiveList(empty: t.noRequests, stream: () => q('sellerId'), item: (_, d) => WithdrawalCard(d, seller: true)),
        ]),
      ),
    );
  }
}

/// One request with the actions allowed for the owner, the assigned seller or an admin.
class WithdrawalCard extends ConsumerWidget {
  const WithdrawalCard(this.d, {super.key, this.seller = false, this.admin = false});
  final Doc d;
  final bool seller, admin;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t, st = d.s('status'), staff = seller || admin;
    Future<void> act(String op, [Json x = const {}]) => run(context, () => ref.read(backendProvider).call('withdrawalAction', {'withdrawalId': d.id, 'op': op, ...x}), done: t.done);
    Future<void> pay() async {
      final v = await ask(context, t.paymentReference, max: 40);
      if (v != null && v.isNotEmpty && context.mounted) await act('complete', {'paymentRef': v});
    }
    final buttons = [
      if (!staff && st.startsWith('pending')) (t.cancel, () => act('cancel'), true),
      if (seller && st == 'pending_seller') ...[(t.accept, () => act('sellerApprove'), false), (t.decline, () => act('sellerDecline'), true)],
      if (admin && st == 'pending_admin') (t.approve, () => act('approve'), false),
      if (staff && st == 'approved') (t.markPaid, pay, false),
      if (admin && d.b('open')) (t.reject, () async { final r = await ask(context, t.reason); if (r != null && context.mounted) await act('reject', {'reason': r}); }, true),
    ];
    return Panel(
      margin: const EdgeInsets.only(bottom: 10),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [Expanded(child: Amount(d.i('diamonds'), diamond: true, size: 16, exact: true)), Text(statusLabel(context, st), style: TextStyle(color: statusColor(st), fontSize: 12))]),
        const SizedBox(height: 6),
        Text('${pkr(d.i('paisa'))} · ${d.s('method') == 'jazzcash' ? 'JazzCash' : 'Easypaisa'} · ${when(d.t('createdAt'))}', style: const TextStyle(fontSize: 12.5, color: C.muted)),
        if (staff) SelectableText('${d.s('accountName')} · ${d.s('accountNumber')} (${d.s('name')} · ${d.i('publicId')})'),
        if (admin && d.l('flags').isNotEmpty) Padding(padding: const EdgeInsets.only(top: 6), child: Text('⚠ ${d.l('flags').join(', ')}', style: const TextStyle(color: C.danger, fontSize: 12))),
        if (d.s('paymentRef').isNotEmpty) Text('Ref ${d.s('paymentRef')}', style: const TextStyle(fontSize: 12)),
        if (d.s('reason').isNotEmpty) Text(d.s('reason'), style: const TextStyle(fontSize: 12, color: C.danger)),
        if (buttons.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 10), child: Wrap(spacing: 8, children: [for (final (l, f, o) in buttons) BusyButton(small: true, outlined: o, label: l, onPressed: f)])),
      ]),
    );
  }
}
