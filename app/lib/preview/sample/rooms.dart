import 'dart:async';

import '../../core/models.dart';
import 'people.dart' show meId;
import 'sample.dart';

class _Room {
  _Room(this.data, int seats) : seats = [for (var i = 1; i <= seats; i++) {'position': i, 'locked': false, 'muted': false, 'mutedByModerator': false, 'user': null}];

  /// Everything of the room that is not counted from the lists below.
  final Json data;
  List<Json> seats;
  final inside = <String>[], moderators = <String>{}, silent = <String>{}, banned = <String>{}, asks = <Json>[], lines = <Json>[];

  /// Coins of the gifts each person received here.
  final got = <String, int>{};
  String get id => data['id'] as String;
  String get owner => data['ownerId'] as String;
  Json? seatOf(String id) => seats.where((s) => (s['user'] as Map?)?['id'] == id).firstOrNull;
}

/// Voice rooms: finding, entering, microphones, chat and room management.
class SampleRooms {
  SampleRooms(this.s) {
    for (final (i, (title, category, owner, online, layout)) in const [
      ('Shaam-e-Ghazal', 'music', 'ayesha', 128, 13), ('Lahore Late Night', 'friendship', 'bilal', 86, 9), ('شعر و سخن', 'poetry', 'sana', 64, 13), ('Ludo Champions', 'game', 'hamza', 41, 9), ('Hansi Ka Adda', 'funny', 'zoya', 33, 13), ('Family Mehfil', 'family', 'mahnoor', 22, 17),
    ].indexed) {
      final r = _add('r${i + 1}', {'title': title, 'category': category, 'announcement': 'Khush aamdeed! Sab ka ehtaram karein.', if (i == 4) ...{'visibility': 'password', 'password': '1234'}}, owner, layout, extra: online);
      final others = [for (final p in s.people.all.keys) if (p != owner && p != meId) p];
      for (var k = 0; k < 6; k++) {
        final id = others[(i * 2 + k) % others.length];
        r.inside.add(id);
        if (k < 5) r.seats[k + 1]['user'] = s.people.all[id];
      }
      for (final (k, seat) in r.seats.indexed) {
        if (seat['user'] != null) r.got['${(seat['user'] as Map)['id']}'] = 940000 ~/ (k + 1) ~/ (i + 1);
      }
      r.seats[3]['muted'] = true;
      r.seats.last['locked'] = true;
      for (final (n, text) in ['السلام علیکم سب کو', 'Wah wah! Ek aur ho jaye', 'Kya khoob mehfil hai'].indexed) {
        r.lines.add(_line(r.inside[n], text));
      }
    }
    _routes();
  }
  final Sample s;
  final _rooms = <String, _Room>{};
  Timer? _life;

  Json _line(String from, String body) => {'id': s.nextId(), 'kind': 'text', 'body': body, 'createdAt': s.now, 'sender': s.people.all[from]};

  _Room _add(String id, Json data, String owner, int seats, {int extra = 0}) {
    final r = _Room({
      'id': id, 'publicId': 500001 + _rooms.length, 'visibility': 'public', 'coverUrl': '', 'backgroundUrl': '', 'announcement': '', 'seatPermission': 'open', 'status': 'live', 'liveSince': s.ago(Duration(minutes: 20 + extra)), 'ownerId': owner, 'extra': extra, ...data,
    }, seats);
    r.inside.add(owner);
    r.seats.first['user'] = s.people.all[owner];
    return _rooms[id] = r;
  }

  Json _view(_Room r) => {
    ...r.data, 'backgroundUrl': (s.people.all[r.owner]!['wear'] as Map?)?['background'] ?? r.data['backgroundUrl'], 'owner': s.people.all[r.owner], 'online': r.inside.length + (r.data['extra'] as int), 'seatCount': r.seats.length, 'giftCoins': s.gifts.worth(r.id), 'seats': [for (final x in r.seats) {...x, 'giftCoins': x['user'] == null ? 0 : (r.got[(x['user'] as Map)['id']] ?? 0) + s.gifts.received(r.id, '${(x['user'] as Map)['id']}')}], 'moderators': [...r.moderators], 'micRequests': r.asks, 'myRole': _role(r, meId),
  }..remove('password')..remove('extra')..remove('ownerId');
  String? _role(_Room r, String id) => r.owner == id ? 'owner' : r.moderators.contains(id) ? 'moderator' : null;
  /// How a banner names a room. Rooms that are not open are not named.
  Json? place(String id) => _find(id).data['visibility'] == 'public' ? {'id': id, 'publicId': _find(id).data['publicId'], 'title': _find(id).data['title']} : null;
  _Room _find(String id) => _rooms[id] ?? (throw missing);
  void _changed(_Room r) => s.tell({'type': 'room', 'room': _view(r)}, room: r.id);

  /// The room of a family, made and then empty until somebody comes.
  String forFamily(String title, String visibility, String owner) {
    final id = 'r${s.nextId()}';
    _out(_add(id, {'title': title, 'category': 'family', 'visibility': visibility, 'status': 'idle', 'family': true}, owner, 9), owner);
    return id;
  }

  /// What the family's page shows of its room. Null when it was closed.
  Json? brief(String id) {
    final r = _rooms[id];
    return r == null ? null : {'id': id, 'publicId': r.data['publicId'], 'title': r.data['title'], 'visibility': r.data['visibility'], 'status': r.data['status'], 'online': r.inside.length + (r.data['extra'] as int)};
  }

  /// Public ids and titles of people sitting in [room], for gifts.
  bool inside(String room, String person) => _rooms[room]?.inside.contains(person) ?? false;

  void _out(_Room r, String id) {
    r.inside.remove(id);
    r.asks.removeWhere((a) => (a['user'] as Map)['id'] == id);
    _free(r.seatOf(id));
  }

  void _free(Json? seat) => seat?.addAll({'user': null, 'muted': false, 'mutedByModerator': false});

  void _sit(_Room r, String id, int? position) {
    final to = r.seats.where((x) => position == null ? x['user'] == null && x['locked'] != true && x['position'] != 1 : x['position'] == position).firstOrNull;
    if (to == null) throw const Refuse(409, 'no_free_seat', 'All microphones are in use.');
    if (to['user'] != null) {
      if ((to['user'] as Map)['id'] == id) return;
      throw const Refuse(409, 'seat_taken', 'Somebody is already using this microphone.');
    }
    if (to['locked'] == true) throw const Refuse(403, 'seat_locked', 'This microphone is locked.');
    if (position == 1 && _role(r, id) == null) throw const Refuse(403, 'seat_reserved', 'This microphone is for the room owner.');
    final old = r.seatOf(id), muted = old?['muted'] ?? false;
    _free(old);
    to.addAll({'user': s.people.all[id], 'muted': muted});
    r.asks.removeWhere((a) => (a['user'] as Map)['id'] == id);
  }

  void _routes() {
    bool shown(_Room r, String q) => q.isEmpty || '${r.data['publicId']}' == q || '${r.data['title']}'.toLowerCase().contains(q.toLowerCase());
    s
      ..on('GET', '/v1/rooms', (a) => ([for (final r in _rooms.values) if (r.data['status'] == 'live' && (a.query['category'] ?? r.data['category']) == r.data['category'] && shown(r, a.query['q'] ?? '')) _view(r)]..sort((x, y) => a.query['sort'] == 'new' ? '${y['liveSince']}'.compareTo('${x['liveSince']}') : (y['online'] as int).compareTo(x['online'] as int))))
      ..on('GET', '/v1/rooms/mine', (_) => [for (final r in _rooms.values) if (_role(r, meId) != null && r.data['family'] != true) _view(r)])
      ..on('GET', '/v1/rooms/layouts', (_) => [9, 13, 17, 25])
      ..on('POST', '/v1/rooms', (a) {
        if (_rooms.values.any((r) => r.owner == meId && r.data['family'] != true)) throw const Refuse(409, 'room_exists', 'You already have a room.');
        final id = 'r${s.nextId()}', r = _add(id, {...a.body, 'status': 'idle'}..remove('seatCount'), meId, a.body['seatCount'] as int);
        _out(r, meId);
        return {'id': id, 'publicId': r.data['publicId']};
      })
      ..on('PATCH', '/v1/rooms/:id', (a) {
        final r = _find(a['id']), change = {...a.body};
        if (r.owner != meId && (_role(r, meId) == null || change.keys.any((k) => !const {'announcement', 'coverUrl', 'backgroundUrl'}.contains(k)))) throw const Refuse(403, 'owner_only', 'Only the room owner can do this.');
        if (change.remove('seatCount') case final int n when n != r.seats.length) {
          if (r.seats.skip(n).any((x) => x['user'] != null)) throw const Refuse(409, 'seats_busy', 'Clear the last microphones first.');
          r.seats = [...r.seats.take(n), for (var i = r.seats.length + 1; i <= n; i++) {'position': i, 'locked': false, 'muted': false, 'mutedByModerator': false, 'user': null}];
        }
        r.data.addAll(change);
        _changed(r);
        return null;
      })
      ..on('DELETE', '/v1/rooms/:id', (a) {
        final r = _find(a['id']);
        if (r.owner != meId) throw const Refuse(403, 'owner_only', 'Only the room owner can do this.');
        s.tell({'type': 'left', 'reason': 'closed'}, room: r.id);
        _rooms.remove(r.id);
        return null;
      })
      ..on('POST', '/v1/rooms/:id/join', (a) {
        final r = _find(a['id']);
        if (r.inside.contains(meId)) return _view(r);
        if (r.owner != meId && r.data['visibility'] == 'password' && a.body['password'] != r.data['password']) throw const Refuse(403, 'wrong_room_password', 'Wrong room password.');
        for (final x in _rooms.values) {
          if (x.inside.contains(meId)) _out(x, meId);
        }
        // My own new room is not empty: two guests come, so that everything of an owner can be tried.
        if (r.owner == meId && r.inside.isEmpty) {
          r.inside.addAll(['bilal', 'zoya']);
          r.asks.add({'kind': 'request', 'user': s.people.all['bilal']});
        }
        r.data['status'] = 'live';
        r.inside.add(meId);
        scheduleMicrotask(() => _changed(r));
        return _view(r);
      })
      ..on('POST', '/v1/rooms/:id/leave', (a) {
        final r = _rooms[a['id']];
        if (r != null) _out(r, meId);
        return null;
      })
      ..on('POST', '/v1/rooms/:id/seats', (a) => _seat(_find(a['id']), a.body))
      ..on('POST', '/v1/rooms/:id/voice', (a) => {'appId': '', 'token': '', 'channel': a['id'], 'uid': s.people.me['publicId'], 'speaker': _find(a['id']).seatOf(meId) != null})
      ..on('POST', '/v1/rooms/:id/messages', (a) {
        final r = _find(a['id']), line = _line(meId, '${a.body['body']}');
        r.lines.add(line);
        s.tell({'type': 'message', 'message': line}, room: r.id);
        return line;
      })
      ..on('POST', '/v1/rooms/:id/emoji', (a) {
        s.tell({'type': 'emoji', 'person': s.people.me, 'emoji': a.body['emoji']}, room: a['id']);
        return null;
      })
      ..on('DELETE', '/v1/rooms/:id/messages/:message', (a) {
        final id = int.parse(a['message']), r = _find(a['id']);
        r.lines.removeWhere((l) => l['id'] == id);
        s.tell({'type': 'message_deleted', 'id': id}, room: r.id);
        return null;
      })
      ..on('GET', '/v1/rooms/:id/people', (a) {
        final r = _find(a['id']), order = [r.owner, ...r.moderators];
        return [for (final id in {...order.where(r.inside.contains), ...r.inside}) {'person': s.people.all[id], 'role': _role(r, id) ?? 'member', 'chatMuted': r.silent.contains(id)}];
      })
      ..on('GET', '/v1/rooms/:id/banned', (a) => [for (final id in _find(a['id']).banned) {'person': s.people.all[id], 'until': s.ahead(const Duration(days: 365))}])
      ..on('POST', '/v1/rooms/:id/people/:user', (a) => _person(_find(a['id']), a['user'], '${a.body['action']}'))
      ..on('POST', '/v1/rooms/:id/invites', (a) {
        final r = _find(a['id']), who = s.people.byNumber(a.body['publicId'])['id'] as String;
        if (who != meId) _come(r, who);
        return null;
      });
  }

  Object? _seat(_Room r, Json b) {
    final user = '${b['userId'] ?? ''}', manager = _role(r, meId) != null;
    if (!manager && (user.isNotEmpty || '${b['action']}'.contains('lock'))) throw const Refuse(403, 'moderators_only', 'Only the room owner and moderators can do this.');
    void asked(String who) => r.asks.removeWhere((x) => (x['user'] as Map)['id'] == who);
    switch (b['action']) {
      case 'take': _sit(r, meId, b['position'] as int);
      case 'accept_invite': _sit(r, meId, null);
      case 'accept' || 'invite': _sit(r, user, null);
      case 'request': r.asks.add({'kind': 'request', 'user': s.people.me});
      case 'cancel_request': asked(meId);
      case 'decline': asked(user);
      case 'leave': _free(r.seatOf(meId));
      case 'remove': _free(r.seatOf(user));
      case 'mute': r.seatOf(meId)?['muted'] = true;
      case 'unmute':
        if (r.seatOf(meId)?['mutedByModerator'] == true) throw const Refuse(403, 'muted_by_moderator', 'A moderator muted your microphone.');
        r.seatOf(meId)?['muted'] = false;
      case 'mute_user': r.seatOf(user)?.addAll({'muted': true, 'mutedByModerator': true});
      case 'unmute_user': r.seatOf(user)?.addAll({'muted': false, 'mutedByModerator': false});
      case 'lock' || 'unlock': r.seats[(b['position'] as int) - 1]['locked'] = b['action'] == 'lock';
    }
    _changed(r);
    return null;
  }

  Object? _person(_Room r, String id, String action) {
    if (_role(r, meId) == null) throw const Refuse(403, 'moderators_only', 'Only the room owner and moderators can do this.');
    switch (action) {
      case 'kick': _out(r, id);
      case 'ban':
        _out(r, id);
        r.banned.add(id);
      case 'unban': r.banned.remove(id);
      case 'mute_chat': r.silent.add(id);
      case 'unmute_chat': r.silent.remove(id);
      case 'make_moderator': r.moderators.add(id);
      case 'remove_moderator': r.moderators.remove(id);
    }
    _changed(r);
    return null;
  }

  // ---- Life in the open room

  void watch(SampleLink l, String id) {
    final r = _find(id);
    l..push({'type': 'room', 'room': _view(r)})..push({'type': 'messages', 'messages': r.lines});
    if (!s.membership.hidden) s.tell({'type': 'joined', 'person': s.people.me, 'entrance': s.membership.entrance}, room: id);
    _life?.cancel();
    if (!s.lively) return;
    _life = Timer.periodic(const Duration(seconds: 7), (t) => _beat(r, t.tick));
  }

  void unwatch(String _) => _life?.cancel();

  void _come(_Room r, String id) {
    if (r.inside.contains(id) || r.banned.contains(id)) return;
    r.inside.add(id);
    final p = s.people.all[id]!, svip = p['svip'] as int, vip = p['vip'] as int, level = svip > 0 ? 'svip_$svip' : 'vip_$vip';
    s.tell({'type': 'joined', 'person': p, 'entrance': svip + vip > 0 ? {'id': id, 'name': level, 'assetUrl': '/v1/artwork/own_entrance_$level', 'animated': true, 'animationMs': svip > 0 ? 3744 : 2496} : null}, room: r.id);
    _changed(r);
  }

  void _beat(_Room r, int n) {
    // Now and then a high SVIP comes into another room, which every room hears of.
    final star = s.people.all.values.where((p) => (p['svip'] as int) >= 8 && p['id'] != meId && !r.inside.contains(p['id'])).firstOrNull, other = _rooms.values.where((x) => x != r).firstOrNull;
    if (n % 9 == 4 && star != null && other != null) s.tell({'type': 'entry_banner', 'person': star, 'room': {'id': other.id, 'publicId': other.data['publicId'], 'title': other.data['title']}}, room: r.id);
    final others = [for (final id in r.inside) if (id != meId && !r.silent.contains(id)) id];
    if (others.isEmpty) return;
    final from = others[s.random.nextInt(others.length)];
    // A great gift in another room, for the banner across the top.
    if (n % 12 == 11) return s.gifts.announce(r.id == 'r2' ? 'r1' : 'r2', 'bilal', 'sana', s.gifts.golden());
    if (n % 5 == 2) return _come(r, s.people.all.keys.elementAt(1 + s.random.nextInt(s.people.all.length - 1)));
    if (n % 5 == 4) {
      final seated = [for (final x in r.seats) if (x['user'] != null && (x['user'] as Map)['id'] != from) (x['user'] as Map)['id'] as String];
      if (seated.isNotEmpty) s.gifts.give(from, seated[s.random.nextInt(seated.length)], s.gifts.any(), const [1, 1, 10][s.random.nextInt(3)], r.id);
      return;
    }
    if (n % 5 == 1 && r.seatOf(from) != null) return s.tell({'type': 'emoji', 'person': s.people.all[from], 'emoji': const ['clap', 'love', 'rose', 'laugh'][s.random.nextInt(4)]}, room: r.id);
    final line = _line(from, const ['Wah wah!', 'Kya baat hai', 'السلام علیکم', 'Awaz bohat achi aa rahi hai', 'Ek aur ghazal please', 'بہت خوب', 'Main bhi mic par aana chahta hoon'][s.random.nextInt(7)]);
    r.lines.add(line);
    s.tell({'type': 'message', 'message': line}, room: r.id);
  }
}
