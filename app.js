// Runs the page: which tool is open, your text, documents, samples, copying and the theme.
// The results are drawn by check-view.js and rewrite-view.js.

(() => {
  const { $, element } = UI;
  const input = $("input");
  const output = $("output");

  const MAX_FILE_MB = 20;
  const canHover = window.matchMedia("(hover: hover)").matches;

  const TOOLS = {
    check: {
      action: "Check",
      heading: "Does your writing sound like AI?",
      lead: "See what stands out in your draft, why it was flagged and how to fix it.",
      start: "Add your text, then click Check.",
    },
    humanize: {
      action: "Humanize",
      heading: "Make your draft sound more natural",
      lead: "Replace stiff words, cut filler and tidy up dashes. You choose which changes to keep.",
      start: "Add your text, then click Humanize.",
      note: "Only the wording changes. It doesn't add ideas, and it can't tell you what a real detector will say. Follow your school's rules on using AI.",
      examples: [
        "Furthermore, it serves as a crucial step.",
        "We utilized innovative methods in order to win.",
        "He had one goal — to finish.",
      ],
      rewrite: (text) => Rewriter.humanize(text, REWRITES),
    },
    paraphrase: {
      action: "Paraphrase",
      heading: "Say it another way",
      lead: "Change the wording and reorder some sentences. Click any change to see other options.",
      start: "Add your text, then click Paraphrase.",
      note: "If the text comes from a source, you still need to cite it. Check that each change keeps your meaning.",
      examples: [
        "Many students find this topic difficult.",
        "The bus was late because the road was icy.",
        "However, it often helps to fix mistakes quickly.",
      ],
      rewrite: (text) => Rewriter.paraphrase(text, REWRITES, { strength: 3 }),
    },
  };

  let tool = "check";
  let source = "mine"; // "mine", or a sample: "ai" or "human". Samples never go in your text box.
  let showing = "edit"; // "edit" or "result"
  let checkedText = null; // Your text, if the check results are for it.
  let lastCheck = null; // { text, score, found }, used to show what changed.
  let beforeReplace = null; // { text, edits }, used by Undo.
  let uncopiedEdits = false; // Typing that would be lost if the page closed.
  let latestFile = 0; // Goes up for each new file, so an older one can't finish late.

  const isSample = () => source !== "mine";
  const isRewriting = () => tool !== "check";
  const sourceText = () => (isSample() ? SAMPLES[source] : input.value);
  const shownText = () => (isRewriting() && showing === "result" ? RewriteView.result() : sourceText());

  // ---------- drawing ----------

  // Before there are results, the panel shows what the tool does.
  function drawIdle() {
    const idle = $("idle");
    if (idle.dataset.tool === tool) return;
    idle.dataset.tool = tool;
    const { start, note, examples, rewrite } = TOOLS[tool];
    idle.replaceChildren(element("p", { className: "start", text: start }));

    if (!isRewriting()) {
      const signals = Detector.analyze("", RULES).signals.filter((signal) => signal.max > 0);
      const rows = signals.map(({ id, label, max }) =>
        element("li", {}, [
          element("span", { className: "row-name" }, [element("span", { className: "swatch", data: { category: id } }), label]),
          element("span", { className: "row-value muted", text: `up to ${max}` }),
        ])
      );
      idle.append(element("h2", { text: "What adds to your score" }), element("ul", { className: "legend" }, rows));
      return;
    }
    const pairs = examples.map((before) =>
      element("li", {}, [element("s", { text: before }), element("span", { text: Rewriter.applyEdits(before, rewrite(before)) })])
    );
    idle.append(
      element("h2", { text: "For example" }),
      element("ul", { className: "examples" }, pairs),
      element("p", { className: "tool-note", text: note })
    );
  }

  function drawHint() {
    const parts = [];
    if (isRewriting() && output.querySelector(".change")) {
      parts.push(`${canHover ? "Click" : "Tap"} a marked change to see your options.`);
    } else if (!isRewriting()) {
      if (output.querySelector("mark")) parts.push(`${canHover ? "Hover over" : "Tap"} a highlight to see why.`);
      if (!isSample() && canHover) parts.push("Double-click a word to edit it.");
    }
    $("hint").textContent = parts.join(" ");
    $("hint").hidden = showing === "edit" || !parts.length;
  }

  function drawCount() {
    const text = shownText();
    $("count").textContent = UI.count(Detector.countWords(text), "word");
    $("copy").hidden = !text.trim() || (isSample() && !isRewriting());
  }

  const copyLabel = () => (isRewriting() && showing === "result" ? "Copy this version" : "Copy text");

  function draw() {
    const editing = showing === "edit";
    const { heading, lead, action, note } = TOOLS[tool];
    document.body.dataset.tool = tool;
    for (const link of document.querySelectorAll(".tools a")) {
      if (link.dataset.tool === tool) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
    $("heading").textContent = heading;
    $("lead").textContent = lead;
    $("toolNote").textContent = note || "";

    $("toolbar").hidden = isSample();
    $("samples").hidden = !isSample();
    for (const button of $("samples").querySelectorAll("[aria-pressed]")) {
      button.setAttribute("aria-pressed", String(button.dataset.source === source));
    }

    input.hidden = !editing;
    output.hidden = editing;
    const whose = isSample() ? "Sample" : "Your text";
    output.setAttribute("aria-label", `${whose} with ${isRewriting() ? "changes" : "highlights"}`);

    $("run").hidden = !editing;
    $("run").textContent = action;
    $("edit").hidden = editing || isSample();
    $("edit").className = isRewriting() ? "quiet" : "primary";
    $("use").hidden = editing || isSample() || !isRewriting();
    $("use").disabled = !$("use").hidden && !RewriteView.hasChanges();
    $("copy").textContent = copyLabel();

    const showCheck = !isRewriting() && (!editing || checkedText !== null);
    const showRewrite = isRewriting() && !editing;
    $("checkPanel").hidden = !showCheck;
    $("rewritePanel").hidden = !showRewrite;
    $("idle").hidden = showCheck || showRewrite;
    if (showCheck && !isSample()) CheckView.setStale(input.value !== checkedText);

    drawIdle();
    drawHint();
    drawCount();
  }

  function showMessage(message, { isError = false, canUndo = false } = {}) {
    $("message").textContent = message;
    $("message").classList.toggle("error", isError);
    $("undo").hidden = !canUndo;
  }
  // Keeps any Undo that's on offer.
  const showError = (message) => showMessage(message, { isError: true, canUndo: !$("undo").hidden });

  // ---------- running a tool ----------

  function run() {
    const text = sourceText();
    const scrollTop = showing === "edit" ? input.scrollTop : output.scrollTop;
    UI.hideTip();
    showing = "result";

    if (isRewriting()) {
      RewriteView.show(tool, text);
    } else {
      RewriteView.closeCard();
      const { score, matches, ...rest } = Detector.analyze(text, RULES);
      CheckView.show(text, { score, matches, ...rest });
      if (!isSample()) {
        const thisCheck = { text, score, found: matches.length };
        if (lastCheck && lastCheck.text !== text) CheckView.drawChange(lastCheck, thisCheck);
        lastCheck = thisCheck;
        checkedText = text;
      }
    }
    draw();
    output.scrollTop = scrollTop;
  }

  // On a phone the results are below the text, so bring them into view.
  function revealResults() {
    if (window.matchMedia("(min-width: 60rem)").matches) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.querySelector(".panel").scrollIntoView({ behavior: still ? "auto" : "smooth" });
  }

  $("run").addEventListener("click", () => {
    if (!input.value.trim()) {
      showError("There's no text yet. Paste some or add a document first.");
      input.focus();
      return;
    }
    // Clears an old message, but keeps one that still offers Undo.
    if ($("undo").hidden) showMessage("");
    run();
    (isRewriting() && !$("use").disabled ? $("use") : $("edit")).focus({ preventScroll: true });
    revealResults();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !event.repeat && showing === "edit") {
      event.preventDefault();
      $("run").click();
    }
  });

  RewriteView.onChange(() => {
    if (isRewriting() && showing === "result") draw();
  });

  CheckView.onJump(() => {
    if (showing === "result") return;
    CheckView.restoreText();
    showing = "result";
    draw();
  });

  // ---------- switching tools ----------

  function setTool(next) {
    if (next === tool) return;
    tool = next;
    // If results are already showing, show them for the new tool too.
    if (showing === "result") run();
    else draw();
  }

  function readHash() {
    const name = window.location.hash.slice(1);
    if (Object.hasOwn(TOOLS, name)) setTool(name);
  }
  window.addEventListener("hashchange", readHash);

  // ---------- editing ----------

  // Goes back to typing at the same place. Can also select part of the text.
  function startEditing(selection) {
    const scrollTop = showing === "result" && !isSample() ? output.scrollTop : 0;
    source = "mine";
    showing = "edit";
    UI.hideTip();
    RewriteView.closeCard();
    draw();
    if (selection) input.setSelectionRange(selection.start, selection.end);
    input.focus({ preventScroll: true });
    input.scrollTop = scrollTop;
  }

  // Where the browser's selection falls in your text, without the spaces around it.
  function selectedInOutput() {
    const selection = window.getSelection();
    if (!selection.rangeCount) return null;
    const range = selection.getRangeAt(0);
    if (!output.contains(range.startContainer)) return null;
    const before = document.createRange();
    before.selectNodeContents(output);
    before.setEnd(range.startContainer, range.startOffset);
    const picked = range.toString();
    const start = before.toString().length + picked.length - picked.trimStart().length;
    return { start, end: start + picked.trim().length };
  }

  // Only while checking. Rewritten text doesn't line up with what's in your text box.
  const canEditHere = () => !isRewriting() && !isSample();

  $("edit").addEventListener("click", () => startEditing());

  output.addEventListener("dblclick", () => {
    if (canEditHere()) startEditing(selectedInOutput());
  });

  output.addEventListener("keydown", (event) => {
    const mark = event.target.closest("mark");
    if (!mark || !canEditHere() || event.key !== "Enter") return;
    if (event.repeat || event.ctrlKey || event.metaKey) return;
    event.preventDefault(); // Without this, the key press would replace the selected text.
    startEditing(mark.reasons[0]);
  });

  input.addEventListener("input", (event) => {
    drawCount();
    // Text that was only pasted in is still wherever it was copied from.
    uncopiedEdits = input.value.trim() !== "" && (uncopiedEdits || event.inputType !== "insertFromPaste");
    if (checkedText !== null) CheckView.setStale(input.value !== checkedText);
    // Undoing now would lose the new typing as well.
    if (!$("undo").hidden || $("message").classList.contains("error")) showMessage("");
  });

  // ---------- samples ----------

  function showSample(name) {
    source = name;
    run();
    output.scrollTop = 0;
  }

  function backToMyText() {
    checkedText = null;
    startEditing();
  }

  $("sample").addEventListener("click", () => {
    showSample(tool === "paraphrase" ? "human" : "ai");
    $("samples").querySelector("[aria-pressed='true']").focus({ preventScroll: true });
  });

  $("samples").addEventListener("click", (event) => {
    const name = event.target.dataset.source;
    if (name === "mine") backToMyText();
    else if (name) showSample(name);
  });

  // ---------- replacing, clearing and copying your text ----------

  function replaceText(text, message, undoLabel) {
    beforeReplace = { text: input.value, edits: uncopiedEdits };
    input.value = text;
    uncopiedEdits = false;
    lastCheck = null;
    backToMyText();
    $("undo").textContent = undoLabel;
    showMessage(message, { canUndo: beforeReplace.text.trim() !== "" });
  }

  // Replaces your text with the rewritten version, then checks it.
  $("use").addEventListener("click", () => {
    const original = input.value;
    const { score, matches } = RewriteView.before();
    latestFile++;
    replaceText(RewriteView.result(), "Your text now has these changes.", "Undo changes");
    uncopiedEdits = true;
    lastCheck = { text: original, score, found: matches.length };
    tool = "check";
    window.location.hash = "check";
    run();
    $("edit").focus({ preventScroll: true });
    revealResults();
  });

  $("undo").addEventListener("click", () => {
    input.value = beforeReplace.text;
    uncopiedEdits = beforeReplace.edits;
    lastCheck = null;
    latestFile++; // Stops a file that's still being read from replacing the text again.
    showMessage("Your earlier text is back.");
    backToMyText();
  });

  $("clear").addEventListener("click", () => {
    latestFile++; // Stops a file that's still being read from filling the box.
    if (input.value) {
      replaceText("", "Text cleared.", "Undo clear");
    } else {
      // The box is already empty, so keep any Undo that's on offer.
      if ($("undo").hidden) showMessage("");
      backToMyText();
    }
  });

  let copyTimer;
  function showCopyResult(label) {
    clearTimeout(copyTimer);
    $("copy").textContent = label;
    $("copyStatus").textContent = label;
    copyTimer = setTimeout(() => {
      $("copy").textContent = copyLabel();
      $("copyStatus").textContent = "";
    }, 2500);
  }

  $("copy").addEventListener("click", async () => {
    const text = shownText();
    try {
      await navigator.clipboard.writeText(text);
      if (input.value === text) uncopiedEdits = false;
      showCopyResult("Copied");
    } catch {
      // The browser blocked copying, so select the text ready for the keyboard shortcut.
      if (showing === "result" && isRewriting()) window.getSelection().selectAllChildren(output);
      else startEditing({ start: 0, end: input.value.length });
      showCopyResult("Press Ctrl+C");
    }
  });

  input.addEventListener("copy", () => {
    if (input.selectionStart === 0 && input.selectionEnd === input.value.length) uncopiedEdits = false;
  });

  window.addEventListener("beforeunload", (event) => {
    if (uncopiedEdits) event.preventDefault();
  });

  // ---------- adding a document ----------

  async function addDocument(file) {
    const thisFile = ++latestFile;
    showMessage(`Reading ${file.name}…`, { canUndo: !$("undo").hidden });
    try {
      if (file.size > MAX_FILE_MB * 1024 * 1024) {
        throw new DocReader.ReadError(`This file is over ${MAX_FILE_MB} MB. Copy and paste your text instead.`);
      }
      const bytes = new Uint8Array(await file.arrayBuffer());
      const text = await DocReader.readDocument(file.name, bytes);
      if (thisFile !== latestFile) return; // Something newer has happened since.

      replaceText(text, `Added ${file.name}.`, "Undo adding file");
      input.setSelectionRange(0, 0);
      input.scrollTop = 0;
      $("run").focus({ preventScroll: true });
    } catch (error) {
      if (thisFile !== latestFile) return;
      const reason = error instanceof DocReader.ReadError ? error.message : "The file couldn't be opened. Try adding it again.";
      showError(`${file.name}: ${reason}`);
    }
  }

  $("add").addEventListener("click", () => $("file").click());
  $("file").addEventListener("change", () => {
    const [file] = $("file").files;
    if (file) addDocument(file);
    $("file").value = ""; // Lets the same file be chosen again.
  });

  // Files can be dropped anywhere. Without this, a missed drop would open the file and lose your text.
  const hasFiles = (event) => event.dataTransfer?.types.includes("Files");
  const showDropping = (on) => document.querySelector(".sheet").classList.toggle("dropping", on);

  window.addEventListener("dragover", (event) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    showDropping(true);
  });
  window.addEventListener("dragleave", (event) => {
    if (!event.relatedTarget) showDropping(false);
  });
  window.addEventListener("drop", (event) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    showDropping(false);
    const { files } = event.dataTransfer;
    if (files.length === 1) addDocument(files[0]);
    else if (files.length > 1) showError("Add one document at a time.");
  });

  // ---------- theme ----------

  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)");
  const isDark = () => (document.documentElement.dataset.theme || (prefersDark.matches ? "dark" : "light")) === "dark";
  const drawTheme = () => {
    $("theme").textContent = isDark() ? "Light mode" : "Dark mode";
  };

  $("theme").addEventListener("click", () => {
    const next = isDark() ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("theme", next);
    } catch {
      // Storage is blocked. The theme still changes until the page is closed.
    }
    drawTheme();
  });
  prefersDark.addEventListener("change", drawTheme);

  // ---------- start ----------

  drawTheme();
  readHash();
  draw();
  // The browser can put text back in the box after a reload.
  window.addEventListener("pageshow", drawCount);
})();
