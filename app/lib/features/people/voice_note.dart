import 'dart:async';
import 'dart:io';
import 'dart:typed_data';

import 'package:audioplayers/audioplayers.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:path_provider/path_provider.dart';
import 'package:record/record.dart';

import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../help/help_api.dart';

/// The longest voice note, as on the server.
const maxNote = 60;

/// Records one voice note at a time.
class NoteRecorder {
  AudioRecorder? _r;

  /// False when the person does not allow the microphone.
  Future<bool> start() async {
    final r = _r ??= AudioRecorder();
    if (!await r.hasPermission()) return false;
    final dir = await getTemporaryDirectory();
    await r.start(const RecordConfig(bitRate: 48000, sampleRate: 22050, numChannels: 1), path: '${dir.path}/note${DateTime.now().millisecondsSinceEpoch}.m4a');
    return true;
  }

  /// The sound, or null when nothing was recorded. The file does not stay on the phone.
  Future<Uint8List?> stop() async {
    final path = await _r?.stop();
    if (path == null) return null;
    final file = File(path);
    try {
      return await file.readAsBytes();
    } finally {
      await file.delete();
    }
  }

  Future<void> dispose() async => _r?.dispose();
}

final noteRecorder = Provider.autoDispose<NoteRecorder>((ref) {
  final r = NoteRecorder();
  ref.onDispose(() => unawaited(r.dispose()));
  return r;
});

/// Plays the sound of a private message.
class VoiceBubble extends ConsumerStatefulWidget {
  const VoiceBubble(this.id, {super.key, required this.seconds});
  final String id;
  final int seconds;
  @override
  ConsumerState<VoiceBubble> createState() => _VoiceBubbleState();
}

class _VoiceBubbleState extends ConsumerState<VoiceBubble> {
  /// Only one note plays at a time.
  static _VoiceBubbleState? _playing;
  AudioPlayer? _p;
  Uint8List? _sound;
  bool _on = false, _loading = false;

  Future<void> _stop() async {
    if (_playing == this) _playing = null;
    if (mounted) setState(() => _on = false);
    await _p?.stop();
  }

  Future<void> _toggle() async {
    if (_loading) return;
    if (_on) return _stop();
    setState(() => _loading = true);
    await run(context, () async {
      final sound = _sound ??= await ref.read(helpApi).picture(widget.id);
      if (!mounted) return;
      await _playing?._stop();
      final p = _p ??= AudioPlayer()..onPlayerComplete.listen((_) => unawaited(_stop()));
      await p.play(BytesSource(sound, mimeType: 'audio/mp4'));
      _playing = this;
      if (mounted) setState(() => _on = true);
    }, top: true);
    if (mounted) setState(() => _loading = false);
  }

  @override
  void dispose() {
    if (_playing == this) _playing = null;
    unawaited(_p?.dispose());
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Row(mainAxisSize: MainAxisSize.min, children: [
    IconButton(tooltip: context.t.voiceMessage, onPressed: _toggle, icon: _loading ? const SizedBox.square(dimension: 20, child: CircularProgressIndicator(strokeWidth: 2)) : Icon(_on ? Icons.stop_circle : Icons.play_circle, color: C.gold, size: 32)),
    for (final h in const [8.0, 16.0, 11.0, 20.0, 14.0, 9.0, 18.0, 12.0, 7.0]) Container(width: 3, height: h, margin: const EdgeInsets.symmetric(horizontal: 1.5), decoration: BoxDecoration(color: _on ? C.gold : Colors.white60, borderRadius: BorderRadius.circular(2))),
    const SizedBox(width: 10), Text('0:${'${widget.seconds % 60}'.padLeft(2, '0')}'.replaceFirst('0:00', '1:00'), textDirection: TextDirection.ltr, style: const TextStyle(fontSize: 12)), const SizedBox(width: 6),
  ]);
}
