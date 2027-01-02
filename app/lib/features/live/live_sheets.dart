import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/models.dart';
import '../../core/providers.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../help/help_api.dart' show choosePicture;
import '../help/reports.dart';
import '../membership/look.dart';
import 'gifts.dart';
import 'live_api.dart';
import 'live_room.dart';
import 'rooms_home.dart' show seatRules, visibilities;

typedef RoomRef = NotifierProvider<LiveRoom, LiveState>;

/// A person in the room, with what I may do. The server checks every action again.
class LivePersonSheet extends ConsumerWidget {
  const LivePersonSheet({super.key, required this.room, required this.person});
  final RoomRef room;
  final Person person;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t, st = ref.watch(room), my = ref.watch(myUid), r = st.room;
    if (r == null) return const SizedBox(height: 80);
    final id = person.id, owner = r.hostId == my, moderator = r.d.l('coHosts').contains(id), seat = st.seatOf(id);
    // The owner stands above moderators, and moderators above everybody else.
    final may = id != my && id != r.hostId && (owner || (r.manages(my) && !moderator));
    final ctl = ref.read(room.notifier), api = ref.read(roomsApi);
    Widget btn(IconData i, String label, Future<Object?> Function() f, {bool danger = false}) => ActionChip(
      avatar: Icon(i, size: 18, color: danger ? C.danger : C.violet), label: Text(label),
      onPressed: () async {
        final nav = Navigator.of(context);
        if (await run(context, f, done: t.done) && context.mounted) nav.pop();
      },
    );
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 0, 20, 28),
      child: Column(mainAxisSize: MainAxisSize.min, children: [
        FramedAvatar(person.photo, frame: person.frame, name: person.name, size: 84, ring: C.gold), const SizedBox(height: 10),
        NameTag(url: person.wear('name_tag'), height: 56, child: MemberName(person.name, vip: person.vip, svip: person.svip, on: person.goldName, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600))),
        Text('ID ${person.publicId}', style: const TextStyle(color: C.muted, fontSize: 12)),
        if (id == r.hostId || moderator) Padding(padding: const EdgeInsets.only(top: 6), child: Pill(id == r.hostId ? t.host : t.moderator, gold: true)),
        if (person.vip > 0 || person.svip > 0) Padding(padding: const EdgeInsets.only(top: 6), child: LevelBadges(level: person.level, vip: person.vip, svip: person.svip)),
        if (seat != null) Padding(padding: const EdgeInsets.only(top: 8), child: Wrap(alignment: WrapAlignment.center, crossAxisAlignment: WrapCrossAlignment.center, spacing: 8, children: [Text(t.receivedHere, style: const TextStyle(fontSize: 12, color: C.muted)), Amount(seat.gifts, size: 13)])),
        BadgeRow(id), GloryRow(id), const SizedBox(height: 16),
        if (id != my) Padding(padding: const EdgeInsets.only(bottom: 10), child: FilledButton.icon(
          onPressed: () { final nav = Navigator.of(context); nav.pop(); unawaited(sheet<void>(nav.context, LiveGifts(roomId: r.id, people: {id: person}, to: id))); },
          icon: const Icon(Icons.card_giftcard, size: 18), label: Text(t.sendGift),
        )),
        if (may) Wrap(spacing: 8, runSpacing: 4, alignment: WrapAlignment.center, children: [
          if (seat != null) ...[
            btn(seat.hostMuted ? Icons.mic : Icons.mic_off, seat.hostMuted ? t.allowMic : t.mute, () => ctl.seat({'action': seat.hostMuted ? 'unmute_user' : 'mute_user', 'userId': id})),
            btn(Icons.event_seat, t.removeFromSeat, () => ctl.seat({'action': 'remove', 'userId': id})),
          ] else
            btn(Icons.mic_external_on, t.inviteToMic, () => ctl.seat({'action': 'invite', 'userId': id})),
          btn(Icons.speaker_notes_off_outlined, t.stopChat, () => api.person(r.id, id, 'mute_chat')),
          btn(Icons.speaker_notes_outlined, t.allowChat, () => api.person(r.id, id, 'unmute_chat')),
          if (owner) btn(Icons.shield_outlined, moderator ? t.removeModerator : t.makeModerator, () => api.person(r.id, id, moderator ? 'remove_moderator' : 'make_moderator')),
          btn(Icons.logout, t.kick, () => api.person(r.id, id, 'kick'), danger: true),
          ActionChip(avatar: const Icon(Icons.block, size: 18, color: C.danger), label: Text(t.ban), onPressed: () async {
            final nav = Navigator.of(context);
            if (!await confirm(context, t.banTitle(person.name)) || !context.mounted) return;
            if (await run(context, () => api.person(r.id, id, 'ban'), done: t.done) && context.mounted) nav.pop();
          }),
        ]),
        if (id != my) Wrap(alignment: WrapAlignment.center, children: [
          TextButton.icon(onPressed: () { final router = GoRouter.of(context); Navigator.pop(context); unawaited(router.push('/user/$id')); }, icon: const Icon(Icons.person_outline, size: 18), label: Text(t.profile)),
          TextButton.icon(onPressed: () => openReport(context, ReportedPerson(id, roomId: r.id)), icon: const Icon(Icons.flag_outlined, size: 18), label: Text(t.report)),
        ]),
      ]),
    );
  }
}

/// A list loaded once when the sheet opens, with its own error and empty states.
class _Loaded<T> extends StatefulWidget {
  const _Loaded({required this.load, required this.item, required this.empty});
  final Future<List<T>> Function() load;
  final Widget Function(BuildContext, T, VoidCallback reload) item;
  final String empty;
  @override
  State<_Loaded<T>> createState() => _LoadedState<T>();
}

class _LoadedState<T> extends State<_Loaded<T>> {
  late Future<List<T>> _f = widget.load();
  void _reload() => setState(() => _f = widget.load());
  @override
  Widget build(BuildContext context) => FutureBuilder(
    future: _f,
    builder: (c, s) {
      if (s.hasError) return Empty(friendly(c, s.error!), icon: Icons.cloud_off, action: FilledButton(onPressed: _reload, child: Text(c.t.retry)));
      if (!s.hasData) return const Center(child: CircularProgressIndicator());
      return s.data!.isEmpty ? Empty(widget.empty) : ListView(children: [for (final x in s.data!) widget.item(c, x, _reload)]);
    },
  );
}

class PeopleSheet extends ConsumerWidget {
  const PeopleSheet({super.key, required this.id, required this.onTap});
  final String id;
  final void Function(Person) onTap;
  @override
  Widget build(BuildContext context, WidgetRef ref) => _Loaded<Json>(
    empty: context.t.noOne, load: () => ref.read(roomsApi).people(id),
    item: (c, m, _) {
      final p = Person.of(m['person']), role = m['role'];
      return ListTile(
        leading: FramedAvatar(p.photo, frame: p.frame, name: p.name), title: MemberName(p.name, vip: p.vip, svip: p.svip, on: p.goldName), subtitle: Align(alignment: AlignmentDirectional.centerStart, child: LevelBadges(level: p.level, vip: p.vip, svip: p.svip)),
        trailing: m['hidden'] == true ? Pill(c.t.hiddenNow, icon: Icons.visibility_off_outlined) : role == 'member' ? null : Pill(role == 'owner' ? c.t.host : c.t.moderator, gold: true), onTap: () => onTap(p),
      );
    },
  );
}

class MicRequestsSheet extends ConsumerWidget {
  const MicRequestsSheet({super.key, required this.room});
  final RoomRef room;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final list = ref.watch(room.select((s) => s.requests)), t = context.t;
    if (list.isEmpty) return Empty(t.noOne);
    Widget answer(Person p, String action, String label, IconData icon, Color color) =>
        IconButton(tooltip: label, onPressed: () => run(context, () => ref.read(room.notifier).seat({'action': action, 'userId': p.id})), icon: Icon(icon, color: color));
    return ListView(children: [
      for (final p in list)
        ListTile(
          leading: Avatar(p.photo, name: p.name), title: Text(p.name, maxLines: 1, overflow: TextOverflow.ellipsis),
          trailing: Row(mainAxisSize: MainAxisSize.min, children: [answer(p, 'decline', t.decline, Icons.close, C.danger), answer(p, 'accept', t.accept, Icons.check, C.ok)]),
        ),
    ]);
  }
}

class LiveSettings extends ConsumerWidget {
  const LiveSettings({super.key, required this.room});
  final RoomRef room;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.t, r = ref.watch(room.select((s) => s.room)), api = ref.read(roomsApi);
    if (r == null) return const SizedBox(height: 80);
    final owner = r.hostId == ref.watch(myUid), layouts = ref.watch(layoutsProvider).value ?? const <int>[], rule = r.d.s('seatPermission');
    Future<void> up(Json change) => run(context, () => api.update(r.id, change), done: t.saved);
    Widget picture(String key, IconData icon, String name) {
      final now = r.d.s(key);
      return ListTile(
        leading: Icon(icon), title: Text(name), subtitle: Text(t.choosePhoto),
        trailing: now.isEmpty ? null : Row(mainAxisSize: MainAxisSize.min, children: [
          ClipRRect(borderRadius: BorderRadius.circular(8), child: SizedBox(width: 44, height: 44, child: Photo(now, cacheWidth: 128, missing: const ColoredBox(color: C.line)))),
          IconButton(tooltip: t.remove, onPressed: () => up({key: ''}), icon: const Icon(Icons.close, size: 18)),
        ]),
        onTap: () => run(context, () async {
          final bytes = await ref.read(choosePicture)();
          if (bytes == null) return;
          await api.update(r.id, {key: await api.picture(bytes)});
          if (context.mounted) toast(context, t.saved);
        }),
      );
    }

    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 0, 16, 24),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        picture('coverUrl', Icons.image_outlined, t.roomCover), picture('backgroundUrl', Icons.wallpaper, t.roomBackground),
        ListTile(leading: const Icon(Icons.campaign_outlined), title: Text(t.announcement), subtitle: Text(r.announcement, maxLines: 1, overflow: TextOverflow.ellipsis), onTap: () async {
          final v = await ask(context, t.announcement, initial: r.announcement, max: 500);
          if (v != null && context.mounted) await up({'announcement': v});
        }),
        ListTile(leading: const Icon(Icons.person_add_alt), title: Text(t.invitePerson), onTap: () async {
          final n = int.tryParse(await ask(context, t.invitePerson, max: 12, keyboard: TextInputType.number) ?? '');
          if (n != null && context.mounted) await run(context, () => api.invite(r.id, n), done: t.inviteSent);
        }),
        ListTile(leading: const Icon(Icons.person_off_outlined), title: Text(t.keptOut), onTap: () => sheet<void>(context, _Loaded<Person>(
          empty: t.noOne, load: () => api.banned(r.id),
          item: (c, p, reload) => ListTile(leading: Avatar(p.photo, name: p.name), title: Text(p.name, maxLines: 1, overflow: TextOverflow.ellipsis), trailing: TextButton(onPressed: () async { if (await run(c, () => api.person(r.id, p.id, 'unban'), done: c.t.done)) reload(); }, child: Text(c.t.unban))),
        ), tall: true)),
        if (owner) ...[
          ListTile(leading: const Icon(Icons.edit_outlined), title: Text(t.roomTitle), subtitle: Text(r.title, maxLines: 1, overflow: TextOverflow.ellipsis), onTap: () async {
            final v = await ask(context, t.roomTitle, initial: r.title, max: 60);
            if (v != null && v.isNotEmpty && context.mounted) await up({'title': v});
          }),
          ListTile(leading: const Icon(Icons.lock_outline), title: Text(t.privacy), subtitle: Text(visibilities(context)[r.d.s('visibility')] ?? ''), onTap: () async {
            final v = await showDialog<String>(context: context, builder: (d) => SimpleDialog(title: Text(t.privacy), children: [
              for (final e in visibilities(context).entries) SimpleDialogOption(onPressed: () => Navigator.pop(d, e.key), child: Text(e.value)),
            ]));
            if (v == null || !context.mounted) return;
            final pw = v == 'password' ? await ask(context, t.passwordRule, max: 20) : null;
            if ((v == 'password' && (pw ?? '').isEmpty) || !context.mounted) return;
            await up({'visibility': v, 'password': ?pw});
          }),
          ListTile(leading: const Icon(Icons.event_seat_outlined), title: Text(t.micSeats), subtitle: Choices(options: {for (final n in {...layouts, r.seatCount}.toList()..sort()) '$n': t.micsAndHost('${n - 1}')}, value: '${r.seatCount}', onChanged: (v) => up({'seatCount': int.parse(v)}))),
          ListTile(leading: const Icon(Icons.mic_none), title: Text(t.micPermission), subtitle: Choices(options: seatRules(context), value: rule, onChanged: (v) => up({'seatPermission': v}))),
          ListTile(leading: const Icon(Icons.power_settings_new, color: C.danger), title: Text(t.closeRoom, style: const TextStyle(color: C.danger)), onTap: () async {
            final nav = Navigator.of(context);
            if (!await confirm(context, t.closeRoomTitle) || !context.mounted) return;
            if (await run(context, () => api.close(r.id)) && context.mounted) nav.pop();
          }),
        ],
      ]),
    );
  }
}
