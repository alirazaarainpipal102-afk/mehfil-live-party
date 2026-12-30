import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/models.dart';
import '../../core/providers.dart';
import '../../core/services.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../help/help_widgets.dart';
import '../money/money.dart' show inOrder;
import 'look.dart';
import 'membership_api.dart';

/// VIP and SVIP: what each level gives, what it asks for, and joining or renewing.
class LevelsScreen extends ConsumerStatefulWidget {
  const LevelsScreen({super.key});
  @override
  ConsumerState<LevelsScreen> createState() => _LevelsScreenState();
}

class _LevelsScreenState extends ConsumerState<LevelsScreen> {
  String _track = 'vip';

  /// One request id for each level until it is bought, so trying again after a lost answer never charges twice.
  final _ids = <String, String>{};

  Future<void> _reload() async {
    ref.invalidate(levelsProvider);
    try {
      await ref.read(levelsProvider.future);
    } catch (_) {} // The page shows the error itself.
  }

  Future<void> _join(Doc l, Doc? mine) async {
    final t = context.t, renew = l.s('state') == 'renew', key = '$_track ${l.id}', track = _track;
    final body = [t.levelCost(inOrder(full(l.i('priceCoins'))), l.i('durationDays')), if (!renew && mine != null) t.levelHigher].join('\n\n');
    if (!await confirm(context, l.s('name'), body: body, yes: renew ? t.renew : t.join) || !mounted) return;
    var refused = false;
    final ok = await run(context, () async {
      try {
        await ref.read(membershipApi).join(track, l, _ids[key] ??= newRequestId());
      } on AppError catch (e) {
        refused = !const {'offline', 'unavailable'}.contains(e.code);
        rethrow;
      }
    }, done: t.levelDone);
    // A clear refusal ends the request; after a lost answer the same one is sent again.
    if (ok || refused) _ids.remove(key);
    if (mounted) ok ? refreshMine(ref) : ref.invalidate(levelsProvider);
  }

  Future<void> _hide(bool on) async {
    await run(context, () => ref.read(membershipApi).hideEntry(on));
    if (mounted) ref.invalidate(levelsProvider);
  }

  @override
  Widget build(BuildContext context) {
    final t = context.t;
    return MehfilPage(
      title: t.vipTitle,
      body: Refreshed(value: ref.watch(levelsProvider), reload: _reload, builder: (s) {
        final l = s.ladders[_track]!, name = _track.toUpperCase(), mine = l.mine;
        return ListView(padding: const EdgeInsets.all(16), children: [
          Choices(options: const {'vip': 'VIP', 'svip': 'SVIP'}, value: _track, onChanged: (v) => setState(() => _track = v)), const SizedBox(height: 12),
          _Mine(track: _track, emblems: l.emblems, title: mine == null ? t.levelNone(name) : mine.s('name'), level: mine?.i('level') ?? 0, until: mine == null ? null : t.levelUntil(dayOf(mine, 'endsAt')),
            // A switch of my own: it only works while the level gives it.
            hidden: mine != null && Doc('', mine.m('privileges')).b('invisibleEntry') ? s.hidden : null, onHide: _hide),
          const SizedBox(height: 14),
          if (l.levels.isEmpty) Padding(padding: const EdgeInsets.only(bottom: 14), child: Text(t.levelsClosed(name), textAlign: TextAlign.center, style: const TextStyle(color: C.muted))),
          _Emblems(_track, mine?.i('level') ?? 0, l.emblems, all: l.levels.isEmpty),
          const SizedBox(height: 14),
          for (final x in l.levels) _LevelCard(x, track: _track, emblems: l.emblems, spent: s.spent, onJoin: () => _join(x, mine)),
        ]);
      }),
    );
  }
}

/// A dark plate with a thin gold edge.
class _Luxury extends StatelessWidget {
  const _Luxury({required this.track, required this.child, this.margin});
  final String track;
  final Widget child;
  final EdgeInsets? margin;
  @override
  Widget build(BuildContext context) => Moving(seconds: 4, builder: (context, t, child) => Container(
    margin: margin, padding: const EdgeInsets.all(1.4),
    // Light runs along the gold edge.
    decoration: BoxDecoration(gradient: SweepGradient(colors: const [Color(0xFFC98A1B), Color(0xFFF3C04B), Color(0xFFFFFFFF), Color(0xFFF3C04B), Color(0xFFC98A1B), Color(0xFF8A5A10), Color(0xFFC98A1B)], transform: GradientRotation(t * 6.28318)), borderRadius: BorderRadius.circular(20), boxShadow: const [BoxShadow(color: Color(0x33F3C04B), blurRadius: 18, offset: Offset(0, 4))]),
    child: child,
  ), child: Container(padding: const EdgeInsets.all(14), decoration: BoxDecoration(gradient: track == 'svip' ? C.svip : C.vip, borderRadius: BorderRadius.circular(19)), child: child));
}

class _GoldText extends StatelessWidget {
  const _GoldText(this.text, {required this.size});
  final String text;
  final double size;
  @override
  Widget build(BuildContext context) => ShaderMask(blendMode: BlendMode.srcIn, shaderCallback: C.goldGradient.createShader, child: Text(text, style: TextStyle(fontSize: size, fontWeight: FontWeight.w700, color: Colors.white)));
}

/// What I hold now. Without a level, the highest emblem shows what there is to reach.
class _Mine extends StatelessWidget {
  const _Mine({required this.track, required this.emblems, required this.title, required this.level, this.until, this.hidden, required this.onHide});

  /// Whether I come in unannounced; null when the level does not give it.
  final bool? hidden;
  final ValueChanged<bool> onHide;
  final String track, title;
  final List<String> emblems;
  final int level;
  final String? until;
  @override
  Widget build(BuildContext context) => _Luxury(
    track: track,
    child: Column(children: [
      MovingEmblem(track, level == 0 ? 10 : level, urls: emblems, size: 250, rays: true), const SizedBox(height: 6),
      Text(title, textAlign: TextAlign.center, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700, color: C.cream)),
      if (until != null) Text(until!, textAlign: TextAlign.center, style: const TextStyle(fontSize: 12.5, color: C.cream)),
      if (hidden case final on?) Material(color: Colors.transparent, child: SwitchListTile(
        contentPadding: const EdgeInsets.only(top: 6), value: on, onChanged: onHide, secondary: const Icon(Icons.visibility_off_outlined, color: C.gold),
        title: Text(context.t.hiddenEntry, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600)), subtitle: Text(context.t.hiddenEntryNote, style: const TextStyle(fontSize: 12, color: C.cream)),
      )),
    ]),
  );
}

/// All ten emblems, in one row, or all at once with [all]; touching one shows it large.
class _Emblems extends StatelessWidget {
  const _Emblems(this.track, this.mine, this.emblems, {required this.all});
  final bool all;
  final String track;
  final int mine;
  final List<String> emblems;
  @override
  Widget build(BuildContext context) => all
      ? Wrap(alignment: WrapAlignment.center, runSpacing: 6, children: [for (var n = 1; n <= 10; n++) _one(context, n, 100)])
      : SizedBox(height: 84, child: ListView(scrollDirection: Axis.horizontal, children: [for (var n = 1; n <= 10; n++) _one(context, n, 76)]));

  Widget _one(BuildContext context, int n, double size) => Semantics(
      button: true, label: '${track.toUpperCase()} $n',
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: () => sheet<void>(context, Padding(padding: const EdgeInsets.fromLTRB(20, 0, 20, 28), child: Center(heightFactor: 1, child: MovingEmblem(track, n, urls: emblems, size: 300, rays: true)))),
        child: Container(
          margin: const EdgeInsetsDirectional.only(end: 6), padding: const EdgeInsets.all(3),
          decoration: BoxDecoration(borderRadius: BorderRadius.circular(16), border: Border.all(color: n == mine ? C.gold : Colors.transparent)),
          child: size > 80 ? MovingEmblem(track, n, urls: emblems, size: size) : LevelEmblem(track, n, size: size),
        ),
      ),
    );
}

class _LevelCard extends StatelessWidget {
  const _LevelCard(this.l, {required this.track, required this.emblems, required this.spent, required this.onJoin});
  final Doc l;
  final List<String> emblems;
  final String track;
  final int spent;
  final Future<void> Function() onJoin;
  @override
  Widget build(BuildContext context) {
    final t = context.t, state = l.s('state'), p = Doc('', l.m('privileges')), regular = l.i('regularPriceCoins');
    Widget line(Widget icon, String text, {Color? color}) => Padding(padding: const EdgeInsets.only(top: 8), child: Row(children: [SizedBox(width: 34, child: Center(child: icon)), const SizedBox(width: 10), Expanded(child: Text(text, style: TextStyle(fontSize: 13.5, color: color)))]));
    Widget sign(IconData i, [Color c = C.violet]) => Icon(i, size: 20, color: c);
    // What the level puts in the bag, large enough to see it move. A touch shows it in use.
    final items = [for (final (key, kind, label) in [('frame', 'frames', t.frame), ('entrance', 'entrances', t.entrance), ('bubble', 'bubbles', t.bubble), ('badge', 'badges', t.badge)]) if (l.data[key] is Map) Expanded(child: InkWell(
      borderRadius: BorderRadius.circular(14), onTap: () => sheet<void>(context, _Large(Doc('', l.m(key)), kind)),
      child: Column(children: [LayoutBuilder(builder: (_, box) => DecorArt(Doc('', l.m(key)), kind, size: box.maxWidth.clamp(40, 92))), const SizedBox(height: 4), Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11.5, color: C.cream))]),
    ))];
    final missing = [for (final m in l.data['missing'] as List? ?? const []) Doc('', Map<String, dynamic>.from(m as Map))];
    return _Luxury(
      track: track, margin: const EdgeInsets.only(bottom: 12),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          MovingEmblem(track, l.i('level'), urls: emblems, size: 104), const SizedBox(width: 12),
          Expanded(child: _GoldText(l.s('name'), size: 20)), const SizedBox(width: 8),
          Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
            Amount(l.i('priceCoins'), exact: true, size: 15),
            if (l.i('priceCoins') != regular) Text(inOrder(full(regular)), style: const TextStyle(fontSize: 12, color: C.muted, decoration: TextDecoration.lineThrough)),
            Text(t.forDays(l.i('durationDays')), style: const TextStyle(fontSize: 12, color: C.muted)),
          ]),
        ]),
        if (items.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 12, bottom: 4), child: Row(crossAxisAlignment: CrossAxisAlignment.start, spacing: 6, children: items)),
        if (p.b('goldName')) line(sign(Icons.text_fields, levelColor(track, l.i('level'))), t.levelColorName),
        if (p.b('listFirst')) line(sign(Icons.vertical_align_top), t.givesFirst),
        if (p.b('enterFullRooms')) line(sign(Icons.meeting_room_outlined), t.givesFullRooms),
        if (p.i('extraModerators') > 0) line(sign(Icons.shield_outlined), t.givesModerators(p.i('extraModerators'))),
        if (p.b('invisibleEntry')) line(sign(Icons.visibility_off_outlined, C.gold), t.givesInvisible),
        if (p.b('kickProtection')) line(sign(Icons.gpp_good_outlined, C.gold), t.givesNoKick),
        if (p.b('globalEntryBanner')) line(sign(Icons.campaign_outlined, C.gold), t.givesBanner),
        for (final m in missing) line(sign(Icons.lock_outline, C.danger), switch (m.s('need')) {
          'coins_spent' => t.needCoins(inOrder(full(m.i('coins'))), inOrder(full(spent))),
          'previous_level' => t.needLevel('${track.toUpperCase()} ${m.i('level')}'),
          'vip_level' => t.needLevel('VIP ${m.i('level')}'), _ => t.needGlory,
        }, color: C.muted),
        const SizedBox(height: 12),
        switch (state) {
          'open' || 'renew' => Align(alignment: AlignmentDirectional.centerEnd, child: BusyButton(small: true, label: state == 'renew' ? t.renew : t.join, onPressed: onJoin)),
          'owned' => Text(t.levelOwned, style: const TextStyle(fontSize: 12.5, color: C.muted)),
          'lower' => Text(t.levelLower, style: const TextStyle(fontSize: 12.5, color: C.muted)),
          _ => Text(t.levelLocked, style: const TextStyle(fontSize: 12.5, color: C.muted)),
        },
      ]),
    );
  }
}

/// One piece of a level, large and in use.
class _Large extends ConsumerWidget {
  const _Large(this.item, this.kind);
  final Doc item;
  final String kind;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final u = ref.watch(me);
    return Padding(padding: const EdgeInsets.fromLTRB(20, 0, 20, 28), child: Column(mainAxisSize: MainAxisSize.min, children: [
      TryOn(item, kind, name: u.name, photo: u.photo), const SizedBox(height: 8), Text(item.s('name'), textAlign: TextAlign.center, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600)),
    ]));
  }
}
