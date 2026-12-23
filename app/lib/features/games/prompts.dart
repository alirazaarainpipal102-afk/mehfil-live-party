/// Original, family-friendly prompts written for this app: (English, Urdu). The server picks an index from 0 to 19.
const _truth = [
  ('What song do you sing when nobody is listening?', 'جب کوئی نہ سن رہا ہو تو آپ کون سا گانا گاتے ہیں؟'), ('What was your funniest school punishment?', 'اسکول میں ملنے والی سب سے مزاحیہ سزا کیا تھی؟'),
  ('Which dish can you never say no to?', 'کون سا کھانا آپ کبھی منع نہیں کر سکتے؟'), ('What is a small thing that makes you happy?', 'کون سی چھوٹی بات آپ کو خوش کر دیتی ہے؟'),
  ('What was your childhood nickname?', 'بچپن میں آپ کو کس نام سے چھیڑا جاتا تھا؟'), ('Which habit do you want to change?', 'آپ اپنی کون سی عادت بدلنا چاہتے ہیں؟'),
  ('What is the longest you have slept?', 'آپ زیادہ سے زیادہ کتنے گھنٹے سوئے ہیں؟'), ('Who in your family makes the best chai?', 'گھر میں سب سے اچھی چائے کون بناتا ہے؟'),
  ('What is one thing you are secretly good at?', 'کون سا ہنر ہے جو آپ نے سب سے چھپا رکھا ہے؟'), ('Which film made you cry?', 'کس فلم نے آپ کو رلا دیا؟'),
  ('What is the best gift you ever received?', 'آپ کو ملنے والا سب سے اچھا تحفہ کیا تھا؟'), ('Which city would you move to tomorrow?', 'کل ہی کس شہر منتقل ہونا چاہیں گے؟'),
  ('What was your first impression of this mehfil?', 'اس محفل کے بارے میں آپ کا پہلا تاثر کیا تھا؟'), ('What excuse do you use most often?', 'آپ سب سے زیادہ کون سا بہانہ بناتے ہیں؟'),
  ('Which app do you open first in the morning?', 'صبح سب سے پہلے کون سی ایپ کھولتے ہیں؟'), ('What scared you as a child?', 'بچپن میں آپ کس چیز سے ڈرتے تھے؟'),
  ('Whose advice do you trust most?', 'آپ کس کے مشورے پر سب سے زیادہ بھروسا کرتے ہیں؟'), ('What is your most used emoji?', 'آپ سب سے زیادہ کون سا ایموجی استعمال کرتے ہیں؟'),
  ('What would you do with one free day?', 'ایک دن کی مکمل چھٹی ملے تو کیا کریں گے؟'), ('What is your proudest moment?', 'آپ کی زندگی کا سب سے فخر والا لمحہ کون سا ہے؟'),
];
const _dare = [
  ('Sing two lines of any song.', 'کسی بھی گانے کے دو مصرعے گائیں۔'), ('Recite a couplet you love.', 'اپنی پسند کا کوئی شعر سنائیں۔'),
  ('Speak like a news anchor for 20 seconds.', 'بیس سیکنڈ نیوز اینکر کی طرح بولیں۔'), ('Say a tongue twister three times fast.', 'کوئی مشکل جملہ تین بار تیزی سے بولیں۔'),
  ('Give everyone on a seat one compliment.', 'سیٹ پر بیٹھے ہر شخص کی ایک تعریف کریں۔'), ('Do your best cricket commentary.', 'کرکٹ کمنٹری کر کے دکھائیں۔'),
  ('Laugh like a film villain.', 'فلمی ولن کی طرح ہنس کر دکھائیں۔'), ('Tell a joke. If nobody laughs, tell another.', 'لطیفہ سنائیں، کوئی نہ ہنسے تو ایک اور سنائیں۔'),
  ('Talk only in questions until your next turn.', 'اگلی باری تک صرف سوالوں میں بات کریں۔'), ('Imitate a rickshaw starting up.', 'رکشا اسٹارٹ ہونے کی آواز نکالیں۔'),
  ('Describe your day in exactly five words.', 'اپنا دن صرف پانچ لفظوں میں بیان کریں۔'), ('Sell a pencil to the host.', 'میزبان کو ایک پنسل بیچ کر دکھائیں۔'),
  ('Count from 20 to 1 without stopping.', 'بغیر رکے بیس سے ایک تک الٹی گنتی گنیں۔'), ('Hum a tune and let others guess it.', 'کوئی دھن گنگنائیں، باقی پہچانیں۔'),
  ('Speak in a whisper for one minute.', 'ایک منٹ تک سرگوشی میں بات کریں۔'), ('Invent a new name for this room.', 'اس کمرے کا نیا نام رکھیں۔'),
  ('Tell a ten-second ghost story.', 'دس سیکنڈ کی ڈراؤنی کہانی سنائیں۔'), ('Say "chai" in five different moods.', 'لفظ چائے پانچ مختلف انداز میں بولیں۔'),
  ('Make up a slogan for biryani.', 'بریانی کے لیے ایک نعرہ بنائیں۔'), ('Thank someone here for something real.', 'یہاں کسی کا کسی اچھی بات پر سچے دل سے شکریہ ادا کریں۔'),
];
String prompt(String kind, int i, bool urdu) {
  final p = (kind == 'truth' ? _truth : _dare)[i.clamp(0, 19)];
  return urdu ? p.$2 : p.$1;
}
