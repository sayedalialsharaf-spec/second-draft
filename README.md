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
install. You need a browser from 2024 or later. Add `#humanize` or `#paraphrase` to the address to open that tool first.

The site is hosted on Netlify and uses the `main` branch. When a change is pushed there,
everyone gets it at the same link, usually within a few minutes. They may need to refresh the
page. Run the tests before you push a change.

## Add a document

Click **Add document**, or drag a file onto the page. The document's text replaces what's in
the box. If you already had text there, click **Undo adding file** to get it back. Your original
file is never changed or uploaded.

- **Works with:** `.docx`, `.txt` and `.md` files up to 20 MB.
- **Doesn't work with:** PDFs, old `.doc` files, or files with a password. For a PDF, copy and
  paste the text. For the others, use Word to save a `.docx` copy without a password.
- **What's read from a Word file:** its main text, including tables and text boxes. Bullets and
  numbers become "- ". Bold and other formatting are dropped. Headers, footers, footnotes,
  comments, equations and deleted tracked changes are left out.

## Check

1. **See why:** hover over a highlight, or tap it on a phone. Many words also show plainer
   options in their basic form, so change them to fit: "leveraged" becomes "used".
2. **Find a match:** click one in the results to see it in your text. If it has a number such as
   ×2, click again for the next one. After you edit, these buttons stay off until you check again.
3. **Edit it:** double-click a word to start editing with it selected. With a keyboard, move to a
   highlight with Tab and press Enter. On a phone, use **Edit text**.
4. **Check again:** you'll see how your score and number of matches changed.

Use the score as a guide, not a target. Keep a flagged word if it's the right one.

## Humanize and Paraphrase

- **Review the changes:** changes are marked in your text. Click one to see why it was made, pick
  another option or keep the original. A ‸ shows where something was cut.
- **Dotted lines** are suggestions that are off. In Humanize, these are words such as "navigate"
  that often have an ordinary meaning. In Paraphrase, the Light and Medium settings leave some off.
- **Change several at once:** use the checkboxes to turn each type of change on or off. Open
  **See changes** to list them.
- **Paraphrase settings:** choose Light, Medium or Strong, or click **Try another version** for
  different wording. That also resets the changes you've chosen.
- **Use the result:** **Use this version** replaces your text and checks it. **Undo changes**
  brings your earlier text back. **Copy this version** leaves your text as it is.

Both tools leave quotes, code, numbers and words that look like names alone. If a word might not
fit its sentence, they leave that alone too. They work best in English, and can still make
mistakes, so read the result before you use it.

## Saving your work

Your text isn't saved, so copy it when you're done. Your browser will normally warn you if you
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
- **Phrases, transitions and weak verbs:** add or remove entries in the list with that name.
- **Plainer options:** `suggestions` holds the options shown for each word or phrase. Write the
  word or phrase exactly as it appears in its list. Options don't affect the score.
- **Weights:** `weights` sets the most points each signal can add. Use 0 to switch one off.
  If you want the top score to stay at 100, keep the total at 100.
- **Strictness:** `tuning` sets how quickly points build up. `fullAt: 5` means 5 matches per
  100 words earn full points. A lower number is stricter.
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
- Contractions are only checked in texts of 150 words or more, and sentence variety needs at
  least 5 full sentences.
- Humanize and Paraphrase compare scores using only the signals that could be measured in both
  versions, and say if one was left out. Check tells you when its score can't be fairly compared
  with your last one.

You can change the numbers above in `rules.js`.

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
- `docreader.test.js` tests reading documents and the messages for files it can't read.

## Files

| File | What it does |
| --- | --- |
| `rules.js` | Word lists, weights and thresholds for Check |
| `rewrites.js` | Word lists and grammar rules for Humanize and Paraphrase |
| `detector.js` | Scoring |
| `rewriter.js` | Humanizing and paraphrasing |
| `docreader.js` | Gets the text out of documents |
| `samples.js` | The two sample texts |
| `index.html`, `style.css` | The page and its design |
| `ui.js` | The ruler, tooltips and other shared parts |
| `check-view.js`, `rewrite-view.js` | How each tool shows its results |
| `app.js` | Runs the page |
| `netlify.toml` | Settings for the website host |
