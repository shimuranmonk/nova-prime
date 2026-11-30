const CONTROL_SELECTOR = 'button, input:is([type="button"], [type="submit"], [type="reset"], [type="checkbox"]), summary, [role="button"], [role="tab"], a[href], label.file-button, label.music-import';

function tooltipText(control, title) {
  const labelIds = control.getAttribute("aria-labelledby");
  const referenced = labelIds?.split(/\s+/).map(id => control.ownerDocument.getElementById(id)?.textContent).join(" ");
  const text = control.dataset.tooltip || title || control.getAttribute("aria-label") ||
    referenced || control.labels?.[0]?.textContent || control.value || control.textContent;
  return text?.replace(/\s+/g, " ").trim();
}

export function bindControlTooltips(document) {
  const tooltip = document.createElement("div");
  tooltip.id = "control-tooltip";
  tooltip.className = "control-tooltip";
  tooltip.setAttribute("role", "tooltip");
  tooltip.hidden = true;
  const window = document.defaultView;
  const supportsPopover = typeof tooltip.showPopover === "function";
  if (supportsPopover) tooltip.popover = "manual";

  let active;

  function hide() {
    if (!active) return;
    const { control, title, description, timer } = active;
    active = null;
    window.clearTimeout(timer);
    if (!tooltip.hidden && supportsPopover) tooltip.hidePopover();
    tooltip.hidden = true;
    tooltip.remove();
    if (title !== null && !control.hasAttribute("title")) control.setAttribute("title", title);
    if (control.getAttribute("aria-describedby") === description) {
      const original = description.split(" ").filter(id => id !== tooltip.id).join(" ");
      if (original) control.setAttribute("aria-describedby", original);
      else control.removeAttribute("aria-describedby");
    }
  }

  function show(control) {
    if (active?.control === control) return;
    hide();
    const title = control.getAttribute("title");
    const text = tooltipText(control, title);
    if (!text) return;
    control.removeAttribute("title");
    const previous = control.getAttribute("aria-describedby");
    const description = [previous, tooltip.id].filter(Boolean).join(" ");
    const timer = window.setTimeout(() => {
      if (!control.isConnected || !control.getClientRects().length) { hide(); return; }
      tooltip.textContent = text;
      (control.closest("dialog[open]") ?? document.body).append(tooltip);
      control.setAttribute("aria-describedby", description);
      tooltip.hidden = false;
      if (supportsPopover) tooltip.showPopover();
      const trigger = control.getBoundingClientRect();
      const hint = tooltip.getBoundingClientRect();
      const edge = 8;
      const left = Math.max(edge, Math.min(trigger.left + (trigger.width - hint.width) / 2, window.innerWidth - hint.width - edge));
      const above = trigger.top - hint.height - edge;
      const below = trigger.bottom + edge;
      const top = Math.max(edge, Math.min(above < edge ? below : above, window.innerHeight - hint.height - edge));
      tooltip.style.left = `${left}px`;
      tooltip.style.top = `${top}px`;
    }, 300);
    active = { control, title, description, timer };
  }

  document.addEventListener("pointerover", event => {
    if (event.pointerType === "touch") return;
    const control = event.target.closest?.(CONTROL_SELECTOR);
    if (control) show(control);
  });
  document.addEventListener("pointerout", event => {
    if (active?.control.contains(event.target) && !(event.relatedTarget instanceof window.Node && active.control.contains(event.relatedTarget))) hide();
  });
  document.addEventListener("focusin", event => {
    const control = event.target.closest?.(CONTROL_SELECTOR);
    if (control?.matches(":focus-visible")) show(control);
  });
  document.addEventListener("focusout", event => {
    if (active?.control === event.target) hide();
  });
  document.addEventListener("pointerdown", hide, true);
  document.addEventListener("keydown", event => { if (event.key === "Escape") hide(); });
  document.addEventListener("scroll", hide, true);
  window.addEventListener("resize", hide);
  new MutationObserver(() => {
    if (active && !active.control.isConnected) hide();
  }).observe(document.body, { childList: true, subtree: true });
}
