// The few things only the test version shows: a notice when Claude can't go on, and the pretended payment.

const REASONS = {
  usage_limit: "Dein Claude-Limit ist gerade erreicht. Was schon gebaut ist, bleibt gespeichert.",
  rate_limited: "Claude bekommt gerade zu viele Anfragen von dieser Seite. Warte kurz.",
  not_granted: "Claude darf für diese Seite noch nicht verwendet werden. Lade die Seite neu und erlaube es.",
  sampling_disabled: "Claude ist für dieses Konto gerade nicht verfügbar.",
  session_expired: "Du bist bei Claude nicht mehr angemeldet. Melde dich an und lade die Seite neu.",
  unavailable: "Claude ist hier nicht erreichbar. Öffne die Seite in Claude, im Browser oder in der App.",
};
export const reasonOf = (err) =>
  REASONS[err?.reason] ?? REASONS[err?.code] ?? "Dieser Schritt hat nicht geklappt. Was schon gebaut ist, bleibt gespeichert.";

const css = `
.test-box{position:fixed;inset:auto 0 24px;margin:auto;z-index:1000;width:min(440px,calc(100vw - 32px));padding:20px;border:1px solid rgba(255,255,255,.16);border-radius:20px;background:#0d1a2c;color:#f2f7ff;font:15px/1.5 system-ui,-apple-system,sans-serif;box-shadow:0 20px 60px rgba(0,0,0,.5)}
.test-box::backdrop{background:rgba(2,8,16,.7)}
.test-box h4{margin:0 0 6px;font-size:17px}
.test-box p{margin:0}
.test-box div{display:flex;flex-wrap:wrap;gap:10px;margin-top:16px}
.test-box button{min-height:44px;padding:0 18px;border:0;border-radius:999px;font:600 15px system-ui,-apple-system,sans-serif;cursor:pointer;background:rgba(255,255,255,.12);color:inherit}
.test-box button.main{background:#fff;color:#071223}
.test-box button:focus-visible{outline:2px solid #45d6cf;outline-offset:2px}`;

/** Resolves with the index of the button that was pressed, or -1 when it was closed. */
function box(title, text, buttons, modal) {
  return new Promise((resolve) => {
    if (!document.getElementById("test-css")) {
      const style = document.createElement("style");
      style.id = "test-css";
      style.textContent = css;
      document.head.append(style);
    }
    const dialog = document.createElement("dialog");
    dialog.className = "test-box";
    const heading = document.createElement("h4");
    heading.textContent = title;
    const paragraph = document.createElement("p");
    paragraph.textContent = text;
    const row = document.createElement("div");
    let result = -1;
    buttons.forEach((label, i) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = label;
      if (i === 0) button.className = "main";
      button.addEventListener("click", () => {
        result = i;
        dialog.close();
      });
      row.append(button);
    });
    dialog.append(heading, paragraph, row);
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(result);
    });
    document.body.append(dialog);
    if (modal) dialog.showModal();
    else dialog.show();
  });
}

let paused = null;
/** Nothing is sent to Claude until the button is pressed. Parts built at the same time share one notice. */
export function pauseUntilClick(err) {
  const reload = ["not_granted", "session_expired", "sampling_disabled", "unavailable"].includes(err?.code);
  paused ??= box("Testversion: Bau pausiert", reasonOf(err), [reload ? "Seite neu laden" : "Weiterbauen"], false).then(() => {
    paused = null;
    if (reload) location.reload();
  });
  return paused;
}

let noticeOpen = false;
/** Says why there is no answer in the chat. */
export async function showReason(err) {
  if (noticeOpen || paused) return;
  noticeOpen = true;
  await box("Testversion", reasonOf(err), ["OK"], false);
  noticeOpen = false;
}

export const askTestPayment = async (amount) =>
  (await box("Testzahlung", `Hier käme die Zahlungsseite von Stripe mit ${amount}. In der Testversion fließt kein Geld.`, ["Zahlung simulieren", "Abbrechen"], true)) === 0;
