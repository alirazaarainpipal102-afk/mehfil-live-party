import 'dart:async';

import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/api.dart' show apiProvider;
import '../../core/models.dart';
import '../../core/providers.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../../core/services.dart';
import '../help/help_api.dart' show choosePicture;
import '../live/gifts.dart' show BadgeRow, GiftPicture, GloryRow, giftName;
import '../live/live_api.dart' show roomsApi;
import '../live/rooms_home.dart' show OpenMyRoom;
import '../membership/look.dart';
import '../social/moments.dart';
import '../social/report.dart';

/// Cover, picture, name, ID, badges, bio and followers.
class ProfileHeader extends StatelessWidget {
  const ProfileHeader(this.u, {super.key, this.onPeople});
  final User u;

  /// Opens the list "followers" or "following"; only for my own profile.
  final void Function(String list)? onPeople;
  @override
  Widget build(BuildContext context) {
    final t = context.t;
    Widget n(int v, String l, String list) => Expanded(child: InkWell(
      borderRadius: BorderRadius.circular(12), onTap: onPeople == null ? null : () => onPeople!(list),
      child: Padding(padding: const EdgeInsets.symmetric(vertical: 4), child: Column(children: [Text(compact(v), style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600)), Text(l, style: const TextStyle(fontSize: 12, color: C.muted))])),
    ));
    return Column(children: [
      SizedBox(height: 196, child: Stack(alignment: Alignment.topCenter, children: [
        // A banner from the store stands in front of the cover while it is worn.
        if (u.wear('banner').isNotEmpty) Padding(padding: const EdgeInsets.only(top: 14), child: ProfileBanner(u.wear('banner')))
        else ClipRRect(borderRadius: BorderRadius.circular(22), child: SizedBox(height: 138, width: double.infinity, child: Photo(u.cover, cacheWidth: 1000, missing: const _PlainCover()))),
        Positioned(bottom: 0, child: FramedAvatar(u.photo, frame: u.frame, name: u.name, size: 92, ring: C.gold)),
      ])),
      const SizedBox(height: 8),
      NameTag(url: u.wear('name_tag'), height: 60, child: MemberName(u.name, vip: u.vip, svip: u.svip, on: u.goldName, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700))),
      InkWell(
        onTap: () { unawaited(Clipboard.setData(ClipboardData(text: '${u.publicId}'))); toast(context, t.copied); },
        child: Padding(padding: const EdgeInsets.all(4), child: Text('@${u.username} · ID ${u.publicId}', textDirection: TextDirection.ltr, style: const TextStyle(color: C.muted, fontSize: 12.5))),
      ),
      const SizedBox(height: 4),
      Wrap(spacing: 6, runSpacing: 6, alignment: WrapAlignment.center, children: [
        LevelBadges(level: u.level, vip: u.vip, svip: u.svip), if (u.isHost) Pill(t.host, icon: Icons.mic), if (u.isSeller) Pill(t.seller, icon: Icons.verified, gold: true), if (u.familyTag.isNotEmpty) Pill(u.familyTag, icon: Icons.diversity_3), if (u.country.isNotEmpty) Pill(countries[u.country] ?? u.country, icon: Icons.public),
      ]),
      if (u.bio.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 12), child: Text(u.bio, textAlign: TextAlign.center)), const SizedBox(height: 14),
      if (u.d.data.containsKey('followers')) Row(children: [n(u.d.i('followers'), t.followers, 'followers'), n(u.d.i('following'), t.following, 'following')]),
    ]);
  }
}

/// The cover of a person who has not chosen one: a night sky with lamps.
class _PlainCover extends StatelessWidget {
  const _PlainCover();
  @override
  Widget build(BuildContext context) => const DecoratedBox(
    decoration: BoxDecoration(gradient: LinearGradient(colors: [Color(0xFF5A22C9), Color(0xFF24104A), Color(0xFF7A4A12)], begin: Alignment.topLeft, end: Alignment.bottomRight)),
    child: Stack(children: [
      PositionedDirectional(start: 22, top: 16, child: Icon(Icons.nightlight_round, size: 34, color: Color(0x66F3C04B))),
      PositionedDirectional(end: 60, top: 26, child: Icon(Icons.auto_awesome, size: 22, color: Color(0x55FFFFFF))),
      PositionedDirectional(end: 18, bottom: 18, child: Icon(Icons.music_note, size: 44, color: Color(0x33FFFFFF))),
      PositionedDirectional(start: 78, bottom: 26, child: Icon(Icons.auto_awesome, size: 14, color: Color(0x66F3C04B))),
    ]),
  );
}

const countries = {'PK': 'Pakistan', 'AE': 'UAE', 'SA': 'Saudi Arabia', 'QA': 'Qatar', 'KW': 'Kuwait', 'OM': 'Oman', 'BH': 'Bahrain', 'GB': 'United Kingdom', 'US': 'United States', 'CA': 'Canada', 'IN': 'India', 'BD': 'Bangladesh'};

final giftWallProvider = FutureProvider.autoDispose.family<List<Doc>, String>((ref, id) async => [
  for (final g in (await ref.watch(apiProvider).call('GET', '/v1/users/$id/gifts'))! as List) Doc('${(g as Map)['id']}', Map<String, dynamic>.from(g)),
]);

/// Every kind of gift a person has received, and how many.
class GiftWall extends ConsumerWidget {
  const GiftWall(this.id, {super.key});
  final String id;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t, gifts = ref.watch(giftWallProvider(id)).value;
    if (gifts == null) return const SizedBox.shrink();
    return Panel(margin: const EdgeInsets.only(top: 16), padding: const EdgeInsets.fromLTRB(14, 12, 14, 14), child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Row(children: [const Icon(Icons.card_giftcard, size: 18, color: C.gold), const SizedBox(width: 8), Expanded(child: Text(t.giftWall, style: const TextStyle(fontWeight: FontWeight.w600))), if (gifts.isNotEmpty) Text('×${compact(gifts.fold<int>(0, (n, g) => n + g.i('count')))}', textDirection: TextDirection.ltr, style: const TextStyle(color: C.gold, fontWeight: FontWeight.w600))]),
      const SizedBox(height: 10),
      if (gifts.isEmpty) Padding(padding: const EdgeInsets.symmetric(vertical: 8), child: Text(t.giftWallEmpty, textAlign: TextAlign.center, style: const TextStyle(color: C.muted)))
      else LayoutBuilder(builder: (_, box) => Wrap(spacing: 8, runSpacing: 10, children: [
        for (final g in gifts) SizedBox(width: (box.maxWidth - 24) / 4, child: Column(children: [
          GiftPicture(g, size: 46), const SizedBox(height: 2),
          Text(giftName(context, g), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11)),
          Text('×${compact(g.i('count'))}', textDirection: TextDirection.ltr, style: const TextStyle(fontSize: 11, color: C.gold, fontWeight: FontWeight.w600)),
        ])),
      ])),
    ]));
  }
}

class MeTab extends ConsumerWidget {
  const MeTab({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t, u = ref.watch(me), w = ref.watch(walletProvider), connected = ref.watch(connectedProvider);
    Widget row(IconData i, String l, String path, {Widget? end}) => ListTile(contentPadding: const EdgeInsets.symmetric(horizontal: 8), leading: Icon(i), title: Text(l), trailing: end ?? const Icon(Icons.chevron_right, color: C.muted), onTap: () => context.push(path));
    return ListView(padding: const EdgeInsets.fromLTRB(16, 18, 16, 90), children: [
      Stack(children: [
        ProfileHeader(u, onPeople: connected ? (list) => context.push('/friends?tab=$list') : null),
        PositionedDirectional(end: 6, top: 6, child: IconButton(tooltip: t.editProfile, style: IconButton.styleFrom(backgroundColor: Colors.black38), onPressed: () => context.push('/edit-profile'), icon: const Icon(Icons.edit_outlined, size: 20))),
      ]),
      if (connected) ...[BadgeRow(u.uid), GloryRow(u.uid)], const SizedBox(height: 14),
      Row(children: [Text('Lv.${u.level}', style: const TextStyle(fontSize: 12, color: C.gold)), const SizedBox(width: 8), Expanded(child: LinearProgressIndicator(value: u.levelProgress, color: C.gold, backgroundColor: C.line, borderRadius: BorderRadius.circular(6))), const SizedBox(width: 8), Text('Lv.${u.level + 1}', style: const TextStyle(fontSize: 12, color: C.muted))]), const SizedBox(height: 16),
      Panel(
        gradient: C.royal, onTap: () => context.push('/wallet'),
        child: Row(children: [Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(connected ? t.purchasedCoins : t.coins, style: const TextStyle(fontSize: 12)), Amount(w.i('coins'), size: 18)])), Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(connected ? t.eligibleEarnings : t.diamonds, style: const TextStyle(fontSize: 12)), Amount(w.i('diamonds'), diamond: true, size: 18)])), const Icon(Icons.chevron_right)]),
      ),
      if (connected) Padding(padding: const EdgeInsets.only(top: 10), child: Row(children: [
        for (final (i, (icon, name, open)) in [
          (Icons.mic, t.myRoom, () => unawaited(sheet<void>(context, const OpenMyRoom()))), (Icons.backpack, t.bag, () => unawaited(context.push('/bag'))),
          (Icons.account_balance_wallet, t.wallet, () => unawaited(context.push('/wallet'))), (Icons.storefront, t.store, () => unawaited(context.push('/store'))),
        ].indexed) ...[
          if (i > 0) const SizedBox(width: 8),
          Expanded(child: Panel(padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 12), onTap: open, child: Column(children: [Icon(icon, color: C.gold), const SizedBox(height: 6), FittedBox(child: Text(name, maxLines: 1, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600)))]))),
        ],
      ])),
      if (connected) GiftWall(u.uid),
      const SizedBox(height: 10),
      if (!connected) ...[
        if (u.familyId.isNotEmpty) row(Icons.diversity_3, t.myFamily, '/family/${u.familyId}') else row(Icons.diversity_3, t.families, '/families'),
      row(Icons.redeem, t.rewards, '/rewards'), if (!ref.watch(playBuildProvider)) row(Icons.storefront_outlined, t.sellers, '/sellers'), row(Icons.mic_external_on_outlined, t.hostCenter, '/host'),
      ],
      if (connected) ...[row(Icons.workspace_premium_outlined, t.vipTitle, '/vip'), row(Icons.auto_awesome_mosaic_outlined, t.moments, '/moments?person=${u.uid}'), if (!ref.watch(playBuildProvider)) row(Icons.point_of_sale, t.sellerPanel, '/seller')],
      if (connected) ...[row(Icons.group_outlined, t.friends, '/friends'), row(Icons.diversity_3, t.families, '/families'), row(Icons.mic_external_on_outlined, t.hostCenter, '/host'), row(Icons.support_agent, t.support, '/support'), row(Icons.flag_outlined, t.myReports, '/reports')],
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
  late String _gender = _u.gender.isEmpty ? 'unspecified' : _u.gender, _country = _u.country, _photo = _u.photo, _cover = _u.cover;
  @override
  void dispose() {
    for (final c in [_name, _user, _bio]) {
      c.dispose();
    }
    super.dispose();
  }

  /// Sends a picture now; it shows to others once the profile is saved.
  Future<void> _choose(void Function(String url) use) => run(context, () async {
    final bytes = await ref.read(choosePicture)();
    if (bytes == null) return;
    final url = await ref.read(roomsApi).picture(bytes);
    if (mounted) setState(() => use(url));
  });

  @override
  Widget build(BuildContext context) {
    final t = context.t, connected = ref.watch(connectedProvider);
    return MehfilPage(
      title: t.editProfile,
      body: ListView(padding: const EdgeInsets.all(16), children: [
        if (connected) ...[
          Section(t.profileCover, trailing: _cover.isEmpty ? null : TextButton(onPressed: () => setState(() => _cover = ''), child: Text(t.remove))),
          Semantics(button: true, label: t.profileCover, child: GestureDetector(
            onTap: () => _choose((url) => _cover = url),
            child: ClipRRect(borderRadius: BorderRadius.circular(18), child: SizedBox(height: 120, child: Stack(fit: StackFit.expand, children: [Photo(_cover, cacheWidth: 1000, missing: const _PlainCover()), const Center(child: _Camera())]))),
          )),
          const SizedBox(height: 16),
        ],
        Center(child: Semantics(button: true, label: t.choosePhoto, child: GestureDetector(
          onTap: () => connected ? _choose((url) => _photo = url) : run(context, () async {
            final f = await pickPhoto(max: 640);
            if (f == null) return;
            final url = await ref.read(uploaderProvider).upload('avatars/${_u.uid}', f, 'image/jpeg');
            if (mounted) setState(() => _photo = url);
          }),
          child: Stack(children: [Avatar(_photo, name: _u.name, size: 96, ring: C.gold), const PositionedDirectional(end: 0, bottom: 0, child: _Camera())]),
        ))),
        if (connected && _photo.isNotEmpty) Center(child: TextButton(onPressed: () => setState(() => _photo = ''), child: Text(t.remove))),
        const SizedBox(height: 20),
        TextField(controller: _name, maxLength: 30, decoration: InputDecoration(labelText: t.displayName)), TextField(controller: _user, maxLength: 20, textDirection: TextDirection.ltr, decoration: InputDecoration(labelText: t.username, prefixText: '@')), TextField(controller: _bio, maxLength: 200, maxLines: 3, decoration: InputDecoration(labelText: t.bio)),
        Section(t.gender), Choices(options: {'male': t.male, 'female': t.female, 'other': t.other, 'unspecified': t.notSay}, value: _gender, onChanged: (v) => setState(() => _gender = v)),
        Section(t.country), Choices(options: countries, value: _country, onChanged: (v) => setState(() => _country = v)), const SizedBox(height: 22),
        BusyButton(label: t.save, onPressed: () async {
          final router = GoRouter.of(context), user = _user.text.trim().toLowerCase();
          if (await run(context, () => ref.read(backendProvider).call('updateProfile', {'displayName': _name.text.trim(), 'bio': _bio.text.trim(), 'gender': _gender, 'country': _country, 'photoUrl': _photo, if (connected) 'coverUrl': _cover, if (user != _u.username) 'username': user}), done: t.saved)) router.pop();
        }),
      ]),
    );
  }
}

class _Camera extends StatelessWidget {
  const _Camera();
  @override
  Widget build(BuildContext context) => const CircleAvatar(radius: 15, backgroundColor: C.gold, child: Icon(Icons.camera_alt, size: 16, color: C.ink));
}
