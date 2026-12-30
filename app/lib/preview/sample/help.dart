import '../../core/models.dart';
import 'sample.dart';

/// Inbox, reports and support.
class SampleHelp {
  SampleHelp(this.s) {
    s
      ..on('GET', '/v1/me/notifications', (a) {
        final before = int.tryParse(a.query['before'] ?? ''), limit = int.parse(a.query['limit'] ?? '30');
        return {'unread': _notes.where((n) => n['read'] == false).length, 'items': _notes.where((n) => before == null || (n['id'] as int) < before).take(limit).toList()};
      })
      ..on('POST', '/v1/me/notifications/read', (_) {
        for (final n in _notes) {
          n['read'] = true;
        }
        return null;
      })
      ..on('GET', '/v1/reports', (_) => _reports.reversed.toList())
      ..on('POST', '/v1/reports', (a) {
        _reports.add({'id': 'x${s.nextId()}', 'number': 1000 + _reports.length, 'kind': a.body['kind'], 'status': 'open', 'createdAt': s.now, 'closedAt': null});
        return _reports.last;
      })
      ..on('GET', '/v1/support/tickets', (_) => _tickets.reversed.toList())
      ..on('GET', '/v1/support/tickets/:id', (a) => _ticket(a['id']))
      ..on('POST', '/v1/support/tickets', (a) {
        _tickets.add({'id': 't${s.nextId()}', 'number': 1000 + _tickets.length, 'subject': a.body['subject'], 'category': a.body['category'], 'status': 'open', 'createdAt': s.now, 'updatedAt': s.now, 'messages': [_message(a.body)]});
        return _tickets.last;
      })
      ..on('POST', '/v1/support/tickets/:id/messages', (a) {
        (_ticket(a['id'])['messages'] as List).add(_message(a.body));
        return <String, dynamic>{};
      })
      ..on('POST', '/v1/support/tickets/:id/resolve', (a) {
        _ticket(a['id'])['status'] = 'resolved';
        return null;
      })
      ..on('POST', '/v1/me/attachments', (a) => s.money.keep(a.bytes))
      ..on('POST', '/v1/me/voice-notes', (a) => s.money.keep(a.bytes))
      ..on('GET', '/v1/me/attachments/:id', (a) => s.money.pictures[a['id']] ?? (throw missing));
  }
  final Sample s;
  late final _notes = [
    for (final (i, (kind, title, body, data)) in const [
      ('room_invite', 'Shaam-e-Ghazal', 'Ayesha Noor invited you to this room.', {'roomId': 'r1'}), ('system', 'Khush aamdeed!', 'Welcome to Mehfil Live. This is a preview with sample people.', <String, String>{}),
    ].indexed)
      <String, dynamic>{'id': 9 - i, 'kind': kind, 'title': title, 'body': body, 'data': data, 'read': i > 0, 'createdAt': s.ago(Duration(minutes: 12 + 90 * i))},
  ];
  final _reports = <Json>[], _tickets = <Json>[];
  Json _ticket(String id) => _tickets.firstWhere((t) => t['id'] == id, orElse: () => throw missing);
  Json _message(Json b) => {'id': s.nextId(), 'from': 'me', 'body': b['message'], 'createdAt': s.now, 'attachmentIds': b['attachmentIds'] ?? <String>[]};
}
