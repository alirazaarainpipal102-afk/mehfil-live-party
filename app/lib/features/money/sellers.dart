import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/models.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../help/help_api.dart' show time;
import '../help/help_widgets.dart';
import 'money.dart';

final _sellers = FutureProvider.autoDispose<({List<Doc> sellers, List<Doc> purchases, List<Doc> complaints})>((ref) async {
  final api = ref.watch(moneyApi), all = await Future.wait([api.sellers(), api.purchases(), api.complaints()]);
  return (sellers: all[0], purchases: all[1], complaints: all[2]);
});

/// [about] names one seller, purchase or withdrawal.
Future<void> openComplaint(BuildContext context, Json about) => sheet<void>(context, _Complaint(about));

class _Complaint extends ConsumerStatefulWidget {
  const _Complaint(this.about);
  final Json about;
  @override
  ConsumerState<_Complaint> createState() => _ComplaintState();
}

class _ComplaintState extends ConsumerState<_Complaint> {
  final _text = TextEditingController();
  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    final nav = Navigator.of(context), text = _text.text.trim();
    if (text.length < 5) return toast(context, context.t.errorInput);
    if (!await run(context, () => ref.read(moneyApi).complain({...widget.about, 'description': text}), done: context.t.reportThanks) || !mounted) return;
    ref.invalidate(_sellers);
    nav.pop();
  }

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
    child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Section(context.t.complain),
      TextField(controller: _text, maxLength: 1000, minLines: 3, maxLines: 6, decoration: InputDecoration(labelText: context.t.ticketMessage, alignLabelWithHint: true)),
      const SizedBox(height: 12), BusyButton(label: context.t.send, icon: Icons.flag_outlined, onPressed: _send),
    ]),
  );
}

/// Verified sellers. The sale itself happens in the seller's own dashboard; the coins arrive here.
class CoinSellersScreen extends ConsumerWidget {
  const CoinSellersScreen({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t;
    Future<void> reload() async {
      ref.invalidate(_sellers);
      try {
        await ref.read(_sellers.future);
      } catch (_) {} // The page shows the error itself.
    }

    return MehfilPage(
      title: t.sellers,
      body: Refreshed(value: ref.watch(_sellers), reload: reload, builder: (d) => ListView(padding: const EdgeInsets.all(16), children: [
        if (d.sellers.isEmpty) Empty(t.tradingClosed, icon: Icons.storefront_outlined) else Text(t.sellerSafety, style: const TextStyle(fontSize: 12.5, color: C.gold)),
        const SizedBox(height: 10),
        for (final s in d.sellers) Panel(
          margin: const EdgeInsets.only(bottom: 10),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Row(children: [
              Avatar(s.s('photoUrl'), name: s.s('name')), const SizedBox(width: 12),
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [Flexible(child: Text(s.s('name'), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600))), if (s.b('verified')) const Padding(padding: EdgeInsetsDirectional.only(start: 5), child: Icon(Icons.verified, size: 16, color: C.gold))]),
                Text(s.id, style: const TextStyle(fontSize: 12, color: C.muted)),
              ])),
              IconButton(tooltip: t.complain, onPressed: () => openComplaint(context, {'sellerCode': s.id}), icon: const Icon(Icons.flag_outlined)),
            ]),
            Line(t.contact, s.s('contact'), copy: true),
          ]),
        ),
        if (d.purchases.isNotEmpty) Section(t.sellerPurchases),
        for (final p in d.purchases) ListTile(
          contentPadding: EdgeInsets.zero, title: Align(alignment: AlignmentDirectional.centerStart, child: Amount(p.i('coins'), exact: true)), subtitle: Text('${p.s('sellerName')} · ${when(time(p, 'createdAt'))}'),
          trailing: p.s('status') == 'completed' ? TextButton(onPressed: () => openComplaint(context, {'transactionId': p.id}), child: Text(t.complain)) : Pill(p.s('status') == 'reversed' ? t.stRefunded : t.stReview),
        ),
        if (d.complaints.isNotEmpty) Section(t.myComplaints),
        for (final c in d.complaints) Panel(
          margin: const EdgeInsets.only(bottom: 10),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Row(children: [Expanded(child: Text(c.s('sellerCode'))), Pill(c.s('status') == 'open' ? t.stReview : t.stReviewed, gold: c.s('status') == 'open')]), const SizedBox(height: 6),
            UserText(c.s('description'), maxLines: 3), if (c.s('resolution').isNotEmpty) Padding(padding: const EdgeInsets.only(top: 6), child: UserText(c.s('resolution'), style: const TextStyle(color: C.gold))),
          ]),
        ),
      ])),
    );
  }
}
