import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/providers.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../people/people.dart';

class SettingsScreen extends ConsumerWidget {
  const SettingsScreen({super.key});
  static const _site = String.fromEnvironment('LEGAL_BASE_URL');
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t, lang = ref.watch(localeProvider).languageCode, connected = ref.watch(connectedProvider);
    void info(String title, String body) => sheet<void>(context, Padding(padding: const EdgeInsets.fromLTRB(20, 0, 20, 28), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text(title, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600)), const SizedBox(height: 10), Text(body),
      if (_site.isNotEmpty) TextButton(onPressed: () => launchUrl(Uri.parse(_site)), child: Text(t.readFull)),
    ])));
    return MehfilPage(
      title: t.settings,
      body: ListView(padding: const EdgeInsets.all(16), children: [
        Section(t.language), Choices(options: const {'en': 'English', 'ur': 'اردو'}, value: lang, onChanged: ref.read(localeProvider.notifier).set), const SizedBox(height: 14),
        ListTile(leading: const Icon(Icons.block), title: Text(t.blockedUsers), onTap: () => sheet<void>(context, connected ? const BlockedPeople() : const _Blocked(), tall: true)),
        ListTile(leading: const Icon(Icons.privacy_tip_outlined), title: Text(t.privacyPolicy), onTap: () => info(t.privacyPolicy, t.privacySummary)),
        ListTile(leading: const Icon(Icons.rule), title: Text(t.communityRules), onTap: () => info(t.communityRules, t.rulesText)),
        ListTile(leading: const Icon(Icons.article_outlined), title: Text(t.licenses), onTap: () => showLicensePage(context: context, applicationName: t.appName)),
        ListTile(leading: const Icon(Icons.logout), title: Text(t.signOut), onTap: () async { if (await confirm(context, t.signOut) && context.mounted) await run(context, ref.read(authProvider).signOut); }),
        ListTile(leading: const Icon(Icons.delete_forever, color: C.danger), title: Text(t.deleteAccount, style: const TextStyle(color: C.danger)), onTap: () async {
          if (!await confirm(context, t.deleteAccount, body: t.deleteBody, yes: t.delete) || !context.mounted) return;
          final v = await ask(context, t.typeDelete, max: 6);
          if (v != 'DELETE' || !context.mounted) return;
          await run(context, () async { await ref.read(backendProvider).call('deleteAccount', {'confirm': 'DELETE'}); await ref.read(authProvider).signOut(); });
        }),
      ]),
    );
  }
}

class _Blocked extends ConsumerWidget {
  const _Blocked();
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final col = ref.read(dbProvider).collection('users/${ref.watch(myUid)}/blocks');
    return LiveList(empty: context.t.noBlocked, stream: () => col.snapshots().map(docs), item: (c, d) => ListTile(title: Text(d.s('name')), trailing: TextButton(onPressed: () => run(c, () => col.doc(d.id).delete()), child: Text(c.t.unblock))));
  }
}
