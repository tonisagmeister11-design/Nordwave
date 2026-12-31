// Cyavo — the model for the website: menu in the chat, and the notice about the new one.

(() => {
  const NW = window.NW;
  const MODELS = [
    { id: "swell-5.3", name: "Swell 5.3", isNew: true },
    { id: "swell-5.2", name: "Swell 5.2", isNew: true },
    { id: "swell-5.1", name: "Swell 5.1", isNew: true },
    { id: "swell-4.2", name: "Swell 4.2" },
  ];
  const DEFAULT = "swell-5.2";
  const CHOICE_KEY = "nw-model";
  const NEWS_KEY = "nw-news";
  /** Change this with the next announcement, then everyone sees it once. */
  const NEWS_ID = "swell-5.2";

  // ---------- Icons ----------

  /** The water in each icon: height and size of its waves. The old model is calm, the new ones have more of them. */
  const WAVES = {
    "swell-4.2": [[25, 3]],
    "swell-5.1": [[20, 4], [26, 3.5]],
    "swell-5.2": [[16, 5], [21, 4.5], [27, 4]],
    "swell-5.3": [[13, 6], [19, 5.5], [26, 5]],
  };

  /** Fills a .model-icon with the moving water of a model. */
  const drawIcon = (node, id, seen) => {
    if (node.dataset.icon === id) return node;
    node.dataset.icon = id;
    node.setAttribute("aria-hidden", "true");
    // One wave is 40 wide; three of them can move on by one without a visible seam.
    const paths = WAVES[id].map(([y, size]) => `<path d="M-40 ${y}q10 ${-size} 20 0t20 0 20 0 20 0 20 0 20 0V44H-40z"/>`);
    node.querySelector("svg")?.remove();
    node.insertAdjacentHTML("afterbegin", `<svg viewBox="0 0 40 40">${paths.join("")}</svg>`);
    if (seen) NW.orbs?.show(node, id, seen); // the living version, where the device can draw it
    return node;
  };

  // ---------- Choosing a model ----------

  const root = document.getElementById("model");
  const button = document.getElementById("model-button");
  const buttonIcon = document.getElementById("model-icon");
  const label = document.getElementById("model-current");
  const list = document.getElementById("model-items");
  const menu = document.getElementById("model-menu");

  const saved = NW.store.get(CHOICE_KEY);
  const isOpen = () => root.classList.contains("open");

  const setOpen = (open) => {
    root.classList.toggle("open", open);
    button.setAttribute("aria-expanded", String(open));
    NW.orbs?.wake();
  };

  NW.model = {
    current: MODELS.some((m) => m.id === saved) ? saved : DEFAULT,
    /** Closes the menu; true if it was open. */
    closeMenu() {
      if (!isOpen()) return false;
      if (menu.contains(document.activeElement)) button.focus();
      setOpen(false);
      return true;
    },
  };

  const draw = () => {
    drawIcon(buttonIcon, NW.model.current, () => document.body.classList.contains("chat-open"));
    label.textContent = MODELS.find((m) => m.id === NW.model.current).name;
    list.replaceChildren(
      ...MODELS.map((m) => {
        const item = document.createElement("button");
        item.type = "button";
        item.dataset.model = m.id;
        item.setAttribute("role", "menuitemradio");
        item.setAttribute("aria-checked", String(m.id === NW.model.current));
        const icon = drawIcon(document.createElement("span"), m.id, isOpen);
        icon.classList.add("model-icon");
        const name = document.createElement("strong");
        name.textContent = m.name;
        if (m.isNew) {
          const tag = document.createElement("em");
          tag.textContent = NW.t("model.new");
          name.append(" ", tag);
        }
        const text = document.createElement("small");
        text.textContent = NW.t(`model.${m.id}`);
        item.append(icon, name, text);
        return item;
      }),
    );
  };

  const choose = (id) => {
    NW.model.current = id;
    NW.store.set(CHOICE_KEY, id);
    draw();
    NW.orbs?.pulse(buttonIcon);
  };

  const items = () => [...list.children];
  const focusChecked = () => list.querySelector('[aria-checked="true"]').focus();

  button.addEventListener("click", (event) => {
    const open = !isOpen();
    setOpen(open);
    // detail is 0 when the button was used with the keyboard
    if (open && event.detail === 0) focusChecked();
  });
  list.addEventListener("click", (event) => {
    const item = event.target.closest("[data-model]");
    if (!item) return;
    choose(item.dataset.model);
    setOpen(false);
    button.focus({ preventScroll: true });
  });
  root.addEventListener("keydown", (event) => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    if (!isOpen()) {
      setOpen(true);
      return focusChecked();
    }
    const all = items();
    const at = all.indexOf(document.activeElement);
    const next = { ArrowDown: (at + 1) % all.length, ArrowUp: (at <= 0 ? all.length : at) - 1, Home: 0, End: all.length - 1 }[event.key];
    all[next].focus();
  });
  root.addEventListener("focusout", (event) => {
    if (event.relatedTarget && !root.contains(event.relatedTarget)) setOpen(false);
  });
  document.addEventListener("pointerdown", (event) => {
    if (!root.contains(event.target)) setOpen(false);
  });
  document.addEventListener("nw:chat", () => setOpen(false));
  document.addEventListener("nw:lang", draw);
  draw();

  // ---------- The new model, shown once ----------

  const news = document.getElementById("news");
  drawIcon(document.getElementById("news-icon"), NEWS_ID);

  const closeNews = () => {
    if (!news.open) return;
    news.classList.add("leaving");
    setTimeout(() => {
      news.classList.remove("leaving");
      news.close();
    }, 180);
  };

  const showNews = () => {
    if (!news.showModal || document.body.classList.contains("chat-open") || NW.store.get(NEWS_KEY) === NEWS_ID) return;
    NW.store.set(NEWS_KEY, NEWS_ID);
    // Without storage it would come back on every visit: leave it out.
    if (NW.store.get(NEWS_KEY) !== NEWS_ID) return;
    news.showModal();
    NW.orbs?.launch(news, NEWS_ID);
    news.focus({ preventScroll: true }); // the card, not one of its buttons
  };

  document.getElementById("news-later").addEventListener("click", closeNews);
  document.getElementById("news-try").addEventListener("click", () => {
    choose(NEWS_ID);
    news.close();
    document.querySelector(".hero [data-open-chat]").click();
  });
  news.addEventListener("click", (event) => {
    if (event.target === news) closeNews(); // beside the card
  });
  news.addEventListener("cancel", (event) => {
    event.preventDefault();
    closeNews();
  });

  // First the page, then the news.
  const later = () => setTimeout(showNews, 1100);
  if (document.readyState === "complete") later();
  else window.addEventListener("load", later);
})();
