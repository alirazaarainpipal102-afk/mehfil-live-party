import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/models.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../help/help_widgets.dart';
import 'agency_work.dart';
import 'partner_api.dart';
import 'partner_widgets.dart';

/// Host and agency work in the connected app.
class PartnerScreen extends StatelessWidget {
  const PartnerScreen({super.key, this.tab});

  /// "agency" opens the second page.
  final String? tab;
  @override
  Widget build(BuildContext context) {
    final t = context.t;
    return DefaultTabController(length: 2, initialIndex: tab == 'agency' ? 1 : 0, child: MehfilPage(
      title: t.hostCenter, bottom: TabBar(tabs: [Tab(text: t.host), Tab(text: t.agency)]), body: const TabBarView(children: [HostWork(), AgencyWork()]),
    ));
  }
}

class HostWork extends ConsumerStatefulWidget {
  const HostWork({super.key});
  @override
  ConsumerState<HostWork> createState() => _HostWorkState();
}

class _HostWorkState extends ConsumerState<HostWork> {
  final _about = TextEditingController(), _code = TextEditingController();
  String _month = '';
  @override
  void dispose() {
    _about.dispose();
    _code.dispose();
    super.dispose();
  }

  Future<void> _apply() async {
    final t = context.t, about = _about.text.trim();
    if (about.length < 5) return toast(context, t.errorInput);
    if (await changeWork(context, ref, (api) => api.applyHost(about, _code.text.trim().toUpperCase()), done: t.applicationSent)) _code.clear();
  }

  @override
  Widget build(BuildContext context) {
    final key = hostWorkProvider(_month);
    return Refreshed(value: ref.watch(key), reload: () => ref.refresh(key.future).then<void>((_) {}, onError: (_) {}), builder: (d) {
      final t = context.t, h = d.sub('host'), status = h.s('status'), report = d.sub('report');
      return ListView(padding: const EdgeInsets.all(16), children: [
        if (status == 'applied') Notice(t.applicationPending),
        if (status == 'rejected') Notice(t.stRejected, icon: Icons.info_outline, bad: true, detail: h.s('reason')),
        if (status == 'suspended') Notice(t.hostSuspended, icon: Icons.block, bad: true, detail: h.s('reason')),
        for (final r in docsOf(d.data['requests'])) _request(r, approved: status == 'approved'),
        if (status.isEmpty || status == 'rejected') ApplyForm(intro: t.hostIntro, button: t.apply, onSend: _apply, fields: [
          TextField(controller: _about, maxLength: 500, minLines: 2, maxLines: 4, decoration: InputDecoration(labelText: t.talent, alignLabelWithHint: true)),
          TextField(controller: _code, maxLength: 12, textDirection: TextDirection.ltr, textCapitalization: TextCapitalization.characters, decoration: InputDecoration(labelText: t.agencyCodeOptional, counterText: '')),
        ]),
        if (report.data.isNotEmpty) ..._work(d, report),
        if (status == 'applied' || status == 'approved') _agency(d),
        if (report.data.isEmpty) ..._rules(docsOf(d.data['rules'])),
      ]);
    });
  }

  Widget _request(Doc r, {required bool approved}) {
    final t = context.t, invited = r.s('kind') == 'invitation', name = '${r.s('agencyName')} (${r.s('agencyCode')})';
    Future<void> answer(bool accept) => changeWork(context, ref, (api) => api.answerAgency(r.id, accept: accept), done: t.done);
    return Notice(invited ? t.agencyInvites(name) : t.agencyAsked(name), icon: Icons.business_center, detail: invited && !approved ? t.inviteNeedsHost : '', actions: [
      if (invited && approved) BusyButton(small: true, label: t.accept, onPressed: () => answer(true)),
      BusyButton(small: true, outlined: true, label: invited ? t.decline : t.cancelRequest, onPressed: () => answer(false)),
    ]);
  }

  List<Widget> _work(Doc d, Doc report) {
    final t = context.t, h = d.sub('host'), s = report.sub('stats'), now = report.sub('now'), rules = docsOf(d.data['rules']), current = _month.isEmpty, plan = d.sub('plan');
    List<Doc> of(String period) => [for (final r in rules) if (r.s('period') == period) r];
    final salary = of('month'), target = Doc('', {'minMinutes': h.i('targetMinutes'), 'minGiftEarnings': h.i('targetEarnings')});
    return [
      MonthChoice(_month, (m) => setState(() => _month = m)), const SizedBox(height: 10),
      Panel(gradient: C.royal, child: Column(children: [
        Row(children: [
          Figure(t.micTime, Text(hours(s.i('minutes')), style: figureText)), Figure(t.giftEarnings, Amount(s.i('giftEarnings'), diamond: true, size: 18)), Figure(t.rank, Text('${s.i('rank')} / ${s.i('of')}', textDirection: TextDirection.ltr, style: figureText)),
        ]),
        const Divider(height: 24, color: Colors.white24),
        Text(current ? t.paySoFar : t.payOfMonth, style: const TextStyle(fontSize: 12, color: C.cream)), Amount(s.i('reward'), diamond: true, size: 26, exact: true),
      ])),
      if (current) ...[
        for (final (period, title) in [('day', t.dailyTarget), ('week', t.weeklyTarget)]) if (of(period).isNotEmpty) _Bonus(title, of(period), now.sub(period)),
        Text(t.workNote, style: const TextStyle(fontSize: 12, color: C.muted)),
      ],
      Section(t.monthPay),
      Panel(child: Column(children: [
        _PayLine(s.s('ruleName').isEmpty ? t.salary : '${t.salary} · ${s.s('ruleName')}', s.i('salary')), _PayLine(t.bonusDays(s.i('daysMet'), s.i('weeksMet')), s.i('bonus')), _PayLine(t.agencyBonus, s.i('agencyBonus')),
        const Divider(color: C.line), _PayLine(t.total, s.i('reward'), strong: true),
      ])),
      if (target.i('minMinutes') + target.i('minGiftEarnings') > 0) ...[Section(t.myTarget), Panel(child: Goal(s, target))],
      if (plan.data.isNotEmpty) ...[
        Section(t.agencyTarget),
        Panel(child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [Text(plan.i('shareBps') > 0 ? t.planForHost(percent(plan.i('shareBps'))) : t.planNoShare, style: const TextStyle(fontSize: 13)), Goal(s, plan)])),
      ],
      if (salary.isNotEmpty) Section(t.salaryLevels),
      for (final r in salary) _Level(r, s, reached: r.id == s.s('ruleId')),
      Section(t.everyDay), DayBars(docsOf(report.data['daily'])),
      Section(t.salaryRecords),
      for (final m in docsOf(report.data['history'])) PaidMonth(m, m.i('reward'), detail: '${hours(m.i('minutes'))} · ${compact(m.i('giftEarnings'))} ${t.diamonds}'),
    ];
  }

  Widget _agency(Doc d) {
    final t = context.t, a = d.sub('agency');
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Section(t.myAgency),
      Panel(child: Row(children: [
        const Icon(Icons.business_center, color: C.gold), const SizedBox(width: 12),
        Expanded(child: a.data.isEmpty ? Text(t.noAgency, style: const TextStyle(color: C.muted)) : Column(crossAxisAlignment: CrossAxisAlignment.start, children: [UserText(a.s('name'), maxLines: 1, style: const TextStyle(fontWeight: FontWeight.w600)), Text('ID ${a.s('code')}', style: const TextStyle(fontSize: 12, color: C.muted))])),
        if (a.data.isEmpty) TextButton(onPressed: () async {
          final code = await ask(context, t.agencyCode, max: 12);
          if (code != null && code.isNotEmpty && mounted) await changeWork(context, ref, (api) => api.join(code.toUpperCase()), done: t.requestSent);
        }, child: Text(t.joinAgency))
        else if (a.s('role') != 'owner') TextButton(onPressed: () async {
          if (await confirm(context, t.leaveAgencyTitle, body: t.leaveAgencyBody, yes: t.leave) && mounted) await changeWork(context, ref, (api) => api.leave(), done: t.done);
        }, child: Text(t.leave, style: const TextStyle(color: C.danger))),
      ])),
    ]);
  }

  /// What a host can earn, for somebody who is not one yet.
  List<Widget> _rules(List<Doc> rules) {
    final t = context.t, none = const Doc('', {});
    return [
      if (rules.isNotEmpty) Section(t.whatHostsEarn),
      for (final r in rules) _Level(r, none, reached: false, label: switch (r.s('period')) { 'day' => t.dailyTarget, 'week' => t.weeklyTarget, _ => t.salary }),
    ];
  }
}

class _PayLine extends StatelessWidget {
  const _PayLine(this.label, this.amount, {this.strong = false});
  final String label;
  final int amount;
  final bool strong;
  @override
  Widget build(BuildContext context) => Padding(padding: const EdgeInsets.symmetric(vertical: 5), child: Row(children: [Expanded(child: Text(label, style: TextStyle(fontSize: 13.5, fontWeight: strong ? FontWeight.w700 : null))), Amount(amount, diamond: true, exact: true, size: strong ? 16 : 14)]));
}

/// Today or this week: the bonus already reached, and the next one to reach.
class _Bonus extends StatelessWidget {
  const _Bonus(this.title, this.rules, this.have);
  final String title;

  /// Smallest reward first.
  final List<Doc> rules;
  final Doc have;
  @override
  Widget build(BuildContext context) {
    final t = context.t, got = rules.where((r) => Goal.met(have, r)).lastOrNull, next = rules.where((r) => r.i('rewardEarnings') > (got?.i('rewardEarnings') ?? 0)).firstOrNull;
    return Panel(margin: const EdgeInsets.only(top: 10, bottom: 8), child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Row(children: [Expanded(child: Text(title, style: const TextStyle(fontWeight: FontWeight.w600))), if (got != null) ...[const Icon(Icons.check_circle, size: 18, color: C.ok), const SizedBox(width: 5), Amount(got.i('rewardEarnings'), diamond: true)]]),
      if (next != null) ...[
        const SizedBox(height: 6), Row(children: [Expanded(child: Text(t.nextBonus, style: const TextStyle(fontSize: 12.5, color: C.cream))), Amount(next.i('rewardEarnings'), diamond: true)]), Goal(have, next),
      ] else Padding(padding: const EdgeInsets.only(top: 6), child: Text(t.allReached, style: const TextStyle(fontSize: 12.5, color: C.ok))),
    ]));
  }
}

/// One rule: what it asks for and what it pays.
class _Level extends StatelessWidget {
  const _Level(this.rule, this.have, {required this.reached, this.label});
  final Doc rule, have;

  /// The one that is paid now.
  final bool reached;
  final String? label;
  @override
  Widget build(BuildContext context) => Container(
    margin: const EdgeInsets.only(bottom: 8), decoration: BoxDecoration(borderRadius: BorderRadius.circular(19), border: Border.all(color: reached ? C.gold : Colors.transparent, width: 1.5)),
    child: Panel(padding: const EdgeInsets.all(13), child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Row(children: [
        Expanded(child: Text(label == null ? rule.s('name') : '$label · ${rule.s('name')}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600))), if (reached) ...[const Icon(Icons.check_circle, size: 18, color: C.ok), const SizedBox(width: 6)],
        Amount(rule.i('rewardEarnings'), diamond: true, size: 16),
      ]),
      if (have.data.isEmpty) Padding(padding: const EdgeInsets.only(top: 6), child: Text(context.t.targetLine(rule.i('minMinutes') ~/ 60, compact(rule.i('minGiftEarnings'))), style: const TextStyle(fontSize: 12.5, color: C.muted))) else Goal(have, rule),
    ])),
  );
}

/// Diamonds of each day of the month. Touch a bar to see its day.
class DayBars extends StatefulWidget {
  const DayBars(this.days, {super.key});
  final List<Doc> days;
  @override
  State<DayBars> createState() => _DayBarsState();
}

class _DayBarsState extends State<DayBars> {
  int? _chosen;
  @override
  void didUpdateWidget(DayBars old) {
    super.didUpdateWidget(old);
    if (old.days.length != widget.days.length) _chosen = null;
  }

  @override
  Widget build(BuildContext context) {
    final days = widget.days;
    if (days.isEmpty) return const SizedBox.shrink();
    final most = days.fold(1, (n, d) => d.i('giftEarnings') > n ? d.i('giftEarnings') : n), i = _chosen ?? days.length - 1, d = days[i];
    void choose(double x, double width) => setState(() => _chosen = (x / width * days.length).floor().clamp(0, days.length - 1));
    // Days run left to right in both languages, like the numbers beside them.
    return Panel(child: Directionality(textDirection: TextDirection.ltr, child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Row(children: [Expanded(child: Text(d.s('day').split('-').reversed.take(2).join('/'), style: const TextStyle(color: C.muted, fontSize: 12.5))), const Icon(Icons.mic_none, size: 15, color: C.muted), Text(' ${hours(d.i('minutes'))}   ', style: const TextStyle(fontSize: 12.5)), Amount(d.i('giftEarnings'), diamond: true, size: 12.5)]),
      const SizedBox(height: 10),
      LayoutBuilder(builder: (_, box) => GestureDetector(
        behavior: HitTestBehavior.opaque, onTapDown: (e) => choose(e.localPosition.dx, box.maxWidth), onHorizontalDragUpdate: (e) => choose(e.localPosition.dx, box.maxWidth),
        child: SizedBox(height: 84, child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
          for (final (n, x) in days.indexed) Expanded(child: Container(
            height: 3 + 81 * x.i('giftEarnings') / most, constraints: const BoxConstraints(maxWidth: 18), margin: const EdgeInsets.symmetric(horizontal: 1),
            decoration: BoxDecoration(color: n == i ? C.gold : C.purple, borderRadius: const BorderRadius.vertical(top: Radius.circular(3))),
          )),
        ])),
      )),
    ])));
  }
}

/// A finished or running month with its payment.
class PaidMonth extends StatelessWidget {
  const PaidMonth(this.m, this.amount, {super.key, required this.detail});
  final Doc m;
  final int amount;
  final String detail;
  @override
  Widget build(BuildContext context) => ListTile(
    contentPadding: EdgeInsets.zero, title: Text(monthName(m.s('month'))), subtitle: Text(detail, style: const TextStyle(fontSize: 12, color: C.muted)),
    trailing: m.s('status').isEmpty ? null : Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.end, children: [Amount(amount, diamond: true), const SizedBox(height: 3), WorkState(m.s('status'))]),
    onTap: m.s('status') == 'paid' ? () => unawaited(context.push('/wallet')) : null,
  );
}
