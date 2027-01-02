import 'package:cloud_firestore/cloud_firestore.dart';

typedef Json = Map<String, dynamic>;

/// A Firestore document with forgiving typed getters: a missing or wrong field never crashes the UI.
class Doc {
  const Doc(this.id, this.data);
  factory Doc.of(DocumentSnapshot<Json> s) => Doc(s.id, s.data() ?? const {});
  final String id;
  final Json data;

  String s(String k) => data[k] is String ? data[k] as String : '';
  int i(String k) => data[k] is num ? (data[k] as num).toInt() : 0;
  bool b(String k) => data[k] == true;
  DateTime? t(String k) => data[k] is Timestamp ? (data[k] as Timestamp).toDate() : null;
  Json m(String k) => data[k] is Map ? Map<String, dynamic>.from(data[k] as Map) : const {};
  List<String> l(String k) => data[k] is List ? (data[k] as List).map((e) => '$e').toList() : const [];
  Doc sub(String k) => Doc(id, m(k));
}

extension type User(Doc d) {
  String get uid => d.id;
  int get publicId => d.i('publicId');
  String get username => d.s('username');
  String get name => d.s('displayName');
  String get photo => d.s('photoUrl');
  String get bio => d.s('bio');
  String get country => d.s('country');
  String get gender => d.s('gender');
  int get level => d.i('level') < 1 ? 1 : d.i('level');
  int get exp => d.i('exp');
  int get vip => d.i('vipLevel');
  int get svip => d.i('svipLevel');
  String get frame => d.s('frameUrl');
  String get cover => d.s('coverUrl');
  bool get goldName => d.b('goldName');

  /// The path of what the person wears of a kind (bubble, name_tag, mic_wave, banner), empty for none.
  String wear(String kind) => '${d.m('wear')[kind] ?? ''}';
  bool get isHost => d.b('isHost');
  bool get isSeller => d.b('isSeller');
  bool get isAdmin => d.s('role') == 'admin';
  bool get isStaff => isAdmin || d.s('role') == 'moderator';
  String get familyId => d.s('familyId');
  String get familyTag => d.s('familyTag');

  /// Matches the server curve: level = floor(sqrt(exp / 100)) + 1.
  double get levelProgress {
    final from = 100 * (level - 1) * (level - 1), to = 100 * level * level;
    return ((exp - from) / (to - from)).clamp(0, 1).toDouble();
  }
}

extension type Room(Doc d) {
  String get id => d.id;
  String get title => d.s('title');
  String get category => d.s('category');
  String get type => d.s('type');
  String get hostId => d.s('hostId');
  String get hostName => d.s('hostName');
  String get cover => d.s('coverUrl').isNotEmpty ? d.s('coverUrl') : d.s('hostPhoto');
  int get online => d.i('onlineCount');
  int get level => d.i('level') < 1 ? 1 : d.i('level');
  int get exp => d.i('exp');
  int get seatCount => d.i('seatCount');
  String get frame => d.s('frame');
  String get announcement => d.s('announcement');
  bool get live => d.s('status') == 'live';
  Doc? get music => d.data['music'] is Map ? d.sub('music') : null;
  Doc? get karaoke => d.data['karaoke'] is Map ? d.sub('karaoke') : null;
  bool manages(String uid) => hostId == uid || d.l('coHosts').contains(uid);
  int get maxSeats => level >= 10 ? 30 : level >= 8 ? 25 : level >= 5 ? 20 : level >= 3 ? 15 : 12;
}

extension type Seat(Doc d) {
  int get index => int.parse(d.id);
  String get uid => d.s('uid');
  bool get empty => uid.isEmpty;
  String get name => d.s('name');
  String get photo => d.s('photo');
  String get frame => d.s('frameUrl');
  /// Coins of the gifts this person got in the room since it opened.
  int get gifts => d.i('giftCoins');
  int get agoraUid => d.i('publicId');
  bool get muted => d.b('muted') || d.b('hostMuted');
  bool get hostMuted => d.b('hostMuted');
  bool get locked => d.b('locked');
}

List<Seat> seatsOf(Doc? d) {
  if (d == null) return const [];
  final m = d.m('seats');
  final keys = m.keys.toList()..sort((a, b) => int.parse(a).compareTo(int.parse(b)));
  return [for (final k in keys) Seat(Doc(k, Map<String, dynamic>.from(m[k] as Map)))];
}

const categories = ['music', 'game', 'poetry', 'friendship', 'funny', 'family'];
