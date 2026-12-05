// Shows the humanizer and paraphraser: the rewritten text, a card for each change, and the list of changes.

const RewriteView = (() => {
  const { $, element } = UI;
  const output = $("output");
  const card = $("card");
  const { abbreviations } = RULES;

  const KINDS = {
    leftovers: "Chatbot leftovers",
    words: "Word choice",
    phrases: "Phrases",
    openers: "Sentence openers",
    direct: "Direct verbs",
    dashes: "Dashes",
    contrast: "Contrast tricks",
    contractions: "Contractions",
    structure: "Sentence patterns",
    rhythm: "Long sentences",
    order: "Sentence order",
  };
  const PUNCTUATION = { ", ": "Comma", ". ": "Period", ": ": "Colon", "; ": "Semicolon", "-": "Hyphen" };

  // { tool, text, edits, before, defaults, touched, picked }
  // touched remembers the choices you made, so changing a setting doesn't lose them.
  // picked remembers the last option used, so switching a change off and on brings it back.
  let current = null;
  let version = 0;
  let onChange = () => {};
  let openId = null;

  const keyOf = (edit) => `${edit.kind}:${edit.start}:${edit.end}`;
  const strength = () => Number(document.querySelector("input[name='strength']:checked").value);
  const result = () => Rewriter.applyEdits(current.text, current.edits);
  // Edits in a group count as one change.
  const separate = (edits) => edits.filter((edit, i) => !edit.group || edits.findIndex((e) => e.group === edit.group) === i);
  const isOn = (edit) => edit.choice >= 0;

  // ---------- making and changing edits ----------

  function makeEdits(tool, text) {
    return tool === "humanize"
      ? Rewriter.humanize(text, REWRITES, { contractions: $("contractions").checked, abbreviations })
      : Rewriter.paraphrase(text, REWRITES, { strength: strength(), version, abbreviations });
  }

  function show(tool, text) {
    const same = current && current.tool === tool && current.text === text;
    const touched = same ? current.touched : new Map();
    const picked = same ? current.picked : new Map();
    const made = makeEdits(tool, text);
    current = {
      tool,
      text,
      touched,
      picked,
      before: same ? current.before : Detector.analyze(text, RULES),
      defaults: new Map(made.map((edit) => [keyOf(edit), edit.choice])),
      edits: made.map((edit) => {
        const chosen = touched.get(keyOf(edit));
        return chosen === undefined ? edit : { ...edit, choice: Math.min(chosen, edit.options.length - 1) };
      }),
    };
    if (!same) $("anotherNote").textContent = "";
    closeCard();
    draw();
  }

  function setEdits(edits) {
    edits.forEach((edit, i) => {
      const old = current.edits[i].choice;
      if (edit.choice === old) return;
      current.touched.set(keyOf(edit), edit.choice);
      if (old >= 0) current.picked.set(keyOf(edit), old);
    });
    current.edits = edits;
    draw();
  }

  // Switching a kind back on leaves out any changes that started switched off.
  function mainEdits(kind) {
    const all = current.edits.filter((edit) => edit.kind === kind);
    const main = all.filter((edit) => current.defaults.get(keyOf(edit)) >= 0);
    return main.length ? main : all;
  }

  function setKind(kind, on) {
    const main = new Set(mainEdits(kind));
    setEdits(
      current.edits.map((edit) => {
        if (edit.kind !== kind) return edit;
        if (!on) return { ...edit, choice: -1 };
        if (!main.has(edit) || isOn(edit)) return edit;
        const key = keyOf(edit);
        return { ...edit, choice: current.picked.get(key) ?? Math.max(0, current.defaults.get(key)) };
      })
    );
  }

  // ---------- wording for each change ----------

  function optionLabel(edit, option) {
    if (edit.labels) return edit.labels.on;
    if (edit.swap) return edit.swap.moveToEnd ? "Move this part to the end" : "Move this part to the start";
    if (edit.kind === "contrast") return "Use “and” instead";
    if (edit.kind === "rhythm") return "Split into two sentences";
    return PUNCTUATION[option.text] || option.text.trim() || "Remove it";
  }

  function originalLabel(edit) {
    if (edit.labels) return edit.labels.off;
    if (edit.swap) return "Keep the original order";
    if (edit.kind === "dashes") return "Keep the dash";
    if (edit.kind === "rhythm") return "Keep it as one sentence";
    if (edit.kind === "contrast") return "Keep “not only … but also”";
    return `Keep “${edit.before.trim()}”`;
  }

  // ---------- text ----------

  function drawText() {
    const byId = new Map(current.edits.map((edit) => [edit.id, edit]));
    const nodes = Rewriter.render(current.text, current.edits).map((piece) => {
      if (!piece.id) return document.createTextNode(piece.text);
      const edit = byId.get(piece.id);
      const isCut = piece.on && !piece.text;
      const mark = element("span", {
        className: `change ${piece.on ? "on" : "off"}${isCut ? " cut" : ""}${piece.id === openId ? " open" : ""}`,
        text: piece.text,
        data: { id: piece.id },
        role: "button",
        tabindex: "0",
        "aria-haspopup": "dialog",
      });
      if (isCut) mark.setAttribute("aria-label", `Removed “${edit.before.trim()}”`);
      return mark;
    });
    output.replaceChildren(...nodes);
  }

  const markFor = (id) => output.querySelector(`.change[data-id="${id}"]`);

  UI.addTips(
    output,
    ".change",
    (mark) => {
      const edit = current?.edits.find((e) => e.id === mark.dataset.id);
      if (!edit || !card.hidden) return null;
      const status = isOn(edit) ? `Was: “${edit.before.trim()}”` : `Option: ${optionLabel(edit, edit.options[0])}`;
      return [element("p", { text: edit.swap ? edit.reason : status }), element("p", { text: "Click to change it." })];
    },
    { onTap: false }
  );

  // ---------- card ----------

  function closeCard({ returnFocus = false } = {}) {
    if (card.hidden) return;
    const mark = openId && markFor(openId);
    mark?.classList.remove("open");
    openId = null;
    card.hidden = true;
    if (returnFocus) mark?.focus({ preventScroll: true });
  }

  function openCard(id) {
    // The text may have been redrawn since this change was clicked.
    const edit = current?.edits.find((e) => e.id === id);
    if (!edit || !markFor(id)) {
      closeCard();
      return;
    }
    const choices = [...edit.options.map((option) => optionLabel(edit, option)), originalLabel(edit)];
    const selected = isOn(edit) ? edit.choice : choices.length - 1;

    const buttons = choices.map((label, i) => {
      const button = element("button", { className: "choice", text: label, type: "button", "aria-pressed": i === selected });
      button.addEventListener("click", () => {
        openId = id;
        setEdits(Rewriter.withChoice(current.edits, id, i === choices.length - 1 ? -1 : i));
        openCard(id);
      });
      return button;
    });

    UI.hideTip();
    markFor(openId)?.classList.remove("open");
    openId = id;
    card.replaceChildren(element("p", { className: "muted", text: edit.reason }), ...buttons);
    card.hidden = false;
    const mark = markFor(id);
    mark.classList.add("open");
    UI.place(card, mark, { below: true });
    buttons[selected].focus({ preventScroll: true });
  }

  function jumpTo(id) {
    const mark = markFor(id);
    if (!mark) return;
    UI.scrollTo(output, mark);
    openCard(id);
  }

  // Keeps the card beside its change as the page scrolls, and closes it once the change is out of view.
  function followCard() {
    if (card.hidden) return;
    const mark = openId && markFor(openId);
    if (UI.inView(mark)) UI.place(card, mark, { below: true });
    else closeCard();
  }

  output.addEventListener("click", (event) => {
    const mark = event.target.closest(".change");
    if (mark) openCard(mark.dataset.id);
  });
  output.addEventListener("keydown", (event) => {
    const mark = event.target.closest(".change");
    if (!mark || event.ctrlKey || event.metaKey || (event.key !== "Enter" && event.key !== " ")) return;
    event.preventDefault();
    openCard(mark.dataset.id);
  });
  output.addEventListener("scroll", followCard);
  window.addEventListener("resize", followCard);
  window.addEventListener("scroll", followCard, { passive: true });
  document.addEventListener("pointerdown", (event) => {
    if (!card.contains(event.target) && !event.target.closest(".change")) closeCard();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeCard({ returnFocus: true });
  });
  // Tabbing out of the card closes it.
  card.addEventListener("focusout", (event) => {
    if (event.relatedTarget && !card.contains(event.relatedTarget)) closeCard();
  });

  // ---------- panel ----------

  function drawChangeRow(edit) {
    const original = edit.swap ? `“${edit.before.slice(0, 40).trim()}…”` : edit.before.trim();
    const parts = isOn(edit)
      ? [element(edit.swap ? "span" : "s", { text: original }), element("span", { text: optionLabel(edit, edit.options[edit.choice]) })]
      : [element("span", { text: original }), element("span", { className: "muted", text: "Off" })];
    const button = element("button", { className: "change-row", type: "button", title: "Show in the text" }, parts);
    button.addEventListener("click", () => jumpTo(edit.id));
    return element("li", {}, [button]);
  }

  function drawKind(kind, openKinds) {
    const edits = separate(current.edits.filter((edit) => edit.kind === kind));
    const main = mainEdits(kind);
    const input = element("input", { type: "checkbox", data: { kind } });
    input.checked = main.every(isOn);
    input.indeterminate = !input.checked && edits.some(isOn);
    input.addEventListener("change", () => {
      setKind(kind, input.checked);
      $("kinds").querySelector(`input[data-kind="${kind}"]`).focus({ preventScroll: true });
    });

    const details = element("details", { data: { kind } }, [
      element("summary", { text: "See changes" }),
      element("ul", { className: "change-list" }, edits.map(drawChangeRow)),
    ]);
    details.open = openKinds.has(kind);
    return element("li", {}, [
      element("div", { className: "row-head" }, [
        element("label", { className: "tick" }, [input, KINDS[kind]]),
        element("span", { className: "row-value", text: `${edits.filter(isOn).length} of ${edits.length} on` }),
      ]),
      details,
    ]);
  }

  function drawPanel() {
    const { tool, edits, before } = current;
    const after = Detector.analyze(result(), RULES);
    const changes = separate(edits);
    const on = changes.filter(isOn).length;
    const off = changes.length - on;

    $("changeCount").textContent = on ? UI.count(on, "change") : "No changes";
    $("changeNote").hidden = off === 0 && changes.length > 0;
    $("changeNote").textContent = changes.length
      ? `${UI.count(off, "suggestion")} ${off === 1 ? "is" : "are"} off. Look for the dotted lines.`
      : "There's nothing this tool would change.";

    const fair = Detector.compare(before, after);
    $("scoreNow").textContent = fair.after;
    $("scoreBefore").textContent = fair.before;
    $("compareNote").hidden = !fair.skipped.length;
    $("compareNote").textContent =
      `To keep this fair, it leaves out ${fair.skipped.map((name) => `“${name}”`).join(" and ")}, ` +
      "because only one version is long enough to measure it.";
    $("rewriteShort").hidden = !after.tooShort;
    UI.drawRuler($("rewriteRuler"), fair.after, fair.before);

    $("humanizeOptions").hidden = tool !== "humanize";
    $("paraphraseOptions").hidden = tool !== "paraphrase";
    const noContractions = tool === "humanize" && $("contractions").checked && !edits.some((e) => e.kind === "contractions");
    $("contractionNote").textContent = noContractions ? "There's nowhere to use a contraction in this text." : "";

    const openKinds = new Set([...$("kinds").querySelectorAll("details[open]")].map((d) => d.dataset.kind));
    const kinds = Object.keys(KINDS).filter((kind) => edits.some((edit) => edit.kind === kind));
    $("kinds").replaceChildren(...kinds.map((kind) => drawKind(kind, openKinds)));

    const left = after.signals
      .filter((signal) => signal.points > 0)
      .map(({ label, matches }) => (matches.length ? `${label} (${matches.length})` : label));
    $("leftText").textContent = left.length
      ? `${left.join(", ")}. Click “Use this version” to see where, then decide if they need changing.`
      : "Nothing else is flagged.";
  }

  function draw() {
    drawText();
    drawPanel();
    onChange();
  }

  // ---------- settings ----------

  const remake = () => current && show(current.tool, current.text);
  $("contractions").addEventListener("change", remake);
  for (const input of document.querySelectorAll("input[name='strength']")) input.addEventListener("change", remake);
  $("another").addEventListener("click", () => {
    const was = result();
    version++;
    current.touched.clear();
    current.picked.clear();
    remake();
    const stuck = result() === was;
    const stronger = strength() < 3 ? " Try a stronger setting." : "";
    $("anotherNote").textContent = stuck ? `There's no other wording for this text.${stronger}` : "";
  });

  return {
    show,
    result,
    closeCard,
    hasChanges: () => Boolean(current) && result() !== current.text,
    before: () => current.before,
    onChange: (action) => {
      onChange = action;
    },
  };
})();
