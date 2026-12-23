import 'dart:async';

import 'package:agora_rtc_engine/agora_rtc_engine.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:permission_handler/permission_handler.dart';

import 'models.dart';

enum VoiceStatus { off, connecting, connected, reconnecting, failed }

/// Real-time audio for one room at a time.
abstract class Voice {
  final status = ValueNotifier(VoiceStatus.off);

  /// Agora uids that are currently speaking.
  final speaking = ValueNotifier<Set<int>>({});

  /// Called when a fresh token is needed.
  Future<Json> Function()? tokenSource;

  Future<bool> askMicrophone();

  /// Joins, or updates publish rights when already joined.
  Future<void> sync({required bool speaker});
  Future<void> setMuted(bool muted);
  Future<void> playTrack(String? url);
  Future<void> leave();
}

class AgoraVoice extends Voice {
  static const _service = MethodChannel('mehfil/voice_service');
  RtcEngine? _engine;
  String? _channel;
  bool _speaker = false, _muted = false;
  String? _track;
  Future<void> _queue = Future.value();

  /// Runs operations one after another so quick seat changes cannot interleave.
  Future<void> _serial(Future<void> Function() f) => _queue = _queue.catchError((_) {}).then((_) => f());

  @override
  Future<bool> askMicrophone() async => (await Permission.microphone.request()).isGranted;

  @override
  Future<void> sync({required bool speaker}) => _serial(() async {
    final source = tokenSource;
    if (source == null || (_channel != null && speaker == _speaker)) return;
    if (_channel == null) status.value = VoiceStatus.connecting;
    try {
      final t = Doc('', await source());
      final engine = _engine ??= await _create(t.s('appId'));
      final canSpeak = t.b('speaker');
      final options = ChannelMediaOptions(
        channelProfile: ChannelProfileType.channelProfileLiveBroadcasting,
        clientRoleType: canSpeak ? ClientRoleType.clientRoleBroadcaster : ClientRoleType.clientRoleAudience,
        publishMicrophoneTrack: canSpeak,
        autoSubscribeAudio: true,
        autoSubscribeVideo: false,
      );
      if (_channel == null) {
        await engine.joinChannel(token: t.s('token'), channelId: t.s('channel'), uid: t.i('agoraUid'), options: options);
        _channel = t.s('channel');
        await _foreground(true);
      } else {
        await engine.renewToken(t.s('token'));
        await engine.updateChannelMediaOptions(options);
      }
      _speaker = canSpeak;
      await engine.muteLocalAudioStream(_muted || !canSpeak);
    } catch (e) {
      if (_channel == null) status.value = VoiceStatus.failed;
      rethrow;
    }
  });

  Future<RtcEngine> _create(String appId) async {
    final e = createAgoraRtcEngine();
    await e.initialize(RtcEngineContext(appId: appId, channelProfile: ChannelProfileType.channelProfileLiveBroadcasting));
    e.registerEventHandler(RtcEngineEventHandler(
      onConnectionStateChanged: (_, state, _) => status.value = switch (state) {
        ConnectionStateType.connectionStateConnected => VoiceStatus.connected,
        ConnectionStateType.connectionStateReconnecting => VoiceStatus.reconnecting,
        ConnectionStateType.connectionStateFailed => VoiceStatus.failed,
        ConnectionStateType.connectionStateDisconnected => VoiceStatus.off,
        _ => VoiceStatus.connecting,
      },
      onAudioVolumeIndication: (conn, list, _, _) {
        final now = {for (final s in list) if ((s.volume ?? 0) > 12) s.uid == 0 ? (conn.localUid ?? 0) : s.uid ?? 0};
        if (!setEquals(now, speaking.value)) speaking.value = now;
      },
      onTokenPrivilegeWillExpire: (_, _) => unawaited(_renew()),
    ));
    await e.enableAudio();
    await e.setAudioProfile(profile: AudioProfileType.audioProfileMusicStandard, scenario: AudioScenarioType.audioScenarioChatroom);
    await e.enableAudioVolumeIndication(interval: 300, smooth: 3, reportVad: false);
    return e;
  }

  Future<void> _renew() async {
    try {
      final t = await tokenSource?.call();
      if (t != null) await _engine?.renewToken(Doc('', t).s('token'));
    } catch (_) {
      status.value = VoiceStatus.reconnecting;
    }
  }

  @override
  Future<void> setMuted(bool muted) => _serial(() async {
    _muted = muted;
    await _engine?.muteLocalAudioStream(muted || !_speaker);
  });

  @override
  Future<void> playTrack(String? url) => _serial(() async {
    if (url == _track) return;
    _track = url;
    await _engine?.stopAudioMixing();
    if (url != null) await _engine?.startAudioMixing(filePath: url, loopback: false, cycle: 1);
  });

  @override
  Future<void> leave() => _serial(() async {
    final e = _engine;
    _engine = null;
    _channel = null;
    _track = null;
    _speaker = _muted = false;
    speaking.value = {};
    status.value = VoiceStatus.off;
    await _foreground(false);
    await e?.leaveChannel();
    await e?.release();
  });

  /// Android stops microphone access in the background unless a foreground service is running.
  Future<void> _foreground(bool on) async {
    try {
      await _service.invokeMethod<void>(on ? 'start' : 'stop');
    } on PlatformException {
      // Voice still works while the app is open.
    } on MissingPluginException {
      // Not running on Android.
    }
  }
}
