// Shows the results of a check: the highlighted text, the score and the list of signals.

const CheckView = (() => {
  const { $, element } = UI;
  const output = $("output");
  let beforeJump = () => {};
  let shown = { text: "", matches: [] };

  // ---------- highlighted text ----------

  function drawText(text, matches) {
    const nodes = Detector.buildSegments(text, matches).map((segment) => {
      if (!segment.matches.length) return document.createTextNode(segment.text);
      const mark = element("mark", {
        text: segment.text,
        data: { category: segment.matches[0].category },
        tabindex: "0",
      });
      mark.reasons = segment.matches;
      return mark;
    });
    output.replaceChildren(...nodes);
  }

  function tipFor(mark) {
    return mark.reasons.map(({ label, reason, options }) => {
      const line = element("p", {}, [element("strong", { text: label }), reason]);
      if (options.length) line.append(element("span", { className: "more", text: `Plainer options: ${options.join(", ")}` }));
      return line;
    });
  }
  UI.addTips(output, "mark[data-category]", tipFor);

  // Scrolls to a match, outlines it and shows why it was flagged.
  function showMatch(match) {
    beforeJump();
    for (const mark of output.querySelectorAll(".current")) mark.classList.remove("current");
    const marks = [...output.children].filter((mark) => mark.reasons?.includes(match));
    for (const mark of marks) mark.classList.add("current");

    const [first] = marks;
    UI.scrollTo(output, first);
    first.focus({ preventScroll: true });
    // Scrolling hides the tooltip, so wait until that has happened.
    requestAnimationFrame(() => UI.showTip(first, tipFor(first)));
  }

  // ---------- signals ----------

  // One button for each different match. Clicking again moves to the next place it appears.
  function drawHits(signal) {
    const groups = new Map();
    for (const match of signal.matches) {
      const shown = match.text.replace(/\s+/g, " ");
      groups.set(shown, [...(groups.get(shown) || []), match]);
    }
    const buttons = [...groups].map(([shown, matches]) => {
      const hit = element("button", {
        className: "hit",
        text: matches.length > 1 ? `${shown} ×${matches.length}` : shown,
        type: "button",
        title: "Show in the text",
      });
      let next = 0;
      hit.addEventListener("click", () => showMatch(matches[next++ % matches.length]));
      return hit;
    });
    return element("div", { className: "found", data: { category: signal.id } }, buttons);
  }

  // A bar for each sentence, in order. Bars of similar height mean the rhythm is flat.
  function drawRhythm(lengths) {
    const longest = Math.max(...lengths);
    const bars = lengths.map((words, i) =>
      element("span", { className: "slot", data: { tip: `Sentence ${i + 1}: ${UI.count(words, "word")}` } }, [
        element("span", { style: `height: ${(words / longest) * 100}%` }),
      ])
    );
    const chart = element(
      "div",
      { className: "rhythm", role: "img", "aria-label": `Words per sentence, in order: ${lengths.join(", ")}` },
      bars
    );
    const caption = `Each bar is a sentence. The shortest has ${UI.count(Math.min(...lengths), "word")} and the longest has ${longest}.`;
    return [chart, element("p", { className: "muted", text: caption })];
  }
  UI.addTips($("signals"), ".slot", (slot) => [element("p", { text: slot.dataset.tip })]);

  function drawSignal(signal) {
    const name = element("span", { className: "row-name" });
    if (signal.matches.length) name.append(element("span", { className: "swatch", data: { category: signal.id } }));
    name.append(signal.label);

    const item = element("li", { className: signal.points ? "" : "zero" }, [
      element("div", { className: "row-head" }, [
        name,
        element("span", { className: "row-value", text: `${signal.points} of ${signal.max}` }),
      ]),
      element("p", { className: "muted", text: `${signal.detail} ${signal.tip}`.trim() }),
    ]);
    if (signal.matches.length) item.append(drawHits(signal));
    if (signal.lengths.length) item.append(...drawRhythm(signal.lengths));
    return item;
  }

  // ---------- panel ----------

  function drawPanel(result) {
    $("verdict").textContent = result.verdict.label;
    $("score").textContent = result.score;
    $("short").hidden = !result.tooShort;
    $("stale").hidden = true;
    $("change").hidden = true;

    const skipped = result.totalWords - result.scoredWords;
    $("ignored").hidden = skipped <= 0;
    $("ignored").textContent = `Ignored ${UI.count(skipped, "word")} in quotes or code.`;

    UI.drawRuler($("checkRuler"), result.score);
    const highestFirst = [...result.signals].sort((a, b) => b.points - a.points);
    $("signals").replaceChildren(...highestFirst.map(drawSignal));
  }

  // Includes the number of matches, since a fix may not move a signal that's still at its maximum.
  function drawChange(before, now) {
    const size = Math.abs(now.score - before.score);
    const { skipped } = Detector.compare(before, now);
    const normal = size
      ? `${UI.count(size, "point")} ${now.score < before.score ? "lower" : "higher"} than your last check (${before.score}).`
      : "Same score as your last check.";
    const names = skipped.map((name) => `“${name}”`).join(" and ");
    const score = skipped.length
      ? `Your last check was ${before.score}, but you can't compare the two fairly. ${names} could only be measured in one version.`
      : normal;
    const [was, is] = [before.matches.length, now.matches.length];
    const found = was === is ? "" : ` Matches went from ${was} to ${is}.`;
    $("change").textContent = score + found;
    $("change").hidden = false;
  }

  // The matches may have moved after an edit, so they can't be shown until the next check.
  function setStale(stale) {
    $("stale").hidden = !stale;
    for (const hit of $("signals").querySelectorAll(".hit")) hit.disabled = stale;
  }

  // Redraws the highlights after another tool has used the text area.
  const restoreText = () => drawText(shown.text, shown.matches);

  function show(text, result) {
    shown = { text, matches: result.matches };
    restoreText();
    drawPanel(result);
  }

  return {
    show,
    restoreText,
    drawChange,
    setStale,
    onJump: (action) => {
      beforeJump = action;
    },
  };
})();
