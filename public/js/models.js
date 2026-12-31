// Cyavo — the model for the website: menu in the chat, and the notice about the new one.

(() => {
  const NW = window.NW;
  const MODELS = [
    { id: "swell-2-max", name: "Swell 2 Max" },
    { id: "swell-2", name: "Swell 2", isNew: true },
    { id: "swell-1", name: "Swell 1" },
  ];
  const DEFAULT = "swell-2";
  const CHOICE_KEY = "nw-model";
  const NEWS_KEY = "nw-news";
  /** Change this with the next announcement, then everyone sees it once. */
  const NEWS_ID = "swell-2";

  // ---------- Choosing a model ----------

  const root = document.getElementById("model");
  const button = document.getElementById("model-button");
  const label = document.getElementById("model-current");
  const list = document.getElementById("model-items");
  const menu = document.getElementById("model-menu");

  const saved = NW.store.get(CHOICE_KEY);
  const isOpen = () => root.classList.contains("open");

  const setOpen = (open) => {
    root.classList.toggle("open", open);
    button.setAttribute("aria-expanded", String(open));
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
    label.textContent = MODELS.find((m) => m.id === NW.model.current).name;
    list.replaceChildren(
      ...MODELS.map((m) => {
        const item = document.createElement("button");
        item.type = "button";
        item.dataset.model = m.id;
        item.setAttribute("role", "menuitemradio");
        item.setAttribute("aria-checked", String(m.id === NW.model.current));
        const name = document.createElement("strong");
        name.textContent = m.name;
        if (m.isNew) {
          const tag = document.createElement("em");
          tag.textContent = NW.t("model.new");
          name.append(" ", tag);
        }
        const text = document.createElement("small");
        text.textContent = NW.t(`model.${m.id}`);
        item.append(name, text);
        return item;
      }),
    );
  };

  const choose = (id) => {
    NW.model.current = id;
    NW.store.set(CHOICE_KEY, id);
    draw();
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
    news.focus({ preventScroll: true }); // the card, not one of its buttons
  };

  document.getElementById("news-later").addEventListener("click", closeNews);
  document.getElementById("news-try").addEventListener("click", () => {
    choose("swell-2");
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
