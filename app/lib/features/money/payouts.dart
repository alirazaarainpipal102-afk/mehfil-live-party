import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/api.dart';
import '../../core/models.dart';
import '../../core/providers.dart';
import '../../core/services.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../help/help_api.dart' show time;
import '../help/help_widgets.dart';
import 'money.dart';
import 'sellers.dart' show openComplaint;

typedef _Data = ({Doc rules, List<Doc> sellers, List<Doc> mine});
final _payouts = FutureProvider.autoDispose<_Data>((ref) async {
  final api = ref.watch(moneyApi), options = api.payoutOptions(), mine = api.payouts();
  await Future.wait([options, mine]);
  final o = await options;
  return (rules: o.rules, sellers: o.sellers, mine: await mine);
});
const _open = {'pending', 'under_review', 'approved', 'processing'};

/// "12.5" -> 1250. Null when it is not an amount of money.
int? cents(String text) {
  final m = RegExp(r'^(\d{1,7})(?:[.٫](\d{1,2}))?$').firstMatch(plainDigits(text.trim()));
  return m == null ? null : int.parse(m[1]!) * 100 + int.parse((m[2] ?? '').padRight(2, '0'));
}

/// The server checks the same again.
bool goodAccount(String method, String account) => RegExp(method == 'bank_transfer' ? r'^PK\d{2}[A-Z]{4}\d{16}$' : r'^03\d{9}$').hasMatch(account);

/// The PKR somebody gets for this many US cents, at the server's rate.
String _rupees(Doc rules, int usd) => pkr(usd * rules.i('paisaPerUsd') ~/ 100);

/// Diamonds only, two ways: the office, or a coin seller, who pays money or coins from their own stock.
/// The coins a seller gives for it, as the server works them out.
int _coins(Doc rules, int usd) => usd * rules.i('paisaPerUsd') ~/ 100 * rules.i('coinsPer1000Pkr') ~/ 100000;

class PayoutsScreen extends ConsumerStatefulWidget {
  const PayoutsScreen({super.key});
  @override
  ConsumerState<PayoutsScreen> createState() => _PayoutsScreenState();
}

class _PayoutsScreenState extends ConsumerState<PayoutsScreen> {
  final _amount = TextEditingController(), _account = TextEditingController(), _name = TextEditingController();
  String _channel = 'official', _method = 'jazzcash', _requestId = newRequestId();
  String? _seller;
  @override
  void dispose() {
    for (final c in [_amount, _account, _name]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _reload() async {
    ref.invalidate(_payouts);
    ref.invalidate(apiWalletProvider);
    try {
      await ref.read(_payouts.future);
    } catch (_) {} // The page shows the error itself.
  }

  Future<void> _send(_Data d, int have) async {
    final t = context.t, usd = cents(_amount.text), perCent = d.rules.i('earningsPerUsd') ~/ 100, account = plainDigits(_account.text).replaceAll(RegExp(r'[\s-]'), '').toUpperCase(), name = _name.text.trim();
    if (usd == null || usd == 0) return toast(context, t.amountWrong);
    final earnings = usd * perCent;
    if (earnings < d.rules.i('minimumEarnings')) return toast(context, t.minimum(inOrder(dollars((d.rules.i('minimumEarnings') / perCent).ceil()))));
    if (earnings > have) return toast(context, t.errorCoins);
    final coins = _method == 'coins';
    if (!coins && !goodAccount(_method, account)) return toast(context, _method == 'bank_transfer' ? t.ibanWrong : t.mobileWrong);
    if (!coins && name.length < 3) return toast(context, t.nameWrong);
    if (_channel == 'seller' && _seller == null) return toast(context, t.chooseSeller);
    if (!await confirm(context, coins ? '${full(_coins(d.rules, usd))} ${t.coins}' : '${_rupees(d.rules, usd)} · ${methodName(context, _method)}', body: '${dollars(usd)}\n${coins ? '' : '$account\n$name\n'}${full(earnings)} ${t.eligibleEarnings}', yes: t.requestWithdrawal) || !mounted) return;
    final ok = await run(context, () => ref.read(moneyApi).withdraw({
      'channel': _channel, if (_channel == 'seller') 'sellerCode': _seller, 'earnings': earnings, 'payoutMethod': _method, if (!coins) ...{'payoutAccount': account, 'payoutName': name}, 'requestId': _requestId,
    }), done: t.requestSent);
    if (!ok || !mounted) return;
    _requestId = newRequestId();
    _amount.clear();
    await _reload();
  }

  /// Anything different is a new request; only the very same one may be repeated.
  void _change([VoidCallback? f]) => setState(() {
    f?.call();
    _requestId = newRequestId();
  });

  @override
  Widget build(BuildContext context) {
    final t = context.t, have = ref.watch(apiWalletProvider).value?.i('eligibleEarnings') ?? 0;
    return MehfilPage(
      title: t.withdraw,
      body: Refreshed(value: ref.watch(_payouts), reload: _reload, builder: (d) {
        final perCent = d.rules.i('earningsPerUsd') ~/ 100, busy = d.mine.any((w) => _open.contains(w.s('status'))), usd = cents(_amount.text) ?? 0;
        return SingleChildScrollView(physics: const AlwaysScrollableScrollPhysics(), padding: const EdgeInsets.all(16), child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Panel(gradient: C.royal, child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(t.eligibleEarnings, style: const TextStyle(color: C.cream)), Amount(have, diamond: true, size: 24, exact: true),
            if (perCent > 0) Text(inOrder('≈ ${dollars(have ~/ perCent)} = ${_rupees(d.rules, have ~/ perCent)}'), style: const TextStyle(fontSize: 13)),
          ])),
          const SizedBox(height: 12),
          if (!d.rules.b('enabled')) Empty(t.payoutsClosed, icon: Icons.lock_clock)
          else if (!busy) ...[
            TextField(controller: _amount, onChanged: (_) => _change(), keyboardType: const TextInputType.numberWithOptions(decimal: true), textDirection: TextDirection.ltr, decoration: InputDecoration(
              labelText: t.amountUsd, prefixText: '\$ ', helperText: usd > 0 ? '${inOrder('= ${_rupees(d.rules, usd)}')} · ${full(usd * perCent)} ${t.eligibleEarnings}' : t.minimum(inOrder(dollars((d.rules.i('minimumEarnings') / perCent).ceil()))),
              suffixIcon: TextButton(onPressed: () => _change(() => _amount.text = dollars(have ~/ perCent).substring(1)), child: Text(t.all)),
            )),
            Section(t.withdrawHow),
            _Way(icon: Icons.verified_user_outlined, title: t.officialWithdraw, time: _officialTime(context, d.rules.i('officialHours')), note: t.officialNote, on: _channel == 'official', onTap: () => _change(() {
              _channel = 'official';
              if (_method == 'coins') _method = 'jazzcash';
            })),
            if (!ref.watch(playBuildProvider)) _Way(icon: Icons.bolt, title: t.sellerWithdraw, time: t.sellerFast, note: d.sellers.isEmpty ? t.noSellers : t.sellerPayoutNote, on: _channel == 'seller', onTap: d.sellers.isEmpty ? null : () => _change(() => _channel = 'seller')),
            if (_channel == 'seller') for (final s in d.sellers) ListTile(
              contentPadding: EdgeInsets.zero, selected: _seller == s.id, leading: Icon(_seller == s.id ? Icons.radio_button_checked : Icons.radio_button_off, color: C.gold),
              title: Text(s.s('name'), maxLines: 1, overflow: TextOverflow.ellipsis), subtitle: Text(inOrder('${s.id} · ${s.s('contact')}')), onTap: () => _change(() => _seller = s.id),
            ),
            Section(t.payTo),
            Choices(options: {for (final m in ['jazzcash', 'easypaisa', 'bank_transfer', if (_channel == 'seller' && d.rules.i('coinsPer1000Pkr') > 0) 'coins']) m: methodName(context, m)}, value: _method, onChanged: (v) => _change(() => _method = v)), const SizedBox(height: 10),
            if (_method == 'coins') Text(t.coinsPayout(full(_coins(d.rules, usd))), style: const TextStyle(color: C.gold)) else ...[
            TextField(controller: _account, onChanged: (_) => _change(), maxLength: 40, textDirection: TextDirection.ltr, keyboardType: _method == 'bank_transfer' ? TextInputType.text : TextInputType.phone, decoration: InputDecoration(labelText: _method == 'bank_transfer' ? 'IBAN' : t.accountNumber, hintText: _method == 'bank_transfer' ? 'PK…' : '03001234567', counterText: '')),
            const SizedBox(height: 10),
            TextField(controller: _name, onChanged: (_) => _change(), maxLength: 80, decoration: InputDecoration(labelText: t.accountName, counterText: '')),
            ],
            const SizedBox(height: 16), BusyButton(label: t.requestWithdrawal, icon: Icons.send, onPressed: () => _send(d, have)),
          ],
          if (d.mine.isNotEmpty) Section(t.history),
          for (final w in d.mine) _Payout(w, onChanged: _reload),
        ]));
      }),
    );
  }
}

/// 72 -> "2 to 3 days".
String _officialTime(BuildContext c, int hours) => hours < 48 ? c.t.officialTime(hours) : c.t.officialDays((hours / 24).ceil() - 1, (hours / 24).ceil());

class _Way extends StatelessWidget {
  const _Way({required this.icon, required this.title, required this.time, required this.note, required this.on, required this.onTap});
  final IconData icon;
  final String title, time, note;
  final bool on;
  final VoidCallback? onTap;
  @override
  Widget build(BuildContext context) => Semantics(selected: on, button: true, child: Opacity(opacity: onTap == null ? .55 : 1, child: GestureDetector(onTap: onTap, child: Panel(
    margin: const EdgeInsets.only(bottom: 10), gradient: on ? C.royal : null,
    child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Icon(icon, color: C.gold), const SizedBox(width: 12),
      Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(title, style: const TextStyle(fontWeight: FontWeight.w600)), const SizedBox(height: 2),
        Text(time, style: const TextStyle(color: C.gold, fontSize: 13)), const SizedBox(height: 2),
        Text(note, style: const TextStyle(color: C.cream, fontSize: 12)),
      ])),
      Icon(on ? Icons.radio_button_checked : Icons.radio_button_off, color: C.gold),
    ]),
  ))));
}

class _Payout extends ConsumerWidget {
  const _Payout(this.w, {required this.onChanged});
  final Doc w;
  final Future<void> Function() onChanged;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t, status = w.s('status'), seller = w.s('channel') == 'seller', proof = w.s('proofFileId');
    return Panel(
      margin: const EdgeInsets.only(bottom: 10),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          Expanded(child: Text(w.i('payoutCoins') > 0 ? '${full(w.i('payoutCoins'))} ${t.coins}' : w.i('payoutPaisa') > 0 ? '${pkr(w.i('payoutPaisa'))} (${dollars(w.i('usdCents'))})' : dollars(w.i('usdCents')), textDirection: TextDirection.ltr, textAlign: context.urdu ? TextAlign.right : TextAlign.left, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600))),
          Pill(switch (status) { 'pending' => t.stPending, 'under_review' => t.stAdmin, 'approved' => t.stApproved, 'processing' => t.stSending, 'completed' => t.stCompleted, 'rejected' => t.stRejected, 'cancelled' => t.stCancelled, _ => status }, gold: _open.contains(status)),
        ]),
        const SizedBox(height: 6),
        Line(t.eligibleEarnings, full(w.i('earnings'))), if (w.i('payoutCoins') == 0) Line(methodName(context, w.s('payoutMethod')), w.s('payoutAccount')), Line(t.payThroughSeller, seller ? w.s('sellerName') : t.mehfilTeam),
        if (seller && _open.contains(status)) Line(t.contact, w.s('sellerContact'), copy: true),
        if (w.i('payoutCoins') == 0) ...[if (w.i('paidPaisa') > 0) Line(t.sentAmount, pkr(w.i('paidPaisa'))), if (w.s('paymentReference').isNotEmpty) Line(t.paymentReference, w.s('paymentReference'))],
        if (status == 'rejected') UserText(w.s('decisionReason')),
        Text(when(time(w, 'createdAt')), style: const TextStyle(fontSize: 12, color: C.muted)),
        if (proof.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 8), child: Align(alignment: AlignmentDirectional.centerStart, child: PrivatePicture(proofProvider(proof)))),
        if (w.b('confirmReceipt')) ...[
          const SizedBox(height: 10), Text(t.confirmReceiptNote, style: const TextStyle(fontSize: 12, color: C.gold)), const SizedBox(height: 8),
          BusyButton(label: t.moneyArrived, icon: Icons.check, onPressed: () async {
            if (!await confirm(context, t.moneyArrived, body: t.confirmReceiptNote) || !context.mounted) return;
            if (await run(context, () => ref.read(moneyApi).confirmPayout(w.id), done: t.done)) await onChanged();
          }),
        ],
        if (seller && !const {'pending', 'cancelled'}.contains(status)) TextButton(onPressed: () => openComplaint(context, {'withdrawalId': w.id}), child: Text(t.complain)),
        if (w.b('canCancel')) TextButton(onPressed: () async {
          if (!await confirm(context, t.cancelPayout) || !context.mounted) return;
          if (await run(context, () => ref.read(moneyApi).cancelPayout(w.id), done: t.done)) await onChanged();
        }, child: Text(t.cancelPayout, style: const TextStyle(color: C.danger))),
      ]),
    );
  }
}
