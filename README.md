# AI313

Three tools for improving your own writing:

- **Check** shows which parts might sound like AI, and why.
- **Humanize** replaces stiff words, shortens long phrases and changes sentence patterns that
  AI tools use a lot.
- **Paraphrase** changes the wording and reorders some sentences.

Everything uses simple rules and runs in your browser. Your text is never uploaded.

**What it can't do:** Check isn't a real detector like Turnitin or GPTZero. A low score doesn't
mean a real detector will pass your text, and a high score doesn't mean AI wrote it. Real
detectors are unreliable too. Humanize and Paraphrase only change wording and sentence order.
They can't understand your text or rewrite it as fully as an AI tool. If you paraphrase a source,
you still need to cite it. Follow your school's rules on using AI.

## Run it

Open the website, or download the files and double-click `index.html`. There's nothing to
install. You need a browser from 2024 or later. Adding PDFs only works on the website, because
browsers don't let a page opened from a file load the PDF reader. Add `#humanize` or `#paraphrase` to the address to open that tool first.

**Install it as an app:** on the website, browsers such as Chrome and Edge show an **Install app**
button at the top. In Safari on an iPhone, tap Share, then Add to Home Screen. Once you've opened
the website, it also works without a connection, because `sw.js` keeps a copy of the app's own
files on your device. It always tries the internet first, so updates still arrive. It never stores
your text.

The site is hosted on Netlify and uses the `main` branch. When a change is pushed there,
everyone gets it at the same link, usually within a few minutes. They may need to refresh the
page. Run the tests before you push a change.

## Paste or add a document

**Paste** puts what you copied into the box. Some browsers ask first, and some don't let a page
read what you copied. If yours doesn't, the page tells you to paste with Ctrl+V, or by pressing
and holding on a phone. If there was already text in the box, click **Undo paste** to get it back.

Click **Add file**, or drag a file onto the page. The document's text replaces what's in
the box. If you already had text there, click **Undo adding file** to get it back. Your original
file is never changed or uploaded.

- **Works with:** `.docx`, `.pdf`, `.txt` and `.md` files up to 20 MB.
- **Doesn't work with:** scanned PDFs (pictures of pages), old `.doc` files, or files with a
  password. For a scan, copy the text from the original document. For the others, use Word to
  save a copy without a password.
- **What's read from a PDF:** its text, with lines joined back into paragraphs. Page numbers,
  and headers and footers that repeat on every page, are left out. Bullets become "- ". PDFs are
  read with Mozilla's [PDF.js](https://github.com/mozilla/pdf.js), which is only loaded when you
  add one, and the file never leaves your device.
- **What's read from a Word file:** its main text, including tables and text boxes. Bullets and
  numbers become "- ". Bold and other formatting are dropped. Headers, footers, footnotes,
  comments, equations and deleted tracked changes are left out.

## Check

1. **See why:** hover over a highlight, or tap it on a phone. Many words also show plainer
   options in their basic form, so change them to fit: "leveraged" becomes "used".
2. **Find a match:** click one in the results to see it in your text. If it has a number such as
   ×2, click again for the next one. If you've edited the text since, it checks again first, then
   shows the match, or says it's gone.
3. **Edit it:** double-click a word to start editing with it selected. With a keyboard, move to a
   highlight with Tab and press Enter. On a phone, use **Edit text**.
4. **Check again:** you'll see how your score and number of matches changed.
5. **Fix it:** if the score is 30 or more, **Make it sound more natural** opens Humanize with
   your text. Humanize also removes markdown copied from a chatbot, and cuts "Certainly!" and
   "I hope this helps".

Use the score as a guide, not a target. Keep a flagged word if it's the right one.

Under the score you'll also see how many sentences there are, how long they are on average, and
a reading level. The reading level is the Flesch-Kincaid grade, which uses sentence length and
syllables per word, in US school years. It's there for information and doesn't change the score.

The tool names at the top (**Check**, **Humanize** and **Paraphrase**) run that tool on your text
straight away, even the one that's open.

## Humanize and Paraphrase

- **Review the changes:** changes are marked in your text. Click one to see why it was made, pick
  another option or keep the original. A ‸ shows where something was cut.
- **Dotted lines** are suggestions that are off. In Humanize, these are words such as "navigate"
  that often have an ordinary meaning. In Paraphrase, the Light and Medium settings leave some off.
- **Change several at once:** use the checkboxes to turn each type of change on or off. Open
  **See changes** to list them.
- **Paraphrase settings:** choose Light, Medium or Strong, or click **Try another version** for
  different wording. That also resets the changes you've chosen. Strong also uses contractions,
  such as "don't" for "do not". Turn off **Contractions** in the list of changes for a formal essay.
- **Everyday words:** Paraphrase changes everyday wording too, such as "very good" to
  "excellent", "kids" to "children" and "luckily" to "fortunately". Words with more than one
  meaning only change where the meaning is clear, so "happy to help" becomes "pleased to help" but
  "happy birthday" stays. On real writing, Strong changes about 4 to 7 words in every 100.
- **Use the result:** **Use this version** replaces your text and checks it. **Undo changes**
  brings your earlier text back. **Copy this version** leaves your text as it is.

Both tools leave quotes, code, numbers and words that look like names alone. If a word might not
fit its sentence, they leave that alone too. They work best in English, and can still make
mistakes, so read the result before you use it.

## Saving your work

Your text isn't saved, so copy it or click **Save as Word** when you're done. **Save as Word**
saves what's shown, including a humanized or paraphrased version, as a `.docx` file you can open
in Word or Google Docs. The file is made on your device. Your browser will normally warn you if you
close the page before copying your edits, but phone browsers may not. Clearing your text, adding
a file and using a new version can all be undone, but only the latest one, and only until you
start typing. Press Ctrl+Enter (Cmd+Enter on a Mac) to run the open tool.

## Edit the word lists and settings

Open `rules.js` or `rewrites.js` in any text editor, make your change, save it and reload the
page. Keep the quotes around each entry and the commas between them.

**Check** uses `rules.js`:

- **Banned words:** put each word in its basic form under `verbs`, `nouns` or `adjectives`.
  Other forms are matched for you, so `delve` also finds "delves" and "delving". Add irregular
  forms such as "wrote" to `fixed`, which matches entries exactly as written.
- **Formal AI-style words:** `formalWords` works the same way. These are normal words that AI
  tools use far more than people do, such as "significant" and "insight", so they only add points
  when there are a lot of them. Don't put a word on both lists.
- **Sentence patterns:** each list under `patterns` fills the gap in the example above it, such
  as the words that can follow a comma in ", making it easier".
- **Chatbot leftovers:** `chatbotLeftovers` has things people almost never leave in their own
  work: what a chatbot says to you ("Certainly!", "As an AI language model"), placeholders such as
  "[Your Name]", and tracking codes such as `utm_source=chatgpt.com`. Markdown (`#` headings,
  `**bold**`, `---` lines) and emoji at the start of a line are found for you. One leftover earns
  about 15 of its 45 points, and several together can reach all 45.
- **Everyday words:** `everydayWords` lists words such as "really" and "just". People use these a
  lot and AI tools rarely do, so having very few of them adds a few points.
- **Phrases, transitions and weak verbs:** add or remove entries in the list with that name.
- **Plainer options:** `suggestions` holds the options shown for each word or phrase. Write the
  word or phrase exactly as it appears in its list. Options don't affect the score.
- **Weights:** `weights` sets the most points each signal can add. Use 0 to switch one off.
  The first ten add up to 100. The three newer ones add extra points on top, and the score
  stops at 100.
- **Strictness:** `tuning` sets how quickly points build up. `fullAt: 5` means 5 matches per
  100 words earn full points. A lower number is stricter. `startAt` is how many matches per
  100 words a signal allows before points begin.
- **Verdicts:** `verdicts` sets the score where each verdict starts.

**Humanize and Paraphrase** use `rewrites.js`:

- Put the word to replace on the left and its options on the right, best one first. Use basic
  forms. Other verb forms, plurals, capitals and "a" or "an" are worked out for you.
- Paraphrase also uses the words listed for Humanize, but never cuts anything. If a word is in
  both lists, it uses its own.
- `starts` is for sentence openers. In the Humanize list, use `""` to cut one.
- `checkFirst` lists words whose changes start off.
- In the Humanize list, `trailing`, `whichVerbs` and `gerunds` set which words are used for some
  of the sentence patterns. For example, ", making it easier" becomes "This makes it easier".
- `grammar` keeps replacements correct. If you add an irregular verb such as "write", add its
  forms to `irregular`.

## How scoring works

- Most signals count matches per 100 words, so long texts aren't punished for their length.
  Sentence variety and contractions are measured differently. A single dash always earns at
  least 6 of its 10 points.
- Each signal is scored separately, so the same words can add points twice. For example,
  "Additionally" at the start of a sentence is both a banned word and a transition.
- All em and en dashes count, including the one in "2019–2023".
- Text in quotation marks, code blocks and inline code is ignored. Word counts used for
  scoring leave it out too.
- Rule of three needs a comma before "and" or "or", as in "A, B, and C". It's only flagged
  when there are at least 3 of these lists, and at least 1 per 100 words.
- Contractions are only checked in texts of 150 words or more, everyday words in texts of 80
  words or more, and sentence variety needs at least 5 full sentences.
- Formal AI-style words count each word once, however often it comes up. A word you keep using
  is probably your topic, not a sign of AI.
- Humanize and Paraphrase compare scores using only the signals that could be measured in both
  versions, and say if one was left out. Check tells you when its score can't be fairly compared
  with your last one.

You can change the numbers above in `rules.js`.

## How well it works

The three newer signals and their settings were chosen by testing on about 1,200 texts. The
human writing was from before ChatGPT existed or came from research collections: student essays
(including students writing in a second language), research abstracts, website answers, news
and encyclopedia articles. The AI writing came from ChatGPT, GPT-4 and GPT-4o. Half of each set
was kept back and only used once the settings were chosen.

On that unseen half:

| | Before | Now |
| --- | --- | --- |
| AI texts scoring 30 or more | 10% | 72% |
| AI texts scoring 60 or more | 0% | 47% |
| Human texts scoring 30 or more | 0% | 6% |
| Human texts scoring 60 or more | 0% | 1% |

Most of the human texts it flagged were short or very technical. Short answers from ChatGPT were
the hardest to catch. It hasn't been tested on newer AI tools, so it may do worse on those.
None of that writing is included here. The tests use texts written for this app.

### Signs from Wikipedia

Wikipedia's editors keep a guide called
[Signs of AI writing](https://en.wikipedia.org/wiki/Wikipedia:Signs_of_AI_writing). Each sign
from it that fits essays and letters was tested on the same writing as above. Only those that
were clearly more common in AI writing, and rare in people's writing, were added:

- **Added:** chatbot leftovers (markdown, placeholders, chatbot phrases and tracking codes), the
  phrases "stands as", "set the stage for", "nestled" and "despite these challenges", and the words
  "intricacies" and "deep dive".
- **Left out on purpose:** curly quotes (“ ”), because Word adds them for you and they were in
  almost every human news article tested; Wikipedia's newest AI words such as "matters",
  "practical", "quietly" and "steady", which real students used just as much; and signs that only
  apply to Wikipedia articles, such as broken citations.

Then everything was checked once more on fresh writing it had never seen: news articles by
GPT-4o, Gemma, Llama, Mistral, Qwen and Yi, plus human news articles and student essays.

| | Before | Now |
| --- | --- | --- |
| AI texts scoring 30 or more | 77% | 86% |
| AI texts scoring 60 or more | 40% | 52% |
| Human texts scoring 30 or more | 0% | 0% |

Only 98 human texts were in that fresh set, so the larger check above is the better guide to how
often people get flagged.

### Ideas from research that didn't make it

Studies of AI writing often point to function words ("the", "of", "which"), how many kinds of
punctuation are used, lexical diversity, reading level, sentences that start with "This" or
"These", and a lack of questions. Each was tested on the same writing as above:

- Reading level and lexical diversity separated AI and human writing of the same kind, but added
  nothing to the score once the other signals were counted. Reading level mostly measures how
  formal a text is, which is unfair to people who write formally.
- Punctuation and function words pointed the wrong way for students writing in a second
  language, so they would have flagged those students more.
- The rest caught 1 to 7 in 100 more AI texts, but each also flagged more human research
  abstracts.

So none of them were added. The reading level is shown under the score as information instead.

### Short chatbot answers

Short answers from a chatbot are the hardest to catch. Phrases from chatbot advice, such as
"consult with" and "it's always a good idea", raised the share of ChatGPT finance answers scoring
30 or more from 28% to 38%, and none of them turned up in 500 human texts. They made no difference
to answers that explain something instead of giving advice. On a fresh set of answers from Reddit's
"Explain Like I'm Five", Check flagged 31% of answers from the GPT-3.5 family at 30 or more, and 2%
of 222 human answers (none at 60 or more).

### Accessibility

Every text and background color meets the WCAG contrast standard in light and dark mode, including
text on each highlight color (the lowest is 5.8 to 1). Every button and field has a name that
screen readers read out, and you can reach everything with the keyboard.

## Run the tests

The tests need [Node.js](https://nodejs.org) 18 or later. The page itself doesn't. In this
folder, run:

```
node --test
```

- `detector.test.js` and `rewriter.test.js` use their own fixed word lists, so editing `rules.js`
  or `rewrites.js` can't break them.
- `default-rules.test.js` and `default-rewrites.test.js` check the real word lists and the two
  samples. For example, they make sure that no suggested word would be flagged. If you change a
  list on purpose, a test here may need updating.
- `ai-texts.js` has realistic AI-style writing. The tests check that Humanize changes most of its
  sentences, so it can't pass just by working on the built-in sample.
- `check-texts.js` has more AI-style writing, which Check must flag, and human-style writing
  (plain, formal and from a second-language writer), which it must not.
- `docwriter.test.js` checks that a saved Word file opens again with exactly the same text.
- `offline.test.js` checks that every file the page loads is kept for offline use.
- `docreader.test.js` tests reading documents, including turning PDF text back into paragraphs,
  and the messages for files it can't read. Reading real PDFs needs a browser, so that part is
  checked by hand.

## Files

| File | What it does |
| --- | --- |
| `rules.js` | Word lists, weights and thresholds for Check |
| `rewrites.js` | Word lists and grammar rules for Humanize and Paraphrase |
| `detector.js` | Scoring |
| `rewriter.js` | Humanizing and paraphrasing |
| `docreader.js` | Gets the text out of documents |
| `docwriter.js` | Makes the Word file for **Save as Word** |
| `sw.js`, `manifest.webmanifest`, `icons/` | Installing it as an app and using it offline |
| `samples.js` | The two sample texts |
| `index.html`, `style.css` | The page and its design |
| `ui.js` | The ruler, tooltips and other shared parts |
| `check-view.js`, `rewrite-view.js` | How each tool shows its results |
| `app.js` | Runs the page |
| `vendor/pdfjs/` | Mozilla's PDF.js, which reads PDFs. See the README in that folder |
| `netlify.toml` | Settings for the website host |

## License

AI313 is open source under the [MIT License](LICENSE). The files in `vendor/pdfjs/` are
Mozilla's PDF.js and keep their own [Apache License 2.0](http://www.apache.org/licenses/LICENSE-2.0).
