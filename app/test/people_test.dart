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
import 'package:mehfil_live_party/features/people/people_api.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'api_test.dart' show MemoryStore, error, json, session;
import 'help_test.dart' show HelpServer, pixel;
import 'live_room_test.dart' show FakeLink, FakeVoice, ali, sana, zara;

/// Sana (u1) uses the phone. The server remembers what she does.
class PeopleServer extends HelpServer {
  PeopleServer({super.owner, super.count, super.rule});
  String friendship = 'none', role = '', familyStatus = 'active', joinMode = 'request', pending = '';
  bool iFollow = false, iBlocked = false, picturesAllowed = true, inOther = false;
  int? messagesLeft;
  int unreadPrivate = 2, unreadFamily = 0;
  http.Response? sayAnswer;
  final chat = <Json>[line(1, ali, 'سلام، کیسے ہیں؟'), line(2, sana, 'Theek! Aap?')], talk = <Json>[line(5, ali, 'Aaj mehfil 9 bajay')];
  final members = <Json>[{'person': ali, 'role': 'owner', 'joinedAt': '2026-12-01T05:00:00Z'}, {'person': zara, 'role': 'member', 'joinedAt': '2026-12-02T05:00:00Z'}];
  Json? hall;
  int points = 240, signedIn = 4;
  bool here = false;
  final collected = <String>{};
  final waiting = <Json>[{'person': zara, 'kind': 'request', 'createdAt': '2026-12-02T05:00:00Z'}];

  static Json line(int id, Json sender, String body, {String? picture, bool read = false}) => {'id': id, 'kind': picture == null ? 'text' : 'image', 'body': body, 'createdAt': '2026-12-29T05:00:00Z', 'sender': sender, 'pictureId': picture, 'read': read};
  Json family([String id = 'f1', String name = 'Lahore Lights', String tag = 'LHR']) => {'id': id, 'publicId': 100001, 'name': name, 'tag': tag, 'notice': 'ہر جمعہ شاعری', 'joinMode': joinMode, 'status': familyStatus, 'createdAt': '2026-12-01T05:00:00Z', 'owner': ali, 'members': members.length, 'logoUrl': '', 'level': points >= 300 ? 3 : 2};
  int _next = 100;

  @override
  Future<http.Response> handle(http.Request r) async {
    final call = '${r.method} ${r.url.path.replaceFirst('/api/v1', '')}';
    Json body() => r.body.isEmpty ? {} : jsonDecode(r.body) as Json;
    http.Response none([void Function()? f]) { f?.call(); return http.Response('', 204); }
    http.Response say(List<Json> to) {
      if (sayAnswer != null) return sayAnswer!;
      to.add(line(_next++, sana, '${body()['body'] ?? ''}', picture: body()['pictureId'] as String?));
      return json(to.last, 201);
    }

    final answer = switch (call) {
      'GET /chats/unread' => json({'private': unreadPrivate, 'family': unreadFamily}),
      'GET /chats' => json([if (chat.isNotEmpty) {'person': ali, 'unread': unreadPrivate, 'last': {'id': chat.last['id'], 'kind': 'text', 'body': chat.last['body'], 'mine': chat.last['sender'] == sana, 'read': false, 'createdAt': '2026-12-29T05:00:00Z'}}]),
      'GET /chats/u2' => json({'person': ali, 'gone': false, 'iBlocked': iBlocked, 'messagesLeft': messagesLeft, 'picturesAllowed': picturesAllowed, 'messages': chat}),
      'POST /chats/u2/messages' => say(chat),
      'POST /chats/u2/read' => none(() => unreadPrivate = 0),
      'DELETE /chats/u2/messages/2' => none(() => chat.removeWhere((m) => m['id'] == 2)),
      'GET /people' => json([if (r.url.queryParameters['q'] == '10000050') {'person': ali}]),
      'GET /people/u2' => json({'person': ali, 'username': 'ali_host', 'bio': 'Shayari', 'country': 'PK', 'verified': false, 'followers': iFollow ? 8 : 7, 'following': 3, 'family': family(), 'friendship': friendship, 'iFollow': iFollow, 'followsMe': false, 'iBlocked': iBlocked}),
      'PUT /people/u2/follow' => none(() => iFollow = true),
      'DELETE /people/u2/follow' => none(() => iFollow = false),
      'PUT /people/u2/friend' => () { friendship = friendship == 'received' ? 'friends' : 'sent'; return json({'friendship': friendship}); }(),
      'DELETE /people/u2/friend' => none(() => friendship = 'none'),
      'PUT /people/u2/block' => none(() { iBlocked = true; friendship = 'none'; }),
      'DELETE /people/u2/block' => none(() => iBlocked = false),
      'GET /me/people/friends' => json([if (friendship == 'friends') {'person': ali, 'since': '2026-12-01T05:00:00Z', 'online': true}]),
      'GET /me/people/received' => json([if (friendship == 'received') {'person': ali, 'since': '2026-12-01T05:00:00Z'}]),
      'GET /me/people/sent' => json([if (friendship == 'sent') {'person': ali, 'since': '2026-12-01T05:00:00Z'}]),
      'GET /me/people/blocked' => json([if (iBlocked) {'person': ali, 'since': '2026-12-01T05:00:00Z'}]),
      'GET /me/people/following' || 'GET /me/people/followers' => json([{'person': zara, 'since': '2026-12-01T05:00:00Z'}]),
      'GET /families' => json([family(), family('f2', 'Karachi Kings', 'KHI')]),
      'GET /families/mine' => json({'family': role.isEmpty ? null : {...family(), 'myRole': role}, 'pending': [if (pending.isNotEmpty) {'kind': pending, 'createdAt': '2026-12-02T05:00:00Z', 'invitedBy': pending == 'invite' ? 'Ali Host' : null, 'family': family()}]}),
      'POST /families' => () { role = 'owner'; return json({'id': 'f1', 'publicId': 100001}, 201); }(),
      'GET /families/f1' => json({...family(), 'myRole': role.isEmpty ? null : role, 'pending': pending.isEmpty ? null : pending, 'inFamily': role.isNotEmpty || inOther, 'maxMembers': 102, 'points': points, 'levelAt': points >= 300 ? 300 : 100, 'nextAt': points >= 300 ? 600 : 300, 'room': hall, 'week': {'rank': 2, 'coins': 1250000}, 'requests': waiting.length,
        'people': [...members, if (role.isNotEmpty) {'person': sana, 'role': role, 'joinedAt': '2026-12-03T05:00:00Z'}]}),
      'PATCH /families/f1' => none(),
      'DELETE /families/f1' => none(() => role = ''),
      'POST /families/f1/join' => () { if (joinMode == 'open' || pending == 'invite') { role = 'member'; pending = ''; } else { pending = 'request'; } return json({'joined': role.isNotEmpty}); }(),
      'DELETE /families/f1/join' => none(() => pending = ''),
      'POST /me/pictures' => json({'id': '00000000-0000-4000-8000-000000000001'}, 201),
      'GET /families/f1/tasks' => json({'checkedIn': here, 'tasks': [
        for (final (key, per, goal, points, done) in [('checkin', 'day', 5, 60, signedIn), ('chat', 'day', 5, 20, 3), ('room', 'day', 5, 20, 1), ('mic', 'day', 60, 30, 45), ('checkin_week', 'week', 30, 100, 18), ('mic_week', 'week', 600, 150, 412), ('gifts_week', 'week', 50, 150, 38)])
          {'key': key, 'per': per, 'goal': goal, 'points': points, 'done': done, 'collected': collected.contains(key), 'endsAt': '2026-12-31T19:00:00Z'},
      ]}),
      'POST /families/f1/check-in' => none(() { here = true; signedIn++; }),
      'POST /families/f1/tasks/checkin/collect' => () { collected.add('checkin'); points += 60; return json({'points': points, 'level': 3, 'levelUp': true}); }(),
      'POST /families/f1/room' => () { hall = {'id': 'r9', 'publicId': 500009, 'title': 'Lahore Lights', 'visibility': body()['visibility'], 'status': 'idle', 'online': 0}; return json({'id': 'r9', 'publicId': 500009}, 201); }(),
      'POST /families/f1/leave' => none(() => role = ''),
      'GET /families/f1/requests' => json(waiting),
      'POST /families/f1/requests/u3' => none(waiting.clear),
      'POST /families/f1/invites' => json({'person': ali, 'joined': false}),
      'POST /families/f1/members/u3' => none(),
      'GET /families/f1/messages' => json(talk),
      'POST /families/f1/messages' => say(talk),
      'POST /families/f1/read' => none(() => unreadFamily = 0),
      'DELETE /families/f1/messages/5' => none(() => talk.clear()),
      'GET /families/ranking' => json(r.url.queryParameters['period'] == 'last_week' ? {'period': 'last_week', 'families': <Json>[], 'mine': role.isEmpty ? null : {'familyId': 'f1', 'rank': null, 'coins': 0}} : {
        'period': 'week', 'mine': role.isEmpty ? null : {'familyId': 'f1', 'rank': 2, 'coins': 1250000}, 'families': [
          for (final (i, (n, tag, c)) in const [('Karachi Kings', 'KHI', 4200000), ('Lahore Lights', 'LHR', 1250000), ('Peshawar Pathans', 'PSH', 900000), ('ملتان کے صوفی', 'MUL', 310000)].indexed) {...family('f${i == 1 ? 1 : i + 5}', n, tag), 'rank': i + 1, 'coins': c, 'givers': 3},
        ]}),
      _ => null,
    };
    if (answer == null) return super.handle(r);
    calls.add('$call${r.bodyBytes.isEmpty || r.headers['content-type'] == 'image/jpeg' ? '' : ' ${r.body}'}');
    return answer;
  }
}

void main() {
  late ProviderContainer box;
  late List<FakeLink> links;
  Future<void> settle(WidgetTester t) async {
    for (var i = 0; i < 12; i++) {
      await t.pump(const Duration(milliseconds: 100));
    }
  }

  Future<void> start(WidgetTester t, PeopleServer s, {String lang = 'en', String? open}) async {
    t.view.physicalSize = const Size(340, 640);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    SharedPreferences.setMockInitialValues({'lang': lang});
    final prefs = await SharedPreferences.getInstance(), api = Api('https://x/api', MemoryStore(session('good')), client: MockClient(s.handle));
    links = [];
    box = ProviderContainer(retry: (_, _) => null, overrides: [
      prefsProvider.overrideWithValue(prefs), ...apiOverrides(api, 'device-1', googleToken: () async => null, voice: FakeVoice()),
      liveOpenProvider.overrideWithValue((_) async => FakeLink()), mailOpenProvider.overrideWithValue((_) async { links.add(FakeLink()); return links.last; }), choosePicture.overrideWithValue(() async => pixel),
    ]);
    addTearDown(box.dispose);
    await t.pumpWidget(UncontrolledProviderScope(container: box, child: const MehfilApp()));
    await settle(t);
    if (open == null) return;
    unawaited(box.read(routerProvider).push(open));
    await settle(t);
  }

  Future<void> close(WidgetTester t) async {
    await t.pumpWidget(const SizedBox());
    await t.pump(const Duration(seconds: 1));
  }

  Future<void> tap(WidgetTester t, Finder f) async {
    await t.ensureVisible(f.first);
    await t.pump();
    await t.tap(f.first);
    await settle(t);
  }

  /// Scrolls the page until something further down is built.
  Future<void> reach(WidgetTester t, Finder f, {double by = -120}) async {
    await t.dragUntilVisible(f, find.byType(ListView).last, Offset(0, by));
    await settle(t);
  }

  Future<void> menu(WidgetTester t, String item) async {
    await tap(t, find.descendant(of: find.byType(AppBar), matching: find.byType(PopupMenuButton<String>)));
    await tap(t, find.text(item));
  }

  test('message ids are proper random UUIDs', () {
    final ids = {for (var i = 0; i < 200; i++) newUuid()};
    expect(ids.length, 200);
    expect(ids, everyElement(matches(RegExp(r'^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'))));
  });

  test('notifications about people and families open the right page', () {
    String? to(String kind, Json data) => inboxTarget(Doc('1', {'kind': kind, 'data': data}));
    expect(to('message', {'userId': 'u2'}), '/chat/u2');
    expect(to('follow', {'userId': 'u2'}), '/user/u2');
    expect(to('friend_request', {'userId': 'u2'}), '/friends?tab=requests');
    expect(to('family_invite', {'familyId': 'f1'}), '/family/f1');
    expect(to('family', {}), null);
    expect(reportBody(const ReportedFamily('f1'), 'spam', '', []), {'kind': 'family', 'familyId': 'f1', 'details': 'Reason: spam'});
  });

  testWidgets('the messages tab counts, updates live and opens a chat that is then read', (t) async {
    final s = PeopleServer();
    await start(t, s);
    expect(jsonDecode(links.single.sent.single), {'token': 'good'}, reason: 'my own connection names no room');
    expect(find.descendant(of: find.byType(BottomAppBar), matching: find.text('2')), findsWidgets);
    await tap(t, find.byIcon(Icons.chat_bubble_outline));
    expect(find.text('Ali Host'), findsOneWidget);
    expect(find.text('Theek! Aap?'), findsOneWidget);
    // A new message arrives while the list is open.
    s.chat.add(PeopleServer.line(3, ali, 'Aa jao'));
    s.unreadPrivate = 3;
    links.single.push({'type': 'chat', 'userId': 'u2', 'message': s.chat.last});
    await settle(t);
    expect(find.text('Aa jao'), findsOneWidget);
    await tap(t, find.text('Ali Host'));
    expect(find.text('سلام، کیسے ہیں؟'), findsOneWidget);
    expect(s.calls, contains('POST /chats/u2/read {"upTo":3}'));
    expect(find.descendant(of: find.byType(BottomAppBar, skipOffstage: false), matching: find.text('3', skipOffstage: false), skipOffstage: false), findsNothing, reason: 'the badge is gone');
    // They read mine, write again, and take a message back.
    expect(find.byIcon(Icons.done_all), findsNothing);
    links.single.push({'type': 'chat_read', 'userId': 'u2', 'upTo': 3});
    links.single.push({'type': 'chat', 'userId': 'u3', 'message': PeopleServer.line(8, zara, 'other chat')});
    links.single.push({'type': 'chat', 'userId': 'u2', 'message': PeopleServer.line(9, ali, 'Kahan ho?')});
    links.single.push({'type': 'chat_deleted', 'userId': 'u2', 'id': 1});
    await settle(t);
    expect(find.byIcon(Icons.done_all), findsOneWidget);
    expect(find.text('Kahan ho?'), findsOneWidget);
    expect(find.text('other chat'), findsNothing);
    expect(find.text('سلام، کیسے ہیں؟'), findsNothing);
    expect(s.calls, contains('POST /chats/u2/read {"upTo":9}'));
    await close(t);
  });

  testWidgets('a message that failed keeps its text and its id, and the live copy is not shown twice', (t) async {
    final s = PeopleServer()..sayAnswer = error(503, 'x');
    await start(t, s, open: '/chat/u2');
    await t.enterText(find.byType(TextField), 'wah wah');
    await tap(t, find.byIcon(Icons.send));
    expect(find.widgetWithText(TextField, 'wah wah'), findsOneWidget);
    s.sayAnswer = null;
    await tap(t, find.byIcon(Icons.send));
    links.single.push({'type': 'chat', 'userId': 'u2', 'message': s.chat.last});
    await settle(t);
    expect(find.text('wah wah'), findsOneWidget);
    final ids = [for (final c in s.calls.where((c) => c.startsWith('POST /chats/u2/messages'))) (jsonDecode(c.substring(c.indexOf('{'))) as Json)['requestId']];
    expect(ids.length, 2);
    expect(ids.toSet().length, 1);
    await t.enterText(find.byType(TextField), 'dosra');
    await tap(t, find.byIcon(Icons.send));
    expect(s.sent('POST /chats/u2/messages')['requestId'], isNot(ids.first));
    // A picture, and deleting my own message.
    await tap(t, find.byIcon(Icons.photo_outlined));
    expect(s.sent('POST /chats/u2/messages'), containsPair('pictureId', 'p2'));
    expect(find.byType(Image), findsOneWidget);
    await tap(t, find.text('Theek! Aap?'));
    expect(find.text('Report'), findsNothing, reason: 'nobody reports themselves');
    await tap(t, find.text('Delete for everyone'));
    expect(find.text('Theek! Aap?'), findsNothing);
    await close(t);
  });

  testWidgets('a lost connection comes back and shows what was missed', (t) async {
    final s = PeopleServer();
    await start(t, s, open: '/chat/u2');
    s.chat.add(PeopleServer.line(4, ali, 'Missed this'));
    await links.single.drop();
    await t.pump(const Duration(seconds: 3));
    await settle(t);
    expect(links.length, 2);
    links.last.push({'type': 'ready'});
    await settle(t);
    expect(find.text('Missed this'), findsOneWidget);
    await close(t);
  });

  testWidgets('writing to a stranger is limited until they answer', (t) async {
    final s = PeopleServer()..messagesLeft = 1..picturesAllowed = false;
    s.chat.clear();
    await start(t, s, open: '/chat/u2');
    expect(find.textContaining('you can send 1 more'), findsOneWidget);
    expect(find.byIcon(Icons.photo_outlined), findsNothing);
    s.messagesLeft = 0;
    await t.enterText(find.byType(TextField), 'salam');
    await tap(t, find.byIcon(Icons.send));
    expect(find.text('Please wait until this person answers.'), findsOneWidget);
    expect(find.byType(TextField), findsNothing);
    s..messagesLeft = null..picturesAllowed = true;
    links.single.push({'type': 'chat', 'userId': 'u2', 'message': PeopleServer.line(200, ali, 'wa alaikum')});
    await settle(t);
    expect(find.byIcon(Icons.photo_outlined), findsOneWidget);
    await close(t);
  });

  testWidgets('a profile: follow, friend request, accept, block and unblock', (t) async {
    final s = PeopleServer();
    await start(t, s, open: '/user/u2');
    expect(find.text('7'), findsOneWidget);
    await tap(t, find.text('Follow'));
    expect(find.text('8'), findsOneWidget);
    await tap(t, find.text('Add friend'));
    expect(find.text('Cancel request'), findsOneWidget);
    await tap(t, find.text('Cancel request'));
    // Their request arrives while I look.
    s.friendship = 'received';
    links.single.push({'type': 'people'});
    await settle(t);
    expect(find.text('Ali Host wants to be your friend'), findsOneWidget);
    await tap(t, find.text('Accept'));
    expect(find.text('You are friends'), findsWidgets);
    await menu(t, 'Block');
    expect(s.iBlocked, false, reason: 'it asks first');
    await tap(t, find.widgetWithText(FilledButton, 'Block'));
    expect(s.iBlocked, true);
    expect(find.text('Message'), findsNothing);
    await tap(t, find.text('Unblock'));
    expect(find.text('Message'), findsOneWidget);
    await close(t);
  });

  testWidgets('finding somebody, and the friend lists', (t) async {
    final s = PeopleServer()..friendship = 'received';
    await start(t, s, open: '/friends?tab=requests');
    expect(find.text('Ali Host'), findsOneWidget);
    await tap(t, find.byIcon(Icons.check));
    expect(s.friendship, 'friends');
    await tap(t, find.text('Friends').last);
    expect(find.text('Ali Host'), findsOneWidget);
    await tap(t, find.byIcon(Icons.person_search));
    await t.enterText(find.byType(TextField), '77');
    await tap(t, find.text('Confirm'));
    expect(find.text('Nobody has this ID or username.'), findsOneWidget);
    await tap(t, find.byIcon(Icons.person_search));
    await t.enterText(find.byType(TextField), '10000050');
    await tap(t, find.text('Confirm'));
    expect(find.text('Shayari'), findsOneWidget);
    await close(t);
  });

  testWidgets('blocked people are in the settings', (t) async {
    final s = PeopleServer()..iBlocked = true;
    await start(t, s, open: '/settings');
    await tap(t, find.text('Blocked people'));
    await tap(t, find.text('Unblock'));
    expect(s.iBlocked, false);
    expect(find.text('You have not blocked anyone.'), findsOneWidget);
    await close(t);
  });

  testWidgets('joining a family by request, by invitation, and leaving', (t) async {
    final s = PeopleServer();
    await start(t, s, open: '/families');
    await tap(t, find.text('Lahore Lights'));
    expect(find.text('2 of 102 members'), findsOneWidget);
    expect(find.text('Number 2 this week'), findsOneWidget);
    await tap(t, find.text('Ask to join'));
    expect(s.pending, 'request');
    await tap(t, find.text('Cancel request'));
    expect(s.pending, '');
    s.pending = 'invite';
    links.single.push({'type': 'family', 'familyId': 'f1'});
    await settle(t);
    await tap(t, find.text('Accept'));
    expect(s.role, 'member');
    expect(find.text('Family chat'), findsOneWidget);
    expect(find.text('Invite by user ID'), findsNothing, reason: 'only the owner and elders invite');
    await menu(t, 'Leave family');
    await tap(t, find.widgetWithText(FilledButton, 'Leave'));
    expect(s.role, '');
    await close(t);
  });

  testWidgets('making a family and running it', (t) async {
    final s = PeopleServer();
    await start(t, s, open: '/families');
    await tap(t, find.text('Create family'));
    await tap(t, find.widgetWithText(FilledButton, 'Create family'));
    expect(find.text('Use at least 3 letters.'), findsOneWidget);
    await t.enterText(find.byType(TextFormField).at(0), 'Lahore Lights');
    await t.enterText(find.byType(TextFormField).at(1), 'l-hr!');
    await tap(t, find.text('Anyone may join'));
    await tap(t, find.widgetWithText(FilledButton, 'Create family'));
    expect(s.sent('POST /families'), {'name': 'Lahore Lights', 'tag': 'LHR', 'notice': '', 'joinMode': 'open'});
    expect(find.text('Family chat'), findsOneWidget);
    await reach(t, find.text('Requests'));
    await tap(t, find.text('Requests'));
    await tap(t, find.byIcon(Icons.check));
    expect(s.sent('POST /families/f1/requests/u3'), {'accept': true});
    expect(find.text('No requests.'), findsOneWidget);
    Navigator.of(t.element(find.text('No requests.'))).pop();
    await settle(t);
    await tap(t, find.text('Invite by user ID'));
    await t.enterText(find.byType(TextField), '10000050');
    await tap(t, find.text('Confirm'));
    expect(s.sent('POST /families/f1/invites'), {'publicId': 10000050});
    await reach(t, find.widgetWithText(ListTile, 'Zara'));
    await tap(t, find.descendant(of: find.widgetWithText(ListTile, 'Zara'), matching: find.byType(PopupMenuButton<String>)));
    await tap(t, find.text('Make leader'));
    expect(find.text('Make Zara the leader?'), findsOneWidget);
    await tap(t, find.text('Confirm'));
    expect(s.sent('POST /families/f1/members/u3'), {'action': 'make_owner'});
    await menu(t, 'Edit family');
    await t.enterText(find.byType(TextFormField).last, 'Naya ailan');
    await tap(t, find.text('Save'));
    expect(s.sent('PATCH /families/f1'), {'notice': 'Naya ailan'}, reason: 'only what changed');
    await menu(t, 'Close family');
    await tap(t, find.widgetWithText(FilledButton, 'Close family'));
    expect(s.calls, contains('DELETE /families/f1'));
    expect(find.byType(BottomAppBar), findsOneWidget);
    await close(t);
  });

  testWidgets('the family together: logo, checking in, points, the next level and the room', (t) async {
    final s = PeopleServer()..role = 'owner';
    await start(t, s, open: '/family/f1');
    expect(find.text('240 of 300 points'), findsOneWidget);
    await reach(t, find.text('Check in'));
    await tap(t, find.text('Check in'));
    expect(find.text('Checked in today'), findsWidgets);
    await tap(t, find.text('Collect 60'));
    expect(s.calls, contains('POST /families/f1/tasks/checkin/collect'));
    expect(find.text('Your family is now level 3!'), findsOneWidget);
    expect(find.text('Collect 60'), findsNothing);
    await reach(t, find.text('300 of 600 points'), by: 200);
    expect(find.text('300 of 600 points'), findsOneWidget);
    await menu(t, 'Edit family');
    await tap(t, find.byIcon(Icons.camera_alt));
    await tap(t, find.text('Save'));
    expect('${s.sent('PATCH /families/f1')['logoUrl']}', startsWith('/v1/pictures/'));
    await reach(t, find.byTooltip('Make the family room'));
    await tap(t, find.byTooltip('Make the family room'));
    await tap(t, find.text('Everybody'));
    await tap(t, find.widgetWithText(FilledButton, 'Make the family room'));
    expect(s.sent('POST /families/f1/room'), {'visibility': 'public'});
    await close(t);
  });

  testWidgets('family chat: an elder deletes a message, and a suspended family is closed for writing', (t) async {
    final s = PeopleServer()..role = 'elder';
    await start(t, s, open: '/family/f1/chat');
    expect(find.text('Ali Host'), findsOneWidget);
    expect(s.calls, contains('POST /families/f1/read {"upTo":5}'));
    await t.enterText(find.byType(TextField), 'Main aa rahi hoon');
    await tap(t, find.byIcon(Icons.send));
    expect(find.text('Main aa rahi hoon'), findsOneWidget);
    await tap(t, find.text('Aaj mehfil 9 bajay'));
    expect(find.text('Report'), findsOneWidget);
    await tap(t, find.text('Delete for everyone'));
    expect(find.text('Aaj mehfil 9 bajay'), findsNothing);
    s.familyStatus = 'suspended';
    links.single.push({'type': 'family', 'familyId': 'f1'});
    await settle(t);
    expect(find.byType(TextField), findsNothing);
    expect(find.textContaining('has suspended this family'), findsOneWidget);
    await close(t);
  });

  testWidgets('the family ranking shows places, my family and empty weeks', (t) async {
    final s = PeopleServer()..role = 'member';
    await start(t, s, open: '/families/ranking');
    expect(find.text('Karachi Kings'), findsOneWidget);
    expect(find.text('4.2M'), findsOneWidget);
    expect(find.text('Your family is number 2'), findsOneWidget);
    await tap(t, find.text('Last week'));
    expect(find.text('No family is ranked for this time yet.'), findsOneWidget);
    expect(find.text('Your family is not ranked for this time yet.'), findsOneWidget);
    await close(t);
  });

  for (final lang in ['en', 'ur']) {
    testWidgets('every page fits a small phone: $lang', (t) async {
      for (final role in ['', 'owner', 'member']) {
        final s = PeopleServer()..role = role..friendship = role == 'owner' ? 'received' : 'friends'..messagesLeft = role.isEmpty ? 3 : null..pending = role.isEmpty ? 'invite' : ''..unreadFamily = 120;
        await start(t, s, lang: lang);
        await tap(t, find.byIcon(Icons.chat_bubble_outline));
        for (final page in ['/chat/u2', '/user/u2', '/friends', '/friends?tab=requests', '/families', '/families/ranking', '/family/f1', '/family/f1/chat']) {
          unawaited(box.read(routerProvider).push(page));
          await settle(t);
          expect(t.takeException(), isNull, reason: '$page as "$role"');
          expect(find.byIcon(Icons.cloud_off), findsNothing, reason: page);
          box.read(routerProvider).pop();
          await settle(t);
        }
        await close(t);
      }
    });
  }
}
