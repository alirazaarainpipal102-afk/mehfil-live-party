import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/providers.dart';
import '../../core/widgets.dart';

Future<void> reportDialog(BuildContext context, WidgetRef ref, String kind, String targetId) async {
  final t = context.t;
  final reason = await showDialog<String>(
    context: context,
    builder: (d) => SimpleDialog(title: Text(t.reportWhy), children: [
      for (final e in {'spam': t.repSpam, 'abuse': t.repAbuse, 'sexual': t.repSexual, 'fraud': t.repFraud, 'minor': t.repMinor, 'other': t.repOther}.entries)
        SimpleDialogOption(onPressed: () => Navigator.pop(d, e.key), child: Padding(padding: const EdgeInsets.symmetric(vertical: 6), child: Text(e.value))),
    ]),
  );
  if (reason == null || !context.mounted) return;
  await run(context, () => postContent(ref, 'reports', {'kind': kind, 'targetId': targetId, 'reason': reason, 'detail': '', 'status': 'open'}), done: t.reportThanks);
}
