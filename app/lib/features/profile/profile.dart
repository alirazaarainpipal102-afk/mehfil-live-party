import 'dart:async';

import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/models.dart';
import '../../core/providers.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../../core/services.dart';
import '../membership/look.dart';
import '../social/moments.dart';
import '../social/report.dart';

/// Picture, name, ID, badges, bio and followers.
class ProfileHeader extends StatelessWidget {
  const ProfileHeader(this.u, {super.key});
  final User u;
  @override
  Widget build(BuildContext context) {
    final t = context.t;
    Widget n(int v, String l) => Expanded(child: Column(children: [Text(compact(v), style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600)), Text(l, style: const TextStyle(fontSize: 12, color: C.muted))]));
    return Column(children: [
      FramedAvatar(u.photo, frame: u.frame, name: u.name, size: 92, ring: C.gold), const SizedBox(height: 10),
      Text(u.name, textAlign: TextAlign.center, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700)),
      InkWell(
        onTap: () { unawaited(Clipboard.setData(ClipboardData(text: '${u.publicId}'))); toast(context, t.copied); },
        child: Padding(padding: const EdgeInsets.all(4), child: Text('@${u.username} · ID ${u.publicId}', textDirection: TextDirection.ltr, style: const TextStyle(color: C.muted, fontSize: 12.5))),
      ),
      const SizedBox(height: 4),
      Wrap(spacing: 6, runSpacing: 6, alignment: WrapAlignment.center, children: [
        LevelBadges(level: u.level, vip: u.vip, svip: u.svip), if (u.isHost) Pill(t.host, icon: Icons.mic), if (u.isSeller) Pill(t.seller, icon: Icons.verified, gold: true), if (u.familyTag.isNotEmpty) Pill(u.familyTag, icon: Icons.diversity_3), if (u.country.isNotEmpty) Pill(u.country, icon: Icons.public),
      ]),
      if (u.bio.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 12), child: Text(u.bio, textAlign: TextAlign.center)), const SizedBox(height: 16),
      if (u.d.data.containsKey('followers')) Row(children: [n(u.d.i('followers'), t.followers), n(u.d.i('following'), t.following)]),
    ]);
  }
}

class MeTab extends ConsumerWidget {
  const MeTab({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t, u = ref.watch(me), w = ref.watch(walletProvider), connected = ref.watch(connectedProvider);
    Widget row(IconData i, String l, String path, {Widget? end}) => ListTile(contentPadding: const EdgeInsets.symmetric(horizontal: 8), leading: Icon(i), title: Text(l), trailing: end ?? const Icon(Icons.chevron_right, color: C.muted), onTap: () => context.push(path));
    return ListView(padding: const EdgeInsets.fromLTRB(16, 18, 16, 90), children: [
      Stack(children: [ProfileHeader(u), PositionedDirectional(end: 0, top: 0, child: IconButton(tooltip: t.editProfile, onPressed: () => context.push('/edit-profile'), icon: const Icon(Icons.edit_outlined)))]), const SizedBox(height: 14),
      Row(children: [Text('Lv.${u.level}', style: const TextStyle(fontSize: 12, color: C.gold)), const SizedBox(width: 8), Expanded(child: LinearProgressIndicator(value: u.levelProgress, color: C.gold, backgroundColor: C.line, borderRadius: BorderRadius.circular(6))), const SizedBox(width: 8), Text('Lv.${u.level + 1}', style: const TextStyle(fontSize: 12, color: C.muted))]), const SizedBox(height: 16),
      Panel(
        gradient: C.royal, onTap: () => context.push('/wallet'),
        child: Row(children: [Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(connected ? t.purchasedCoins : t.coins, style: const TextStyle(fontSize: 12)), Amount(w.i('coins'), size: 18)])), Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(connected ? t.eligibleEarnings : t.diamonds, style: const TextStyle(fontSize: 12)), Amount(w.i('diamonds'), diamond: true, size: 18)])), const Icon(Icons.chevron_right)]),
      ),
      const SizedBox(height: 10),
      if (!connected) ...[
        if (u.familyId.isNotEmpty) row(Icons.diversity_3, t.myFamily, '/family/${u.familyId}') else row(Icons.diversity_3, t.families, '/families'),
      row(Icons.redeem, t.rewards, '/rewards'), if (!ref.watch(playBuildProvider)) row(Icons.storefront_outlined, t.sellers, '/sellers'), row(Icons.mic_external_on_outlined, t.hostCenter, '/host'),
      ],
      if (connected) ...[row(Icons.workspace_premium_outlined, t.vipTitle, '/vip'), row(Icons.storefront_outlined, t.store, '/store'), row(Icons.backpack_outlined, t.bag, '/bag'), if (!ref.watch(playBuildProvider)) row(Icons.point_of_sale, t.sellerPanel, '/seller')],
      if (connected) ...[row(Icons.group_outlined, t.friends, '/friends'), row(Icons.diversity_3, t.families, '/families'), row(Icons.support_agent, t.support, '/support'), row(Icons.flag_outlined, t.myReports, '/reports')],
      if (u.isStaff) row(Icons.admin_panel_settings_outlined, t.admin, '/admin', end: Pill(u.isAdmin ? 'ADMIN' : 'MOD', gold: true)), row(Icons.settings_outlined, t.settings, '/settings'),
    ]);
  }
}

class UserScreen extends ConsumerWidget {
  const UserScreen({super.key, required this.uid});
  final String uid;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t, value = ref.watch(userProvider(uid)), u = value.value, my = ref.watch(myUid), api = ref.read(backendProvider), db = ref.read(dbProvider);
    if (u == null) return MehfilPage(title: '', body: Async(value, (_) => Empty(t.errorNotFound)));
    final follow = ref.watch(docProvider('follows/${my}_$uid')).value != null, blocked = ref.watch(blocksProvider).value?.contains(uid) ?? false;
    return MehfilPage(
      title: '',
      actions: [
        if (uid != my) PopupMenuButton<String>(
          itemBuilder: (_) => [PopupMenuItem(value: 'report', child: Text(t.report)), PopupMenuItem(value: 'block', child: Text(blocked ? t.unblock : t.block))],
          onSelected: (v) async {
            if (v == 'report') return reportDialog(context, ref, 'user', uid);
            final ref2 = db.doc('users/$my/blocks/$uid');
            if (blocked) { await run(context, ref2.delete); return; }
            if (await confirm(context, t.blockTitle(u.name), body: t.blockBody) && context.mounted) {
              await run(context, () async { await ref2.set({'name': u.name.length > 40 ? u.name.substring(0, 40) : u.name}); await api.call('friendAction', {'targetUid': uid, 'op': 'remove'}); }, done: t.done);
            }
          },
        ),
      ],
      body: ListView(padding: const EdgeInsets.fromLTRB(16, 0, 16, 24), children: [
        ProfileHeader(u), const SizedBox(height: 16),
        if (uid != my) Row(children: [
          Expanded(child: BusyButton(small: true, label: follow ? t.following : t.follow, outlined: follow, onPressed: () => run(context, () => api.call('toggleFollow', {'targetUid': uid})))), const SizedBox(width: 8),
          Expanded(child: BusyButton(small: true, label: t.addFriend, outlined: true, onPressed: () => run(context, () => api.call('friendAction', {'targetUid': uid, 'op': 'request'}), done: t.requestSent))), const SizedBox(width: 8),
          IconButton.filledTonal(tooltip: t.message, onPressed: blocked ? null : () => context.push('/chat/$uid'), icon: const Icon(Icons.chat_bubble_outline)),
        ]),
        Section(t.moments),
        LiveList(shrink: true, padding: EdgeInsets.zero, empty: t.noMoments, stream: () => db.collection('moments').where('uid', isEqualTo: uid).where('hidden', isEqualTo: false).orderBy('createdAt', descending: true).limit(20).snapshots().map(docs), item: (_, d) => MomentCard(d)),
      ]),
    );
  }
}

class EditProfile extends ConsumerStatefulWidget {
  const EditProfile({super.key});
  @override
  ConsumerState<EditProfile> createState() => _EditProfileState();
}

class _EditProfileState extends ConsumerState<EditProfile> {
  late final User _u = ref.read(me);
  late final _name = TextEditingController(text: _u.name), _user = TextEditingController(text: _u.username), _bio = TextEditingController(text: _u.bio);
  late String _gender = _u.gender.isEmpty ? 'unspecified' : _u.gender, _country = _u.country, _photo = _u.photo;
  static const _countries = {'PK': 'Pakistan', 'AE': 'UAE', 'SA': 'Saudi Arabia', 'QA': 'Qatar', 'KW': 'Kuwait', 'OM': 'Oman', 'BH': 'Bahrain', 'GB': 'United Kingdom', 'US': 'United States', 'CA': 'Canada', 'IN': 'India', 'BD': 'Bangladesh'};
  @override
  void dispose() {
    for (final c in [_name, _user, _bio]) {
      c.dispose();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final t = context.t;
    return MehfilPage(
      title: t.editProfile,
      body: ListView(padding: const EdgeInsets.all(16), children: [
        if (ref.watch(connectedProvider)) Center(child: Avatar(_photo, name: _u.name, size: 96, ring: C.gold)) else Center(child: GestureDetector(
          onTap: () => run(context, () async {
            final f = await pickPhoto(max: 640);
            if (f == null) return;
            final url = await ref.read(uploaderProvider).upload('avatars/${_u.uid}', f, 'image/jpeg');
            if (mounted) setState(() => _photo = url);
          }),
          child: Stack(children: [Avatar(_photo, name: _u.name, size: 96, ring: C.gold), const PositionedDirectional(end: 0, bottom: 0, child: CircleAvatar(radius: 15, backgroundColor: C.gold, child: Icon(Icons.camera_alt, size: 16, color: C.ink)))]),
        )),
        const SizedBox(height: 20),
        TextField(controller: _name, maxLength: 30, decoration: InputDecoration(labelText: t.displayName)), TextField(controller: _user, maxLength: 20, textDirection: TextDirection.ltr, decoration: InputDecoration(labelText: t.username, prefixText: '@')), TextField(controller: _bio, maxLength: 200, maxLines: 3, decoration: InputDecoration(labelText: t.bio)),
        Section(t.gender), Choices(options: {'male': t.male, 'female': t.female, 'other': t.other, 'unspecified': t.notSay}, value: _gender, onChanged: (v) => setState(() => _gender = v)),
        Section(t.country), Choices(options: _countries, value: _country, onChanged: (v) => setState(() => _country = v)), const SizedBox(height: 22),
        BusyButton(label: t.save, onPressed: () async {
          final router = GoRouter.of(context), user = _user.text.trim().toLowerCase();
          if (await run(context, () => ref.read(backendProvider).call('updateProfile', {'displayName': _name.text.trim(), 'bio': _bio.text.trim(), 'gender': _gender, 'country': _country, 'photoUrl': _photo, if (user != _u.username) 'username': user}), done: t.saved)) router.pop();
        }),
      ]),
    );
  }
}
