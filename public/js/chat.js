// Nordwave — project chat.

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
    sessionId: localStorage.getItem(SESSION_KEY),
    consented: localStorage.getItem(CONSENT_KEY) === "1",
    pendingPrefill: "",
    messages: [],
    quote: null,
    order: null,
    loaded: false,
    sending: false,
    showOrderForm: false,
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

  const scrollToBottom = () => {
    requestAnimationFrame(() => {
      el.body.scrollTop = el.body.scrollHeight;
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
    localStorage.setItem(SESSION_KEY, data.sessionId);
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

    const form = h(
      "form",
      {
        class: "order-form",
        novalidate: true,
        onsubmit: async (event) => {
          event.preventDefault();
          error.textContent = "";
          if (!name.value.trim()) return (error.textContent = NW.t("order.errName"));
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.value.trim())) return (error.textContent = NW.t("order.errEmail"));
          if (!terms.checked) return (error.textContent = NW.t("order.errTerms"));
          if (!startNow.checked) return (error.textContent = NW.t("order.errStartNow"));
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
            render();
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
            },
          },
          NW.t("order.back"),
        ),
        submit,
      ),
    );
    requestAnimationFrame(() => name.focus());
    return form;
  };

  const statusCard = (order) => {
    const status = order.status || "in_progress";
    const content = h("div", {}, h("h4", {}, NW.t(`status.${status}`)), h("p", {}, NW.t(`status.${status}.text`)));
    if (status === "preview_ready" && order.previewUrl) {
      content.append(h("a", { class: "btn btn-primary", href: order.previewUrl, target: "_blank", rel: "noopener" }, NW.t("status.preview.open")));
    }
    return h("div", { class: "status-card" }, h("span", { class: "pulse", "aria-hidden": "true" }), content);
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
              localStorage.setItem(CONSENT_KEY, "1");
              render();
              applyPrefill();
              el.input.focus();
            },
          },
          NW.t("consent.accept"),
        ),
      ),
    );

  function render() {
    el.foot.hidden = !state.consented;
    el.reset.hidden = !state.consented;
    el.body.classList.toggle("is-consent", !state.consented);
    if (!state.consented) {
      el.body.replaceChildren(consentPanel());
      return;
    }
    const nodes = messageNodes({ role: "assistant", text: NW.t("chat.welcome") });
    for (const m of state.messages) nodes.push(...messageNodes(m));
    if (state.order) nodes.push(statusCard(state.order));
    else if (state.quote) nodes.push(state.showOrderForm ? orderForm(state.quote) : quoteCard(state.quote));
    if (state.sending) nodes.push(typingNode());
    el.body.replaceChildren(...nodes);
    scrollToBottom();
  }

  const notice = (text) => {
    el.body.append(h("div", { class: "msg notice", role: "alert" }, text));
    scrollToBottom();
  };

  // ---------- Loading & polling ----------

  const loadSession = async () => {
    if (state.loaded) return;
    state.loaded = true;
    if (!state.sessionId) return render();
    try {
      applySession(await api(`/api/session?id=${encodeURIComponent(state.sessionId)}`));
      if (state.order) startPolling();
    } catch (err) {
      if (err.message === "not_found" || err.message === "invalid_session") {
        localStorage.removeItem(SESSION_KEY);
        state.sessionId = null;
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
    el.files.hidden = state.pending.length === 0;
    el.files.replaceChildren(
      ...state.pending.map((item) => {
        const chip = fileChip({ name: item.file.name, size: item.file.size, previewUrl: item.url });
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
      for (const item of attached) body.append("files", item.file, item.file.name);
    } else {
      body = JSON.stringify({ sessionId: state.sessionId, message: text, lang: NW.lang, clientId });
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
      el.input.value = text;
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

  const openChat = (prefillKey) => {
    document.body.classList.add("chat-open");
    state.pendingPrefill = prefillKey || "";
    loadSession().then(() => {
      render();
      if (!state.consented) return;
      applyPrefill();
      if (window.matchMedia("(pointer: fine)").matches) el.input.focus();
    });
  };

  function closeChat() {
    document.body.classList.remove("chat-open");
  }

  document.querySelectorAll("[data-open-chat]").forEach((button) => {
    button.addEventListener("click", () => openChat(button.dataset.openChat || ""));
  });
  el.close.addEventListener("click", closeChat);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && document.body.classList.contains("chat-open")) closeChat();
  });

  el.reset.addEventListener("click", () => {
    if (state.sending) return;
    localStorage.removeItem(SESSION_KEY);
    clearTimeout(state.pollTimer);
    Object.assign(state, { sessionId: null, messages: [], quote: null, order: null, showOrderForm: false });
    clearPending(true);
    el.input.value = "";
    autoResize();
    updateSendButton();
    render();
  });

  document.addEventListener("nw:lang", () => {
    if (state.loaded) render();
    renderPending();
  });
})();
