import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/models.dart';
import '../../core/providers.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../home/rankings.dart' show boardPeriods;
import '../social/chat.dart' show UserRow;
import '../wallet/sellers.dart' show statusColor, statusLabel;

/// Host and agency applications, monthly targets, earnings and salary records.
class HostCenter extends ConsumerWidget {
  const HostCenter({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t;
    return DefaultTabController(length: 2, child: MehfilPage(title: t.hostCenter, bottom: TabBar(tabs: [Tab(text: t.host), Tab(text: t.agency)]), body: const TabBarView(children: [_Host(), _Agency()])));
  }
}

class _Host extends ConsumerStatefulWidget {
  const _Host();
  @override
  ConsumerState<_Host> createState() => _HostState();
}

class _HostState extends ConsumerState<_Host> {
  final _talent = TextEditingController(), _code = TextEditingController();
  bool _adult = false;
  @override
  void dispose() {
    _talent.dispose();
    _code.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final t = context.t, my = ref.watch(me), app = ref.watch(docProvider('host_applications/${my.uid}')).value, api = ref.read(backendProvider);
    if (!my.isHost) {
      if (app?.s('status') == 'pending') return Empty(t.applicationPending, icon: Icons.hourglass_top);
      return ListView(padding: const EdgeInsets.all(16), children: [
        Text(t.hostIntro, style: const TextStyle(color: C.muted)), const SizedBox(height: 14),
        if (app?.s('status') == 'rejected') Padding(padding: const EdgeInsets.only(bottom: 10), child: Text('${t.stRejected}: ${app!.s('reason')}', style: const TextStyle(color: C.danger))),
        TextField(controller: _talent, maxLength: 200, decoration: InputDecoration(labelText: t.talent)), TextField(controller: _code, decoration: InputDecoration(labelText: t.agencyCodeOptional)),
        CheckboxListTile(contentPadding: EdgeInsets.zero, value: _adult, onChanged: (v) => setState(() => _adult = v ?? false), title: Text(t.adultConfirm)),
        BusyButton(label: t.apply, onPressed: !_adult ? null : () => run(context, () => api.call('applyHost', {'talent': _talent.text.trim(), 'adult': true, if (_code.text.trim().isNotEmpty) 'agencyCode': _code.text.trim()}), done: t.applicationSent)),
      ]);
    }
    final month = boardPeriods(DateTime.now()).day.substring(0, 7), st = ref.watch(docProvider('host_stats/${my.uid}_$month')).value ?? const Doc('', {});
    final tiers = [for (final x in (ref.watch(settingsProvider).data['salaryTiers'] as List? ?? const [])) Doc('', Map<String, dynamic>.from(x as Map))];
    return ListView(padding: const EdgeInsets.all(16), children: [
      Panel(gradient: C.royal, child: Row(children: [
        Expanded(child: Column(children: [Text(t.micTime), Text('${st.i('minutes') ~/ 60}h ${st.i('minutes') % 60}m', style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w600))])),
        Expanded(child: Column(children: [Text(t.giftEarnings), Amount(st.i('diamonds'), diamond: true, size: 20)])),
      ])),
      Section(t.monthlyTargets),
      for (final x in tiers) Panel(margin: const EdgeInsets.only(bottom: 8), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [Expanded(child: Text(t.targetLine(x.i('minMinutes') ~/ 60, compact(x.i('minDiamonds'))), style: const TextStyle(fontSize: 13))), Amount(x.i('salary'), diamond: true)]), const SizedBox(height: 8),
        LinearProgressIndicator(value: _p(st.i('minutes'), x.i('minMinutes')) < _p(st.i('diamonds'), x.i('minDiamonds')) ? _p(st.i('minutes'), x.i('minMinutes')) : _p(st.i('diamonds'), x.i('minDiamonds')), color: C.gold, backgroundColor: C.line, borderRadius: BorderRadius.circular(6)),
      ])),
      Section(t.salaryRecords), _Salaries('uid', my.uid),
    ]);
  }

  static double _p(int a, int b) => b == 0 ? 1 : (a / b).clamp(0, 1).toDouble();
}

class _Salaries extends ConsumerWidget {
  const _Salaries(this.field, this.uid);
  final String field, uid;
  @override
  Widget build(BuildContext context, WidgetRef ref) => LiveList(
    shrink: true, padding: EdgeInsets.zero, empty: context.t.noRecords, stream: () => ref.read(dbProvider).collection('salary_records').where(field, isEqualTo: uid).orderBy('month', descending: true).limit(12).snapshots().map(docs),
    item: (c, d) => ListTile(contentPadding: EdgeInsets.zero, title: Text(d.s('month')), subtitle: Text(statusLabel(c, d.s('status')), style: TextStyle(color: statusColor(d.s('status')))), trailing: Amount(d.i('salary'), diamond: true)),
  );
}

class _Agency extends ConsumerStatefulWidget {
  const _Agency();
  @override
  ConsumerState<_Agency> createState() => _AgencyState();
}

class _AgencyState extends ConsumerState<_Agency> {
  final _name = TextEditingController(), _phone = TextEditingController(), _cnic = TextEditingController();
  @override
  void dispose() {
    for (final c in [_name, _phone, _cnic]) {
      c.dispose();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final t = context.t, uid = ref.watch(myUid), a = ref.watch(docProvider('agencies/$uid')).value, api = ref.read(backendProvider), db = ref.read(dbProvider);
    if (a?.s('status') == 'pending') return Empty(t.applicationPending, icon: Icons.hourglass_top);
    if (a?.s('status') != 'approved') {
      return ListView(padding: const EdgeInsets.all(16), children: [
        Text(t.agencyIntro, style: const TextStyle(color: C.muted)), const SizedBox(height: 14),
        TextField(controller: _name, maxLength: 40, decoration: InputDecoration(labelText: t.agencyName)), TextField(controller: _phone, keyboardType: TextInputType.phone, decoration: InputDecoration(labelText: t.phoneNumber)), const SizedBox(height: 10),
        TextField(controller: _cnic, maxLength: 4, keyboardType: TextInputType.number, decoration: InputDecoration(labelText: t.cnicLast4)),
        BusyButton(label: t.registerAgency, onPressed: () => run(context, () => api.call('registerAgency', {'name': _name.text.trim(), 'contact': _phone.text.trim(), 'cnicLast4': _cnic.text.trim()}), done: t.applicationSent)),
      ]);
    }
    return ListView(padding: const EdgeInsets.all(16), children: [
      Panel(gradient: C.royal, child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(a!.s('name'), style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600)), const SizedBox(height: 6), SelectableText('${t.agencyCode}: ${a.s('code')}'), const SizedBox(height: 10),
        Row(children: [Expanded(child: Text(t.hostCount(a.i('hostCount')))), Text('${t.commission}  '), Amount(a.i('earned'), diamond: true)]),
      ])),
      Section(t.hosts),
      LiveList(shrink: true, padding: EdgeInsets.zero, empty: t.noHosts, stream: () => db.collection('hosts').where('agencyId', isEqualTo: uid).limit(200).snapshots().map(docs), item: (c, d) => UserRow(d.id, trailing: IconButton(tooltip: t.remove, icon: const Icon(Icons.person_remove_outlined), onPressed: () async { if (await confirm(c, t.removeHostTitle) && c.mounted) await run(c, () => api.call('removeAgencyHost', {'targetUid': d.id}), done: t.done); }))),
      Section(t.salaryRecords), _Salaries('agencyId', uid),
    ]);
  }
}
