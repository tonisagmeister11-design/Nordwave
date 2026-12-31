// Cyavo — project chat.

(() => {
  const NW = window.NW;
  const SESSION_KEY = "nw-session";
  const CONSENT_KEY = "nw-ai-consent";

  // Natural reply time: a few seconds, a little longer for longer answers.
  const replyDelay = (text) => {
    const length = (text || "").length;
    const base = 2500 + Math.min(length * 18, 6000);
    return base + Math.random() * 1500;
  };
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  // Attachments: the same limits as on the server.
  const MAX_FILE_BYTES = 10 * 1024 * 1024;
  const MAX_FILES_PER_MESSAGE = 5;
  const FILE_EXTENSIONS = ["jpg", "jpeg", "png", "webp", "gif", "svg", "pdf", "docx", "txt", "md", "csv"];
  const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/svg+xml"];
  // Large photos are scaled down before upload; that is plenty for a website.
  const MAX_IMAGE_SIDE = 2560;
  const SCALE_ABOVE_BYTES = 4 * 1024 * 1024;

  const el = {
    chat: document.getElementById("chat"),
    body: document.getElementById("chat-body"),
    form: document.getElementById("chat-form"),
    input: document.getElementById("chat-input"),
    send: document.getElementById("chat-send"),
    foot: document.getElementById("chat-foot"),
    close: document.getElementById("chat-close"),
    reset: document.getElementById("chat-reset"),
    attach: document.getElementById("chat-attach"),
    fileInput: document.getElementById("chat-file-input"),
    files: document.getElementById("chat-files"),
  };

  const state = {
    sessionId: NW.store.get(SESSION_KEY),
    consented: NW.store.get(CONSENT_KEY) === "1",
    pendingPrefill: "",
    messages: [],
    quote: null,
    order: null,
    loaded: false,
    sending: false,
    showOrderForm: false,
    /** What was typed into the order form, so it survives a redraw. */
    orderDraft: {},
    pollTimer: 0,
    /** Files chosen for the next message: { id, file, url } */
    pending: [],
  };

  const ERROR_KEYS = {
    chat_not_configured: "chat.notConfigured",
    rate_limited: "chat.rateLimited",
    conversation_limit: "chat.limit",
    busy: "chat.busy",
    invalid_email: "order.errEmail",
    name_required: "order.errName",
    terms_required: "order.errTerms",
    start_now_required: "order.errStartNow",
    quote_outdated: "quote.outdated",
    payment_unavailable: "pay.error",
    download: "download.error",
    file_type: "chat.fileType",
    file_too_large: "chat.fileTooLarge",
    too_many_files: "chat.tooManyFiles",
    session_file_limit: "chat.sessionFiles",
  };
  const errorText = (code) => NW.t(ERROR_KEYS[code] || "chat.error");
  /** Pauses before sending a message again after a connection problem (about 1.5 minutes in total). */
  const RETRY_DELAYS = [2000, 4000, 8000, 15000, 25000, 35000];

  // ---------- Helpers ----------

  const h = (tag, attrs = {}, ...children) => {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (key === "class") node.className = value;
      else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
      else if (value !== false && value != null) node.setAttribute(key, value === true ? "" : value);
    }
    for (const child of children.flat()) {
      if (child == null || child === false) continue;
      node.append(child instanceof Node ? child : document.createTextNode(String(child)));
    }
    return node;
  };

  const icon = (id) => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
    use.setAttribute("href", `#${id}`);
    svg.append(use);
    return svg;
  };

  const escapeHtml = (text) =>
    text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  /** Very small, safe markdown: paragraphs, bullet lists and **bold**. */
  const renderMarkdown = (text) => {
    const inline = (s) => escapeHtml(s).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
    return text
      .trim()
      // A list may start or end without an empty line around it.
      .replace(/^(?!\s*[-*•]\s)(.*\S.*)\n(?=\s*[-*•]\s)/gm, "$1\n\n")
      .replace(/^(\s*[-*•]\s.*)\n(?!\s*[-*•]\s)(?=.*\S)/gm, "$1\n\n")
      .split(/\n{2,}/)
      .map((block) => {
        const lines = block.split("\n");
        if (lines.every((l) => /^\s*[-*•]\s+/.test(l))) {
          return `<ul>${lines.map((l) => `<li>${inline(l.replace(/^\s*[-*•]\s+/, ""))}</li>`).join("")}</ul>`;
        }
        return `<p>${lines.map(inline).join("<br>")}</p>`;
      })
      .join("");
  };

  const scrollToBottom = (smooth = true) => {
    requestAnimationFrame(() => {
      el.body.scrollTo({ top: el.body.scrollHeight, behavior: smooth ? "auto" : "instant" });
    });
  };

  const api = async (path, options = {}) => {
    const isForm = options.body instanceof FormData;
    const res = await fetch(path, {
      ...options,
      headers: { ...(isForm ? {} : { "content-type": "application/json" }), ...(options.headers || {}) },
    });
    let data = null;
    try {
      data = await res.json();
    } catch {
      /* ignore */
    }
    if (!res.ok) throw new Error((data && data.error) || "error");
    return data;
  };

  const applySession = (data) => {
    state.sessionId = data.sessionId;
    NW.store.set(SESSION_KEY, data.sessionId);
    state.messages = data.messages || [];
    state.quote = data.quote || null;
    state.order = data.order || null;
  };

  // ---------- Rendering ----------

  const formatSize = (bytes) => {
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    return `${(bytes / (1024 * 1024)).toLocaleString(NW.locale(), { maximumFractionDigits: 1 })} MB`;
  };

  const fileUrl = (file) =>
    file.localUrl || `/api/file?session=${encodeURIComponent(state.sessionId)}&id=${encodeURIComponent(file.id)}`;

  const fileChip = (file, extra = {}) =>
    h(
      extra.href ? "a" : "div",
      { class: "file-chip", ...extra },
      file.previewUrl ? h("img", { class: "file-thumb", src: file.previewUrl, alt: "" }) : h("span", { class: "file-thumb" }, icon("i-file")),
      h("span", { class: "file-meta" }, h("span", { class: "file-name" }, file.name), h("span", { class: "file-size" }, formatSize(file.size))),
    );

  /** Thumbnails and file chips shown above a customer message. */
  const attachmentsNode = (files) =>
    h(
      "div",
      { class: "msg-files" },
      files.map((file) => {
        const url = fileUrl(file);
        const isImage = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/svg+xml"].includes(file.mime);
        if (isImage) {
          return h("a", { href: url, target: "_blank", rel: "noopener", title: file.name }, h("img", { class: "msg-image", src: url, alt: file.name, loading: "lazy" }));
        }
        return fileChip(file, { href: url, target: "_blank", rel: "noopener" });
      }),
    );

  const messageNodes = (message) => {
    const nodes = [];
    if (message.files && message.files.length) nodes.push(attachmentsNode(message.files));
    if (message.text) {
      const node = h("div", { class: `msg ${message.role}` });
      if (message.role === "assistant") node.innerHTML = renderMarkdown(message.text);
      else node.textContent = message.text;
      nodes.push(node);
    }
    return nodes;
  };

  /** On a phone a card can be taller than the screen: start at its top, not at its button. */
  const showFromTop = (node) => requestAnimationFrame(() => node.scrollIntoView({ block: "start" }));

  const quoteCard = (quote) => {
    const items = quote.items.map((item) => {
      const label = NW.t(item.key.startsWith("pkg.") || item.key.startsWith("addon.") ? item.key : `addon.${item.key}`);
      return h("li", {}, h("span", {}, item.qty > 1 ? `${item.qty} × ${label}` : label), h("span", {}, NW.money(item.total, quote.currency)));
    });
    return h(
      "div",
      { class: "quote-card" },
      h("h4", {}, NW.t("quote.title")),
      h("ul", { class: "quote-items" }, items),
      h("div", { class: "quote-total" }, h("span", {}, NW.t("quote.total")), h("strong", {}, NW.money(quote.oneTimeTotal, quote.currency))),
      h("p", { class: "quote-hint" }, NW.t("quote.payLater")),
      h(
        "button",
        {
          class: "btn btn-primary",
          type: "button",
          onclick: () => {
            state.showOrderForm = true;
            render();
            const form = el.body.querySelector(".order-form");
            form.querySelector("input").focus({ preventScroll: true });
            showFromTop(form);
          },
        },
        NW.t("quote.accept"),
      ),
    );
  };

  const orderForm = (quote) => {
    const error = h("p", { class: "form-error", role: "alert" });
    const name = h("input", { type: "text", name: "name", autocomplete: "name", maxlength: "120", required: true });
    const email = h("input", { type: "email", name: "email", autocomplete: "email", maxlength: "200", required: true });
    const terms = h("input", { type: "checkbox", name: "terms" });
    const startNow = h("input", { type: "checkbox", name: "startNow" });
    const submit = h("button", { class: "btn btn-primary", type: "submit" }, NW.t("order.submit"));
    const draft = state.orderDraft;
    name.value = draft.name || "";
    email.value = draft.email || "";
    terms.checked = Boolean(draft.terms);
    startNow.checked = Boolean(draft.startNow);
    /** Shows what is missing and moves the focus there. */
    const fail = (field, key) => {
      error.textContent = NW.t(key);
      field.focus();
    };

    const form = h(
      "form",
      {
        class: "order-form",
        novalidate: true,
        oninput: () => {
          error.textContent = "";
          state.orderDraft = { name: name.value, email: email.value, terms: terms.checked, startNow: startNow.checked };
        },
        onsubmit: async (event) => {
          event.preventDefault();
          error.textContent = "";
          if (!name.value.trim()) return fail(name, "order.errName");
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.value.trim())) return fail(email, "order.errEmail");
          if (!terms.checked) return fail(terms, "order.errTerms");
          if (!startNow.checked) return fail(startNow, "order.errStartNow");
          submit.disabled = true;
          try {
            const data = await api("/api/order", {
              method: "POST",
              body: JSON.stringify({
                sessionId: state.sessionId,
                quoteId: quote.id,
                name: name.value.trim(),
                email: email.value.trim(),
                acceptTerms: true,
                startNow: true,
              }),
            });
            applySession(data);
            state.showOrderForm = false;
            state.orderDraft = {};
            render();
            el.chat.focus();
            startPolling();
          } catch (err) {
            error.textContent = errorText(err.message);
            submit.disabled = false;
          }
        },
      },
      h("h4", {}, NW.t("order.title")),
      h("label", {}, NW.t("order.name"), name),
      h("label", {}, NW.t("order.email"), email),
      h(
        "label",
        { class: "check-label" },
        terms,
        h("span", {}, NW.t("order.terms"), " ", h("a", { href: "/terms.html", target: "_blank", rel: "noopener" }, NW.t("footer.terms")), " · ", h("a", { href: "/privacy.html", target: "_blank", rel: "noopener" }, NW.t("footer.privacy"))),
      ),
      h("label", { class: "check-label" }, startNow, h("span", {}, NW.t("order.startNow"))),
      h("div", { class: "quote-total" }, h("span", {}, NW.t("quote.total")), h("strong", {}, NW.money(quote.oneTimeTotal, quote.currency))),
      error,
      h(
        "div",
        { class: "form-actions" },
        h(
          "button",
          {
            class: "btn btn-ghost",
            type: "button",
            onclick: () => {
              state.showOrderForm = false;
              render();
              el.body.querySelector(".quote-card .btn").focus({ preventScroll: true });
            },
          },
          NW.t("order.back"),
        ),
        submit,
      ),
    );
    return form;
  };

  /** "I like it": the offer with the price appears only now. */
  const showOffer = async (button) => {
    button.disabled = true;
    try {
      applySession(await api("/api/approve", { method: "POST", body: JSON.stringify({ sessionId: state.sessionId }) }));
      render();
      const card = el.body.querySelector(".quote-card, .order-form");
      if (card) {
        card.querySelector(".btn").focus({ preventScroll: true });
        showFromTop(card);
      }
    } catch (err) {
      notice(errorText(err.message));
    }
    button.disabled = false;
  };

  const likeButton = () =>
    h("button", { class: "btn btn-ghost", type: "button", onclick: (event) => showOffer(event.currentTarget) }, NW.t("status.preview.like"));

  // ---------- Preview, shown on top of the chat ----------

  let viewer = null;

  const closePreview = () => viewer && viewer.close();
  // The back button of the phone or browser leads from the preview to the chat.
  window.addEventListener("popstate", closePreview);

  const openPreview = (order) => {
    if (viewer) return;
    const back = h("button", { class: "btn btn-ghost viewer-back", type: "button", onclick: closePreview }, icon("i-arrow"), NW.t("viewer.back"));
    const like = h(
      "button",
      {
        class: "btn btn-primary",
        type: "button",
        onclick: (event) => {
          closePreview();
          showOffer(event.currentTarget);
        },
      },
      NW.t("status.preview.like"),
    );
    viewer = h(
      "dialog",
      { class: "viewer", "aria-label": NW.t("status.preview.open") },
      h("div", { class: "viewer-bar" }, back, order.accepted ? null : like),
      // The preview runs in its own sandbox (see PREVIEW_HEADERS in src/build.ts).
      h("iframe", { src: order.previewUrl, title: NW.t("status.preview.open") }),
    );
    viewer.addEventListener("close", () => {
      viewer.remove();
      viewer = null;
    });
    document.body.append(viewer);
    viewer.showModal();
    if (!history.state?.preview) history.pushState({ preview: true }, "");
  };

  /** A button on the status card that is busy until its work is done. */
  const actionButton = (label, work) => {
    const button = h(
      "button",
      {
        class: "btn btn-primary",
        type: "button",
        onclick: async () => {
          button.disabled = true;
          try {
            await work();
          } catch (err) {
            notice(errorText(err.message));
          }
          button.disabled = false;
        },
      },
      NW.t(label),
    );
    return h("div", { class: "form-actions" }, button);
  };

  const pay = async () => {
    const { url } = await api("/api/pay", { method: "POST", body: JSON.stringify({ sessionId: state.sessionId }) });
    if (url) {
      location.href = url;
      return;
    }
    applySession(await api(`/api/session?id=${encodeURIComponent(state.sessionId)}`));
    render();
  };

  const download = async () => {
    const delivery = await api(`/api/delivery?session=${encodeURIComponent(state.sessionId)}`);
    await NW.downloadWebsite(state.sessionId, delivery);
  };

  const statusCard = (order) => {
    const status = order.status || "in_progress";
    // The order is accepted, but online payment is not switched on yet.
    const text = status === "awaiting_payment" && !order.payable ? "pay.soon" : `status.${status}.text`;
    const content = h("div", {}, h("h4", {}, NW.t(`status.${status}`)), h("p", {}, NW.t(text)));
    if (status === "awaiting_payment" && order.payable) content.append(actionButton("pay.button", pay));
    if (status === "delivered") content.append(actionButton("download.button", download));
    if (status === "preview_ready" && order.previewUrl) {
      const undecided = !order.approved && !order.accepted;
      const open = h("a", { class: `btn ${undecided || order.accepted ? "btn-primary" : "btn-ghost"}`, href: order.previewUrl, target: "_blank", rel: "noopener" }, NW.t("status.preview.open"));
      open.addEventListener("click", (event) => {
        // With Ctrl, Cmd or Shift the preview still opens in its own tab.
        if (event.ctrlKey || event.metaKey || event.shiftKey || !window.HTMLDialogElement) return;
        event.preventDefault();
        openPreview(order);
      });
      content.append(h("div", { class: "form-actions" }, open, undecided ? likeButton() : null));
    }
    return h("div", { class: `status-card ${status}` }, h("span", { class: "pulse", "aria-hidden": "true" }), content);
  };

  const typingNode = () =>
    h("div", { class: "typing", id: "chat-typing", role: "status", "aria-label": NW.t("chat.writing") }, h("span"), h("span"), h("span"));

  const consentPanel = () =>
    h(
      "div",
      { class: "consent" },
      h("div", { class: "consent-icon", "aria-hidden": "true" }, icon("i-spark")),
      h("h3", {}, NW.t("chat.ai")),
      h("p", {}, NW.t("consent.text")),
      h(
        "p",
        { class: "small" },
        NW.t("chat.privacy"),
        " ",
        h("a", { href: "/privacy.html", target: "_blank", rel: "noopener" }, NW.t("chat.privacyLink")),
        ".",
      ),
      h(
        "div",
        { class: "consent-actions" },
        h("button", { class: "btn btn-ghost", type: "button", onclick: () => closeChat() }, NW.t("consent.cancel")),
        h(
          "button",
          {
            class: "btn btn-primary",
            type: "button",
            onclick: () => {
              state.consented = true;
              NW.store.set(CONSENT_KEY, "1");
              render();
              applyPrefill();
              el.input.focus();
            },
          },
          NW.t("consent.accept"),
        ),
      ),
    );

  /** Slot → { key, nodes } of what is currently drawn. */
  let drawn = new Map();

  function render() {
    el.foot.hidden = !state.consented;
    el.reset.hidden = !state.consented;
    el.body.classList.toggle("is-consent", !state.consented);
    if (!state.consented) {
      if (state.drawn !== `consent:${NW.lang}`) el.body.replaceChildren(consentPanel());
      state.drawn = `consent:${NW.lang}`;
      return;
    }

    // Everything that should be visible, in order. The slot says where it is, the key what it shows.
    const items = [{ slot: "welcome", key: "", build: () => messageNodes({ role: "assistant", text: NW.t("chat.welcome") }) }];
    state.messages.forEach((m, i) => {
      const files = (m.files || []).map((f) => f.localUrl || f.id || f.name);
      items.push({ slot: `message:${i}`, key: JSON.stringify([m.role, m.text, files]), build: () => messageNodes(m) });
    });
    // The offer comes first, then how the website gets online, as long as that is the latest message.
    const last = state.messages[state.messages.length - 1];
    const hosting = state.quote && last && last.hosting ? items.pop() : null;
    if (state.order) items.push({ slot: "order", key: JSON.stringify(state.order), build: () => [statusCard(state.order)] });
    // The server sends the quote only after the customer has approved the preview.
    if (state.quote && state.showOrderForm) items.push({ slot: "form", key: state.quote.id, build: () => [orderForm(state.quote)] });
    else if (state.quote) items.push({ slot: "quote", key: state.quote.id, build: () => [quoteCard(state.quote)] });
    if (hosting) items.push(hosting);
    if (state.sending) items.push({ slot: "typing", key: "", build: () => [typingNode()] });

    // Only what is new or changed is drawn again: nothing flickers, and screen readers read new messages only.
    const known = drawn;
    const first = known.size === 0;
    drawn = new Map();
    const nodes = items.flatMap(({ slot, key, build }) => {
      const before = known.get(slot);
      const fullKey = `${NW.lang}|${key}`;
      const entry = before && before.key === fullKey ? before : { key: fullKey, nodes: build() };
      if (!before && !first) entry.nodes.forEach((node) => node.classList.add("enter"));
      drawn.set(slot, entry);
      return entry.nodes;
    });
    const keep = new Set(nodes);
    [...el.body.childNodes].forEach((node) => keep.has(node) || node.remove());
    nodes.forEach((node, i) => {
      if (el.body.childNodes[i] !== node) el.body.insertBefore(node, el.body.childNodes[i] || null);
    });
    state.drawn = "chat";
    // The history appears at its end at once; only new messages scroll smoothly.
    scrollToBottom(!first);
  }

  const notice = (text) => {
    el.body.querySelectorAll(".notice").forEach((node) => node.remove());
    el.body.append(h("div", { class: "msg notice enter", role: "alert" }, text));
    scrollToBottom();
  };

  // ---------- Loading & polling ----------

  const loadSession = async () => {
    if (state.loaded) return;
    state.loaded = true;
    if (!state.sessionId) return render();
    try {
      const data = await api(`/api/session?id=${encodeURIComponent(state.sessionId)}`);
      // A message sent in the meantime brings the whole conversation with its answer.
      if (state.sending) return;
      applySession(data);
      if (state.order) startPolling();
    } catch (err) {
      if (err.message === "not_found" || err.message === "invalid_session") {
        NW.store.set(SESSION_KEY, null);
        state.sessionId = null;
      } else {
        state.loaded = false; // connection problem: try again when the chat is opened next time
      }
    }
    render();
  };

  // While the website is being built, check every 20 seconds, otherwise every minute.
  function startPolling() {
    clearTimeout(state.pollTimer);
    const delay = state.order && state.order.status === "in_progress" ? 20000 : 60000;
    state.pollTimer = setTimeout(async () => {
      startPolling();
      if (!document.body.classList.contains("chat-open") || !state.sessionId || state.sending) return;
      try {
        const data = await api(`/api/session?id=${encodeURIComponent(state.sessionId)}`);
        const changed = JSON.stringify(data.order) !== JSON.stringify(state.order);
        if (changed) {
          applySession(data);
          render();
        }
      } catch {
        /* ignore */
      }
    }, delay);
  }

  // ---------- Sending ----------

  const updateSendButton = () => {
    el.send.disabled = state.sending || (!el.input.value.trim() && state.pending.length === 0);
    el.attach.disabled = state.sending;
  };

  // ---------- Attachments ----------

  const renderPending = () => {
    const atEnd = el.body.scrollHeight - el.body.scrollTop - el.body.clientHeight < 40;
    el.files.hidden = state.pending.length === 0;
    el.files.replaceChildren(
      ...state.pending.map((item) => {
        const chip = fileChip({ name: item.file.name, size: item.file.size, previewUrl: item.url });
        if (!item.shown) chip.classList.add("enter");
        item.shown = true;
        chip.append(
          h(
            "button",
            {
              class: "file-remove",
              type: "button",
              "aria-label": `${NW.t("chat.remove")}: ${item.file.name}`,
              title: NW.t("chat.remove"),
              onclick: () => {
                if (item.url) URL.revokeObjectURL(item.url);
                state.pending = state.pending.filter((p) => p !== item);
                renderPending();
                updateSendButton();
              },
            },
            icon("i-close"),
          ),
        );
        return chip;
      }),
    );
    // The row of files takes space from the conversation: stay at its end.
    if (atEnd && state.consented) scrollToBottom(false);
  };

  /** Scales very large photos down. Logos, GIFs and SVGs stay untouched. */
  const prepareImage = async (file) => {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || !window.createImageBitmap) return file;
    try {
      const bitmap = await createImageBitmap(file);
      const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(bitmap.width, bitmap.height));
      if (scale === 1 && file.size <= SCALE_ABOVE_BYTES) {
        bitmap.close();
        return file;
      }
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(bitmap.width * scale);
      canvas.height = Math.round(bitmap.height * scale);
      canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, file.type, 0.9));
      if (!blob || blob.size >= file.size) return file;
      return new File([blob], file.name, { type: file.type, lastModified: file.lastModified });
    } catch {
      return file;
    }
  };

  const addFiles = async (list) => {
    const files = Array.from(list || []);
    if (!files.length || state.sending) return;
    for (const file of files) {
      const ext = (file.name.split(".").pop() || "").toLowerCase();
      if (!FILE_EXTENSIONS.includes(ext)) return notice(NW.t("chat.fileType"));
    }
    if (state.pending.length + files.length > MAX_FILES_PER_MESSAGE) return notice(NW.t("chat.tooManyFiles"));
    for (const original of files) {
      // Pasted screenshots are called "image.png"; give them a clearer name.
      const named = original.name === "image.png" ? new File([original], `screenshot-${Date.now()}.png`, { type: original.type }) : original;
      const file = await prepareImage(named);
      if (file.size > MAX_FILE_BYTES) {
        notice(NW.t("chat.fileTooLarge"));
        continue;
      }
      const url = IMAGE_TYPES.includes(file.type) ? URL.createObjectURL(file) : "";
      state.pending.push({ file, url });
    }
    renderPending();
    updateSendButton();
    el.input.focus();
  };

  const clearPending = (revoke) => {
    if (revoke) state.pending.forEach((item) => item.url && URL.revokeObjectURL(item.url));
    state.pending = [];
    renderPending();
  };

  el.attach.addEventListener("click", () => el.fileInput.click());
  el.fileInput.addEventListener("change", () => {
    addFiles(el.fileInput.files);
    el.fileInput.value = "";
  });

  el.input.addEventListener("paste", (event) => {
    const files = event.clipboardData && event.clipboardData.files;
    if (files && files.length) {
      event.preventDefault();
      addFiles(files);
    }
  });

  // Drag and drop anywhere on the chat window.
  let dragDepth = 0;
  const hasFiles = (event) => event.dataTransfer && Array.from(event.dataTransfer.types || []).includes("Files");
  el.chat.addEventListener("dragenter", (event) => {
    if (!hasFiles(event) || !state.consented) return;
    event.preventDefault();
    dragDepth += 1;
    el.chat.classList.add("is-dragging");
  });
  el.chat.addEventListener("dragover", (event) => {
    if (!hasFiles(event) || !state.consented) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = state.sending ? "none" : "copy";
  });
  el.chat.addEventListener("dragleave", () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth) el.chat.classList.remove("is-dragging");
  });
  el.chat.addEventListener("drop", (event) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dragDepth = 0;
    el.chat.classList.remove("is-dragging");
    if (state.consented) addFiles(event.dataTransfer.files);
  });

  const autoResize = () => {
    el.input.style.height = "auto";
    el.input.style.height = `${Math.min(el.input.scrollHeight, 120)}px`;
  };

  const sendMessage = async (text) => {
    const attached = state.pending;
    if (state.sending || (!text && attached.length === 0)) return;
    state.sending = true;
    const started = performance.now();
    state.messages = [
      ...state.messages,
      {
        role: "user",
        text,
        files: attached.map((item) => ({ name: item.file.name, size: item.file.size, mime: item.file.type, localUrl: item.url })),
      },
    ];
    el.input.value = "";
    clearPending(false);
    autoResize();
    updateSendButton();
    render();

    // The same id on every attempt: if an answer was already saved, the server returns it instead of answering twice.
    const clientId = (crypto.randomUUID && crypto.randomUUID()) || `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
    let body;
    if (attached.length) {
      body = new FormData();
      if (state.sessionId) body.append("sessionId", state.sessionId);
      body.append("message", text);
      body.append("lang", NW.lang);
      body.append("clientId", clientId);
      body.append("siteModel", NW.model.current);
      for (const item of attached) body.append("files", item.file, item.file.name);
    } else {
      body = JSON.stringify({ sessionId: state.sessionId, message: text, lang: NW.lang, clientId, siteModel: NW.model.current });
    }

    try {
      // Connection problems and a busy server are retried quietly, while the typing dots keep showing.
      let data;
      for (let attempt = 0; ; attempt++) {
        try {
          data = await api("/api/chat", { method: "POST", body });
          break;
        } catch (err) {
          const retryable = err.message === "busy" || err.message === "error" || err instanceof TypeError;
          if (!retryable || attempt >= RETRY_DELAYS.length) throw err;
          await sleep(RETRY_DELAYS[attempt]);
        }
      }
      if (data.error) throw new Error(data.error);
      const wait = replyDelay(data.reply) - (performance.now() - started);
      if (wait > 0) await sleep(wait);
      if (data.newQuote) state.showOrderForm = false;
      applySession(data);
      attached.forEach((item) => item.url && URL.revokeObjectURL(item.url));
      state.sending = false;
      render();
      if (state.order) startPolling();
    } catch (err) {
      state.sending = false;
      state.messages = state.messages.slice(0, -1);
      // Give the text back, but keep what was typed while waiting.
      el.input.value = [text, el.input.value].filter(Boolean).join("\n");
      state.pending = attached;
      renderPending();
      autoResize();
      render();
      notice(errorText(err.message));
    } finally {
      updateSendButton();
    }
  };

  el.form.addEventListener("submit", (event) => {
    event.preventDefault();
    sendMessage(el.input.value.trim());
  });

  el.input.addEventListener("input", () => {
    autoResize();
    updateSendButton();
  });

  el.input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      el.form.requestSubmit();
    }
  });

  // ---------- Open / close ----------

  function applyPrefill() {
    if (state.pendingPrefill && !el.input.value && state.messages.length === 0) {
      el.input.value = NW.t(`prefill.${state.pendingPrefill}`);
      autoResize();
      updateSendButton();
    }
    state.pendingPrefill = "";
  }

  const isOpen = () => document.body.classList.contains("chat-open");
  // The page behind the chat can't be reached with the keyboard or a screen reader while the chat is open.
  const behind = [...document.body.children].filter((node) => node !== el.chat && !["SCRIPT", "CANVAS"].includes(node.tagName));
  let opener = null;

  const openChat = (prefillKey, button) => {
    if (isOpen()) return;
    opener = button || document.activeElement;
    document.body.classList.add("chat-open");
    behind.forEach((node) => (node.inert = true));
    document.dispatchEvent(new CustomEvent("nw:chat"));
    state.pendingPrefill = prefillKey || "";
    el.chat.focus({ preventScroll: true });
    if (!state.consented) render(); // nothing to load for the notice
    else if (!state.loaded && state.sessionId) {
      const dots = typingNode();
      dots.classList.add("loading");
      dots.removeAttribute("aria-label");
      el.body.replaceChildren(dots);
      drawn = new Map();
    }
    loadSession().then(() => {
      render();
      if (!state.consented || !isOpen()) return;
      applyPrefill();
      if (window.matchMedia("(pointer: fine)").matches) el.input.focus();
    });
  };

  function closeChat() {
    if (!isOpen()) return;
    document.body.classList.remove("chat-open");
    behind.forEach((node) => (node.inert = false));
    document.dispatchEvent(new CustomEvent("nw:chat"));
    if (opener && opener.isConnected) opener.focus({ preventScroll: true });
    opener = null;
  }

  document.querySelectorAll("[data-open-chat]").forEach((button) => {
    button.addEventListener("click", () => openChat(button.dataset.openChat || "", button));
  });
  el.close.addEventListener("click", closeChat);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && isOpen() && !viewer && !NW.model.closeMenu()) closeChat();
  });

  el.reset.addEventListener("click", () => {
    if (state.sending) return;
    NW.store.set(SESSION_KEY, null);
    clearTimeout(state.pollTimer);
    Object.assign(state, { sessionId: null, messages: [], quote: null, order: null, showOrderForm: false, orderDraft: {} });
    drawn = new Map();
    el.body.replaceChildren();
    clearPending(true);
    el.input.value = "";
    autoResize();
    updateSendButton();
    render();
  });

  // Links that lead back to the chat: from a preview in its own tab, and from the payment page.
  if (location.hash === "#chat") openChat();
  // Back from the payment page.
  if (new URLSearchParams(location.search).has("payment")) history.replaceState(null, "", "/#chat");

  document.addEventListener("nw:lang", () => {
    if (state.loaded) render();
    renderPending();
  });
})();
