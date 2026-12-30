import 'dart:typed_data';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api.dart';
import '../../core/models.dart';
import '../../core/providers.dart';
import '../../core/services.dart';

List<Doc> _docs(Object? v) => [for (final m in v! as List) Doc('${(m as Map)['id']}', Map<String, dynamic>.from(m))];

/// Inbox, reports and support of server/.
class HelpApi {
  HelpApi(this._api);
  final Api _api;

  Future<({int unread, List<Doc> items})> inbox({int? before, int limit = 30}) async {
    final m = (await _api.call('GET', '/v1/me/notifications?limit=$limit${before == null ? '' : '&before=$before'}'))! as Map;
    return (unread: m['unread'] as int, items: _docs(m['items']));
  }

  Future<void> read(int upTo) => _api.call('POST', '/v1/me/notifications/read', {'upTo': upTo});

  Future<List<Doc>> reports() async => _docs(await _api.call('GET', '/v1/reports'));
  Future<void> report(Json report) => _api.call('POST', '/v1/reports', report);

  Future<List<Doc>> tickets() async => _docs(await _api.call('GET', '/v1/support/tickets'));
  Future<Doc> ticket(String id) async => Doc(id, Map<String, dynamic>.from((await _api.call('GET', '/v1/support/tickets/$id'))! as Map));
  Future<String> ask(Json ticket) async => '${((await _api.call('POST', '/v1/support/tickets', ticket))! as Map)['id']}';
  Future<void> write(String id, Json message) => _api.call('POST', '/v1/support/tickets/$id/messages', message);
  Future<void> resolve(String id) => _api.call('POST', '/v1/support/tickets/$id/resolve');

  Future<String> upload(Uint8List picture) => _api.upload('/v1/me/attachments', picture);
  Future<Uint8List> picture(String id) => _api.picture('/v1/me/attachments/$id');
}

final helpApi = Provider<HelpApi>((ref) => HelpApi(ref.watch(apiProvider)));

/// How many notifications are unread. Asked again when the home page refreshes.
final unreadProvider = FutureProvider.autoDispose<int>((ref) async {
  if (ref.watch(uidProvider).value == null) return 0;
  return (await ref.watch(helpApi).inbox(limit: 1)).unread;
});
final reportsProvider = FutureProvider.autoDispose<List<Doc>>((ref) => ref.watch(helpApi).reports());
final ticketsProvider = FutureProvider.autoDispose<List<Doc>>((ref) => ref.watch(helpApi).tickets());
final ticketProvider = FutureProvider.autoDispose.family<Doc, String>((ref, id) => ref.watch(helpApi).ticket(id));
final attachmentProvider = FutureProvider.autoDispose.family<Uint8List, String>((ref, id) => ref.watch(helpApi).picture(id));

/// Opens the phone's gallery. Null when the person chose nothing.
final choosePicture = Provider<Future<Uint8List?> Function()>((_) => () async => (await pickPhoto())?.readAsBytes());

DateTime? time(Doc d, String key) => DateTime.tryParse(d.s(key))?.toLocal();
