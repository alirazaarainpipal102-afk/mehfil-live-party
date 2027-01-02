import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/models.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import 'help_api.dart';
import 'help_widgets.dart';

/// What is being reported: a person, a room, a family, or one message.
sealed class Reported {
  const Reported();
}

class ReportedPerson extends Reported {
  const ReportedPerson(this.id, {this.roomId});
  final String id;
  final String? roomId;
}

/// Somebody at the same table, for cheating or anything else.
class ReportedPlayer extends Reported {
  const ReportedPlayer(this.id, {required this.gameId});
  final String id, gameId;
}

class ReportedRoom extends Reported {
  const ReportedRoom(this.id);
  final String id;
}

class ReportedFamily extends Reported {
  const ReportedFamily(this.id);
  final String id;
}

class ReportedMessage extends Reported {
  const ReportedMessage(this.id);
  final int id;
}

/// A moment, or a comment under one.
class ReportedMoment extends Reported {
  const ReportedMoment(this.id, {this.comment = false});
  final int id;
  final bool comment;
}

/// The server's kinds of report are fewer than the reasons shown, so the reason also goes into the text.
Json reportBody(Reported what, String reason, String details, List<String> pictures) => {
  'kind': switch (what) {
    ReportedRoom() => 'room',
    ReportedFamily() => 'family',
    ReportedPlayer() when reason == 'cheating' => 'cheating',
    _ when reason == 'abuse' => 'harassment',
    _ when reason == 'fraud' => 'fraud',
    ReportedPerson() || ReportedPlayer() || ReportedMoment() => 'user',
    ReportedMessage() => 'chat',
  },
  ...switch (what) {
    ReportedPerson(:final id, :final roomId) => {'userId': id, 'roomId': ?roomId},
    ReportedPlayer(:final id, :final gameId) => {'userId': id, 'gameId': gameId},
    ReportedRoom(:final id) => {'roomId': id},
    ReportedFamily(:final id) => {'familyId': id},
    ReportedMessage(:final id) => {'messageId': id},
    ReportedMoment(:final id, :final comment) => {comment ? 'commentId' : 'momentId': id},
  },
  'details': 'Reason: $reason${details.isEmpty ? '' : '\n$details'}',
  if (pictures.isNotEmpty) 'attachmentIds': pictures,
};

Future<void> openReport(BuildContext context, Reported what) => sheet<void>(context, _ReportForm(what));

class _ReportForm extends ConsumerStatefulWidget {
  const _ReportForm(this.what);
  final Reported what;
  @override
  ConsumerState<_ReportForm> createState() => _ReportFormState();
}

class _ReportFormState extends ConsumerState<_ReportForm> {
  final _details = TextEditingController();
  String _reason = '';
  List<String> _pictures = const [];
  @override
  void dispose() {
    _details.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    final nav = Navigator.of(context);
    if (await run(context, () => ref.read(helpApi).report(reportBody(widget.what, _reason, _details.text.trim(), _pictures)), done: context.t.reportThanks) && mounted) {
      ref.invalidate(reportsProvider);
      nav.pop();
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = context.t;
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Section(t.reportWhy),
        Choices(options: {if (widget.what is ReportedPlayer) 'cheating': t.repCheating, 'spam': t.repSpam, 'abuse': t.repAbuse, 'sexual': t.repSexual, 'fraud': t.repFraud, 'minor': t.repMinor, 'other': t.repOther}, value: _reason, onChanged: (v) => setState(() => _reason = v)),
        const SizedBox(height: 14),
        TextField(controller: _details, maxLength: 1500, minLines: 2, maxLines: 5, decoration: InputDecoration(labelText: t.reportDetails)),
        const SizedBox(height: 4), Pictures(onChanged: (v) => _pictures = v),
        const SizedBox(height: 12), Text(t.reportPrivate, style: const TextStyle(fontSize: 12, color: C.muted)),
        const SizedBox(height: 12), BusyButton(label: t.send, icon: Icons.flag_outlined, onPressed: _reason.isEmpty ? null : _send),
      ]),
    );
  }
}

class ReportsScreen extends ConsumerWidget {
  const ReportsScreen({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t;
    return MehfilPage(
      title: t.myReports,
      body: Refreshed(
        value: ref.watch(reportsProvider), reload: () => ref.refresh(reportsProvider.future).then<void>((_) {}, onError: (_) {}),
        builder: (list) => list.isEmpty ? emptyList(t.noReportsYet) : ListView(children: [
          for (final r in list)
            ListTile(
              leading: const CircleAvatar(backgroundColor: C.card, child: Icon(Icons.flag_outlined, color: C.violet)),
              title: Text('${switch (r.s('kind')) { 'room' => t.kindRoom, 'chat' => t.kindMessage, 'payment' => t.kindPayment, 'family' => t.kindFamily, 'harassment' => t.repAbuse, 'fraud' => t.repFraud, 'cheating' => t.repCheating, _ => t.kindPerson }} · #${r.i('number')}'),
              subtitle: Text(when(time(r, 'createdAt'))),
              trailing: Pill(switch (r.s('status')) { 'open' => t.stReceived, 'investigating' => t.stReview, _ => t.stReviewed }, gold: r.s('status') == 'closed'),
            ),
        ]),
      ),
    );
  }
}
