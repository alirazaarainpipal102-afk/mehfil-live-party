import 'dart:async';

import '../../core/models.dart';
import 'sample.dart';

const meId = 'me';

/// Sign-in, my account, people, private chat and families.
class SamplePeople {
  SamplePeople(this.s) {
    _account();
    _people();
    _chats();
    _families();
  }
  final Sample s;

  static Json _p(int i, String id, String name, int level, {int vip = 0, int svip = 0, String frame = '', List<String> wears = const []}) =>
      {'id': id, 'publicId': 10000000 + i, 'name': name, 'photoUrl': '', 'level': level, 'vip': vip, 'svip': svip, 'goldName': vip > 0 || svip > 0, 'frameUrl': frame.isEmpty ? '' : '/v1/artwork/$frame',
       'wear': <String, dynamic>{if (vip > 0 || svip > 0) 'bubble': '/v1/artwork/own_bubble_${svip > 0 ? 'svip_$svip' : 'vip_$vip'}', for (final w in wears) w.substring(0, w.lastIndexOf('_')): '/v1/artwork/$w'}};

  /// Everybody, by id. The maps are shared, so a change shows everywhere.
  final all = <String, Json>{
    for (final p in [
      _p(0, meId, 'Mehfil Guest', 4), _p(1, 'ayesha', 'Ayesha Noor', 32, svip: 5, frame: 'own_frame_svip_5', wears: ['mic_wave_hearts', 'name_tag_blossom', 'banner_blossom']), _p(2, 'bilal', 'Bilal Khan', 19, vip: 5, frame: 'own_frame_vip_5', wears: ['mic_wave_equalizer', 'name_tag_cricket', 'banner_cricket']), _p(3, 'sana', 'Sana Malik', 41, svip: 10, frame: 'own_frame_svip_10', wears: ['mic_wave_fire', 'name_tag_lantern', 'banner_lantern', 'background_palace']),
      _p(4, 'hamza', 'Hamza Ali', 16, vip: 3, frame: 'own_frame_vip_3'), _p(5, 'zoya', 'Zoya Shah', 25, vip: 8, frame: 'own_frame_vip_8', wears: ['mic_wave_petals', 'bubble_candy', 'background_rosegarden']), _p(6, 'usman', 'Usman Raza', 9), _p(7, 'mahnoor', 'ماہ نور', 28, vip: 10, frame: 'own_frame_vip_10'),
      _p(8, 'fahad', 'Fahad Iqbal', 12, vip: 1, frame: 'own_frame_vip_1'), _p(9, 'hira', 'Hira Javed', 14), _p(10, 'danish', 'Danish Shaikh', 7), _p(11, 'areeba', 'Areeba Tariq', 22, svip: 1, frame: 'own_frame_svip_1'),
    ]) p['id'] as String: p,
  };
  Json get me => all[meId]!;
  Json person(String id) => all[id] ?? (throw missing);
  Json byNumber(Object? publicId) => all.values.firstWhere((p) => p['publicId'] == publicId, orElse: () => throw missing);

  // ---- My account

  final _mine = <String, dynamic>{'username': 'guest', 'bio': '', 'country': 'PK', 'gender': null, 'coverUrl': '', 'experience': 1650, 'verified': false};

  void _account() {
    Json session(Ask _) => {'userId': meId, 'accessToken': 'preview', 'refreshToken': 'preview'};
    s
      ..on('GET', '/v1/auth/methods', (_) => {'phone': true, 'google': true})
      ..on('POST', '/v1/auth/otp/request', (_) => <String, dynamic>{})
      ..on('POST', '/v1/auth/otp/verify', session)
      ..on('POST', '/v1/auth/google', session)
      ..on('POST', '/v1/auth/refresh', session)
      ..on('POST', '/v1/auth/logout', (_) => null)
      ..on('GET', '/v1/me', (_) => {
        ..._mine, 'id': meId, 'publicId': me['publicId'], 'displayName': me['name'], 'photoUrl': me['photoUrl'], 'level': me['level'], 'vipLevel': me['vip'], 'svipLevel': me['svip'], 'frameUrl': me['frameUrl'], 'wear': me['wear'],
        'followers': _followers.length, 'following': _following.length, 'familyTag': _clans[_myFamily]?['tag'],
      })
      ..on('PATCH', '/v1/me', (a) {
        final b = {...a.body};
        if (b.remove('displayName') case final String name) me['name'] = name;
        if (b.remove('photoUrl') case final String photo) me['photoUrl'] = photo;
        _mine.addAll(b);
        return <String, dynamic>{};
      })
      ..on('DELETE', '/v1/me', (_) => null);
  }

  // ---- People

  final _friends = {'ayesha', 'bilal', 'zoya'}, _received = {'areeba'}, _sent = <String>{}, _blocked = <String>{}, _following = {'ayesha', 'sana', 'zoya'}, _followers = {'bilal', 'hamza', 'hira', 'areeba'};
  static const _bios = {'ayesha': 'Ghazal aur chai', 'sana': 'محفل میں خوش آمدید', 'bilal': 'Lahore se, dosti ke liye', 'zoya': 'Late night poetry'};

  void _people() {
    Json row(String id) => {'person': all[id], 'since': s.ago(const Duration(days: 6)), 'online': id != 'zoya'};
    void bond(String name, void Function(String id, bool on) change) {
      for (final on in [true, false]) {
        s.on(on ? 'PUT' : 'DELETE', '/v1/people/:id/$name', (a) {
          person(a['id']);
          change(a['id'], on);
          s.tell({'type': 'people'});
          return {'friendship': _friendship(a['id'])};
        });
      }
    }

    s
      ..on('GET', '/v1/people', (a) => [for (final p in all.values) if ('${p['publicId']}' == a.query['q'] || p['id'] == a.query['q']) {'person': p}])
      ..on('GET', '/v1/people/:id', (a) {
        final id = a['id'], i = all.keys.toList().indexOf(id), family = _clans.values.where((f) => (f['ids'] as List).contains(id)).firstOrNull;
        return {
          'person': person(id), 'coverUrl': id == meId ? _mine['coverUrl'] : '', 'username': id, 'bio': _bios[id] ?? '', 'country': 'PK', 'verified': i.isEven, 'followers': 140 * i + (_following.contains(id) ? 1 : 0), 'following': 30 + i, 'family': family == null ? null : _family(family),
          'friendship': _friendship(id), 'iFollow': _following.contains(id), 'followsMe': _followers.contains(id), 'iBlocked': _blocked.contains(id),
        };
      })
      ..on('GET', '/v1/me/people/:list', (a) => a.query['offset'] != '0' ? <Json>[] : [
        for (final id in switch (a['list']) { 'friends' => _friends, 'received' => _received, 'sent' => _sent, 'following' => _following, 'followers' => _followers, _ => _blocked }) row(id),
      ]);
    bond('follow', (id, on) => on ? _following.add(id) : _following.remove(id));
    bond('friend', (id, on) {
      if (!on) {
        for (final l in [_friends, _received, _sent]) {
          l.remove(id);
        }
      } else if (_received.remove(id)) {
        _friends.add(id);
      } else if (!_friends.contains(id)) {
        _sent.add(id);
      }
    });
    bond('block', (id, on) {
      on ? _blocked.add(id) : _blocked.remove(id);
      if (!on) return;
      for (final l in [_friends, _received, _sent, _following]) {
        l.remove(id);
      }
    });
  }

  String _friendship(String id) => _friends.contains(id) ? 'friends' : _received.contains(id) ? 'received' : _sent.contains(id) ? 'sent' : 'none';
  bool followsOrMe(String id) => id == meId || _following.contains(id);
  Set<String> get friends => _friends;

  // ---- Private chat

  Json _line(String from, String body, int minutes, {String? picture}) => {'id': s.nextId(), 'kind': picture == null ? 'text' : 'image', 'body': body, 'createdAt': s.ago(Duration(minutes: minutes)), 'sender': all[from], 'pictureId': picture, 'read': true};
  late final _talks = <String, List<Json>>{
    'ayesha': [_line('ayesha', 'السلام علیکم!', 64), _line(meId, 'Walaikum salam, kaisi hain?', 60), _line('ayesha', 'Aaj raat mehfil mein aa rahe ho?', 6)],
    'bilal': [_line(meId, 'Gift ka shukriya', 190), _line('bilal', 'Shukriya dost!', 180)],
  };
  final _unread = {'ayesha': 1};

  void _chats() {
    s
      ..on('GET', '/v1/chats/unread', (_) => {'private': _unread.values.fold(0, (a, b) => a + b), 'family': _familyUnread})
      ..on('GET', '/v1/chats', (a) {
        if (a.query['offset'] != '0') return <Json>[];
        final list = _talks.entries.where((e) => e.value.isNotEmpty).toList()..sort((a, b) => (b.value.last['id'] as int).compareTo(a.value.last['id'] as int));
        return [for (final e in list) {'person': all[e.key], 'unread': _unread[e.key] ?? 0, 'last': {...e.value.last, 'mine': e.value.last['sender'] == me, 'read': true}}];
      })
      ..on('GET', '/v1/chats/:id', (a) => {'person': person(a['id']), 'gone': false, 'iBlocked': _blocked.contains(a['id']), 'messagesLeft': null, 'picturesAllowed': true, 'messages': a.query['before'] != null ? <Json>[] : _talks[a['id']] ?? <Json>[]})
      ..on('POST', '/v1/chats/:id/messages', (a) {
        final id = a['id'], line = _line(meId, '${a.body['body'] ?? ''}', 0, picture: a.body['pictureId'] as String?)..['read'] = false;
        if (a.body['voiceId'] != null) line.addAll({'kind': 'voice', 'voiceId': a.body['voiceId'], 'voiceSeconds': a.body['voiceSeconds']});
        (_talks[id] ??= []).add(line);
        if (s.lively) unawaited(Future.delayed(const Duration(seconds: 3), () => _answer(id)));
        return line;
      })
      ..on('POST', '/v1/chats/:id/read', (a) {
        _unread.remove(a['id']);
        return null;
      })
      ..on('DELETE', '/v1/chats/:id/messages/:message', (a) {
        _talks[a['id']]?.removeWhere((m) => '${m['id']}' == a['message']);
        s.tell({'type': 'chat_deleted', 'userId': a['id'], 'id': int.parse(a['message'])});
        return null;
      });
  }

  void _answer(String id) {
    for (final m in _talks[id]!) {
      m['read'] = true;
    }
    final line = _line(id, const ['Ji bilkul!', 'Wah, kya baat hai', 'Main room mein hoon, aa jao', 'Shukriya'][s.random.nextInt(4)], 0);
    _talks[id]!.add(line);
    _unread[id] = (_unread[id] ?? 0) + 1;
    s..tell({'type': 'chat_read', 'userId': id, 'upTo': line['id']})..tell({'type': 'chat', 'userId': id, 'message': line});
  }

  // ---- Families

  late final _clans = <String, Json>{
    for (final (i, (id, name, tag, ids, coins)) in const [
      ('f1', 'Lahori Lions', 'LHR', ['ayesha', 'bilal', 'hira', 'danish'], 4200000), ('f2', 'Karachi Kings', 'KHI', ['sana', 'fahad', 'areeba'], 3100000), ('f3', 'ملتان کے صوفی', 'MUL', ['mahnoor', 'usman'], 900000),
    ].indexed)
      id: {'id': id, 'publicId': 100001 + i, 'name': name, 'tag': tag, 'notice': 'Dil bara, mehfil bari', 'joinMode': i == 0 ? 'open' : 'request', 'status': 'active', 'createdAt': s.ago(Duration(days: 30 - i)), 'logoUrl': '', 'points': const [2860, 1240, 80][i], 'ids': [...ids], 'coins': coins},
  };
  String _myFamily = '';
  final _asked = <String>{};
  late final _talk = [_line('ayesha', 'Aaj mehfil 9 bajay, sab aa jana', 50), _line('hira', 'Zaroor!', 40)];
  int _familyUnread = 0;

  Json _family(Json f) => {...f, 'owner': all[(f['ids'] as List).first], 'members': (f['ids'] as List).length, 'level': _level(f['points'] as int)}..remove('ids')..remove('taken')..remove('room');
  static int _level(int points) {
    var n = 1;
    while (n < 30 && points >= 50 * n * (n + 1)) {
      n++;
    }
    return n;
  }

  /// Whether I checked in today, for whichever family.
  bool _here = false;
  List<Json> _tasks(Json f) {
    final wrote = {for (final m in _talk) (m['sender'] as Map)['id']}.length, present = (f['ids'] as List).length - 1 + (_here ? 1 : 0), taken = f['taken'] as Set<String>? ?? const {};
    return [
      for (final (key, per, goal, points, done) in [('checkin', 'day', 5, 20, present), ('chat', 'day', 5, 20, wrote), ('room', 'day', 5, 20, 2), ('mic', 'day', 60, 30, 74), ('checkin_week', 'week', 30, 100, 17 + (_here ? 1 : 0)), ('mic_week', 'week', 600, 150, 412), ('gifts_week', 'week', 50, 150, 38)])
        {'key': key, 'per': per, 'goal': goal, 'points': points, 'done': done, 'collected': taken.contains(key), 'endsAt': s.ahead(const Duration(hours: 5))},
    ];
  }
  Json _find(String id) => _clans[id] ?? (throw missing);
  Json _mineOnly(String id) => _myFamily == id ? _find(id) : (throw const Refuse(403, 'not_in_family', 'You are not in this family.'));
  bool _owns(String id) => _myFamily == id && (_clans[id]!['ids'] as List).first == meId;

  Json _detail(String id) {
    final f = _find(id), ids = f['ids'] as List, mine = _myFamily == id;
    return {
      ..._family(f), 'myRole': !mine ? null : _owns(id) ? 'owner' : 'member', 'pending': _asked.contains(id) ? 'request' : null, 'inFamily': _myFamily.isNotEmpty, 'maxMembers': 100 + 2 * (_level(f['points'] as int) - 1), 'levelAt': 50 * _level(f['points'] as int) * (_level(f['points'] as int) - 1), 'nextAt': 50 * _level(f['points'] as int) * (_level(f['points'] as int) + 1), 'room': f['room'] == null ? null : s.rooms.brief(f['room'] as String), 'week': {'rank': _order().indexOf(f) + 1, 'coins': f['coins']}, 'requests': 0,
      'people': [for (final (i, p) in ids.indexed) {'person': all[p], 'role': i == 0 ? 'owner' : 'member', 'joinedAt': s.ago(Duration(days: 20 - i))}],
    };
  }

  List<Json> _order() => _clans.values.toList()..sort((a, b) => (b['coins'] as int).compareTo(a['coins'] as int));
  void _changed() => s.tell({'type': 'family'});

  void _families() {
    s
      ..on('GET', '/v1/families', (a) => a.query['offset'] != '0' ? <Json>[] : [for (final f in _clans.values) if ('${f['name']} ${f['tag']} ${f['publicId']}'.toLowerCase().contains((a.query['q'] ?? '').toLowerCase())) _family(f)])
      ..on('GET', '/v1/families/mine', (_) => {
        'family': _myFamily.isEmpty ? null : {..._family(_find(_myFamily)), 'myRole': _owns(_myFamily) ? 'owner' : 'member'},
        'pending': [for (final id in _asked) {'kind': 'request', 'createdAt': s.now, 'invitedBy': null, 'family': _family(_find(id))}],
      })
      ..on('GET', '/v1/families/ranking', (a) => {
        'period': a.query['period'], 'mine': _myFamily.isEmpty ? null : {'familyId': _myFamily, 'rank': _order().indexOf(_find(_myFamily)) + 1, 'coins': _find(_myFamily)['coins']},
        'families': [for (final (i, f) in _order().indexed) {..._family(f), 'rank': i + 1, 'givers': (f['ids'] as List).length}],
      })
      ..on('POST', '/v1/families', (a) {
        if (_myFamily.isNotEmpty) throw const Refuse(409, 'in_family', 'You are already in a family.');
        final id = 'f${s.nextId()}';
        _clans[id] = {'id': id, 'publicId': 100000 + _clans.length + 1, 'notice': '', 'joinMode': 'request', 'logoUrl': '', 'points': 0, ...a.body, 'status': 'active', 'createdAt': s.now, 'ids': [meId], 'coins': 0};
        _myFamily = id;
        _asked.clear();
        _changed();
        return {'id': id, 'publicId': _clans[id]!['publicId']};
      })
      ..on('GET', '/v1/families/:id', (a) => _detail(a['id']))
      ..on('PATCH', '/v1/families/:id', (a) {
        if (!_owns(a['id'])) throw const Refuse(403, 'family_owner_only', 'Only the owner can do this.');
        _find(a['id']).addAll(a.body);
        _changed();
        return null;
      })
      ..on('DELETE', '/v1/families/:id', (a) {
        if (!_owns(a['id'])) throw const Refuse(403, 'family_owner_only', 'Only the owner can do this.');
        _clans.remove(a['id']);
        _myFamily = '';
        _changed();
        return null;
      })
      ..on('POST', '/v1/families/:id/join', (a) {
        if (_myFamily.isNotEmpty) throw const Refuse(409, 'in_family', 'You are already in a family.');
        final f = _find(a['id']), open = f['joinMode'] == 'open';
        if (f['joinMode'] == 'invite') throw const Refuse(403, 'family_invite_only', 'This family is only for invited people.');
        if (open) {
          (f['ids'] as List).add(meId);
          _myFamily = a['id'];
          _asked.clear();
        } else {
          _asked.add(a['id']);
        }
        _changed();
        return {'joined': open};
      })
      ..on('DELETE', '/v1/families/:id/join', (a) {
        _asked.remove(a['id']);
        _changed();
        return null;
      })
      ..on('POST', '/v1/families/:id/leave', (a) {
        final ids = _mineOnly(a['id'])['ids'] as List;
        if (_owns(a['id']) && ids.length > 1) throw const Refuse(409, 'owner_must_hand_over', 'Hand the family over first.');
        ids.remove(meId);
        if (ids.isEmpty) _clans.remove(a['id']);
        _myFamily = '';
        _changed();
        return null;
      })
      ..on('POST', '/v1/families/:id/room', (a) {
        final f = _find(a['id']);
        if (!_owns(a['id'])) throw const Refuse(403, 'family_owner_only', 'Only the owner can do this.');
        if (f['room'] != null && s.rooms.brief(f['room'] as String) != null) throw const Refuse(409, 'family_room_exists', 'This family already has a room.');
        f['room'] = s.rooms.forFamily('${f['name']}', '${a.body['visibility'] ?? 'invite'}', meId);
        _changed();
        return {'id': f['room']};
      })
      ..on('GET', '/v1/families/:id/tasks', (a) => {'checkedIn': _here, 'tasks': _tasks(_mineOnly(a['id']))})
      ..on('POST', '/v1/families/:id/check-in', (a) {
        _mineOnly(a['id']);
        if (_here) throw const Refuse(409, 'checked_in', 'You already checked in today.');
        _here = true;
        _changed();
        return null;
      })
      ..on('POST', '/v1/families/:id/tasks/:key/collect', (a) {
        final f = _mineOnly(a['id']), task = _tasks(f).firstWhere((x) => x['key'] == a['key'], orElse: () => throw missing), before = _level(f['points'] as int);
        if (task['collected'] == true) throw const Refuse(409, 'task_collected', 'These points were already collected.');
        if ((task['done'] as int) < (task['goal'] as int)) throw const Refuse(409, 'task_open', 'This task is not finished yet.');
        ((f['taken'] ??= <String>{}) as Set<String>).add(a['key']);
        f['points'] = (f['points'] as int) + (task['points'] as int);
        _changed();
        return {'points': f['points'], 'level': _level(f['points'] as int), 'levelUp': _level(f['points'] as int) > before};
      })
      ..on('GET', '/v1/families/:id/requests', (_) => <Json>[])
      ..on('POST', '/v1/families/:id/invites', (a) {
        final who = byNumber(a.body['publicId']);
        _mineOnly(a['id']);
        return {'person': who, 'joined': false};
      })
      ..on('POST', '/v1/families/:id/members/:user', (a) {
        final ids = _mineOnly(a['id'])['ids'] as List;
        if (!_owns(a['id'])) throw const Refuse(403, 'family_owner_only', 'Only the owner can do this.');
        if (a.body['action'] == 'remove') ids.remove(a['user']);
        _changed();
        return null;
      })
      ..on('GET', '/v1/families/:id/messages', (a) => _mineOnly(a['id']).isEmpty || a.query['before'] != null ? <Json>[] : _talk)
      ..on('POST', '/v1/families/:id/messages', (a) {
        _mineOnly(a['id']);
        final line = _line(meId, '${a.body['body'] ?? ''}', 0, picture: a.body['pictureId'] as String?);
        _talk.add(line);
        return line;
      })
      ..on('POST', '/v1/families/:id/read', (_) {
        _familyUnread = 0;
        return null;
      })
      ..on('DELETE', '/v1/families/:id/messages/:message', (a) {
        _talk.removeWhere((m) => '${m['id']}' == a['message']);
        s.tell({'type': 'chat_deleted', 'familyId': a['id'], 'id': int.parse(a['message'])});
        return null;
      });
  }
}
