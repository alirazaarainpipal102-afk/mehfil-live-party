import 'dart:async';

import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_svg/flutter_svg.dart';
import 'package:intl/intl.dart' hide TextDirection;
import 'package:material_ui/material_ui.dart';

import '../l10n/gen/app_localizations.dart';
import 'models.dart';
import 'providers.dart';
import 'services.dart';
import 'theme.dart';

extension Ctx on BuildContext {
  L get t => L.of(this);
  bool get urdu => Localizations.localeOf(this).languageCode == 'ur';
}

String compact(num n) => NumberFormat.compact(locale: 'en').format(n);
String full(num n) => NumberFormat.decimalPattern('en').format(n);
String pkr(int paisa) => 'PKR ${NumberFormat('#,##0.##', 'en').format(paisa / 100)}';
/// Kept left to right inside Urdu text, where "29 Dec, 5:00 AM" would otherwise be shuffled.
String when(DateTime? d) => d == null ? '' : '\u2066${DateFormat(DateUtils.isSameDay(d, DateTime.now()) ? 'h:mm a' : 'd MMM, h:mm a', 'en').format(d)}\u2069';

String friendly(BuildContext c, Object e) {
  if (e is! AppError) return c.t.errorGeneric;
  if (!c.urdu) return e.message;
  return switch (e.code) {
    'offline' => c.t.errorOffline,
    'account_blocked' => c.t.accountSuspended,
    'wrong_room_password' => c.t.errorRoomPassword,
    'invite_only' => c.t.errorRoomInvite,
    'room_not_open' => c.t.errorRoomNotOpen,
    'room_full' => c.t.errorRoomFull,
    'room_exists' => c.t.errorRoomExists,
    'room_banned' => c.t.leftKicked,
    'room_locked' => c.t.leftLocked,
    'rooms_restricted' => c.t.leftBlocked,
    'seat_taken' => c.t.errorSeatTaken,
    'no_free_seat' => c.t.errorNoSeat,
    'seat_locked' => c.t.errorSeatLocked,
    'seat_reserved' => c.t.errorSeatReserved,
    'seats_busy' => c.t.errorSeatsBusy,
    'mic_by_request' || 'mic_by_invite' => c.t.micChosen,
    'muted_by_moderator' => c.t.errorMutedByModerator,
    'chat_muted' => c.t.errorChatMuted,
    'words_not_allowed' => c.t.errorWords,
    'insufficient_balance' => c.t.errorCoins,
    'price_changed' => c.t.errorPrice,
    'not_eligible' => c.t.levelLocked,
    'already_owned' => c.t.errorOwned,
    'lower_level' => c.t.levelLower,
    'not_renewable' => c.t.levelOwned,
    'item_expired' => c.t.errorItemExpired,
    'payments_off' => c.t.rechargeClosed,
    'withdrawals_off' => c.t.payoutsClosed,
    'trading_off' => c.t.tradingClosed,
    'reference_used' => c.t.errorReferenceUsed,
    'too_many_orders' => c.t.errorManyOrders,
    'expired' => c.t.orderExpired,
    'play_unavailable' => c.t.errorPlay,
    'purchase_invalid' => c.t.errorPurchase,
    'other_account' => c.t.errorOtherAccount,
    'file_used' => c.t.errorPictureUsed,
    'complaint_open' => c.t.errorComplaintOpen,
    'too_late' => c.t.errorTooLate,
    'gifts_closed' => c.t.giftsClosed,
    'not_in_room' => c.t.errorNotInRoom,
    'already_reported' => c.t.errorReported,
    'own_account' => c.t.errorReportSelf,
    'too_many_tickets' => c.t.errorManyTickets,
    'ticket_closed' => c.t.errorTicketClosed,
    'not_an_image' || 'attachment_missing' => c.t.errorPicture,
    'picture_too_large' => c.t.errorPictureLarge,
    'yourself' => c.t.errorYourself,
    'you_blocked' => c.t.youBlocked,
    'contact_refused' => c.t.errorContact,
    'wait_for_reply' => c.t.chatWait,
    'pictures_later' => c.t.errorPicturesLater,
    'messaging_restricted' => c.t.errorMessaging,
    'family_name_taken' => c.t.errorFamilyName,
    'in_family' => c.t.errorInFamily,
    'family_full' => c.t.errorFamilyFull,
    'family_invite_only' => c.t.errorFamilyInvite,
    'family_refused' => c.t.errorFamilyRefused,
    'family_suspended' => c.t.familySuspended,
    'family_request_gone' => c.t.errorRequestGone,
    'owner_must_hand_over' => c.t.errorHandOver,
    'not_in_family' => c.t.errorNotInFamily,
    'family_elders_only' => c.t.errorEldersOnly,
    'family_owner_only' => c.t.errorOwnerOnly,
    'family_room_exists' => c.t.errorFamilyRoom,
    'checked_in' => c.t.errorCheckedIn,
    'task_open' => c.t.errorTaskOpen,
    'task_collected' => c.t.errorTaskCollected,
    'not_allowed_on_person' => c.t.errorNotOnPerson,
    'game_closed' => c.t.errorGameClosed,
    'at_a_table' => c.t.errorAtTable,
    'game_started' => c.t.errorGameStarted,
    'game_full' => c.t.errorTableFull,
    'few_players' => c.t.errorFewPlayers,
    'few_questions' => c.t.errorFewQuestions,
    'not_table_host' => c.t.errorNotTableHost,
    'not_at_table' || 'game_not_running' => c.t.gameOver,
    'illegal_move' => c.t.errorMove,
    'friends_only' => c.t.errorFriendsOnly,
    'room_table' => c.t.gamesRoomHint,
    'box_closed' => c.t.boxClosed,
    'few_points' => c.t.errorFewPoints,
    'round_over' => c.t.errorRoundOver,
    'round_limit' => c.t.errorRoundLimit,
    'microphone' => c.t.voiceNoMic,
    'wrong_code' => c.t.errorCode,
    'username_taken' => c.t.errorUsername,
    'withdrawal_open' => c.t.errorWithdrawalOpen,
    'needs_approval' => c.t.stAdmin,
    'unauthenticated' => c.t.errorSignIn,
    'permission-denied' => c.t.errorNotAllowed,
    'resource-exhausted' || 'too-many-requests' => c.t.errorSlowDown,
    'unavailable' => c.t.errorUnavailable,
    'not-found' => c.t.errorNotFound,
    'already-exists' => c.t.errorAlready,
    'invalid-argument' => c.t.errorInput,
    'failed-precondition' => c.t.errorNotNow,
    _ => c.t.errorGeneric,
  };
}

/// [top]: above the page, where it does not cover a writing line at the bottom.
void toast(BuildContext c, String text, {bool top = false}) {
  if (!top && ModalRoute.of(c) is! PopupRoute) {
    ScaffoldMessenger.of(c)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(text)));
    return;
  }
  // A sheet or dialog covers the bottom of the page, where the usual message appears.
  late final OverlayEntry entry;
  entry = OverlayEntry(builder: (_) => _TopMessage(text, onDone: () => entry.remove()));
  Navigator.of(c, rootNavigator: true).overlay!.insert(entry);
}

class _TopMessage extends StatefulWidget {
  const _TopMessage(this.text, {required this.onDone});
  final String text;
  final VoidCallback onDone;
  @override
  State<_TopMessage> createState() => _TopMessageState();
}

class _TopMessageState extends State<_TopMessage> {
  late final _timer = Timer(const Duration(seconds: 4), widget.onDone);
  @override
  void initState() {
    super.initState();
    _timer;
  }

  @override
  void dispose() {
    _timer.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Positioned(
    top: 0, left: 12, right: 12,
    child: IgnorePointer(child: SafeArea(child: Padding(
      padding: const EdgeInsets.only(top: 12),
      child: Material(
        color: Theme.of(context).colorScheme.inverseSurface, borderRadius: BorderRadius.circular(12), elevation: 6,
        child: Padding(padding: const EdgeInsets.all(14), child: Semantics(liveRegion: true, child: Text(widget.text, style: TextStyle(color: Theme.of(context).colorScheme.onInverseSurface)))),
      ),
    ))),
  );
}

/// Runs an operation, shows its error, and reports whether it worked.
Future<bool> run(BuildContext c, Future<void> Function() f, {String? done, bool top = false}) async {
  try {
    await f();
    if (c.mounted && done != null) toast(c, done, top: top);
    return true;
  } catch (e) {
    if (c.mounted) toast(c, friendly(c, e), top: top);
    return false;
  }
}

/// Button that disables itself and shows progress while its action runs.
class BusyButton extends StatefulWidget {
  const BusyButton({super.key, required this.label, required this.onPressed, this.icon, this.outlined = false, this.small = false});
  final String label;
  final IconData? icon;
  final bool outlined, small;
  final Future<void> Function()? onPressed;
  @override
  State<BusyButton> createState() => _BusyButtonState();
}

class _BusyButtonState extends State<BusyButton> {
  bool _busy = false;
  Future<void> _go() async {
    setState(() => _busy = true);
    try {
      await widget.onPressed!();
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final on = _busy || widget.onPressed == null ? null : _go;
    final child = _busy
        ? const SizedBox.square(dimension: 20, child: CircularProgressIndicator(strokeWidth: 2))
        : Row(mainAxisSize: MainAxisSize.min, children: [
            if (widget.icon != null) ...[Icon(widget.icon, size: 18), const SizedBox(width: 8)],
            Flexible(child: Text(widget.label, maxLines: 1, overflow: TextOverflow.ellipsis)),
          ]);
    final size = widget.small ? const Size(48, 40) : null;
    return widget.outlined
        ? OutlinedButton(onPressed: on, style: OutlinedButton.styleFrom(minimumSize: size), child: child)
        : FilledButton(onPressed: on, style: FilledButton.styleFrom(minimumSize: size), child: child);
  }
}

/// Standard page: brand gradient, app bar, safe area.
class MehfilPage extends StatelessWidget {
  const MehfilPage({super.key, this.title, required this.body, this.actions, this.fab, this.bottom});
  final String? title;
  final Widget body;
  final List<Widget>? actions;
  final Widget? fab;
  final PreferredSizeWidget? bottom;
  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: const BoxDecoration(gradient: C.page),
    child: Scaffold(
      backgroundColor: Colors.transparent,
      appBar: title == null ? null : AppBar(title: Text(title!), actions: actions, bottom: bottom),
      floatingActionButton: fab,
      body: SafeArea(child: body),
    ),
  );
}

class Panel extends StatelessWidget {
  const Panel({super.key, required this.child, this.padding = const EdgeInsets.all(16), this.onTap, this.gradient, this.margin = EdgeInsets.zero});
  final Widget child;
  final EdgeInsets padding, margin;
  final VoidCallback? onTap;
  final Gradient? gradient;
  @override
  Widget build(BuildContext context) => Padding(
    padding: margin,
    child: Material(
      color: Colors.transparent,
      child: Ink(
        decoration: BoxDecoration(color: gradient == null ? C.card : null, gradient: gradient, borderRadius: BorderRadius.circular(18)),
        child: InkWell(onTap: onTap, borderRadius: BorderRadius.circular(18), child: Padding(padding: padding, child: child)),
      ),
    ),
  );
}

class Avatar extends ConsumerWidget {
  const Avatar(this.url, {super.key, this.name = '', this.size = 44, this.ring});
  final String url, name;
  final double size;
  final Color? ring;
  static const _tones = [Color(0xFF7B3FF2), Color(0xFFB0476E), Color(0xFF2C7A7B), Color(0xFFB7791F), Color(0xFF4C51BF)];
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final letter = name.trim().isEmpty ? '?' : name.trim().characters.first.toUpperCase();
    final fallback = ColoredBox(
      color: _tones[name.hashCode.abs() % _tones.length],
      child: Center(child: Text(letter, textScaler: TextScaler.noScaling, style: TextStyle(fontSize: size * .42, height: 1.2, fontWeight: FontWeight.w600, color: Colors.white))),
    );
    return Container(
      width: size, height: size,
      padding: ring == null ? null : const EdgeInsets.all(2),
      decoration: ring == null ? null : BoxDecoration(shape: BoxShape.circle, border: Border.all(color: ring!, width: 2)),
      child: ClipOval(child: url.isEmpty ? fallback : Photo(url, cacheWidth: 256, missing: fallback)),
    );
  }
}

/// A photo that fills its place, with [missing] until it is here and when it cannot be loaded.
class Photo extends ConsumerWidget {
  const Photo(this.url, {super.key, this.missing = const SizedBox.shrink(), this.cacheWidth});
  final String url;
  final Widget missing;
  final int? cacheWidth;
  @override
  Widget build(BuildContext context, WidgetRef ref) => url.isEmpty ? missing : Image(
    image: ResizeImage.resizeIfNeeded(cacheWidth, null, ref.watch(photos)(url)), fit: BoxFit.cover, width: double.infinity, height: double.infinity, gaplessPlayback: true, excludeFromSemantics: true,
    frameBuilder: (_, child, frame, now) => frame == null && !now ? missing : child, errorBuilder: (_, _, _) => missing,
  );
}

class Pill extends StatelessWidget {
  const Pill(this.text, {super.key, this.icon, this.gold = false});
  final String text;
  final IconData? icon;
  final bool gold;
  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
    decoration: BoxDecoration(gradient: gold ? C.goldGradient : C.royal, borderRadius: BorderRadius.circular(20)),
    child: Row(mainAxisSize: MainAxisSize.min, children: [
      if (icon != null) Padding(padding: const EdgeInsetsDirectional.only(end: 3), child: Icon(icon, size: 11, color: gold ? C.ink : Colors.white)),
      Text(text, style: TextStyle(fontSize: 10.5, fontWeight: FontWeight.w600, color: gold ? C.ink : Colors.white)),
    ]),
  );
}

class LevelBadges extends StatelessWidget {
  const LevelBadges({super.key, required this.level, this.vip = 0, this.svip = 0});
  final int level, vip, svip;
  @override
  Widget build(BuildContext context) => Row(mainAxisSize: MainAxisSize.min, children: [
    Pill('Lv.$level', icon: Icons.star_rounded),
    if (vip > 0) ...[const SizedBox(width: 4), _MemberTag('vip', vip)],
    if (svip > 0) ...[const SizedBox(width: 4), _MemberTag('svip', svip)],
  ]);
}

/// Only the VIP and SVIP signs, where the level has no room.
class MemberTags extends StatelessWidget {
  const MemberTags({super.key, required this.vip, required this.svip});
  final int vip, svip;
  @override
  Widget build(BuildContext context) => Row(mainAxisSize: MainAxisSize.min, children: [if (svip > 0) _MemberTag('svip', svip), if (vip > 0 && svip > 0) const SizedBox(width: 4), if (vip > 0) _MemberTag('vip', vip)]);
}

/// The emblem of a VIP or SVIP level. [track] is vip or svip.
class LevelEmblem extends StatelessWidget {
  const LevelEmblem(this.track, this.level, {super.key, this.size = 96});
  final String track;
  final int level;
  final double size;
  @override
  Widget build(BuildContext context) => Image.asset('assets/levels/${track}_${level.clamp(1, 10)}.webp', width: size, height: size, filterQuality: FilterQuality.medium, excludeFromSemantics: true);
}

/// The sign beside a member's name: the emblem on a dark plate with a gold edge.
class _MemberTag extends StatelessWidget {
  const _MemberTag(this.track, this.level);
  final String track;
  final int level;
  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsetsDirectional.only(start: 1, end: 7),
    decoration: BoxDecoration(gradient: track == 'svip' ? C.svip : C.vip, borderRadius: BorderRadius.circular(20), border: Border.all(color: C.gold, width: .8)),
    child: Row(mainAxisSize: MainAxisSize.min, children: [
      LevelEmblem(track, level, size: 19), const SizedBox(width: 2),
      Text('${track.toUpperCase()} $level', style: const TextStyle(fontSize: 10.5, fontWeight: FontWeight.w700, color: C.cream)),
    ]),
  );
}

class CoinIcon extends StatelessWidget {
  const CoinIcon({super.key, this.size = 18, this.diamond = false});
  final double size;
  final bool diamond;
  @override
  Widget build(BuildContext context) => SvgPicture.asset('assets/brand/${diamond ? 'diamond' : 'coin'}.svg', width: size, height: size, excludeFromSemantics: true);
}

class Amount extends StatelessWidget {
  const Amount(this.value, {super.key, this.diamond = false, this.size = 14, this.exact = false});
  final int value;
  final bool diamond, exact;
  final double size;
  @override
  Widget build(BuildContext context) => FittedBox(fit: BoxFit.scaleDown, alignment: AlignmentDirectional.centerStart, child: Row(mainAxisSize: MainAxisSize.min, children: [
    CoinIcon(size: size + 4, diamond: diamond),
    const SizedBox(width: 5),
    Text(exact ? full(value) : compact(value), style: TextStyle(fontSize: size, fontWeight: FontWeight.w600, color: diamond ? const Color(0xFF9BE7FF) : C.cream)),
  ]));
}

class GiftArt extends StatelessWidget {
  const GiftArt(this.id, {super.key, this.url = '', this.size = 56});
  final String id, url;
  final double size;
  /// Our own pictures in assets/gifts, drawn by tools/artwork/gifts.py.
  static const builtIn = {
    'balloons', 'biryani', 'bouquet', 'butterfly', 'cake', 'car', 'carriage', 'chai', 'chocolate', 'crown', 'dhol', 'falcon', 'fireworks', 'golden_glory_1',
    'golden_glory_10', 'golden_glory_2', 'golden_glory_3', 'golden_glory_4', 'golden_glory_5', 'golden_glory_6', 'golden_glory_7', 'golden_glory_8', 'golden_glory_9',
    'heart', 'heavy_bike', 'horse', 'jasmine', 'kitten', 'lantern', 'lion', 'lollipop', 'love_letter', 'lucky_box', 'lucky_clover', 'lucky_coin', 'lucky_diamond',
    'lucky_lamp', 'lucky_wheel', 'mango', 'moon', 'palace', 'panda', 'parrot', 'peacock', 'perfume', 'prime_butterfly',
    'prime_car', 'prime_horse', 'prime_jet', 'prime_phoenix', 'prime_ring', 'prime_swans', 'prime_yacht', 'private_jet', 'rickshaw', 'ring', 'rocket', 'rose', 'samosa',
    'sceptre', 'sports_car', 'sunflower', 'swans', 'teddy', 'throne', 'tulip', 'watch', 'yacht',
  };
  @override
  Widget build(BuildContext context) => url.isNotEmpty
      ? CachedNetworkImage(imageUrl: url, width: size, height: size, errorWidget: (_, _, _) => Icon(Icons.card_giftcard, size: size * .8, color: C.gold))
      : SvgPicture.asset('assets/gifts/${builtIn.contains(id) ? id : 'heart'}.svg', width: size, height: size);
}

/// Text written by people: direction follows its own language, not the app's.
class UserText extends StatelessWidget {
  const UserText(this.text, {super.key, this.style, this.maxLines, this.align});
  final String text;
  final TextStyle? style;
  final int? maxLines;
  final TextAlign? align;
  @override
  Widget build(BuildContext context) => Text(
    text, style: style, maxLines: maxLines, textAlign: align, overflow: maxLines == null ? null : TextOverflow.ellipsis,
    textDirection: Bidi.detectRtlDirectionality(text) ? TextDirection.rtl : TextDirection.ltr,
  );
}

class Empty extends StatelessWidget {
  const Empty(this.text, {super.key, this.icon = Icons.nightlight_round, this.action});
  final String text;
  final IconData icon;
  final Widget? action;
  @override
  Widget build(BuildContext context) => Center(
    child: Padding(
      padding: const EdgeInsets.all(32),
      child: Column(mainAxisSize: MainAxisSize.min, children: [
        Icon(icon, size: 44, color: C.line),
        const SizedBox(height: 12),
        Text(text, textAlign: TextAlign.center, style: const TextStyle(color: C.muted)),
        if (action != null) Padding(padding: const EdgeInsets.only(top: 16), child: action),
      ]),
    ),
  );
}

/// Loading, error and data states for a provider value.
class Async<T> extends StatelessWidget {
  const Async(this.value, this.builder, {super.key});
  final AsyncValue<T> value;
  final Widget Function(T) builder;
  @override
  Widget build(BuildContext context) => switch (value) {
    AsyncValue(:final value, hasValue: true) => builder(value as T),
    AsyncValue(hasError: true) => Empty(context.t.errorGeneric, icon: Icons.cloud_off),
    _ => const Center(child: Padding(padding: EdgeInsets.all(24), child: CircularProgressIndicator())),
  };
}

/// Live list from a Firestore stream with built-in empty and error states.
class LiveList extends StatefulWidget {
  const LiveList({super.key, required this.stream, required this.item, required this.empty, this.reverse = false, this.padding = const EdgeInsets.all(16), this.shrink = false, this.controller});
  final Stream<List<Doc>> Function() stream;
  final Widget Function(BuildContext, Doc) item;
  final String empty;
  final bool reverse, shrink;
  final EdgeInsets padding;
  final ScrollController? controller;
  @override
  State<LiveList> createState() => _LiveListState();
}

class _LiveListState extends State<LiveList> {
  late final Stream<List<Doc>> _s = widget.stream();
  @override
  Widget build(BuildContext context) => StreamBuilder(
    stream: _s,
    builder: (c, snap) {
      if (snap.hasError) return Empty(c.t.errorGeneric, icon: Icons.cloud_off);
      if (!snap.hasData) return const Center(child: Padding(padding: EdgeInsets.all(24), child: CircularProgressIndicator()));
      final list = snap.data!;
      if (list.isEmpty) return Empty(widget.empty);
      return ListView.builder(
        controller: widget.controller, reverse: widget.reverse, padding: widget.padding, shrinkWrap: widget.shrink,
        physics: widget.shrink ? const NeverScrollableScrollPhysics() : null,
        itemCount: list.length, itemBuilder: (c, i) => KeyedSubtree(key: ValueKey(list[i].id), child: widget.item(c, list[i])),
      );
    },
  );
}

Future<bool> confirm(BuildContext c, String title, {String? body, String? yes}) async =>
    await showDialog<bool>(
      context: c,
      builder: (d) => AlertDialog(
        title: Text(title),
        content: body == null ? null : Text(body),
        actions: [
          TextButton(onPressed: () => Navigator.pop(d, false), child: Text(c.t.cancel)),
          FilledButton(onPressed: () => Navigator.pop(d, true), child: Text(yes ?? c.t.confirm)),
        ],
      ),
    ) ??
    false;

/// Asks for one line of text.
Future<String?> ask(BuildContext c, String title, {String initial = '', int max = 200, TextInputType? keyboard, bool obscure = false}) {
  final ctl = TextEditingController(text: initial);
  return showDialog<String>(
    context: c,
    builder: (d) => AlertDialog(
      title: Text(title),
      content: TextField(controller: ctl, autofocus: true, maxLength: max, keyboardType: keyboard, obscureText: obscure),
      actions: [
        TextButton(onPressed: () => Navigator.pop(d), child: Text(c.t.cancel)),
        FilledButton(onPressed: () => Navigator.pop(d, ctl.text.trim()), child: Text(c.t.confirm)),
      ],
    ),
  );
}

Future<T?> sheet<T>(BuildContext c, Widget child, {bool tall = false}) => showModalBottomSheet<T>(
  context: c, isScrollControlled: true, useSafeArea: true,
  builder: (s) => Padding(
    padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(s).bottom),
    child: tall ? SizedBox(height: MediaQuery.sizeOf(s).height * .75, child: child) : SingleChildScrollView(child: child),
  ),
);

/// Dropdown-free choice row used by forms.
class Choices extends StatelessWidget {
  const Choices({super.key, required this.options, required this.value, required this.onChanged});
  final Map<String, String> options;
  final String value;
  final ValueChanged<String> onChanged;
  @override
  Widget build(BuildContext context) => Wrap(spacing: 8, runSpacing: 4, children: [
    for (final e in options.entries)
      ChoiceChip(
        label: Text(e.value, style: TextStyle(color: value == e.key ? C.ink : Colors.white, fontWeight: FontWeight.w500)),
        selected: value == e.key, onSelected: (_) => onChanged(e.key),
      ),
  ]);
}

class Section extends StatelessWidget {
  const Section(this.title, {super.key, this.trailing});
  final String title;
  final Widget? trailing;
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(top: 20, bottom: 10),
    child: Row(children: [Expanded(child: Text(title, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600))), ?trailing]),
  );
}
