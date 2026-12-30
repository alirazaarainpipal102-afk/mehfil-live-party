import 'dart:async';

import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/models.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../help/help_widgets.dart';
import '../money/money.dart' show plainDigits;
import 'host_work.dart' show PaidMonth;
import 'partner_api.dart';
import 'partner_widgets.dart';

/// The agency panel: registering, recruiting hosts, their work, targets, commission and rank.
class AgencyWork extends ConsumerStatefulWidget {
  const AgencyWork({super.key});
  @override
  ConsumerState<AgencyWork> createState() => _AgencyWorkState();
}

class _AgencyWorkState extends ConsumerState<AgencyWork> {
  final _name = TextEditingController(), _contact = TextEditingController();
  String _month = '', _span = 'month';
  @override
  void dispose() {
    _name.dispose();
    _contact.dispose();
    super.dispose();
  }

  Future<void> _apply() async {
    final t = context.t, name = _name.text.trim(), contact = _contact.text.trim();
    if (name.length < 3 || contact.length < 5) return toast(context, t.errorInput);
    await changeWork(context, ref, (api) => api.applyAgency(name, contact), done: t.applicationSent);
  }

  @override
  Widget build(BuildContext context) {
    final key = agencyWorkProvider(_month);
    return Refreshed(value: ref.watch(key), reload: () => ref.refresh(key.future).then<void>((_) {}, onError: (_) {}), builder: (d) {
      final t = context.t, a = d.sub('agency'), status = a.s('status'), report = d.sub('report');
      return ListView(padding: const EdgeInsets.all(16), children: [
        if (status == 'applied') Notice(t.applicationPending, detail: a.s('name')),
        if (status == 'rejected') Notice(t.stRejected, icon: Icons.info_outline, bad: true, detail: a.s('reason')),
        if (status == 'suspended') Notice(t.agencySuspended, icon: Icons.block, bad: true, detail: a.s('reason')),
        if (status.isEmpty || status == 'rejected' && a.b('owner')) ApplyForm(intro: t.agencyIntro, button: t.registerAgency, onSend: _apply, fields: [
          TextField(controller: _name, maxLength: 40, decoration: InputDecoration(labelText: t.agencyName)),
          TextField(controller: _contact, maxLength: 100, textDirection: TextDirection.ltr, decoration: InputDecoration(labelText: t.agencyContact, counterText: '')),
        ]),
        if (report.data.isNotEmpty) ..._panel(d, a, report),
      ]);
    });
  }

  List<Widget> _panel(Doc d, Doc a, Doc report) {
    final t = context.t, s = report.sub('stats'), owner = a.b('owner'), active = a.s('status') == 'approved', members = docsOf(report.data['members']), plan = d.sub('plan'), next = d.sub('nextPlan');
    final hosts = [for (final m in members) if (m.s('role') == 'host' || !m.b('current')) m], current = _month.isEmpty;
    return [
      Panel(gradient: C.royal, child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          Expanded(child: UserText(a.s('name'), maxLines: 1, align: context.urdu ? TextAlign.right : TextAlign.left, style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w700))), const SizedBox(width: 8),
          ActionChip(avatar: const Icon(Icons.copy, size: 15, color: C.gold), label: Text('ID ${a.s('code')}'), tooltip: t.copy, onPressed: () { unawaited(Clipboard.setData(ClipboardData(text: a.s('code')))); toast(context, t.copied); }),
        ]),
        const SizedBox(height: 14),
        Row(children: [
          Figure(t.hosts, Text('${members.where((m) => m.b('current') && m.s('role') == 'host').length}', style: figureText)), Figure(t.giftEarnings, Amount(s.i('giftEarnings'), diamond: true, size: 18)),
          Figure(t.rank, Text('${s.i('rank')} / ${s.i('of')}', textDirection: TextDirection.ltr, style: figureText)),
        ]),
        if (owner) ...[
          const Divider(height: 26, color: Colors.white24),
          Row(children: [Expanded(child: Text('${t.commission} · ${percent(s.i('commissionBps'))}')), Amount(s.i('commission'), diamond: true, exact: true)]),
          if (s.i('hostBonus') > 0) ...[
            const SizedBox(height: 6), Row(children: [Expanded(child: Text(t.givenToHosts)), const Text('− '), Amount(s.i('hostBonus'), diamond: true, exact: true)]), const SizedBox(height: 6),
            Row(children: [Expanded(child: Text(t.yourShare, style: const TextStyle(fontWeight: FontWeight.w700))), Amount(s.i('net'), diamond: true, exact: true, size: 17)]),
          ],
        ],
      ])),
      const SizedBox(height: 10), MonthChoice(_month, (m) => setState(() => _month = m)),
      if (s.i('monthlyTarget') > 0) ...[
        Section(t.agencyMonthTarget),
        Panel(child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Toward(Icons.diamond_outlined, t.giftEarnings, s.i('giftEarnings'), s.i('monthlyTarget'), show: compact), if (s.b('targetRequired')) Padding(padding: const EdgeInsets.only(top: 8), child: Text(t.targetRequired, style: const TextStyle(fontSize: 12, color: C.muted))),
        ])),
      ],
      const SizedBox(height: 14),
      Row(children: [
        if (active) ...[Expanded(child: BusyButton(label: t.inviteHost, icon: Icons.person_add_alt, onPressed: _invite)), const SizedBox(width: 10)],
        Expanded(child: OutlinedButton.icon(onPressed: () => context.push('/rankings?board=agencies'), icon: const Icon(Icons.emoji_events_outlined, size: 18), label: Text(t.rankings, maxLines: 1, overflow: TextOverflow.ellipsis))),
      ]),
      if (active) for (final r in docsOf(d.data['requests'])) _request(r),
      Section(t.targetForHosts, trailing: owner && active ? TextButton.icon(onPressed: () => _plan(next.data.isEmpty ? plan : next), icon: const Icon(Icons.edit_outlined, size: 17), label: Text(t.change)) : null),
      Panel(child: Text([
        if (plan.data.isEmpty) t.noPlan else _describe(plan), if (next.data.isNotEmpty) t.planFrom(monthName(next.s('from')), _describe(next)),
      ].join('\n\n'), style: const TextStyle(fontSize: 13.5))),
      Section(t.hosts),
      if (current && hosts.isNotEmpty) Padding(padding: const EdgeInsets.only(bottom: 8), child: Choices(options: {'day': t.today, 'week': t.thisWeek, 'month': t.thisMonth}, value: _span, onChanged: (v) => setState(() => _span = v))),
      if (hosts.isEmpty) Empty(t.noHosts, icon: Icons.group_add_outlined),
      for (final m in _sorted(hosts, current)) _host(m, _numbers(m, current), active: active),
      if (owner) ...[
        Section(t.commissionRecords), if (docsOf(report.data['history']).isEmpty) Text(t.noRecords, style: const TextStyle(color: C.muted)),
        for (final h in docsOf(report.data['history'])) PaidMonth(h, h.i('amount'), detail: '${compact(h.i('giftEarnings'))} ${t.diamonds} · ${percent(h.i('commissionBps'))}'),
      ],
    ];
  }

  /// Hours and diamonds of the chosen time.
  Doc _numbers(Doc m, bool current) => current && _span != 'month' ? m.sub('now').sub(_span) : m;
  List<Doc> _sorted(List<Doc> hosts, bool current) => [...hosts]..sort((a, b) => _numbers(b, current).i('giftEarnings').compareTo(_numbers(a, current).i('giftEarnings')));

  String _describe(Doc p) {
    final t = context.t;
    return '${t.targetLine(p.i('minMinutes') ~/ 60, compact(p.i('minGiftEarnings')))}. ${p.i('shareBps') > 0 ? t.planShare(percent(p.i('shareBps'))) : t.planNoShare}';
  }

  Widget _request(Doc r) {
    final t = context.t, asked = r.s('kind') == 'request', approved = r.s('hostStatus') == 'approved';
    Future<void> answer(bool accept) => changeWork(context, ref, (api) => api.answerHost(r.id, accept: accept), done: t.done);
    return Padding(padding: const EdgeInsets.only(top: 10), child: Notice(
      '${r.s('displayName')} (${r.i('publicId')})', icon: asked ? Icons.how_to_reg : Icons.schedule_send, detail: asked ? (approved ? t.wantsToJoin : t.notHostYet) : t.invitedWaiting, actions: [
        if (asked && approved) BusyButton(small: true, label: t.accept, onPressed: () => answer(true)), BusyButton(small: true, outlined: true, label: asked ? t.decline : t.cancel, onPressed: () => answer(false)),
      ],
    ));
  }

  Widget _host(Doc m, Doc n, {required bool active}) {
    final t = context.t, here = m.b('current');
    return Panel(margin: const EdgeInsets.only(bottom: 8), padding: const EdgeInsets.fromLTRB(12, 10, 4, 10), onTap: () => context.push('/user/${m.s('userId')}'), child: Row(children: [
      Avatar(m.s('photoUrl'), name: m.s('displayName')), const SizedBox(width: 10),
      Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [Flexible(child: Text(m.s('displayName'), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600))), if (!here || m.s('hostStatus') == 'suspended') ...[const SizedBox(width: 6), Pill(here ? t.stSuspended : t.hasLeft)]]),
        const SizedBox(height: 3),
        Row(children: [const Icon(Icons.mic_none, size: 14, color: C.muted), Text(' ${hours(n.i('minutes'))}   ', style: const TextStyle(fontSize: 12.5, color: C.muted)), Flexible(child: Amount(n.i('giftEarnings'), diamond: true, size: 12.5))]),
        if (_span == 'month' && m.i('targetEarnings') > 0) Padding(padding: const EdgeInsets.only(top: 6, right: 8, left: 8), child: LinearProgressIndicator(value: (m.i('giftEarnings') / m.i('targetEarnings')).clamp(0, 1).toDouble(), color: C.gold, backgroundColor: C.line, borderRadius: BorderRadius.circular(6))),
      ])),
      if (active && here && m.s('role') == 'host') PopupMenuButton<String>(
        itemBuilder: (_) => [PopupMenuItem(value: 'target', child: Text(t.setTarget)), PopupMenuItem(value: 'remove', child: Text(t.remove, style: const TextStyle(color: C.danger)))],
        onSelected: (v) => v == 'target' ? _target(m) : _remove(m),
      ) else const SizedBox(width: 8),
    ]));
  }

  Future<void> _invite() async {
    final t = context.t, text = await ask(context, t.enterUserId, max: 12, keyboard: TextInputType.number);
    if (text == null || text.isEmpty || !mounted) return;
    final id = int.tryParse(plainDigits(text));
    if (id == null) return toast(context, t.errorInput);
    await changeWork(context, ref, (api) => api.invite(id), done: t.inviteSent);
  }

  Future<void> _target(Doc m) async {
    final t = context.t, x = await sheet<Target>(context, TargetForm(title: t.targetOf(m.s('displayName')), note: t.targetNote, minutes: m.i('targetMinutes'), earnings: m.i('targetEarnings')));
    if (x != null && mounted) await changeWork(context, ref, (api) => api.targets(m.s('userId'), minutes: x.minutes, earnings: x.earnings), done: t.saved);
  }

  Future<void> _plan(Doc p) async {
    final t = context.t, x = await sheet<Target>(context, TargetForm(title: t.targetForHosts, note: t.planNote, minutes: p.i('minMinutes'), earnings: p.i('minGiftEarnings'), share: p.i('shareBps')));
    if (x == null || !mounted) return;
    var from = '';
    if (await changeWork(context, ref, (api) async => from = await api.plan(minutes: x.minutes, earnings: x.earnings, shareBps: x.shareBps)) && mounted) toast(context, t.planSaved(monthName(from)));
  }

  Future<void> _remove(Doc m) async {
    if (await confirm(context, context.t.removeHostTitle, body: m.s('displayName'), yes: context.t.remove) && mounted) await changeWork(context, ref, (api) => api.remove(m.s('userId')), done: context.t.done);
  }
}
