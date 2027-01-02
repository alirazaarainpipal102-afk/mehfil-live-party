import 'dart:async';
import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:material_ui/material_ui.dart';
import 'package:mehfil_live_party/app.dart';
import 'package:mehfil_live_party/core/models.dart';
import 'package:mehfil_live_party/core/providers.dart';
import 'package:mehfil_live_party/features/help/inbox.dart';
import 'package:mehfil_live_party/features/partner/host_work.dart';
import 'package:mehfil_live_party/features/partner/partner_widgets.dart';
import 'package:mehfil_live_party/preview/sample/sample.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// The sample server, with answers replaced and requests written down.
class _Server extends Sample {
  _Server() : super(lively: false);
  final answers = <String, Object?>{}, sent = <String>[];
  @override
  Future<http.Response> handle(http.Request r) async {
    final path = r.url.path.replaceFirst('/api', '');
    if (r.method != 'GET' && path.contains('/me/')) sent.add('${r.method} $path ${r.body}'.trim());
    if (r.method == 'GET' && answers.containsKey(path)) return http.Response.bytes(utf8.encode(jsonEncode(answers[path])), 200, headers: {'content-type': 'application/json'});
    if (r.method == 'POST' && path.endsWith('/apply')) return http.Response('', 204);
    return super.handle(r);
  }
}

void main() {
  late ProviderContainer box;
  late _Server server;
  Future<void> settle(WidgetTester t) async {
    for (var i = 0; i < 12; i++) {
      await t.pump(const Duration(milliseconds: 100));
    }
  }

  Future<void> open(WidgetTester t, String path, {Map<String, Object?> answers = const {}, String lang = 'en'}) async {
    t.view.physicalSize = const Size(360, 3200); // tall, so that the whole page is built
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    SharedPreferences.setMockInitialValues({'lang': lang});
    server = _Server()..answers.addAll(answers);
    box = ProviderContainer(retry: (_, _) => null, overrides: [prefsProvider.overrideWithValue(await SharedPreferences.getInstance()), ...server.overrides(signedIn: true)]);
    addTearDown(box.dispose);
    await t.pumpWidget(UncontrolledProviderScope(container: box, child: const MehfilApp()));
    await settle(t);
    unawaited(box.read(routerProvider).push(path));
    await settle(t);
    expect(t.takeException(), isNull);
  }

  Future<void> close(WidgetTester t) async {
    await t.pumpWidget(const SizedBox());
    box.dispose();
    await t.pump(const Duration(seconds: 40));
  }

  Future<void> tap(WidgetTester t, Finder f) async {
    await t.tap(f);
    await settle(t);
  }

  testWidgets('a host sees today, the week, the salary level and what the agency gives', (t) async {
    await open(t, '/host');
    // Today: 2h 15m and 420K. Daily 1 is reached, Daily 2 is next. This week nothing is reached yet.
    expect(find.text('Daily target'), findsOneWidget);
    expect(find.text('420K / 1M'), findsOneWidget);
    expect(find.text('1.65M / 2M'), findsOneWidget);
    expect(find.text('Target bonus (9 days, 2 weeks)'), findsOneWidget);
    expect(find.text('1,814,000'), findsNWidgets(2), reason: 'on the card and as the total');
    expect(find.textContaining('gives you \u206620%\u2069 of its commission'), findsOneWidget);
    // Last month shows no target of today.
    await tap(t, find.text('Last month'));
    expect(find.text('Daily target'), findsNothing);
    expect(find.text('Salary and bonus of the month'), findsOneWidget);
    await close(t);
  });

  testWidgets('leaving an agency, then accepting an invitation', (t) async {
    await open(t, '/host');
    await tap(t, find.text('Leave'));
    await tap(t, find.widgetWithText(FilledButton, 'Leave'));
    expect(find.text('You are not in an agency. You can work without one.'), findsOneWidget);
    await tap(t, find.text('Accept'));
    expect(find.text('Moon Talent'), findsOneWidget);
    expect(server.sent, ['DELETE /v1/me/host/agency', 'POST /v1/me/host/requests/r1 {"accept":true}']);
    await close(t);
  });

  testWidgets('applying as a host needs a text and the age, and shows what hosts earn', (t) async {
    final rules = [{'id': 'x', 'period': 'day', 'name': 'Daily 1', 'minMinutes': 120, 'minGiftEarnings': 300000, 'rewardEarnings': 15000}];
    await open(t, '/host', answers: {'/v1/me/host': {
      'host': null, 'agency': null, 'plan': null, 'rules': rules, 'report': null, 'requests': [{'id': 'r9', 'kind': 'invitation', 'agencyName': 'Moon', 'agencyCode': 'A1002'}],
    }});
    expect(find.text('Daily target · Daily 1'), findsOneWidget);
    expect(find.text('Apply as a host first. You can accept when you are approved.'), findsOneWidget);
    expect(find.text('Accept'), findsNothing);
    await t.enterText(find.byType(TextField).first, 'Ghazal and poetry');
    await t.enterText(find.byType(TextField).last, 'a1002');
    await tap(t, find.text('Apply'));
    expect(server.sent, isEmpty, reason: 'the age is not confirmed');
    await tap(t, find.byType(Checkbox));
    await tap(t, find.text('Apply'));
    expect(server.sent, ['POST /v1/me/host/apply {"about":"Ghazal and poetry","agencyCode":"A1002","adult":true}']);
    await close(t);
  });

  testWidgets('the agency panel: requests, a host target, the target for all and an invitation', (t) async {
    await open(t, '/host?tab=agency');
    expect(find.text('Mehfil Stars'), findsOneWidget);
    expect(find.text('Usman Raza (10000006)'), findsOneWidget);
    await tap(t, find.text('Accept'));
    expect(find.text('Usman Raza'), findsOneWidget, reason: 'in the list of hosts now');

    await tap(t, find.byType(PopupMenuButton<String>).first);
    await tap(t, find.text('Set target'));
    await t.enterText(find.byType(TextField).first, '۵۰');
    await t.enterText(find.byType(TextField).last, '7000000');
    await tap(t, find.text('Save'));
    expect(server.sent.last, 'PUT /v1/me/agency/hosts/sana/targets {"targetMinutes":3000,"targetEarnings":7000000}');

    await tap(t, find.text('Change'));
    await tap(t, find.text('Save'));
    expect(server.sent.last, 'PUT /v1/me/agency/plan {"minMinutes":1800,"minGiftEarnings":5000000,"shareBps":2000}');
    expect(find.textContaining('From '), findsWidgets, reason: 'the change waits for the next month');

    await tap(t, find.text('Invite a host'));
    await t.enterText(find.byType(TextField), '10000004');
    await tap(t, find.text('Confirm'));
    expect(find.text('Hamza Ali (10000004)'), findsOneWidget);

    await tap(t, find.text('Today'));
    expect(find.text('21.4M'), findsNothing);
    await tap(t, find.byType(PopupMenuButton<String>).first);
    await tap(t, find.text('Remove'));
    await tap(t, find.widgetWithText(FilledButton, 'Remove'));
    expect(server.sent.last, startsWith('DELETE /v1/me/agency/hosts/'));
    await close(t);
  });

  testWidgets('a manager sees hosts and targets but no commission', (t) async {
    final whole = Sample(lively: false).answer('/v1/me/agency')! as Json, report = whole['report'] as Json;
    await open(t, '/host?tab=agency', lang: 'ur', answers: {'/v1/me/agency': {
      ...whole, 'agency': {...whole['agency'] as Json, 'owner': false}, 'report': {...report, 'history': <Json>[], 'stats': {...report['stats'] as Json, 'commission': null, 'commissionBps': null, 'hostBonus': null, 'net': null}},
    }});
    expect(find.text('Sana Malik'), findsOneWidget);
    expect(find.textContaining('کمیشن · '), findsNothing);
    expect(find.text('کمیشن کی ادائیگیاں'), findsNothing);
    expect(find.text('بدلیں'), findsNothing);
    await close(t);
  });

  testWidgets('registering an agency', (t) async {
    await open(t, '/host?tab=agency', answers: {'/v1/me/agency': {'agency': null, 'plan': null, 'nextPlan': null, 'requests': <Json>[], 'report': null}});
    await t.enterText(find.byType(TextField).first, 'Lahore Stars');
    await t.enterText(find.byType(TextField).last, '03001234567');
    await tap(t, find.byType(Checkbox));
    await tap(t, find.widgetWithText(FilledButton, 'Register agency'));
    expect(server.sent, ['POST /v1/me/agency/apply {"name":"Lahore Stars","contact":"03001234567","adult":true}']);
    await close(t);
  });

  testWidgets('a day of the chart', (t) async {
    await open(t, '/host');
    final bars = find.byType(DayBars);
    expect(bars, findsOneWidget);
    await t.tapAt(t.getBottomLeft(bars) + const Offset(20, -20));
    await t.pump();
    expect(find.descendant(of: bars, matching: find.textContaining(RegExp('^01/'))), findsOneWidget);
    await close(t);
  });

  test('news about work opens the right page', () {
    String? to(String code) => inboxTarget(Doc('1', {'kind': 'partner', 'data': {'code': code}}));
    expect([to('host_paid'), to('agency_invitation'), to('agency_request'), to('agency_paid')], ['/host', '/host', '/host?tab=agency', '/host?tab=agency']);
    expect([monthName('2026-12'), percent(750), hours(135)], ['\u2066Dec 2026\u2069', '\u20667.5%\u2069', '\u20662h 15m\u2069']);
  });
}
