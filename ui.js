// Small helpers shared by every part of the page: building elements, the ruler and tooltips.

const UI = (() => {
  const $ = (id) => document.getElementById(id);
  const tip = $("tip");

  // element("p", { className: "muted", text: "Hi" }) or element("ul", {}, [item, item])
  function element(tag, { className, text, data, ...attributes } = {}, children = []) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    Object.assign(node.dataset, data);
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
    node.append(...children);
    return node;
  }

  const count = (number, word) => `${number.toLocaleString()} ${word}${number === 1 ? "" : "s"}`;

  // Puts a floating box beside an element and keeps it on the screen.
  function place(box, target, { pointer, below = false } = {}) {
    // Text can wrap over several lines, so use the line under the pointer.
    const lines = [...target.getClientRects()];
    const line = lines.find((l) => pointer && pointer.y >= l.top && pointer.y <= l.bottom) || lines[0];
    if (!line) return;
    const left = pointer ? pointer.x - box.offsetWidth / 2 : line.left;
    const over = line.top - box.offsetHeight - 8;
    const under = line.bottom + 8;
    const fitsUnder = under + box.offsetHeight <= window.innerHeight - 8;
    const top = (below && fitsUnder) || over < 8 ? under : over;
    box.style.left = `${Math.max(8, Math.min(left, window.innerWidth - box.offsetWidth - 8))}px`;
    box.style.top = `${Math.max(8, Math.min(top, window.innerHeight - box.offsetHeight - 8))}px`;
  }

  // Scrolls only as far as needed to show an element that's inside the text area.
  function scrollTo(output, target) {
    const line = target.getClientRects()[0];
    if (line) output.scrollTop += line.top - output.getBoundingClientRect().top - output.clientHeight / 2;
    output.scrollIntoView({ block: "nearest" });
  }

  // ---------- tooltips ----------

  let tipTarget = null;

  // True if some of the element is on screen, and inside the box it scrolls in.
  function inView(target) {
    if (!target?.isConnected) return false;
    const rect = target.getBoundingClientRect();
    if (!rect.width && !rect.height) return false;
    const box = target.closest(".page")?.getBoundingClientRect() || { top: 0, bottom: window.innerHeight };
    return rect.bottom > Math.max(box.top, 0) && rect.top < Math.min(box.bottom, window.innerHeight);
  }

  function hideTip() {
    tip.hidden = true;
    tipTarget = null;
    document.querySelector("[aria-describedby='tip']")?.removeAttribute("aria-describedby");
  }

  function showTip(target, content, pointer) {
    hideTip();
    tip.replaceChildren(...content);
    tip.hidden = false;
    target.setAttribute("aria-describedby", "tip");
    tipTarget = target;
    place(tip, target, { pointer });
  }

  // Keeps a tooltip beside its element as the page scrolls, or when a phone's address bar
  // slides away. It only hides once the element is out of view.
  function followTip() {
    if (!tipTarget) return;
    if (inView(tipTarget)) place(tip, tipTarget);
    else hideTip();
  }

  // Shows a tooltip for anything in the container that matches the selector.
  function addTips(container, selector, contentFor, { onTap = true } = {}) {
    const show = (target, pointer) => {
      const content = target && contentFor(target);
      if (content) showTip(target, content, pointer);
      // Two views share the text area, so only hide a tooltip that belongs to this one.
      else if (target || document.querySelector("[aria-describedby='tip']")?.matches(selector)) hideTip();
    };
    const find = (event) => event.target.closest?.(selector);

    container.addEventListener("pointerover", (event) => {
      if (event.pointerType === "mouse") show(find(event), { x: event.clientX, y: event.clientY });
    });
    container.addEventListener("pointerleave", (event) => {
      if (event.pointerType === "mouse") hideTip();
    });
    if (onTap) {
      container.addEventListener("click", (event) => {
        // Pressing Enter on a button also counts as a click, but has no position.
        show(find(event), event.detail ? { x: event.clientX, y: event.clientY } : undefined);
      });
    }
    container.addEventListener("focusin", (event) => {
      const target = find(event);
      if (target?.matches(":focus-visible")) show(target);
    });
    container.addEventListener("focusout", hideTip);
    container.addEventListener("scroll", followTip);
  }

  window.addEventListener("scroll", followTip, { passive: true });
  window.addEventListener("resize", followTip);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") hideTip();
  });

  // ---------- ruler ----------

  // Shows a score from 0 to 100 and, if given, the score before any changes.
  function drawRuler(ruler, score, before = null) {
    const { verdicts } = RULES;
    const endOf = (i) => (verdicts[i + 1] ? verdicts[i + 1].from : 100);

    if (!ruler.firstChild) {
      const numbers = [...verdicts.map((verdict) => verdict.from), 100].map((number) =>
        element("span", { className: "ruler-number", text: number, style: `--at: ${number}` })
      );
      const pins = ["before", "now"].map((name) => element("span", { className: `pin pin-${name}` }));
      const track = element("div", { className: "ruler-track" }, [...numbers, ...pins]);
      const zones = element("div", {
        className: "ruler-zones",
        "aria-hidden": "true",
        style: `grid-template-columns: ${verdicts.map((v, i) => `minmax(0, ${endOf(i) - v.from}fr)`).join(" ")}`,
      });
      zones.append(...verdicts.map(({ id, label }) => element("span", { data: { id } }, [element("span", { text: label })])));
      ruler.append(element("div", { className: "ruler-body", "aria-hidden": "true" }, [track]), zones);
      ruler.setAttribute("role", "meter");
      ruler.setAttribute("aria-label", "AI-likeness");
      ruler.setAttribute("aria-valuemin", "0");
      ruler.setAttribute("aria-valuemax", "100");
    }

    const { id, label } = Detector.verdictFor(score, verdicts);
    ruler.style.setProperty("--now", score);
    ruler.style.setProperty("--before", before ?? score);
    ruler.querySelector(".pin-before").hidden = before === null;
    for (const zone of ruler.querySelectorAll(".ruler-zones > span")) {
      zone.classList.toggle("active", zone.dataset.id === id);
    }
    const was = before === null ? "" : ` It was ${before}.`;
    ruler.setAttribute("aria-valuenow", score);
    ruler.setAttribute("aria-valuetext", `${score} out of 100. ${label}.${was}`);
  }

  return { $, element, count, place, scrollTo, inView, showTip, hideTip, addTips, drawRuler };
})();
