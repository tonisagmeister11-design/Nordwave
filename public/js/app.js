// Cyavo — page logic: language, navigation, pricing, animations.

(() => {
  const LANGS = window.NW_LANGUAGES;
  const DICT = window.NW_I18N;
  const STORAGE_KEY = "nw-lang";

  // Browsers can block storage (private mode, strict settings); the page must work anyway.
  const store = {
    get(key) {
      try {
        return localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    set(key, value) {
      try {
        if (value == null) localStorage.removeItem(key);
        else localStorage.setItem(key, value);
      } catch {
        /* storage blocked */
      }
    },
  };

  const detectLang = () => {
    const saved = store.get(STORAGE_KEY);
    if (saved && DICT[saved]) return saved;
    for (const candidate of navigator.languages || [navigator.language || "en"]) {
      const code = String(candidate).slice(0, 2).toLowerCase();
      if (DICT[code]) return code;
    }
    return "en";
  };

  const NW = {
    lang: detectLang(),
    store,
    pricing: null,
    t(key) {
      return (DICT[NW.lang] && DICT[NW.lang][key]) ?? DICT.en[key] ?? key;
    },
    locale() {
      return (LANGS.find((l) => l.code === NW.lang) || LANGS[0]).locale;
    },
    money(amount, currency) {
      return new Intl.NumberFormat(NW.locale(), {
        style: "currency",
        currency: currency || (NW.pricing && NW.pricing.currency) || "EUR",
        maximumFractionDigits: 0,
      }).format(amount);
    },
  };
  window.NW = NW;

  // ---------- Translations ----------

  const applyTranslations = () => {
    document.documentElement.lang = NW.lang;
    document.title = NW.t("meta.title");
    document.querySelector('meta[name="description"]')?.setAttribute("content", NW.t("meta.description"));

    document.querySelectorAll("[data-i18n]").forEach((el) => {
      el.textContent = NW.t(el.dataset.i18n);
    });
    document.querySelectorAll("[data-i18n-attr]").forEach((el) => {
      el.dataset.i18nAttr.split(",").forEach((pair) => {
        const [attr, key] = pair.split(":");
        el.setAttribute(attr.trim(), NW.t(key.trim()));
      });
    });

    document.getElementById("lang-current").textContent = NW.lang.toUpperCase();
    document.querySelectorAll("#lang-menu button").forEach((btn) => {
      btn.setAttribute("aria-checked", String(btn.dataset.lang === NW.lang));
    });

    renderPricing();
    document.documentElement.classList.remove("i18n-wait");
    document.dispatchEvent(new CustomEvent("nw:lang"));
  };

  const setLang = (code) => {
    if (!DICT[code] || code === NW.lang) return;
    NW.lang = code;
    store.set(STORAGE_KEY, code);
    applyTranslations();
  };

  // ---------- Language menu ----------

  const lang = document.getElementById("lang");
  const langButton = document.getElementById("lang-button");
  const langMenu = document.getElementById("lang-menu");

  langMenu.innerHTML = LANGS.map(
    (l) =>
      `<li role="none"><button role="menuitemradio" data-lang="${l.code}" aria-checked="false">${l.name}<small>${l.code}</small></button></li>`,
  ).join("");

  const langItems = () => [...langMenu.querySelectorAll("button")];

  const setLangOpen = (open) => {
    lang.classList.toggle("open", open);
    langButton.setAttribute("aria-expanded", String(open));
  };

  /** Closes the menu; the focus returns to the button if it was inside the menu. */
  const closeLang = () => {
    if (!lang.classList.contains("open")) return;
    if (langMenu.contains(document.activeElement)) langButton.focus();
    setLangOpen(false);
  };

  langButton.addEventListener("click", (event) => {
    const open = !lang.classList.contains("open");
    setMenuOpen(false);
    setLangOpen(open);
    // detail is 0 when the button was used with the keyboard
    if (open && event.detail === 0) (langMenu.querySelector('[aria-checked="true"]') || langItems()[0]).focus();
  });

  lang.addEventListener("keydown", (event) => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const items = langItems();
    if (!lang.classList.contains("open")) {
      setMenuOpen(false);
      setLangOpen(true);
    }
    const at = items.indexOf(document.activeElement);
    const next = {
      ArrowDown: (at + 1) % items.length,
      ArrowUp: (at <= 0 ? items.length : at) - 1,
      Home: 0,
      End: items.length - 1,
    }[event.key];
    items[next].focus();
  });
  lang.addEventListener("focusout", (event) => {
    if (event.relatedTarget && !lang.contains(event.relatedTarget)) setLangOpen(false);
  });

  langMenu.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-lang]");
    if (!button) return;
    setLang(button.dataset.lang);
    closeLang();
  });

  document.addEventListener("pointerdown", (event) => {
    if (!lang.contains(event.target)) setLangOpen(false);
    if (!nav.contains(event.target)) setMenuOpen(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    closeLang();
    if (nav.classList.contains("menu-open")) {
      setMenuOpen(false);
      menuToggle.focus();
    }
  });

  // ---------- Navigation ----------

  const nav = document.getElementById("nav");
  const menuToggle = document.getElementById("menu-toggle");

  const onScroll = () => nav.classList.toggle("scrolled", window.scrollY > 20);
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  function setMenuOpen(open) {
    nav.classList.toggle("menu-open", open);
    menuToggle.setAttribute("aria-expanded", String(open));
  }
  menuToggle.addEventListener("click", () => {
    setLangOpen(false);
    setMenuOpen(!nav.classList.contains("menu-open"));
  });
  document.getElementById("nav-links").addEventListener("click", (event) => {
    if (event.target.closest("a")) setMenuOpen(false);
  });

  // ---------- Pricing ----------

  const ADDON_ORDER = ["payments", "admin", "booking", "blog", "seo", "logo", "copywriting"];

  function renderPricing() {
    const p = NW.pricing;
    if (!p) return;
    document.querySelectorAll("[data-price]").forEach((el) => {
      const pkg = p.packages[el.dataset.price];
      if (pkg) el.textContent = NW.money(pkg.price);
    });

    const rows = ADDON_ORDER.filter((key) => key in p.addons).map((key) => [NW.t(`addon.${key}`), NW.money(p.addons[key])]);
    rows.push([NW.t("addon.extra_page"), NW.money(p.extraPage)]);
    rows.push([NW.t("addon.extra_language"), NW.money(p.extraLanguage)]);

    const list = document.getElementById("addon-list");
    list.replaceChildren(
      ...rows.map(([label, price]) => {
        const li = document.createElement("li");
        const a = document.createElement("span");
        const b = document.createElement("span");
        a.textContent = label;
        b.textContent = price;
        li.append(a, b);
        return li;
      }),
    );
  }

  fetch("/pricing.json", { cache: "no-cache" })
    .then((res) => res.json())
    .then((data) => {
      NW.pricing = data;
      renderPricing();
    })
    .catch(() => {});

  // ---------- Reveal on scroll ----------

  const revealObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("visible");
        } else if (entry.boundingClientRect.top < 0) {
          entry.target.classList.remove("reveal"); // skipped by a jump further down: simply there
        } else {
          return;
        }
        revealObserver.unobserve(entry.target);
      });
    },
    { threshold: 0.05 },
  );
  document.querySelectorAll(".reveal:not(.hero *)").forEach((el) => revealObserver.observe(el));

  // ---------- Card spotlight ----------

  document.querySelectorAll(".card").forEach((card) => {
    card.addEventListener("pointermove", (event) => {
      const rect = card.getBoundingClientRect();
      card.style.setProperty("--mx", `${event.clientX - rect.left}px`);
      card.style.setProperty("--my", `${event.clientY - rect.top}px`);
    });
  });

  // ---------- Chat button ----------

  // The floating button steps aside while another chat button is on screen, so it never covers one.
  const launcher = document.getElementById("chat-launcher");
  const chatButtonsInView = new Set();
  const launcherObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => chatButtonsInView[entry.isIntersecting ? "add" : "delete"](entry.target));
    launcher.classList.toggle("away", chatButtonsInView.size > 0);
  });
  document.querySelectorAll("main [data-open-chat]").forEach((el) => launcherObserver.observe(el));

  document.getElementById("year").textContent = new Date().getFullYear();

  applyTranslations();
})();
