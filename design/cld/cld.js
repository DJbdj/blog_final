/*
 * cld 设计稿控件（不属于主题）：明暗、色相、主题选项、紧凑菜单开合。
 * 用 URL 参数也能固定状态：?scheme=dark&hue=25&grid=off&masthead=type&menu=open&embed
 */
(function () {
  const root = document.documentElement;
  const q = new URLSearchParams(location.search);
  const store = {
    get: (k, d) => q.get(k) ?? localStorage.getItem("cld-" + k) ?? d,
    set: (k, v) => localStorage.setItem("cld-" + k, v),
  };

  function apply() {
    root.classList.toggle("dark", store.get("scheme", "light") === "dark");
    root.style.setProperty("--hue", store.get("hue", "230"));
    root.dataset.grid = store.get("grid", "on");
    root.dataset.masthead = store.get("masthead", "image");
  }
  apply();
  if (q.has("embed")) root.dataset.embed = "";
  if (q.get("menu") === "open") root.dataset.menu = "open";

  document.addEventListener("click", (e) => {
    const t = e.target.closest("[data-act]");
    if (!t) return;
    const act = t.dataset.act;
    if (act === "scheme") {
      store.set("scheme", root.classList.contains("dark") ? "light" : "dark");
      apply();
    }
    if (act === "menu") {
      const open = root.dataset.menu === "open";
      if (open) delete root.dataset.menu;
      else root.dataset.menu = "open";
      t.setAttribute("aria-expanded", String(!open));
    }
    if (act === "top") window.scrollTo({ top: 0, behavior: "smooth" });
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && root.dataset.menu === "open") delete root.dataset.menu;
  });

  if (q.has("embed")) return;

  const pages = [
    ["index.html", "规范"],
    ["home.html", "首页"],
    ["post.html", "文章"],
    ["posts.html", "归档"],
    ["moments.html", "动态"],
    ["friends.html", "友链"],
    ["search.html", "搜索"],
    ["focused.html", "聚焦页"],
    ["responsive.html", "多宽度"],
  ];
  const here = location.pathname.split("/").pop() || "index.html";
  const bar = document.createElement("div");
  bar.className = "dk";
  bar.setAttribute("aria-label", "设计稿控件（不属于主题）");
  bar.innerHTML = `
    <b>设计稿</b>
    <select aria-label="页面">${pages
      .map(([h, n]) => `<option value="${h}" ${h === here ? "selected" : ""}>${n}</option>`)
      .join("")}</select>
    <button type="button" data-act="scheme">明 / 暗</button>
    <label><b>色相</b> <input type="range" min="0" max="360" step="5" value="${store.get("hue", "230")}" aria-label="色相"></label>
    <label><b>网格</b> <input type="checkbox" ${store.get("grid", "on") === "on" ? "checked" : ""} data-k="grid"></label>
    <label><b>刊头</b> <select data-k="masthead"><option value="image">图版</option><option value="type" ${store.get("masthead", "image") === "type" ? "selected" : ""}>纯文字</option></select></label>`;
  document.body.appendChild(bar);
  bar.querySelector('select[aria-label="页面"]').addEventListener("change", (e) => {
    location.href = e.target.value;
  });
  bar.querySelector('input[type="range"]').addEventListener("input", (e) => {
    store.set("hue", e.target.value);
    apply();
  });
  bar.querySelector('[data-k="grid"]').addEventListener("change", (e) => {
    store.set("grid", e.target.checked ? "on" : "off");
    apply();
  });
  bar.querySelector('[data-k="masthead"]').addEventListener("change", (e) => {
    store.set("masthead", e.target.value);
    apply();
  });
})();
