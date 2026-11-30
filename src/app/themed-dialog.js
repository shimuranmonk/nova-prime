let activePrompt;

function openPrompt({ title, message, confirmLabel, danger = false, value, dismissOnly = false }) {
  if (activePrompt) return Promise.resolve(false);
  const dialog = document.createElement("dialog");
  dialog.className = "drill-dialog themed-prompt";
  dialog.setAttribute("aria-label", title);
  dialog.innerHTML = `<form method="dialog">
    <h2></h2><p class="themed-prompt-message"></p>
    <div class="dialog-actions">
      <button value="cancel" autofocus>Cancel</button>
      <button value="confirm"></button>
    </div>
  </form>`;
  dialog.querySelector("h2").textContent = title;
  const details = dialog.querySelector(".themed-prompt-message");
  details.textContent = message;
  details.hidden = !message;
  const confirm = dialog.querySelector('[value="confirm"]');
  confirm.textContent = confirmLabel;
  confirm.className = danger ? "danger-button" : "primary-button";
  const cancel = dialog.querySelector('[value="cancel"]');
  if (dismissOnly) {
    cancel.hidden = true;
    cancel.autofocus = false;
    confirm.autofocus = true;
  }
  let field;
  if (value !== undefined) {
    field = document.createElement("input");
    field.readOnly = true;
    field.value = value;
    field.setAttribute("aria-label", title);
    details.after(field);
    cancel.hidden = true;
  }
  activePrompt = dialog;
  return new Promise(resolve => {
    dialog.addEventListener("close", () => {
      activePrompt = null;
      dialog.remove();
      resolve(dialog.returnValue === "confirm");
    }, { once: true });
    document.body.append(dialog);
    dialog.showModal();
    if (field) { field.focus(); field.select(); }
  });
}

export function confirmAction(message, { title = "Confirm", confirmLabel = "Continue", danger = false } = {}) {
  if (typeof document === "undefined" || !globalThis.HTMLDialogElement?.prototype?.showModal) {
    return Promise.resolve(globalThis.confirm?.(message) ?? false);
  }
  return openPrompt({ title, message, confirmLabel, danger });
}

export function showCopyValue(title, value) {
  return openPrompt({ title, value, confirmLabel: "Done" });
}

export function showInformation(title, message) {
  return openPrompt({ title, message, confirmLabel: "OK", dismissOnly: true });
}
