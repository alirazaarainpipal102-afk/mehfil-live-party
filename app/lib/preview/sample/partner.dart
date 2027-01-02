import '../../core/models.dart';
import 'people.dart' show meId;
import 'sample.dart';

/// Host and agency work. The guest is a host in one agency and owns another, so that both pages show something;
/// on the real server a person is in one agency at a time.
class SamplePartner {
  SamplePartner(this.s) {
    s
      ..on('GET', '/v1/me/host', (a) => _host(a.query['month']))
      ..on('POST', '/v1/me/host/apply', (_) => throw const Refuse(409, 'already_applied', 'You are already a host.'))
      ..on('POST', '/v1/me/host/join', (a) {
        if (_agency != null) throw const Refuse(409, 'already_in_agency', 'Leave your agency first.');
        _requests.add({'id': 'r${s.nextId()}', 'kind': 'request', 'agencyName': 'Lahore Voices', 'agencyCode': a.body['agencyCode'], 'createdAt': s.now});
        return null;
      })
      ..on('POST', '/v1/me/host/requests/:id', (a) {
        final r = _requests.firstWhere((r) => r['id'] == a['id'], orElse: () => throw missing);
        if (a.body['accept'] == true) {
          if (_agency != null) throw const Refuse(409, 'already_in_agency', 'Leave your agency first.');
          _agency = {'id': 'a2', 'name': r['agencyName'], 'code': r['agencyCode'], 'role': 'host', 'joinedAt': s.now};
        }
        _requests.remove(r);
        return null;
      })
      ..on('DELETE', '/v1/me/host/agency', (_) {
        _agency = null;
        return null;
      })
      ..on('GET', '/v1/me/agency', (a) => _panel(a.query['month']))
      ..on('POST', '/v1/me/agency/apply', (_) => throw const Refuse(409, 'already_applied', 'You already have an agency or an application.'))
      ..on('PUT', '/v1/me/agency/plan', (a) {
        _nextPlan = {...a.body, 'from': _month(1)};
        return {'from': _month(1)};
      })
      ..on('POST', '/v1/me/agency/invitations', (a) {
        final p = s.people.byNumber(a.body['publicId']);
        if (p['id'] == meId) throw const Refuse(409, 'yourself', 'You cannot invite yourself.');
        if (_hosts.containsKey(p['id'])) throw const Refuse(409, 'already_in_agency', 'This person is already in an agency.');
        if (_asking.any((r) => r['person'] == p['id'])) throw const Refuse(409, 'already_invited', 'This host is already invited.');
        _asking.add({'id': 'q${s.nextId()}', 'kind': 'invitation', 'person': p['id']});
        return null;
      })
      ..on('POST', '/v1/me/agency/requests/:id', (a) {
        final r = _asking.firstWhere((r) => r['id'] == a['id'], orElse: () => throw missing);
        if (a.body['accept'] == true) _hosts['${r['person']}'] = _work(0, 0, 0);
        _asking.remove(r);
        return null;
      })
      ..on('PUT', '/v1/me/agency/hosts/:id/targets', (a) {
        (_hosts[a['id']] ?? (throw missing)).addAll(a.body);
        return null;
      })
      ..on('DELETE', '/v1/me/agency/hosts/:id', (a) {
        _hosts.remove(a['id']) ?? (throw missing);
        return null;
      });
  }
  final Sample s;

  /// The rules a new server starts with.
  static final _rules = [
    for (final (i, (period, name, hours, gifts, reward)) in const [
      ('day', 'Daily 1', 2, 300000, 15000), ('day', 'Daily 2', 3, 1000000, 60000), ('week', 'Weekly 1', 10, 2000000, 100000), ('week', 'Weekly 2', 15, 7000000, 400000), ('month', 'Starter', 20, 2000000, 200000),
      ('month', 'Bronze', 40, 10000000, 1200000), ('month', 'Silver', 60, 30000000, 4500000), ('month', 'Gold', 80, 100000000, 18000000), ('month', 'Diamond', 100, 300000000, 60000000),
    ].indexed) {'id': 'p$i', 'period': period, 'name': name, 'description': '', 'minMinutes': hours * 60, 'minGiftEarnings': gifts, 'rewardEarnings': reward, 'from': '2026-12', 'until': null},
  ];
  Json? _agency = {'id': 'a1', 'name': 'Star Agency', 'code': 'A1001', 'role': 'host', 'joinedAt': '2026-11-02T10:00:00Z'};
  late final _requests = <Json>[{'id': 'r1', 'kind': 'invitation', 'agencyName': 'Moon Talent', 'agencyCode': 'A1002', 'createdAt': s.ago(const Duration(hours: 5))}];
  final _asking = <Json>[{'id': 'q1', 'kind': 'request', 'person': 'usman'}, {'id': 'q2', 'kind': 'invitation', 'person': 'hira'}];
  static const _plan = {'from': '2026-12', 'minMinutes': 1800, 'minGiftEarnings': 5000000, 'shareBps': 2000};
  Json? _nextPlan;

  static Json _work(int minutes, int gifts, int target) => {'minutes': minutes, 'giftEarnings': gifts, 'targetMinutes': 2400, 'targetEarnings': target};
  final _hosts = <String, Json>{'sana': _work(3350, 21400000, 20000000), 'ayesha': _work(2710, 12800000, 15000000), 'mahnoor': _work(1960, 6100000, 10000000), 'fahad': _work(840, 1350000, 5000000)};

  /// "2026-12"; [by] months from now.
  static String _month(int by) {
    final now = DateTime.now().toUtc().add(const Duration(hours: 5)), d = DateTime.utc(now.year, now.month + by);
    return '${d.year}-${'${d.month}'.padLeft(2, '0')}';
  }

  Json _host(String? asked) {
    final month = asked ?? _month(0), last = asked != null && asked != _month(0), today = DateTime.now().toUtc().add(const Duration(hours: 5));
    final days = last ? DateTime.utc(today.year, today.month, 0).day : today.day;
    return {
      'host': {'status': 'approved', 'about': 'Ghazal evenings', 'reason': null, 'appliedAt': '2026-11-01T10:00:00Z', 'approvedAt': '2026-11-02T10:00:00Z', 'targetMinutes': 2400, 'targetEarnings': 10000000},
      'agency': _agency, 'plan': _agency == null ? null : _plan, 'requests': _requests, 'rules': _rules, 'earningsPerUsd': 2000000,
      'report': {
        'month': month,
        'stats': {'minutes': 2610, 'days': 21, 'giftEarnings': 11450000, 'gifts': 318, 'ruleId': 'p5', 'ruleName': 'Bronze', 'salary': 1200000, 'bonus': 385000, 'daysMet': 9, 'weeksMet': 2, 'agencyBonus': 229000, 'reward': 1814000, 'rank': 4, 'of': 36},
        'now': {'day': {'minutes': 135, 'giftEarnings': 420000}, 'week': {'minutes': 410, 'giftEarnings': 1650000}},
        'daily': [for (var d = 1; d <= days; d++) {'day': '$month-${'$d'.padLeft(2, '0')}', 'minutes': d % 6 == 0 ? 0 : 60 + d * 37 % 150, 'giftEarnings': d % 6 == 0 ? 0 : 120000 + d * 83000 % 900000}],
        'history': [
          {'month': _month(0), 'minutes': 2610, 'giftEarnings': 11450000, 'reward': null, 'status': null}, {'month': _month(-1), 'minutes': 2480, 'giftEarnings': 10200000, 'reward': 1510000, 'status': 'ready'},
          {'month': _month(-2), 'minutes': 1320, 'giftEarnings': 2400000, 'reward': 245000, 'status': 'paid'},
        ],
      },
    };
  }

  Json _person(String id) {
    final p = s.people.person(id);
    return {'userId': id, 'publicId': p['publicId'], 'username': id, 'displayName': p['name'], 'photoUrl': p['photoUrl']};
  }

  Json _panel(String? asked) {
    final gifts = _hosts.values.fold<int>(0, (n, h) => n + (h['giftEarnings'] as int)), bonus = _hosts.values.where((h) => (h['giftEarnings'] as int) >= 5000000 && (h['minutes'] as int) >= 1800).fold<int>(0, (n, h) => n + (h['giftEarnings'] as int) ~/ 50);
    return {
      'agency': {'id': 'a3', 'name': 'Mehfil Stars', 'code': 'AG1003', 'status': 'approved', 'reason': null, 'contact': 'Preview', 'appliedAt': '2026-11-01T10:00:00Z', 'approvedAt': '2026-11-02T10:00:00Z', 'owner': true},
      'plan': _plan, 'nextPlan': _nextPlan, 'earningsPerUsd': 2000000,
      'requests': [for (final r in _asking) {..._person('${r['person']}'), 'id': r['id'], 'kind': r['kind'], 'hostStatus': r['kind'] == 'request' ? 'approved' : null, 'createdAt': s.now}],
      'report': {
        'month': asked ?? _month(0),
        'stats': {'giftEarnings': gifts, 'commissionBps': 1000, 'monthlyTarget': 50000000, 'targetRequired': false, 'commission': gifts ~/ 10, 'hostBonus': bonus, 'net': gifts ~/ 10 - bonus, 'rank': 3, 'of': 12},
        'members': [
          {..._person(meId), 'role': 'owner', 'joinedAt': '2026-11-02T10:00:00Z', 'current': true, 'hostStatus': 'approved', 'minutes': 0, 'giftEarnings': 0, 'targetMinutes': 0, 'targetEarnings': 0, 'bonus': 0, 'now': null},
          for (final (i, e) in _hosts.entries.indexed) {
            ..._person(e.key), ...e.value, 'role': 'host', 'joinedAt': '2026-11-04T10:00:00Z', 'current': true, 'hostStatus': 'approved', 'bonus': 0,
            'now': {'day': {'minutes': (e.value['minutes'] as int) ~/ 24, 'giftEarnings': (e.value['giftEarnings'] as int) ~/ (20 + 9 * i)}, 'week': {'minutes': (e.value['minutes'] as int) ~/ 5, 'giftEarnings': (e.value['giftEarnings'] as int) ~/ (5 - i)}},
          },
        ],
        'history': [{'month': _month(-1), 'giftEarnings': 38200000, 'commissionBps': 1000, 'amount': 3310000, 'hostBonus': 510000, 'status': 'ready'}, {'month': _month(-2), 'giftEarnings': 21500000, 'commissionBps': 1000, 'amount': 2150000, 'hostBonus': 0, 'status': 'paid'}],
      },
    };
  }
}
