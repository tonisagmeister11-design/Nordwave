// Nordwave — page logic: language, navigation, pricing, animations.

(() => {
  const LANGS = window.NW_LANGUAGES;
  const DICT = window.NW_I18N;
  const STORAGE_KEY = "nw-lang";

  const detectLang = () => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && DICT[saved]) return saved;
    for (const candidate of navigator.languages || [navigator.language || "en"]) {
      const code = String(candidate).slice(0, 2).toLowerCase();
      if (DICT[code]) return code;
    }
    return "en";
  };

  const NW = {
    lang: detectLang(),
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
    document.dispatchEvent(new CustomEvent("nw:lang"));
  };

  const setLang = (code) => {
    if (!DICT[code] || code === NW.lang) return;
    NW.lang = code;
    localStorage.setItem(STORAGE_KEY, code);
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

  const closeLang = () => {
    lang.classList.remove("open");
    langButton.setAttribute("aria-expanded", "false");
  };

  langButton.addEventListener("click", (event) => {
    event.stopPropagation();
    const open = lang.classList.toggle("open");
    langButton.setAttribute("aria-expanded", String(open));
  });

  langMenu.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-lang]");
    if (!button) return;
    setLang(button.dataset.lang);
    closeLang();
  });

  document.addEventListener("click", (event) => {
    if (!lang.contains(event.target)) closeLang();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeLang();
  });

  // ---------- Navigation ----------

  const nav = document.getElementById("nav");
  const menuToggle = document.getElementById("menu-toggle");

  const onScroll = () => nav.classList.toggle("scrolled", window.scrollY > 20);
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  menuToggle.addEventListener("click", () => {
    const open = nav.classList.toggle("menu-open");
    menuToggle.setAttribute("aria-expanded", String(open));
  });
  document.getElementById("nav-links").addEventListener("click", (event) => {
    if (event.target.closest("a")) {
      nav.classList.remove("menu-open");
      menuToggle.setAttribute("aria-expanded", "false");
    }
  });

  // ---------- Pricing ----------

  const ADDON_ORDER = ["payments", "booking", "blog", "seo", "logo", "copywriting"];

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
    rows.push([NW.t("addon.hosting"), `${NW.money(p.hostingPerMonth)} ${NW.t("pricing.perMonth")}`]);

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

  fetch("/pricing.json")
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
          revealObserver.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.12, rootMargin: "0px 0px -40px 0px" },
  );
  document.querySelectorAll(".reveal").forEach((el) => revealObserver.observe(el));

  // ---------- Card spotlight ----------

  document.querySelectorAll(".card").forEach((card) => {
    card.addEventListener("pointermove", (event) => {
      const rect = card.getBoundingClientRect();
      card.style.setProperty("--mx", `${event.clientX - rect.left}px`);
      card.style.setProperty("--my", `${event.clientY - rect.top}px`);
    });
  });

  document.getElementById("year").textContent = new Date().getFullYear();

  applyTranslations();
})();
