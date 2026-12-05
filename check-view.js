// Shows the results of a check: the highlighted text, the score and the list of signals.

const CheckView = (() => {
  const { $, element } = UI;
  const output = $("output");
  let beforeJump = () => {};
  let recheck = () => {};
  let stale = false;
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
    UI.showTip(first, tipFor(first));
  }

  // After a fresh check, shows the same words again if they're still there. The nearest one wins.
  function showLike(old) {
    const same = shown.matches.filter(
      (m) => m.category === old.category && m.text.toLowerCase() === old.text.toLowerCase()
    );
    if (!same.length) return false;
    showMatch(same.reduce((a, b) => (Math.abs(b.start - old.start) < Math.abs(a.start - old.start) ? b : a)));
    return true;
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
      hit.addEventListener("click", () => {
        const match = matches[next++ % matches.length];
        // The text has changed since this check, so check it again first.
        if (stale) recheck(match);
        else showMatch(match);
      });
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

  // ---------- sentences to fix first ----------

  function drawSpots(text, result) {
    const spots = Detector.hotSpots(text, result.matches, RULES.abbreviations);
    $("spots").hidden = !spots.length;
    const items = spots.map((spot) => {
      const oneLine = spot.text.replace(/\s+/g, " ");
      const shown = oneLine.length > 140 ? `${oneLine.slice(0, 137).trimEnd()}…` : oneLine;
      const button = element("button", { className: "spot", type: "button", title: "Show in the text" }, [
        element("span", { text: shown }),
        element("span", { className: "muted", text: UI.count(spot.count, "highlight") }),
      ]);
      button.addEventListener("click", () => (stale ? recheck(spot.first) : showMatch(spot.first)));
      return element("li", {}, [button]);
    });
    $("spotList").replaceChildren(...items);
  }

  // ---------- writing stats ----------

  // For information only. The reading level is the Flesch-Kincaid grade, in US school years.
  function drawStats(text) {
    const { sentences, averageSentence, grade } = Detector.stats(text, RULES.abbreviations);
    const level = grade === null ? "" : grade >= 13 ? " Reading level: college." : ` Reading level: about grade ${grade}.`;
    $("stats").textContent = sentences ? `${UI.count(sentences, "sentence")}, ${averageSentence} words long on average.${level}` : "";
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

  // The matches may have moved after an edit. Clicking one then checks the text again.
  function setStale(isStale) {
    stale = isStale;
    $("stale").hidden = !isStale;
  }

  // Redraws the highlights after another tool has used the text area.
  const restoreText = () => drawText(shown.text, shown.matches);

  function show(text, result) {
    stale = false;
    shown = { text, matches: result.matches };
    restoreText();
    drawPanel(result);
    drawStats(text);
    drawSpots(text, result);
  }

  return {
    show,
    restoreText,
    drawChange,
    setStale,
    showLike,
    onJump: (action) => {
      beforeJump = action;
    },
    onRecheck: (action) => {
      recheck = action;
    },
  };
})();
