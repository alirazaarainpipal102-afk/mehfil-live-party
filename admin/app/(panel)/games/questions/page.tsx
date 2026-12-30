'use client';
import { useEffect, useState } from 'react';
import { api } from '../../../../lib/api';
import { Pager } from '../../../../lib/cases';
import { Check } from '../../../../lib/content';
import { GameTabs, LANGUAGES } from '../../../../lib/games';
import { ActionForm, Loaded, Modal, Status, Table, useLoad } from '../../../../lib/ui';

type Quiz = 'trivia' | 'word';
const LEVEL = ['Very easy', 'Easy', 'Medium', 'Hard', 'Very hard'];
const Language = ({ value }: { value?: string }) => <label>Language<select name="language" defaultValue={value}>{Object.entries(LANGUAGES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>;
const Level = ({ value = 2 }: { value?: number }) => <label>Difficulty<select name="difficulty" defaultValue={value}>{LEVEL.map((l, i) => <option key={l} value={i + 1}>{l}</option>)}</select></label>;

function One({ game, item, onClose, onDone }: { game: Quiz; item: any; onClose: () => void; onDone: (m: string) => void }) {
  const q = item ?? { question: '', choices: [], answer: '', active: true }, trivia = game === 'trivia';
  return (
    <Modal title={`${item ? 'Edit' : 'New'} ${trivia ? 'question' : 'word'}`} onClose={onClose}>
      <ActionForm submit="Save" onCancel={onClose} onSubmit={async (f) => {
        const s = (k: string) => (f.get(k) as string).trim(), answer = s('answer');
        const body = { game, language: s('language'), difficulty: Number(s('difficulty')), question: s('question'), choices: trivia ? [answer, s('wrong1'), s('wrong2'), s('wrong3')].filter(Boolean) : [], answer, active: f.get('active') === 'on' };
        if (item) { await api('PUT', `/games/questions/${item.id}`, body); return onDone('Saved.'); }
        if (!(await api('POST', '/games/questions', { items: [body] })).added) throw new Error('The same question is already there.');
        onDone('Added.');
      }}>
        <div className="pair"><Language value={item?.language} /><Level value={item?.difficulty} /></div>
        <label>{trivia ? 'Question' : 'Hint'}<textarea name="question" dir="auto" required minLength={3} maxLength={300} rows={2} defaultValue={q.question} /></label>
        <label>{trivia ? 'Right answer' : 'Word (3 to 14 letters)'}<input name="answer" dir="auto" required maxLength={trivia ? 100 : 14} defaultValue={q.answer} /></label>
        {trivia && [1, 2, 3].map((n) => <label key={n}>Wrong answer {n}{n > 1 && ' (may stay empty)'}<input name={`wrong${n}`} dir="auto" required={n === 1} maxLength={100} defaultValue={q.choices.filter((c: string) => c !== q.answer)[n - 1] ?? ''} /></label>)}
        <p className="muted">{trivia ? 'The app mixes the answers.' : 'The app shows the letters mixed up, with the hint.'}</p>
        <Check name="active" label="In use" value={q.active} />
      </ActionForm>
    </Modal>
  );
}

/** Many at once, copied from a spreadsheet: one line each, columns separated by a tab or |. */
function Many({ game, onClose, onDone }: { game: Quiz; onClose: () => void; onDone: (m: string) => void }) {
  const trivia = game === 'trivia';
  return (
    <Modal title={trivia ? 'Add many questions' : 'Add many words'} onClose={onClose}>
      <ActionForm submit="Add all" onCancel={onClose} onSubmit={async (f) => {
        const lines = (f.get('lines') as string).split('\n').map((l, i) => ({ n: i + 1, cells: l.split(/\t|\|/).map((c) => c.trim()) })).filter((l) => l.cells.some(Boolean));
        if (lines.length > 200) throw new Error(`Add at most 200 at once. These are ${lines.length}.`);
        const items = lines.map(({ n, cells: [question, answer, ...wrong] }) => {
          const others = wrong.filter(Boolean);
          if (!question || !answer || (trivia ? others.length < 1 || others.length > 3 : others.length)) throw new Error(`Line ${n}: ${trivia ? 'write the question, the right answer and 1 to 3 wrong answers' : 'write the hint and the word'}.`);
          return { game, language: f.get('language'), difficulty: Number(f.get('difficulty')), question, choices: trivia ? [answer, ...others] : [], answer, active: true };
        });
        const r = await api('POST', '/games/questions', { items });
        onDone(`Added ${r.added}.${r.skipped ? ` ${r.skipped} were already there.` : ''}`);
      }}>
        <div className="pair"><Language /><Level /></div>
        <label>One on each line<textarea name="lines" dir="auto" required rows={8} placeholder={trivia ? 'Question | right answer | wrong | wrong | wrong' : 'Hint | word'} /></label>
        <p className="muted">Separate the parts with | or copy the columns from a spreadsheet. If one line is wrong, nothing is added.</p>
      </ActionForm>
    </Modal>
  );
}

export default function Questions() {
  const [game, setGame] = useState<Quiz>('trivia'), [text, setText] = useState(''), [f, setF] = useState({ q: '', language: '', active: '' }), [page, setPage] = useState(1);
  const [open, setOpen] = useState<'one' | 'many' | null>(null), [item, setItem] = useState<any>(null), [done, setDone] = useState('');
  const set = (o: Partial<typeof f>) => { setF((v) => ({ ...v, ...o })); setPage(1); };
  useEffect(() => { const t = setTimeout(() => set({ q: text.trim() }), 300); return () => clearTimeout(t); }, [text]);
  const state = useLoad(`/games/questions?${new URLSearchParams({ game, ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)), page: String(page) })}`);
  const show = (what: 'one' | 'many', q: any = null) => { setDone(''); setItem(q); setOpen(what); }, trivia = game === 'trivia';
  const finish = (m: string) => { setOpen(null); setDone(m); void state.reload(); };
  return (
    <>
      <div className="top"><h1>Questions and words</h1><div className="row"><button onClick={() => show('many')}>Add many</button><button className="primary" onClick={() => show('one')}>{trivia ? 'New question' : 'New word'}</button></div></div>
      <GameTabs at="/games/questions" />
      <div className="row tabs">
        {(['trivia', 'word'] as const).map((g) => <button key={g} aria-pressed={game === g} onClick={() => { setGame(g); setPage(1); }}>{g === 'trivia' ? 'Trivia questions' : 'Words'}</button>)}
        <input type="search" aria-label="Search questions" placeholder="Search" size={20} value={text} onChange={(e) => setText(e.target.value)} />
        <select aria-label="Language" value={f.language} onChange={(e) => set({ language: e.target.value })}><option value="">Any language</option>{Object.entries(LANGUAGES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <select aria-label="In use" value={f.active} onChange={(e) => set({ active: e.target.value })}><option value="">Used or not</option><option value="true">In use</option><option value="false">Not in use</option></select>
      </div>
      {done && <p className="notice good" role="status">{done}</p>}
      <Loaded state={state}>{(d) => (
        <>
          <Table head={[trivia ? 'Question' : 'Hint', trivia ? 'Right answer' : 'Word', ...(trivia ? ['Wrong answers'] : []), 'Language', 'Difficulty', 'In use', '']} empty="Nothing matches.">
            {d.items.map((q: any) => <tr key={q.id}><td dir="auto">{q.question}</td><td dir="auto">{q.answer}</td>{trivia && <td dir="auto">{q.choices.filter((c: string) => c !== q.answer).join(' · ')}</td>}<td>{LANGUAGES[q.language]}</td><td>{LEVEL[q.difficulty - 1]}</td><td><Status value={q.active ? 'on' : 'off'} /></td><td><button onClick={() => show('one', q)}>Edit</button></td></tr>)}
          </Table>
          <Pager page={page} total={d.total} one={trivia ? 'question' : 'word'} many={trivia ? 'questions' : 'words'} set={setPage} />
        </>
      )}</Loaded>
      {open === 'one' && <One game={game} item={item} onClose={() => setOpen(null)} onDone={finish} />}
      {open === 'many' && <Many game={game} onClose={() => setOpen(null)} onDone={finish} />}
    </>
  );
}
