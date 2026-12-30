import 'package:material_ui/material_ui.dart';

import '../../core/models.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import 'boards.dart' show Move;

/// A trivia question with its answers, or a hint with letters to put in order. [mine] is null until I answered.
class QuizTable extends StatelessWidget {
  const QuizTable(this.st, {super.key, required this.urdu, required this.playing, required this.move});
  final Doc st;

  /// The language of the questions, not of the app.
  final bool urdu;
  final bool playing;
  final Move move;
  @override
  Widget build(BuildContext context) {
    final t = context.t, index = st.i('index'), shown = st.s('phase') == 'reveal', mine = st.data['mine'] is Map ? st.sub('mine') : null, word = st.l('choices').isEmpty;
    Future<void> give(String answer) => move({'t': 'answer', 'index': index, 'answer': answer});
    return ListView(padding: const EdgeInsets.fromLTRB(16, 4, 16, 16), children: [
      Text(t.questionOf(index + 1, st.i('total')), textAlign: TextAlign.center, style: const TextStyle(color: C.muted, fontSize: 12.5)), const SizedBox(height: 8),
      Panel(gradient: C.royal, padding: const EdgeInsets.all(18), child: UserText(st.s('question'), align: TextAlign.center, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w600))),
      const SizedBox(height: 14),
      if (word)
        Letters(key: ValueKey(index), letters: st.l('letters'), urdu: urdu, answer: shown ? st.s('answer') : mine != null && mine.b('done') && mine.b('right') ? mine.s('answer') : null, right: mine?.b('right') ?? false, wrong: mine != null && !mine.b('right') && !shown, triesLeft: mine?.i('triesLeft') ?? 10, give: playing && !shown && !(mine?.b('done') ?? false) ? give : null)
      else
        for (final c in st.l('choices'))
          _Choice(c, chosen: mine?.s('answer') == c, right: shown ? c == st.s('answer') : null, onTap: playing && !shown && mine == null ? () => give(c) : null),
      const SizedBox(height: 8),
      Semantics(liveRegion: true, child: Text(
        shown ? (mine == null ? t.noAnswerGiven : mine.b('right') ? t.answerRight(mine.i('points')) : t.answerWrong) : mine != null && mine.b('done') ? t.waitOthers : '',
        textAlign: TextAlign.center, style: TextStyle(fontWeight: FontWeight.w600, color: !shown ? C.muted : mine != null && mine.b('right') ? C.ok : C.danger),
      )),
    ]);
  }
}

class _Choice extends StatelessWidget {
  const _Choice(this.text, {required this.chosen, required this.right, required this.onTap});
  final String text;
  final bool chosen;

  /// Null while the answer is still secret.
  final bool? right;
  final Future<void> Function()? onTap;
  @override
  Widget build(BuildContext context) {
    final color = right == true ? C.ok : right == false && chosen ? C.danger : chosen ? C.gold : C.line;
    return Padding(padding: const EdgeInsets.only(bottom: 10), child: Semantics(button: true, selected: chosen, child: Material(
      color: Color.alphaBlend(color.withValues(alpha: chosen || right == true ? .2 : 0), C.card), borderRadius: BorderRadius.circular(16),
      child: InkWell(borderRadius: BorderRadius.circular(16), onTap: onTap, child: Container(
        constraints: const BoxConstraints(minHeight: 52), padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10), decoration: BoxDecoration(borderRadius: BorderRadius.circular(16), border: Border.all(color: color, width: 1.5)),
        child: Row(children: [Expanded(child: UserText(text, align: TextAlign.center, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w500))), if (right == true) const Icon(Icons.check_circle, size: 20, color: C.ok) else if (right == false && chosen) const Icon(Icons.cancel, size: 20, color: C.danger)]),
      )),
    )));
  }
}

/// Builds a word from mixed letters. Tapping the word takes the last letter back.
class Letters extends StatefulWidget {
  const Letters({super.key, required this.letters, required this.urdu, required this.answer, required this.right, required this.wrong, required this.triesLeft, required this.give});
  final List<String> letters;
  final bool urdu, right, wrong;

  /// Shown once it is known.
  final String? answer;
  final int triesLeft;
  final Future<void> Function(String)? give;
  @override
  State<Letters> createState() => _LettersState();
}

class _LettersState extends State<Letters> {
  final _used = <int>[];
  bool _busy = false;

  Future<void> _tap(int i) async {
    setState(() => _used.add(i));
    if (_used.length < widget.letters.length) return;
    _busy = true;
    try {
      await widget.give!([for (final k in _used) widget.letters[k]].join());
    } finally {
      _busy = false;
      // A wrong word goes back to its letters.
      if (mounted && widget.answer == null) setState(_used.clear);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = context.t, answer = widget.answer, word = answer ?? [for (final k in _used) widget.letters[k]].join(), color = answer == null ? C.line : widget.right ? C.ok : C.danger;
    return Directionality(textDirection: widget.urdu ? TextDirection.rtl : TextDirection.ltr, child: Column(children: [
      Semantics(button: true, label: t.takeBackLetter, value: word, child: InkWell(
        borderRadius: BorderRadius.circular(16), onTap: _used.isEmpty || _busy || answer != null ? null : () => setState(_used.removeLast),
        child: Container(
          height: 64, width: double.infinity, alignment: Alignment.center, padding: const EdgeInsets.symmetric(horizontal: 14), decoration: BoxDecoration(color: C.night, borderRadius: BorderRadius.circular(16), border: Border.all(color: color, width: 1.5)),
          child: ExcludeSemantics(child: FittedBox(child: Text(word.isEmpty ? '· ' * widget.letters.length : widget.urdu ? word : word.toUpperCase(), style: TextStyle(fontSize: 26, letterSpacing: widget.urdu ? 0 : 3, fontWeight: FontWeight.w700, color: word.isEmpty ? C.muted : C.cream)))),
        ),
      )),
      const SizedBox(height: 14),
      if (answer == null) Wrap(spacing: 8, runSpacing: 8, alignment: WrapAlignment.center, children: [
        for (final (i, l) in widget.letters.indexed)
          Semantics(button: true, child: Material(
            color: _used.contains(i) ? C.night : C.purple, borderRadius: BorderRadius.circular(12),
            child: InkWell(borderRadius: BorderRadius.circular(12), onTap: widget.give == null || _busy || _used.contains(i) ? null : () => _tap(i), child: SizedBox.square(dimension: 46, child: Center(child: Text(widget.urdu ? l : l.toUpperCase(), textScaler: TextScaler.noScaling, style: TextStyle(fontSize: 21, height: 1.3, fontWeight: FontWeight.w700, color: _used.contains(i) ? C.line : Colors.white))))),
          )),
      ]),
      if (answer == null) Padding(padding: const EdgeInsets.only(top: 12), child: Text(widget.wrong && _used.isEmpty ? t.wordWrong(widget.triesLeft) : t.wordHint, textAlign: TextAlign.center, style: TextStyle(fontSize: 12.5, color: widget.wrong && _used.isEmpty ? C.danger : C.muted))),
    ]));
  }
}
