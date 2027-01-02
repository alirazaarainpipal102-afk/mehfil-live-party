import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api.dart';
import '../../core/models.dart';

/// Host and agency work of server/. Pay is worked out there; the phone only shows it.
class PartnerApi {
  PartnerApi(this._api);
  final Api _api;
  Future<Doc> _read(String path) async => Doc('', Map<String, dynamic>.from((await _api.call('GET', path))! as Map));

  /// [month] is "2026-12", or empty for this month.
  Future<Doc> host(String month) => _read('/v1/me/host${month.isEmpty ? '' : '?month=$month'}');
  Future<Doc> agency(String month) => _read('/v1/me/agency${month.isEmpty ? '' : '?month=$month'}');

  Future<void> applyHost(String about, String code) => _api.call('POST', '/v1/me/host/apply', {'about': about, if (code.isNotEmpty) 'agencyCode': code, 'adult': true});
  Future<void> join(String code) => _api.call('POST', '/v1/me/host/join', {'agencyCode': code});
  Future<void> leave() => _api.call('DELETE', '/v1/me/host/agency');

  /// An agency's invitation to me, or my own request.
  Future<void> answerAgency(String id, {required bool accept}) => _api.call('POST', '/v1/me/host/requests/$id', {'accept': accept});

  Future<void> applyAgency(String name, String contact) => _api.call('POST', '/v1/me/agency/apply', {'name': name, 'contact': contact, 'adult': true});
  Future<void> invite(int publicId) => _api.call('POST', '/v1/me/agency/invitations', {'publicId': publicId});
  Future<void> answerHost(String id, {required bool accept}) => _api.call('POST', '/v1/me/agency/requests/$id', {'accept': accept});
  Future<void> remove(String host) => _api.call('DELETE', '/v1/me/agency/hosts/$host');
  Future<void> targets(String host, {required int minutes, required int earnings}) => _api.call('PUT', '/v1/me/agency/hosts/$host/targets', {'targetMinutes': minutes, 'targetEarnings': earnings});

  /// The month it starts to count.
  Future<String> plan({required int minutes, required int earnings, required int shareBps}) async =>
      '${((await _api.call('PUT', '/v1/me/agency/plan', {'minMinutes': minutes, 'minGiftEarnings': earnings, 'shareBps': shareBps}))! as Map)['from']}';
}

final partnerApi = Provider<PartnerApi>((ref) => PartnerApi(ref.watch(apiProvider)));
final hostWorkProvider = FutureProvider.autoDispose.family<Doc, String>((ref, month) => ref.watch(partnerApi).host(month));
final agencyWorkProvider = FutureProvider.autoDispose.family<Doc, String>((ref, month) => ref.watch(partnerApi).agency(month));

List<Doc> docsOf(Object? v) => [for (final m in v as List? ?? const []) Doc('${(m as Map)['id'] ?? ''}', Map<String, dynamic>.from(m))];

/// The calendar month before this one, in Pakistan time, as the server names it.
String lastMonth() {
  final now = DateTime.now().toUtc().add(const Duration(hours: 5)), d = DateTime.utc(now.year, now.month - 1);
  return '${d.year}-${'${d.month}'.padLeft(2, '0')}';
}
