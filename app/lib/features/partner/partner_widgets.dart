import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart' hide TextDirection;
import 'package:material_ui/material_ui.dart';

import '../../core/models.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../money/money.dart' show inOrder, plainDigits;
import 'partner_api.dart';

/// "12h 30m", in order inside Urdu text too.
String hours(int minutes) => inOrder('${minutes ~/ 60}h ${minutes % 60}m');
String percent(int bps) => inOrder('${bps % 100 == 0 ? bps ~/ 100 : bps / 100}%');

/// "2026-12" as "Dec 2026".
String monthName(String m) => m.length != 7 ? m : inOrder(DateFormat('MMM yyyy', 'en').format(DateTime(int.parse(m.substring(0, 4)), int.parse(m.substring(5)))));

/// Runs a change to host or agency work and lets the pages load again.
Future<bool> changeWork(BuildContext context, WidgetRef ref, Future<void> Function(PartnerApi) f, {String? done}) async {
  final box = ProviderScope.containerOf(context, listen: false), api = ref.read(partnerApi);
  final ok = await run(context, () => f(api), done: done);
  box
    ..invalidate(hostWorkProvider)
    ..invalidate(agencyWorkProvider);
  return ok;
}

class WorkState extends StatelessWidget {
  const WorkState(this.status, {super.key});
  final String status;
  @override
  Widget build(BuildContext context) {
    final t = context.t;
    return Pill(switch (status) {
      'approved' => t.stApproved, 'applied' => t.stReview, 'rejected' => t.stRejected, 'suspended' => t.stSuspended, 'ready' => t.stReview, 'held' => t.stHeld, 'paid' => t.stPaid, _ => status,
    }, gold: const {'approved', 'paid'}.contains(status));
  }
}

/// A named number inside a coloured card.
class Figure extends StatelessWidget {
  const Figure(this.label, this.child, {super.key});
  final String label;
  final Widget child;
  @override
  Widget build(BuildContext context) => Expanded(child: Column(children: [
    Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11.5, color: C.cream)), const SizedBox(height: 3),
    SizedBox(height: 26, child: FittedBox(fit: BoxFit.scaleDown, child: child)),
  ]));
}

const figureText = TextStyle(fontSize: 18, fontWeight: FontWeight.w700);

/// Progress towards one number. Nothing when no number was set.
class Toward extends StatelessWidget {
  const Toward(this.icon, this.label, this.value, this.target, {super.key, required this.show});
  final IconData icon;
  final String label;
  final int value, target;
  final String Function(int) show;
  @override
  Widget build(BuildContext context) {
    if (target <= 0) return const SizedBox.shrink();
    final met = value >= target;
    return Semantics(label: '$label: ${show(value)} / ${show(target)}', excludeSemantics: true, child: Padding(padding: const EdgeInsets.only(top: 9), child: Column(children: [
      Row(children: [
        Icon(met ? Icons.check_circle : icon, size: 15, color: met ? C.ok : C.muted), const SizedBox(width: 6), Expanded(child: Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: C.muted))),
        Text('${show(value)} / ${show(target)}', textDirection: TextDirection.ltr, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: met ? C.ok : Colors.white)),
      ]),
      const SizedBox(height: 5),
      LinearProgressIndicator(value: (value / target).clamp(0, 1).toDouble(), minHeight: 6, color: met ? C.ok : C.gold, backgroundColor: C.line, borderRadius: BorderRadius.circular(6)),
    ])));
  }
}

/// Hours and diamonds towards a target. [need] holds `minMinutes` and `minGiftEarnings`, [have] `minutes` and `giftEarnings`.
class Goal extends StatelessWidget {
  const Goal(this.have, this.need, {super.key});
  final Doc have, need;
  static bool met(Doc have, Doc need) => have.i('minutes') >= need.i('minMinutes') && have.i('giftEarnings') >= need.i('minGiftEarnings');
  @override
  Widget build(BuildContext context) => Column(children: [
    Toward(Icons.mic_none, context.t.micTime, have.i('minutes'), need.i('minMinutes'), show: hours),
    Toward(Icons.diamond_outlined, context.t.diamonds, have.i('giftEarnings'), need.i('minGiftEarnings'), show: compact),
  ]);
}

class MonthChoice extends StatelessWidget {
  const MonthChoice(this.month, this.onChanged, {super.key});
  final String month;
  final ValueChanged<String> onChanged;
  @override
  Widget build(BuildContext context) => Choices(options: {'': context.t.thisMonth, lastMonth(): context.t.lastMonth}, value: month, onChanged: onChanged);
}

/// Hours on the microphone and diamonds a month, and a percentage when [share] is given. Pops with the answer.
class TargetForm extends StatefulWidget {
  const TargetForm({super.key, required this.title, required this.note, required this.minutes, required this.earnings, this.share});
  final String title, note;
  final int minutes, earnings;
  final int? share;
  @override
  State<TargetForm> createState() => _TargetFormState();
}

class _TargetFormState extends State<TargetForm> {
  late final _hours = TextEditingController(text: '${widget.minutes ~/ 60}'), _gifts = TextEditingController(text: '${widget.earnings}');
  late double _share = (widget.share ?? 0) / 100;
  @override
  void dispose() {
    _hours.dispose();
    _gifts.dispose();
    super.dispose();
  }

  void _save() {
    final h = int.tryParse(plainDigits(_hours.text.trim())), g = int.tryParse(plainDigits(_gifts.text.trim()));
    if (h == null || g == null || h < 0 || h > 744 || g < 0 || g > 1000000000000) return toast(context, context.t.errorInput);
    Navigator.pop(context, (minutes: h * 60, earnings: g, shareBps: _share.round() * 100));
  }

  @override
  Widget build(BuildContext context) {
    final t = context.t;
    Widget field(TextEditingController c, String label) => Padding(padding: const EdgeInsets.only(top: 12), child: TextField(controller: c, maxLength: 13, keyboardType: TextInputType.number, textDirection: TextDirection.ltr, decoration: InputDecoration(labelText: label, counterText: '')));
    return Padding(padding: const EdgeInsets.fromLTRB(20, 0, 20, 24), child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Section(widget.title), Text(widget.note, style: const TextStyle(fontSize: 12.5, color: C.muted)),
      field(_hours, t.targetHours), field(_gifts, t.targetDiamonds),
      if (widget.share != null) ...[
        const SizedBox(height: 14), Text(t.shareLabel(percent(_share.round() * 100))),
        Slider(value: _share, max: 90, divisions: 18, label: '${_share.round()}%', onChanged: (v) => setState(() => _share = v)),
      ],
      const SizedBox(height: 14), FilledButton(onPressed: _save, child: Text(t.save)),
    ]));
  }
}

typedef Target = ({int minutes, int earnings, int shareBps});

/// The two applications look the same: what they are for, their fields, and the age.
class ApplyForm extends StatefulWidget {
  const ApplyForm({super.key, required this.intro, required this.fields, required this.button, required this.onSend});
  final String intro, button;
  final List<Widget> fields;
  final Future<void> Function() onSend;
  @override
  State<ApplyForm> createState() => _ApplyFormState();
}

class _ApplyFormState extends State<ApplyForm> {
  bool _adult = false;
  @override
  Widget build(BuildContext context) => Panel(margin: const EdgeInsets.only(bottom: 14), child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
    Text(widget.intro, style: const TextStyle(color: C.muted)), const SizedBox(height: 14), ...widget.fields,
    CheckboxListTile(contentPadding: EdgeInsets.zero, value: _adult, onChanged: (v) => setState(() => _adult = v ?? false), title: Text(context.t.adultConfirm)), const SizedBox(height: 8),
    BusyButton(label: widget.button, onPressed: _adult ? widget.onSend : null),
  ]));
}

/// Something the person should know about their account.
class Notice extends StatelessWidget {
  const Notice(this.text, {super.key, this.icon = Icons.hourglass_top, this.bad = false, this.detail = '', this.actions = const []});
  final String text, detail;
  final IconData icon;
  final bool bad;
  final List<Widget> actions;
  @override
  Widget build(BuildContext context) => Panel(margin: const EdgeInsets.only(bottom: 14), child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
    Row(children: [Icon(icon, color: bad ? C.danger : C.gold), const SizedBox(width: 12), Expanded(child: Text(text, style: const TextStyle(fontWeight: FontWeight.w600)))]),
    if (detail.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 8), child: UserText(detail, style: const TextStyle(color: C.muted))),
    if (actions.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 12), child: Row(children: [for (final (i, a) in actions.indexed) ...[if (i > 0) const SizedBox(width: 8), Expanded(child: a)]])),
  ]));
}
