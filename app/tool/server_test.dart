// Runs the app's own client code against a real server. Started by scripts/app-e2e.sh.
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:mehfil_live_party/core/api.dart';
import 'package:mehfil_live_party/core/models.dart';
import 'package:mehfil_live_party/core/services.dart';

class _Store implements SessionStore {
  String? value;
  @override
  Future<String?> read() async => value;
  @override
  Future<void> write(String? v) async => value = v;
}

void main() {
  test('sign in, profile, wallet, history, relaunch, sign out, delete', () async {
    final base = Platform.environment['API_URL']!, store = _Store(), api = Api(base, store), auth = ApiAuth(api, 'device-e2e-1', googleToken: () async => null);
    var changed = 0;
    final backend = ApiBackend(api, () => changed++);
    expect(await api.open('GET', '/v1/auth/methods'), {'phone': true, 'google': false});

    AppError? refused;
    await auth.sendCode('+923005550000', onSent: (_) => fail('no SMS provider'), onError: (e) => refused = e);
    expect(refused?.code, 'unavailable');
    String? sent;
    await auth.sendCode(Platform.environment['TEST_PHONE']!, onSent: (id) => sent = id, onError: (e) => throw e);
    await expectLater(auth.confirmCode(sent!, '000000'), throwsA(isA<AppError>().having((e) => e.code, 'code', 'wrong_code')));
    await auth.confirmCode(sent!, '731902');
    expect(api.uid, isNotNull);

    final name = 'e2e_${DateTime.now().millisecondsSinceEpoch % 100000000}';
    await backend.call('updateProfile', {'displayName': 'ثنا', 'bio': 'سلام', 'gender': 'unspecified', 'country': 'PK', 'photoUrl': '', 'username': name});
    expect(changed, 1);
    final me = User(userDoc(Map<String, dynamic>.from((await api.call('GET', '/v1/me'))! as Map)));
    expect((me.name, me.username, me.country, me.gender, me.level), ('ثنا', name, 'PK', 'unspecified', 1));
    expect((await api.call('GET', '/v1/me/wallet'))! as Map, containsPair('purchasedCoins', 0));
    expect(await ledgerPage(api, 'coin'), isEmpty);
    await expectLater(backend.call('createRoom'), throwsA(isA<AppError>().having((e) => e.code, 'code', 'unavailable')));

    // A new launch of the app, with an access token the server no longer accepts.
    store.value = store.value!.replaceFirst(RegExp('"accessToken":"[^"]+"'), '"accessToken":"expired"');
    final again = Api(base, store);
    expect(((await again.call('GET', '/v1/me'))! as Map)['id'], me.uid);
    expect(store.value, isNot(contains('expired')));

    final auth2 = ApiAuth(again, 'device-e2e-1', googleToken: () async => null);
    await ApiBackend(again, () {}).call('deleteAccount');
    await auth2.signOut();
    expect(store.value, isNull);
  });
}
