// Legal pages: German is the binding version; other languages see the English translation.
(() => {
  let lang = "en";
  try {
    lang = localStorage.getItem("nw-lang") || (navigator.language || "").slice(0, 2);
  } catch {
    /* storage blocked */
  }
  const show = (code) => {
    const pick = code === "de" ? "de" : "en";
    document.documentElement.lang = pick;
    for (const article of document.querySelectorAll("article[data-lang]")) article.hidden = article.dataset.lang !== pick;
    for (const button of document.querySelectorAll(".legal-lang button")) button.setAttribute("aria-pressed", String(button.dataset.show === pick));
    const home = document.getElementById("legal-home");
    if (home) home.textContent = pick === "de" ? "← Startseite" : "← Home";
    const h1 = document.querySelector(`article[data-lang="${pick}"] h1`);
    if (h1) document.title = `${h1.textContent.replace(/\u00ad/g, "")} — Cyavo`;
  };
  for (const button of document.querySelectorAll(".legal-lang button")) button.addEventListener("click", () => show(button.dataset.show));
  show(lang);
})();
