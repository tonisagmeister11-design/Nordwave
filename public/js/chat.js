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

  const el = {
    chat: document.getElementById("chat"),
    body: document.getElementById("chat-body"),
    form: document.getElementById("chat-form"),
    input: document.getElementById("chat-input"),
    send: document.getElementById("chat-send"),
    foot: document.getElementById("chat-foot"),
    close: document.getElementById("chat-close"),
    reset: document.getElementById("chat-reset"),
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
  };

  const ERROR_KEYS = {
    chat_not_configured: "chat.notConfigured",
    rate_limited: "chat.rateLimited",
    conversation_limit: "chat.limit",
    busy: "chat.busy",
    invalid_email: "order.errEmail",
    name_required: "order.errName",
    terms_required: "order.errTerms",
    quote_outdated: "quote.outdated",
  };
  const errorText = (code) => NW.t(ERROR_KEYS[code] || "chat.error");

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
    const res = await fetch(path, {
      ...options,
      headers: { "content-type": "application/json", ...(options.headers || {}) },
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

  const messageNode = (role, text) => {
    const node = h("div", { class: `msg ${role}` });
    if (role === "assistant") node.innerHTML = renderMarkdown(text);
    else node.textContent = text;
    return node;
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
    const nodes = [messageNode("assistant", NW.t("chat.welcome"))];
    for (const m of state.messages) nodes.push(messageNode(m.role, m.text));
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

  function startPolling() {
    clearInterval(state.pollTimer);
    state.pollTimer = setInterval(async () => {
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
    }, 60000);
  }

  // ---------- Sending ----------

  const updateSendButton = () => {
    el.send.disabled = state.sending || !el.input.value.trim();
  };

  const autoResize = () => {
    el.input.style.height = "auto";
    el.input.style.height = `${Math.min(el.input.scrollHeight, 120)}px`;
  };

  const sendMessage = async (text) => {
    if (state.sending || !text) return;
    state.sending = true;
    const started = performance.now();
    state.messages = [...state.messages, { role: "user", text }];
    el.input.value = "";
    autoResize();
    updateSendButton();
    render();

    try {
      const data = await api("/api/chat", {
        method: "POST",
        body: JSON.stringify({ sessionId: state.sessionId, message: text, lang: NW.lang }),
      });
      if (data.error) throw new Error(data.error);
      const wait = replyDelay(data.reply) - (performance.now() - started);
      if (wait > 0) await sleep(wait);
      if (data.newQuote) state.showOrderForm = false;
      applySession(data);
      state.sending = false;
      render();
    } catch (err) {
      state.sending = false;
      state.messages = state.messages.slice(0, -1);
      el.input.value = text;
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
    clearInterval(state.pollTimer);
    Object.assign(state, { sessionId: null, messages: [], quote: null, order: null, showOrderForm: false });
    el.input.value = "";
    autoResize();
    updateSendButton();
    render();
  });

  document.addEventListener("nw:lang", () => {
    if (state.loaded) render();
  });
})();
