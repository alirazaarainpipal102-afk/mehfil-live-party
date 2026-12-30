import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/models.dart';
import '../../core/services.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import 'help_api.dart';
import 'help_widgets.dart';

Map<String, String> _categories(BuildContext c) => {
  'general': c.t.catGeneral, 'account': c.t.catAccount, 'recharge': c.t.catRecharge, 'withdrawal': c.t.catWithdrawal, 'gifts': c.t.catGifts, 'rooms': c.t.catRooms,
  'seller': c.t.catSeller, 'host_agency': c.t.catHostAgency, 'technical': c.t.catTechnical,
};

Widget _status(BuildContext c, String s) => Pill(
  switch (s) { 'in_progress' => c.t.stWorking, 'waiting_for_user' => c.t.stWaiting, 'resolved' => c.t.stResolved, 'closed' => c.t.stClosed, _ => c.t.stOpen }, gold: s == 'waiting_for_user');

class SupportScreen extends ConsumerWidget {
  const SupportScreen({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t;
    return MehfilPage(
      title: t.support,
      fab: FloatingActionButton.extended(backgroundColor: C.gold, foregroundColor: C.ink, onPressed: () => context.push('/support/new'), icon: const Icon(Icons.support_agent), label: Text(t.askHelp)),
      body: Refreshed(
        value: ref.watch(ticketsProvider), reload: () => ref.refresh(ticketsProvider.future).then<void>((_) {}, onError: (_) {}),
        builder: (list) => list.isEmpty ? emptyList(t.noTickets) : ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 96), children: [
          for (final x in list)
            Panel(
              margin: const EdgeInsets.only(bottom: 10), onTap: () => context.push('/support/${x.id}'),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                UserText(x.s('subject'), align: context.urdu ? TextAlign.right : TextAlign.left, maxLines: 2, style: const TextStyle(fontWeight: FontWeight.w600)), const SizedBox(height: 6),
                Wrap(spacing: 10, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
                  _status(context, x.s('status')), Text('#${x.i('number')} · ${_categories(context)[x.s('category')] ?? ''} · ${when(time(x, 'updatedAt'))}', style: const TextStyle(fontSize: 12, color: C.muted)),
                ]),
              ]),
            ),
        ]),
      ),
    );
  }
}

class NewTicketScreen extends ConsumerStatefulWidget {
  const NewTicketScreen({super.key});
  @override
  ConsumerState<NewTicketScreen> createState() => _NewTicketScreenState();
}

class _NewTicketScreenState extends ConsumerState<NewTicketScreen> {
  final _form = GlobalKey<FormState>(), _subject = TextEditingController(), _message = TextEditingController(), _reference = TextEditingController();

  /// Stays the same when sending is tried again, so one request never becomes two.
  final _requestId = newRequestId();
  String _category = 'general';
  List<String> _pictures = const [];
  @override
  void dispose() {
    for (final c in [_subject, _message, _reference]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _send() async {
    if (!_form.currentState!.validate()) return;
    final reference = _reference.text.trim();
    String? id;
    final ok = await run(context, () async => id = await ref.read(helpApi).ask({
      'subject': _subject.text.trim(), 'category': _category, 'message': _message.text.trim(), if (reference.isNotEmpty) 'transactionReference': reference,
      if (_pictures.isNotEmpty) 'attachmentIds': _pictures, 'requestId': _requestId,
    }), done: context.t.ticketSent);
    if (!ok || !mounted) return;
    ref.invalidate(ticketsProvider);
    context.pushReplacement('/support/$id');
  }

  @override
  Widget build(BuildContext context) {
    final t = context.t;
    String? atLeast(String? v, int n) => (v ?? '').trim().length < n ? t.errorInput : null;
    return MehfilPage(
      title: t.askHelp,
      body: Form(key: _form, child: SingleChildScrollView(padding: const EdgeInsets.all(16), child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(t.ticketAbout, style: const TextStyle(fontWeight: FontWeight.w600)), const SizedBox(height: 8),
        Choices(options: _categories(context), value: _category, onChanged: (v) => setState(() => _category = v)), const SizedBox(height: 16),
        TextFormField(controller: _subject, maxLength: 120, validator: (v) => atLeast(v, 3), decoration: InputDecoration(labelText: t.ticketSubject)),
        TextFormField(controller: _message, maxLength: 4000, minLines: 4, maxLines: 10, validator: (v) => atLeast(v, 1), decoration: InputDecoration(labelText: t.ticketMessage, alignLabelWithHint: true)),
        if (const {'recharge', 'withdrawal', 'gifts', 'seller'}.contains(_category))
          TextFormField(controller: _reference, maxLength: 100, validator: (v) => (v ?? '').trim().isEmpty ? null : atLeast(v, 3), decoration: InputDecoration(labelText: t.ticketReference)),
        const SizedBox(height: 4), Pictures(onChanged: (v) => _pictures = v), const SizedBox(height: 16),
        Text(t.ticketWarning, style: const TextStyle(fontSize: 12, color: C.muted)), const SizedBox(height: 16),
        BusyButton(label: t.send, icon: Icons.send, onPressed: _send),
      ]))),
    );
  }
}

class TicketScreen extends ConsumerStatefulWidget {
  const TicketScreen({super.key, required this.id});
  final String id;
  @override
  ConsumerState<TicketScreen> createState() => _TicketScreenState();
}

class _TicketScreenState extends ConsumerState<TicketScreen> {
  final _text = TextEditingController();
  String _requestId = newRequestId();
  List<String> _pictures = const [];
  int _sent = 0;
  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  Future<void> _reload() async {
    ref.invalidate(ticketsProvider);
    ref.invalidate(ticketProvider(widget.id));
    try {
      await ref.read(ticketProvider(widget.id).future);
    } catch (_) {} // The page shows the error itself.
  }

  Future<void> _send() async {
    final text = _text.text.trim();
    if (text.isEmpty) return toast(context, context.t.errorInput);
    if (!await run(context, () => ref.read(helpApi).write(widget.id, {'message': text, if (_pictures.isNotEmpty) 'attachmentIds': _pictures, 'requestId': _requestId})) || !mounted) return;
    _text.clear();
    setState(() { _requestId = newRequestId(); _pictures = const []; _sent++; });
    await _reload();
  }

  @override
  Widget build(BuildContext context) {
    final t = context.t;
    return MehfilPage(
      title: t.support,
      body: Refreshed(value: ref.watch(ticketProvider(widget.id)), reload: _reload, builder: (x) {
        final status = x.s('status'), closed = status == 'closed', done = closed || status == 'resolved';
        // Not a lazy list: a picture or text must survive being scrolled out of sight.
        return SingleChildScrollView(physics: const AlwaysScrollableScrollPhysics(), padding: const EdgeInsets.all(16), child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          UserText(x.s('subject'), align: context.urdu ? TextAlign.right : TextAlign.left, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w600)), const SizedBox(height: 6),
          Wrap(spacing: 10, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [_status(context, status), Text('#${x.i('number')} · ${_categories(context)[x.s('category')] ?? ''}', style: const TextStyle(fontSize: 12, color: C.muted))]),
          const SizedBox(height: 14),
          for (final m in x.data['messages'] as List) _Message(Doc('${(m as Map)['id']}', Map<String, dynamic>.from(m))),
          const SizedBox(height: 10),
          if (closed)
            Text(t.errorTicketClosed, textAlign: TextAlign.center, style: const TextStyle(color: C.muted))
          else ...[
            if (done) Padding(padding: const EdgeInsets.only(bottom: 8), child: Text(t.ticketReopens, style: const TextStyle(fontSize: 12, color: C.muted))),
            TextField(controller: _text, maxLength: 4000, minLines: 2, maxLines: 6, decoration: InputDecoration(labelText: t.writeAnswer, alignLabelWithHint: true)),
            Pictures(key: ValueKey(_sent), onChanged: (v) => _pictures = v), const SizedBox(height: 12),
            BusyButton(label: t.send, icon: Icons.send, onPressed: _send),
            if (!done) Padding(padding: const EdgeInsets.only(top: 8), child: BusyButton(label: t.problemSolved, outlined: true, onPressed: () async {
              if (await run(context, () => ref.read(helpApi).resolve(widget.id), done: t.done) && mounted) await _reload();
            })),
          ],
        ]));
      }),
    );
  }
}

class _Message extends StatelessWidget {
  const _Message(this.m);
  final Doc m;
  @override
  Widget build(BuildContext context) {
    final mine = m.s('from') == 'me', pictures = m.l('attachmentIds');
    return Align(
      alignment: mine ? AlignmentDirectional.centerEnd : AlignmentDirectional.centerStart,
      child: Container(
        margin: const EdgeInsets.symmetric(vertical: 5), padding: const EdgeInsets.all(12), constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * .82),
        decoration: BoxDecoration(color: mine ? C.purple : C.card, borderRadius: BorderRadius.circular(16)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          if (!mine) Padding(padding: const EdgeInsets.only(bottom: 4), child: Text(context.t.supportTeam, style: const TextStyle(fontSize: 12, color: C.gold, fontWeight: FontWeight.w600))),
          UserText(m.s('body')),
          if (pictures.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 8), child: Wrap(spacing: 8, runSpacing: 8, children: [for (final id in pictures) Attachment(id)])),
          const SizedBox(height: 4), Text(when(time(m, 'createdAt')), style: const TextStyle(fontSize: 11, color: Colors.white70)),
        ]),
      ),
    );
  }
}
