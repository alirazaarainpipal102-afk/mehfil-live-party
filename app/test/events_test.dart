import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mehfil_live_party/app.dart';
import 'package:mehfil_live_party/core/api.dart';
import 'package:mehfil_live_party/core/models.dart';
import 'package:mehfil_live_party/core/providers.dart';
import 'package:mehfil_live_party/features/events/events_api.dart';
import 'package:mehfil_live_party/features/events/standings.dart';
import 'package:mehfil_live_party/features/help/inbox.dart';
import 'package:mehfil_live_party/features/live/live_api.dart';
import 'package:mehfil_live_party/features/people/people_api.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'api_test.dart' show MemoryStore, error, json, session;
import 'live_room_test.dart' show FakeLink, FakeVoice;
import 'people_test.dart' show PeopleServer;

class EventServer extends PeopleServer {
  EventServer({super.owner, super.count, super.rule});
  bool quiet = false, down = false;
  static const _names = {
    'givers': ['Ali Host', 'Sana', 'Zara Khan', 'بلال احمد', 'Hamza Sheikh with a very long name indeed', 'Zoya'], 'rooms': ['شام کی محفل', 'Qawwali Night', 'Late Chai', 'Ghazal Ghar'],
    'families': ['Karachi Kings', 'Lahore Lights', 'Peshawar Pathans', 'ملتان کے صوفی'], 'agencies': ['Star Agency', 'Moon Talent', 'Lahore Voices', 'Indus Agency'],
  };
  List<Json> items(String board) => [
    for (final (i, n) in (_names[board] ?? _names['givers']!).indexed)
      {'id': switch (board) { 'rooms' => i == 0 ? 'r1' : 'r${i + 5}', 'families' => 'f${i + 1}', 'agencies' => 'a$i', _ => i == 0 ? 'u2' : 'u${i + 20}' }, 'place': i + 1, 'score': 42000000 ~/ (i + 1) ~/ (i + 1), 'name': n,
        'code': switch (board) { 'families' => const ['KHI', 'LHR', 'PSH', 'MUL'][i], 'agencies' => 'A100$i', _ => '1000005$i' }, 'photoUrl': '', 'members': board == 'families' || board == 'agencies' ? i + 1 : null},
  ];
  Json? mine(String board) => switch (board) { 'agencies' || 'hosts' => null, 'families' => {'id': 'f2', 'place': 2, 'score': 10500000}, _ => {'id': 'me', 'place': 73, 'score': 20000} };
  Json event(String id, String title, String state, {String? board = 'givers', String kind = 'gift'}) => {
    'id': id, 'title': title, 'titleUr': id == 'e1' ? 'گلاب ہفتہ' : '', 'description': 'Send roses to your friends and win.', 'descriptionUr': '', 'kind': kind, 'board': board, 'state': state, 'bannerUrl': '',
    'startsAt': '2026-12-28T15:00:00Z', 'endsAt': '2027-01-04T19:00:00Z', 'rules': {'categories': ['flowers'], 'minAccountDays': 3, 'minScore': 500000},
  };

  @override
  Future<http.Response> handle(http.Request r) async {
    final path = r.url.path.replaceFirst('/api/v1', '');
    if (down && (path.startsWith('/rankings') || path.startsWith('/events'))) return error(503, 'unavailable');
    if (path.startsWith('/rankings/')) {
      calls.add('GET ${r.url.path.replaceFirst('/api/v1', '')}?${r.url.query}');
      final board = path.split('/').last, last = r.url.queryParameters['period'] == 'last_week';
      return json({'board': board, 'period': 'week', 'items': last ? <Json>[] : items(board), 'mine': last && mine(board) != null ? {'id': 'me', 'place': null, 'score': 0} : mine(board), 'badges': {'days': 7, 'items': [for (var i = 1; i < 4; i++) {'place': i, 'name': 'Badge $i', 'assetUrl': '/v1/artwork/badge_top_${board}_$i'}]}});
    }
    if (path == '/events') {
      return json(quiet ? {'running': <Json>[], 'upcoming': <Json>[], 'ended': <Json>[]} : {
        'running': [event('e1', 'Rose Week', 'running')], 'upcoming': [event('e2', 'Battle of Families', 'upcoming', board: 'families', kind: 'family'), event('e3', 'New Year Night', 'upcoming', board: null, kind: 'promotion')], 'ended': [event('e4', 'Star Agency Cup', 'ended', board: 'agencies')],
      });
    }
    if (path.startsWith('/events/')) {
      final (title, state, board) = switch (path.split('/').last) { 'e1' => ('Rose Week', 'running', 'givers'), 'e2' => ('Battle of Families', 'upcoming', 'families'), 'e3' => ('New Year Night', 'running', null), 'e4' => ('Star Agency Cup', 'ended', 'agencies'), _ => ('', '', '') };
      if (title.isEmpty) return error(404, 'not_found');
      return json({...event(path.split('/').last, title, state, board: board), 'categories': [if (board != null) {'key': 'flowers', 'name': 'Flowers', 'nameUr': 'پھول'}],
        'rewards': [if (board != null) ...[
          {'from': 1, 'to': 1, 'kind': 'frames', 'itemId': 'x', 'days': 30, 'name': 'Royal Rose Frame', 'assetUrl': ''}, {'from': 1, 'to': 1, 'kind': 'entrances', 'itemId': 'z', 'days': 7, 'name': 'Rose Storm', 'assetUrl': ''}, {'from': 2, 'to': 10, 'kind': 'badges', 'itemId': 'y', 'days': null, 'name': 'Top Ten', 'assetUrl': ''}]],
        'items': board == null || state == 'upcoming' ? <Json>[] : items(board), 'mine': board == null || state == 'upcoming' ? null : mine(board)});
    }
    return super.handle(r);
  }
}

void main() {
  late ProviderContainer box;
  Future<void> settle(WidgetTester t) async {
    for (var i = 0; i < 12; i++) {
      await t.pump(const Duration(milliseconds: 100));
    }
  }

  Future<void> start(WidgetTester t, EventServer s, {String lang = 'en', String? open, List<FakeLink>? mail}) async {
    t.view.physicalSize = const Size(340, 640);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    SharedPreferences.setMockInitialValues({'lang': lang});
    final prefs = await SharedPreferences.getInstance(), api = Api('https://x/api', MemoryStore(session('good')), client: MockClient(s.handle));
    box = ProviderContainer(retry: (_, _) => null, overrides: [
      prefsProvider.overrideWithValue(prefs), ...apiOverrides(api, 'device-1', googleToken: () async => null, voice: FakeVoice()), liveOpenProvider.overrideWithValue((_) async => FakeLink()), mailOpenProvider.overrideWithValue((_) async { final l = FakeLink(); mail?.add(l); return l; }),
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
    await settle(t);
    await t.tap(f.first);
    await settle(t);
  }

  String at() => box.read(routerProvider).state.uri.toString();

  test('a message about an event opens it', () {
    expect(inboxTarget(const Doc('1', {'kind': 'event', 'data': {'eventId': 'e1'}})), '/event/e1');
    expect(inboxTarget(const Doc('1', {'kind': 'event', 'data': <String, dynamic>{}})), '/events');
  });

  test('a message about a ranking opens it', () => expect(inboxTarget(const Doc('1', {'kind': 'event', 'data': {'ranking': 'givers', 'period': 'last_week'}})), '/rankings?board=givers&period=last_week'));

  testWidgets('the global banner: over every page, once, in my language, until closed, taken down or 10 seconds later', (t) async {
    final links = <FakeLink>[];
    await start(t, EventServer(), lang: 'ur', open: '/rankings', mail: links);
    void send(Json e) => links.last.push(e);
    Json banner(String id, {String? event}) => {'type': 'global_banner', 'banner': {'id': id, 'body': 'Eid Mubarak!', 'bodyUr': 'عید مبارک!', 'eventId': event}};
    send(banner('b1'));
    await settle(t);
    expect(find.text('عید مبارک!'), findsOneWidget);
    await t.tap(find.byIcon(Icons.close));
    await settle(t);
    send(banner('b1'));
    await settle(t);
    expect(find.text('عید مبارک!'), findsNothing, reason: 'the same one after a reconnection');
    send(banner('b2'));
    await settle(t);
    send({'type': 'global_banner_end', 'id': 'b2'});
    await settle(t);
    expect(find.text('عید مبارک!'), findsNothing);
    send(banner('b3'));
    await settle(t);
    await t.pump(const Duration(seconds: 10));
    await settle(t);
    expect(find.text('عید مبارک!'), findsNothing);
    send(banner('b4', event: 'e1'));
    await settle(t);
    await t.tap(find.text('عید مبارک!'));
    await settle(t);
    expect(at(), '/event/e1');
    expect(t.takeException(), isNull);
    await close(t);
  });

  test('a shared first place gets no podium', () {
    List<int> shown(List<int> p) {
      final s = EventServer().items('givers');
      return [p.length, places(Standing({'board': 'givers', 'items': [for (final (i, n) in p.indexed) {...s[i], 'place': n}]})).whereType<PlaceRow>().length];
    }

    expect(shown([1, 2, 3, 4]), [4, 1]);
    expect(shown([1, 1, 3]), [3, 3]);
    expect(shown([1, 2, 3, 3]), [4, 4]);
    expect(shown([1, 2]), [2, 2]);
  });

  testWidgets('rankings from the home page: agencies, my place, another week, opening a person and a room', (t) async {
    final s = EventServer();
    await start(t, s);
    await tap(t, find.text('Rankings'));
    expect(at(), '/rankings');
    expect(find.text('Ali Host'), findsOneWidget);
    await t.drag(find.byType(ListView).last, const Offset(0, -900));
    await settle(t);
    expect(find.textContaining('wear a badge for 7 days'), findsOneWidget);
    await t.drag(find.byType(ListView).last, const Offset(0, 900));
    await settle(t);
    expect(find.text('You are number 73'), findsOneWidget);
    await tap(t, find.text('Last week'));
    expect(find.text('No one is ranked yet.'), findsOneWidget);
    expect(find.text('No place yet'), findsOneWidget);
    expect(s.calls, contains('GET /rankings/givers?period=last_week'));
    await tap(t, find.text('Monthly'));
    expect(s.calls, contains('GET /rankings/givers?period=last_month'), reason: 'still looking at what is over');
    await tap(t, find.text('This month'));
    await tap(t, find.text('Top Agency'));
    expect(s.calls, contains('GET /rankings/agencies?period=month'));
    expect(find.text('Star Agency'), findsOneWidget);
    expect(find.text('Indus Agency'), findsOneWidget);
    expect(find.text('4 hosts'), findsOneWidget);
    expect(find.byType(MyPlace), findsNothing, reason: 'not in an agency');
    await tap(t, find.text('Star Agency'));
    expect(at(), '/rankings', reason: 'an agency has no page');
    await tap(t, find.text('Top Rooms'));
    await tap(t, find.text('Qawwali Night'));
    expect(at(), '/rankings', reason: 'a room that is not open stays closed');
    expect(find.text('This room is not open.', skipOffstage: false).evaluate().isNotEmpty || find.byType(SnackBar).evaluate().isNotEmpty, isTrue);
    await tap(t, find.text('Top Rich'));
    await tap(t, find.text('Ali Host'));
    expect(at(), '/user/u2');
    await close(t);
  });

  testWidgets('events: running, coming and finished, and the page of one', (t) async {
    await start(t, EventServer());
    await tap(t, find.text('Events'));
    expect(find.text('Rose Week'), findsOneWidget);
    await tap(t, find.text('Rose Week'));
    expect(at(), '/event/e1');
    expect(find.text('Send roses to your friends and win.'), findsOneWidget);
    expect(find.text('You are number 73'), findsOneWidget);
    for (final text in ['Only these gifts count: Flowers', 'The account must be at least 3 days old at the start.', 'A reward needs at least 500K coins of gifts.', 'Royal Rose Frame', 'Frame · 30 days', 'Places 2 to 10', 'Badge · Permanent']) {
      await t.scrollUntilVisible(find.text(text), 80, scrollable: find.byType(Scrollable).last);
    }
    unawaited(box.read(routerProvider).push('/event/e2'));
    await settle(t);
    expect(find.byType(PlaceRow), findsNothing, reason: 'counting has not begun');
    expect(find.byType(MyPlace), findsNothing);
    await close(t);
  });

  testWidgets('no events, a missing one, and a server that does not answer', (t) async {
    final s = EventServer()..quiet = true;
    await start(t, s, open: '/events');
    expect(find.text('No events at the moment.'), findsOneWidget);
    unawaited(box.read(routerProvider).push('/event/gone'));
    await settle(t);
    expect(find.byIcon(Icons.cloud_off), findsOneWidget);
    s.down = true;
    unawaited(box.read(routerProvider).push('/rankings?board=receivers'));
    await settle(t);
    expect(find.text('Try again'), findsOneWidget);
    s.down = false;
    await tap(t, find.text('Try again'));
    expect(find.text('Ali Host'), findsOneWidget);
    await close(t);
  });

  for (final lang in ['en', 'ur']) {
    testWidgets('every page fits a small phone: $lang', (t) async {
      await start(t, EventServer(), lang: lang);
      expect(t.takeException(), isNull);
      for (final page in ['/rankings', '/events', '/event/e1', '/event/e2', '/event/e3', '/event/e4']) {
        unawaited(box.read(routerProvider).push(page));
        await settle(t);
        expect(find.byIcon(Icons.cloud_off), findsNothing, reason: page);
        if (page == '/rankings') {
          for (final i in [1, 2, 3, 4, 5, 6, 7, 8]) {
            DefaultTabController.of(t.element(find.byType(TabBarView))).animateTo(i);
            await settle(t);
          }
        } else {
          await t.drag(find.byType(ListView).last, const Offset(0, -900));
          await settle(t);
        }
        expect(t.takeException(), isNull, reason: page);
        box.read(routerProvider).pop();
        await settle(t);
      }
      await close(t);
    });
  }
}
