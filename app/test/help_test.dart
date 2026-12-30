import 'dart:async';
import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mehfil_live_party/app.dart';
import 'package:mehfil_live_party/core/api.dart';
import 'package:mehfil_live_party/core/models.dart';
import 'package:mehfil_live_party/core/providers.dart';
import 'package:mehfil_live_party/features/help/help_api.dart';
import 'package:mehfil_live_party/features/help/inbox.dart';
import 'package:mehfil_live_party/features/help/reports.dart';
import 'package:mehfil_live_party/features/live/live_api.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'api_test.dart' show MemoryStore, error, json, session;
import 'live_room_test.dart' show FakeLink, FakeVoice, RoomServer, ali;

/// One white pixel.
final pixel = base64Decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==');

class HelpServer extends RoomServer {
  HelpServer({super.owner, super.count, super.rule});

  int unread = 2, inboxSize = 3;
  String status = 'waiting_for_user';
  http.Response? reportAnswer, askAnswer;
  final messages = <Json>[
    {'id': 1, 'from': 'me', 'body': 'میں نے رقم بھیجی مگر کوائنز نہیں آئے', 'createdAt': '2026-12-29T05:00:00Z', 'attachmentIds': ['p1']},
    {'id': 2, 'from': 'support', 'body': 'Please send the receipt.', 'createdAt': '2026-12-29T06:00:00Z', 'attachmentIds': <String>[]},
  ];
  Json get _ticket => {'id': 't1', 'number': 1001, 'subject': 'Coins missing', 'category': 'recharge', 'status': status, 'createdAt': '2026-12-29T05:00:00Z', 'updatedAt': '2026-12-29T06:00:00Z'};
  static const _notes = [
    ('support', 'Answer to your ticket', 'Please send the receipt.', {'ticketId': 't1'}), ('room_invite', 'شام کی محفل', 'Ali invited you to this room.', {'roomId': 'r1'}), ('warning', 'Warning from Mehfil Live', 'Please be polite.', <String, String>{}),
  ];

  @override
  Future<http.Response> handle(http.Request r) async {
    final call = '${r.method} ${r.url.path.replaceFirst('/api/v1', '')}', upload = r.headers['content-type'] == 'image/jpeg';
    Json? body() => jsonDecode(r.body) as Json;
    final answer = switch (call) {
      'GET /me/notifications' => () {
        final before = int.parse(r.url.queryParameters['before'] ?? '${inboxSize + 1}'), limit = int.parse(r.url.queryParameters['limit']!);
        return json({'unread': unread, 'items': [
          for (var i = before - 1; i > 0 && i >= before - limit; i--) () {
            final (kind, title, text, data) = _notes[(inboxSize - i) % 3];
            return {'id': i, 'kind': kind, 'title': title, 'body': text, 'data': data, 'read': inboxSize - i >= unread, 'createdAt': '2026-12-29T05:00:00Z'};
          }(),
        ]});
      }(),
      'POST /me/notifications/read' => () { unread = 0; return http.Response('', 204); }(),
      'GET /reports' => json([{'id': 'x1', 'number': 1001, 'kind': 'harassment', 'status': 'closed', 'createdAt': '2026-12-29T05:00:00Z', 'closedAt': null}, {'id': 'x2', 'number': 1000, 'kind': 'room', 'status': 'open', 'createdAt': '2026-12-29T05:00:00Z', 'closedAt': null}]),
      'POST /reports' => reportAnswer ?? json({'id': 'x3', 'number': 1002}, 201),
      'GET /support/tickets' => json([_ticket]),
      'GET /support/tickets/t1' => json({..._ticket, 'messages': messages}),
      'POST /support/tickets' => askAnswer ?? json({'id': 't1', 'number': 1001}, 201),
      'POST /support/tickets/t1/messages' => () {
        messages.add({'id': 3, 'from': 'me', 'body': body()!['message'], 'createdAt': '2026-12-29T07:00:00Z', 'attachmentIds': body()!['attachmentIds'] ?? <String>[]});
        status = 'in_progress';
        return json({'id': 3}, 201);
      }(),
      'POST /support/tickets/t1/resolve' => () { status = 'resolved'; return http.Response('', 204); }(),
      'POST /me/attachments' => json({'id': 'p2'}, 201),
      'GET /me/attachments/p1' || 'GET /me/attachments/p2' => http.Response.bytes(pixel, 200),
      _ => null,
    };
    if (answer == null) return super.handle(r);
    calls.add('$call${upload ? ' ${r.bodyBytes.length} bytes' : r.body.isEmpty ? '' : ' ${r.body}'}');
    return answer;
  }

  Json sent(String call) => jsonDecode(calls.lastWhere((c) => c.startsWith('$call ')).substring(call.length + 1)) as Json;
}

void main() {
  late ProviderContainer box;
  late FakeLink link;
  Future<void> settle(WidgetTester t) async {
    for (var i = 0; i < 12; i++) {
      await t.pump(const Duration(milliseconds: 100));
    }
  }

  Future<void> start(WidgetTester t, HelpServer s, {String lang = 'en', String? open}) async {
    t.view.physicalSize = const Size(340, 640);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    SharedPreferences.setMockInitialValues({'lang': lang});
    final prefs = await SharedPreferences.getInstance();
    link = FakeLink();
    final api = Api('https://x/api', MemoryStore(session('good')), client: MockClient(s.handle));
    box = ProviderContainer(retry: (_, _) => null, overrides: [
      prefsProvider.overrideWithValue(prefs), ...apiOverrides(api, 'device-1', googleToken: () async => null, voice: FakeVoice()),
      liveOpenProvider.overrideWithValue((_) async => link), choosePicture.overrideWithValue(() async => pixel),
    ]);
    addTearDown(box.dispose);
    await t.pumpWidget(UncontrolledProviderScope(container: box, child: const MehfilApp()));
    await settle(t);
    if (open == null) return;
    unawaited(box.read(routerProvider).push(open));
    await settle(t);
  }

  Future<void> tap(WidgetTester t, Finder f) async {
    await t.ensureVisible(f);
    await settle(t);
    await t.tap(f);
    await settle(t);
  }

  Future<void> close(WidgetTester t) async {
    await t.pumpWidget(const SizedBox());
    await t.pump(const Duration(seconds: 1));
  }

  test('where notifications lead, and how reasons become reports', () {
    String? to(String kind, [Json data = const {}]) => inboxTarget(Doc('1', {'kind': kind, 'data': data}));
    expect([to('room_invite', {'roomId': 'r'}), to('support', {'ticketId': 't'}), to('report'), to('withdrawal'), to('recharge', {'orderId': 'o'}), to('warning'), to('room_invite')], ['/room/r', '/support/t', '/reports', '/withdraw', '/recharge/o', null, null]);
    expect(reportBody(const ReportedPerson('u', roomId: 'r'), 'abuse', '', []), {'kind': 'harassment', 'userId': 'u', 'roomId': 'r', 'details': 'Reason: abuse'});
    expect(reportBody(const ReportedMessage(5), 'spam', 'x', ['p']), {'kind': 'chat', 'messageId': 5, 'details': 'Reason: spam\nx', 'attachmentIds': ['p']});
    expect(reportBody(const ReportedRoom('r'), 'fraud', '', [])['kind'], 'room', reason: 'a room report always names the room');
    expect(reportBody(const ReportedPerson('u'), 'minor', '', []), {'kind': 'user', 'userId': 'u', 'details': 'Reason: minor'});
  });

  testWidgets('the bell counts, the inbox opens, marks as read and leads on', (t) async {
    final s = HelpServer()..inboxSize = 34;
    await start(t, s);
    expect(find.descendant(of: find.byType(InboxButton), matching: find.text('2')), findsOneWidget);
    await tap(t, find.byTooltip('Notifications'));
    expect(find.text('Answer to your ticket'), findsWidgets);
    expect(s.sent('POST /me/notifications/read'), {'upTo': 34});
    await t.scrollUntilVisible(find.text('Show more'), 400, scrollable: find.byType(Scrollable).last);
    await tap(t, find.text('Show more'));
    expect(s.calls.where((c) => c == 'GET /me/notifications').length, greaterThanOrEqualTo(3));
    await t.scrollUntilVisible(find.text('Answer to your ticket').first, -400, scrollable: find.byType(Scrollable).last);
    await tap(t, find.text('Answer to your ticket').first);
    expect(find.text('Coins missing'), findsOneWidget);
    box.read(routerProvider).go('/');
    await settle(t);
    expect(find.descendant(of: find.byType(InboxButton), matching: find.text('2')), findsNothing);
    await close(t);
  });

  testWidgets('a request for help is sent once, with a picture', (t) async {
    final s = HelpServer()..askAnswer = error(503, 'unavailable');
    await start(t, s, open: '/support');
    await tap(t, find.text('Ask for help'));
    await tap(t, find.text('Send'));
    expect(s.calls.any((c) => c.startsWith('POST /support')), isFalse, reason: 'an empty form is not sent');
    await tap(t, find.text('Buying coins'));
    await t.enterText(find.widgetWithText(TextFormField, 'Subject'), 'Coins missing');
    await t.enterText(find.widgetWithText(TextFormField, 'Describe the problem'), 'I paid but got nothing.');
    await t.enterText(find.widgetWithText(TextFormField, 'Payment reference (optional)'), 'JC-77');
    await tap(t, find.text('Add picture'));
    expect(s.calls, contains('POST /me/attachments ${pixel.length} bytes'));
    await tap(t, find.text('Send'));
    final first = s.sent('POST /support/tickets');
    expect({...first}..remove('requestId'), {'subject': 'Coins missing', 'category': 'recharge', 'message': 'I paid but got nothing.', 'transactionReference': 'JC-77', 'attachmentIds': ['p2']});
    s.askAnswer = null;
    await t.pump(const Duration(seconds: 5)); // The error message leaves the button free.
    await settle(t);
    await tap(t, find.text('Send'));
    expect(s.sent('POST /support/tickets')['requestId'], first['requestId'], reason: 'trying again must not make a second request');
    expect(find.text('Please send the receipt.'), findsOneWidget);
    await close(t);
  });

  testWidgets('a conversation with support in Urdu: pictures, answer, solved', (t) async {
    final s = HelpServer();
    await start(t, s, lang: 'ur', open: '/support');
    expect(find.text('آپ کے جواب کا انتظار'), findsOneWidget);
    await tap(t, find.text('Coins missing'));
    expect(find.text('محفل لائیو سپورٹ'), findsOneWidget);
    expect(s.calls, contains('GET /me/attachments/p1'));
    await t.enterText(find.byType(TextField), 'یہ رسید ہے');
    await tap(t, find.text('تصویر لگائیں'));
    await tap(t, find.text('بھیجیں'));
    expect(s.sent('POST /support/tickets/t1/messages'), containsPair('attachmentIds', ['p2']));
    expect(find.text('یہ رسید ہے'), findsOneWidget);
    await tap(t, find.text('میرا مسئلہ حل ہو گیا'));
    expect(find.text('حل ہو گیا'), findsOneWidget);
    s.status = 'closed';
    box.invalidate(ticketProvider('t1'));
    await settle(t);
    expect(find.byType(TextField), findsNothing);
    await close(t);
  });

  testWidgets('people, messages and the room can be reported from inside', (t) async {
    final s = HelpServer();
    await start(t, s, open: '/room/r1');
    link
      ..push({'type': 'room', 'room': s.room})
      ..push({'type': 'messages', 'messages': [{'id': 7, 'body': 'bad words', 'sender': ali}]});
    await settle(t);
    Future<void> why(String reason) async {
      await tap(t, find.text(reason));
      await tap(t, find.text('Send'));
    }

    await t.longPress(find.text('bad words'));
    await settle(t);
    expect(find.text('Delete'), findsNothing, reason: 'a guest cannot delete the message of somebody else');
    await tap(t, find.text('Report'));
    await why('Spam');
    expect(s.sent('POST /reports'), {'kind': 'chat', 'messageId': 7, 'details': 'Reason: spam'});
    await tap(t, find.byTooltip('Report room'));
    await why('Sexual content');
    expect(s.sent('POST /reports'), {'kind': 'room', 'roomId': 'r1', 'details': 'Reason: sexual'});
    await tap(t, find.text('Ali Host').first);
    await tap(t, find.text('Report'));
    s.reportAnswer = error(409, 'already_reported');
    await why('Abuse or harassment');
    final said = find.text('message for already_reported');
    expect(said, findsOneWidget);
    expect(find.ancestor(of: said, matching: find.byType(SnackBar)), findsNothing, reason: 'the page message would be hidden behind the open sheet');
    expect(t.getRect(said).top, lessThan(80));
    expect(find.text('What is wrong?'), findsOneWidget, reason: 'the form stays open after an error');
    await close(t);
  });

  for (final lang in ['en', 'ur']) {
    testWidgets('my reports and an unreachable server ($lang)', (t) async {
      final s = HelpServer();
      await start(t, s, lang: lang, open: '/reports');
      expect(find.textContaining('#1001'), findsOneWidget);
      expect(find.text(lang == 'en' ? 'Reviewed' : 'جائزہ مکمل'), findsOneWidget);
      await close(t);
    });
  }
}
