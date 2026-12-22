(() => {
  "use strict";

  document.documentElement.classList.add("js");

  const config = window.AMAPOLAS_CONFIG;
  const productStorageKey = "amapolas-storefront-products-v1";
  const categoriesStorageKey = "amapolas-storefront-categories-v1";
  const cartStorageKey = "amapolas-cart-v1";
  const accountsStorageKey = "amapolas-demo-accounts-v1";
  const sessionStorageKey = "amapolas-demo-session-v1";
  let publishedCatalogVersion = null;
  let openStatusInterval = null;

  function saveCatalogToStorage() {
    try {
      localStorage.setItem(productStorageKey, JSON.stringify(window.AMAPOLAS_PRODUCTS || []));
      localStorage.setItem(categoriesStorageKey, JSON.stringify(window.AMAPOLAS_CATEGORIES || []));
    } catch (error) {
      console.warn("No se pudo guardar el catálogo.", error);
    }
  }

  function readCatalogFromStorage() {
    try {
      const saved = JSON.parse(localStorage.getItem(productStorageKey) || "null");
      if (Array.isArray(saved) && saved.length) return saved;
    } catch (error) {
      console.warn("No se pudo leer el catálogo guardado.", error);
    }
    return Array.isArray(window.AMAPOLAS_PRODUCTS) ? window.AMAPOLAS_PRODUCTS : [];
  }

  function readCategoriesFromStorage() {
    try {
      const saved = JSON.parse(localStorage.getItem(categoriesStorageKey) || "null");
      if (Array.isArray(saved) && saved.length) return saved;
    } catch (error) {
      console.warn("No se pudo leer las categorías guardadas localmente.", error);
    }
    return Array.isArray(window.AMAPOLAS_CATEGORIES) ? window.AMAPOLAS_CATEGORIES : [];
  }

  let products = readCatalogFromStorage();
  let categories = readCategoriesFromStorage();

  if (!Array.isArray(products) || !products.length) {
    products = Array.isArray(window.AMAPOLAS_PRODUCTS) ? window.AMAPOLAS_PRODUCTS : [];
  }
  if (!Array.isArray(categories) || !categories.length) {
    categories = Array.isArray(window.AMAPOLAS_CATEGORIES) ? window.AMAPOLAS_CATEGORIES : [];
  }

  if (!config || !Array.isArray(products) || !Array.isArray(categories)) {
    throw new Error("No se pudo cargar la configuración o los productos de Tienda Las Amapolas.");
  }

  if (!window.AMAPOLAS_PRODUCTS) window.AMAPOLAS_PRODUCTS = products;
  if (!window.AMAPOLAS_CATEGORIES) window.AMAPOLAS_CATEGORIES = categories;

  function syncCatalogFromStorage() {
    products = readCatalogFromStorage();
    categories = readCategoriesFromStorage();
    window.AMAPOLAS_PRODUCTS = products;
    window.AMAPOLAS_CATEGORIES = categories;
  }

  async function refreshCatalogFromApi() {
    try {
      const response = await fetch("/api/products", { cache: "no-store" });
      if (!response.ok) return;
      const items = await response.json();
      if (!Array.isArray(items)) return;
      products.splice(0, products.length, ...items);
      categories.splice(0, categories.length, ...Array.isArray(window.AMAPOLAS_CATEGORIES) ? window.AMAPOLAS_CATEGORIES : []);
      window.AMAPOLAS_PRODUCTS = products;
      window.AMAPOLAS_CATEGORIES = categories;
      saveCatalogToStorage();
      window.dispatchEvent(new Event("amapolas-products-updated"));
    } catch (error) {
      console.warn("No se pudo sincronizar con el catálogo del servidor.", error);
    }
  }

  window.addEventListener("amapolas-products-updated", () => {
    syncCatalogFromStorage();
    if (typeof setupHome === "function") setupHome();
    if (typeof setupCatalog === "function") setupCatalog();
    setupReveal();
    updateCartCount();
    renderCart();
  });

  window.addEventListener("storage", (event) => {
    if (event.key === productStorageKey || event.key === categoriesStorageKey) {
      syncCatalogFromStorage();
      if (typeof setupHome === "function") setupHome();
      if (typeof setupCatalog === "function") setupCatalog();
      setupReveal();
      updateCartCount();
      renderCart();
    }
  });

  const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
  const formatPrice = (price) => new Intl.NumberFormat("es-CR", {
    style: "currency", currency: "CRC", maximumFractionDigits: 0
  }).format(price);
  const getCart = () => {
    try {
      const saved = JSON.parse(localStorage.getItem(cartStorageKey) || "[]");
      if (!Array.isArray(saved)) throw new TypeError("El carrito guardado no tiene el formato esperado.");
      return saved.filter((item) => products.some((product) => product.id === item.id) && Number.isInteger(item.quantity) && item.quantity > 0);
    } catch (error) {
      console.error("No se pudo leer el carrito guardado.", error);
      return [];
    }
  };
  const saveCart = (cart) => {
    try {
      localStorage.setItem(cartStorageKey, JSON.stringify(cart));
    } catch (error) {
      console.error("No se pudo guardar el carrito.", error);
      showToast("No pudimos guardar el carrito en este dispositivo.");
    }
  };

  let toastTimer;
  function showToast(message) {
    let toast = document.querySelector(".toast");
    if (!toast) {
      toast = document.createElement("div");
      toast.className = "toast";
      toast.setAttribute("role", "status");
      toast.setAttribute("aria-live", "polite");
      document.body.append(toast);
    }
    toast.textContent = message;
    toast.classList.add("visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove("visible"), 2600);
  }

  function getAccounts() {
    const saved = localStorage.getItem(accountsStorageKey);
    if (!saved) return [];
    const accounts = JSON.parse(saved);
    if (!Array.isArray(accounts)) throw new TypeError("Los perfiles guardados no tienen el formato esperado.");
    return accounts;
  }

  function saveAccounts(accounts) {
    localStorage.setItem(accountsStorageKey, JSON.stringify(accounts));
  }

  function getCurrentAccount() {
    const email = localStorage.getItem(sessionStorageKey);
    if (!email) return null;
    return getAccounts().find((account) => account.email === email) || null;
  }

  function updateAccountButtons() {
    let account = null;
    try {
      account = getCurrentAccount();
    } catch (error) {
      console.error("No se pudo cargar el perfil guardado.", error);
    }
    document.querySelectorAll("[data-login]").forEach((button) => {
      button.textContent = account ? "Mi perfil" : "Iniciar sesión";
      button.setAttribute("aria-label", account ? "Abrir mi perfil" : "Iniciar sesión");
    });
  }

  function passwordDigest(password, salt) {
    if (!window.isSecureContext || !window.crypto?.subtle) {
      throw new Error("El registro requiere una página segura HTTPS o localhost para proteger la contraseña.");
    }
    const encoder = new TextEncoder();
    return window.crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"])
      .then((key) => window.crypto.subtle.deriveBits(
        { name: "PBKDF2", salt, iterations: 120000, hash: "SHA-256" }, key, 256
      ))
      .then((bits) => Array.from(new Uint8Array(bits), (byte) => byte.toString(16).padStart(2, "0")).join(""));
  }

  function createAccountDialog() {
    const backdrop = document.createElement("div");
    backdrop.className = "account-backdrop";
    backdrop.hidden = true;
    backdrop.innerHTML = `<section class="account-dialog" role="dialog" aria-modal="true" aria-labelledby="account-title" tabindex="-1">
      <button class="account-close" type="button" data-account-close aria-label="Cerrar ventana">×</button>
      <div class="account-content"></div>
    </section>`;
    document.body.append(backdrop);
    return backdrop;
  }

  let accountBackdrop;
  let accountReturnFocus;
  function showAccountError(message) {
    const error = accountBackdrop.querySelector(".account-error");
    if (error) {
      error.textContent = message;
      error.hidden = false;
    }
  }

  function accountAvatar(account, className = "account-avatar") {
    if (account.avatar) {
      return `<img class="${className}" src="${account.avatar}" alt="Foto de perfil de ${escapeHtml(account.displayName)}">`;
    }
    const initials = account.displayName.trim().split(/\s+/).slice(0, 2).map((part) => part.charAt(0)).join("").toLocaleUpperCase("es-CR");
    return `<span class="${className} account-avatar-initials" aria-label="Sin foto de perfil">${escapeHtml(initials || "A")}</span>`;
  }

  function renderAccountView(view) {
    const content = accountBackdrop.querySelector(".account-content");
    const account = getCurrentAccount();
    if (account) view = "profile";
    const privacyNote = `<p class="account-privacy">Cuenta de demostración: tu perfil solo se guarda en este navegador. No usés una contraseña que ocupés en otros sitios.</p>`;

    if (view === "profile" && account) {
      content.innerHTML = `<span class="section-kicker">Tu cuenta</span><h2 id="account-title">Mi perfil</h2>
        <div class="profile-heading">${accountAvatar(account)}<div><strong>${escapeHtml(account.displayName)}</strong><span>@${escapeHtml(account.username)}</span></div></div>
        <form class="account-form" id="profile-form">
          <label>Nombre<input name="displayName" type="text" required minlength="2" maxlength="60" value="${escapeHtml(account.displayName)}" autocomplete="name"></label>
          <label>Usuario<input name="username" type="text" required minlength="3" maxlength="20" pattern="[A-Za-z0-9._\\x2d]+" value="${escapeHtml(account.username)}" autocomplete="username"></label>
          <label>Correo electrónico<input type="email" value="${escapeHtml(account.email)}" disabled></label>
          <label class="avatar-upload">Foto de perfil<input name="avatar" type="file" accept="image/*"><span>Elegí una imagen (máximo 5 MB)</span></label>
          <p class="account-error" role="alert" hidden></p>
          <button class="button button-primary" type="submit">Guardar cambios</button>
        </form>
        ${privacyNote}
        <button class="account-signout" type="button" data-account-signout>Cerrar sesión</button>`;
    } else if (view === "register") {
      content.innerHTML = `<span class="section-kicker">Creá tu cuenta de demostración</span><h2 id="account-title">Registrarse</h2>
        <form class="account-form" id="register-form">
          <label>Nombre<input name="displayName" type="text" required minlength="2" maxlength="60" autocomplete="name"></label>
          <label>Usuario<input name="username" type="text" required minlength="3" maxlength="20" pattern="[A-Za-z0-9._\\x2d]+" autocomplete="username"><span class="field-help">Usá letras, números, punto, guion o guion bajo.</span></label>
          <label>Correo electrónico<input name="email" type="email" required maxlength="254" autocomplete="email"></label>
          <label>Contraseña<input name="password" type="password" required minlength="8" maxlength="128" autocomplete="new-password"><span class="field-help">Al menos 8 caracteres.</span></label>
          <p class="account-error" role="alert" hidden></p>
          <button class="button button-primary" type="submit">Crear cuenta</button>
        </form>
        ${privacyNote}
        <p class="account-switch">¿Ya tenés cuenta? <button type="button" data-account-view="login">Iniciá sesión</button></p>`;
    } else {
      content.innerHTML = `<span class="section-kicker">Qué gusto verte de nuevo</span><h2 id="account-title">Iniciar sesión</h2>
        <form class="account-form" id="login-form">
          <label>Usuario o correo<input name="identity" type="text" required autocomplete="username"></label>
          <label>Contraseña<input name="password" type="password" required autocomplete="current-password"></label>
          <p class="account-error" role="alert" hidden></p>
          <button class="button button-primary" type="submit">Iniciar sesión</button>
        </form>
        ${privacyNote}
        <p class="account-switch">¿Primera vez? <button type="button" data-account-view="register">Creá tu cuenta</button></p>`;
    }
    const firstField = content.querySelector("input:not([disabled])");
    if (firstField) firstField.focus();
  }

  function openAccountDialog() {
    accountReturnFocus = document.activeElement;
    accountBackdrop.hidden = false;
    let view = "login";
    try {
      if (getCurrentAccount()) view = "profile";
    } catch (error) {
      console.error("No se pudo cargar el perfil guardado.", error);
      showToast("No pudimos leer los perfiles guardados en este navegador.");
    }
    renderAccountView(view);
    accountBackdrop.querySelector(".account-dialog").focus();
    const firstField = accountBackdrop.querySelector("input:not([disabled])");
    if (firstField) firstField.focus();
  }

  function closeAccountDialog() {
    accountBackdrop.hidden = true;
    if (accountReturnFocus instanceof HTMLElement) accountReturnFocus.focus();
  }

  function readProfileImage(file) {
    if (!file) return Promise.resolve(null);
    if (!file.type.startsWith("image/")) return Promise.reject(new Error("Elegí un archivo de imagen."));
    if (file.size > 5 * 1024 * 1024) return Promise.reject(new Error("La foto debe pesar menos de 5 MB."));
    return new Promise((resolve, reject) => {
      const image = new Image();
      const objectUrl = URL.createObjectURL(file);
      image.onload = () => {
        URL.revokeObjectURL(objectUrl);
        const side = Math.min(image.naturalWidth, image.naturalHeight, 320);
        const canvas = document.createElement("canvas");
        canvas.width = side;
        canvas.height = side;
        const context = canvas.getContext("2d");
        if (!context) {
          reject(new Error("No se pudo procesar la foto en este navegador."));
          return;
        }
        context.drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2, side, side, 0, 0, side, side);
        resolve(canvas.toDataURL("image/jpeg", 0.78));
      };
      image.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        reject(new Error("No se pudo abrir la imagen elegida."));
      };
      image.src = objectUrl;
    });
  }

  async function handleAccountSubmit(event) {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    const data = new FormData(form);
    try {
      if (form.id === "register-form") {
        const displayName = String(data.get("displayName")).trim();
        const username = String(data.get("username")).trim();
        const email = String(data.get("email")).trim().toLocaleLowerCase("en");
        const password = String(data.get("password"));
        const accounts = getAccounts();
        if (accounts.some((account) => account.email === email)) throw new Error("Ya existe una cuenta con ese correo en este navegador.");
        if (accounts.some((account) => account.username.toLocaleLowerCase("en") === username.toLocaleLowerCase("en"))) throw new Error("Ese usuario ya está en uso en este navegador.");
        const salt = window.crypto.getRandomValues(new Uint8Array(16));
        const passwordHash = await passwordDigest(password, salt);
        const account = {
          email, username, displayName, avatar: "",
          salt: Array.from(salt, (byte) => byte.toString(16).padStart(2, "0")).join(""),
          passwordHash
        };
        accounts.push(account);
        saveAccounts(accounts);
        localStorage.setItem(sessionStorageKey, email);
        updateAccountButtons();
        renderAccountView("profile");
        showToast("Cuenta creada en este navegador.");
      } else if (form.id === "login-form") {
        const identity = String(data.get("identity")).trim().toLocaleLowerCase("en");
        const password = String(data.get("password"));
        const account = getAccounts().find((item) =>
          item.email === identity || item.username.toLocaleLowerCase("en") === identity
        );
        if (!account) throw new Error("No encontramos esa cuenta en este navegador.");
        const salt = Uint8Array.from(account.salt.match(/.{2}/g), (byte) => parseInt(byte, 16));
        if (await passwordDigest(password, salt) !== account.passwordHash) throw new Error("La contraseña no coincide.");
        localStorage.setItem(sessionStorageKey, account.email);
        updateAccountButtons();
        renderAccountView("profile");
        showToast("Sesión iniciada.");
      } else if (form.id === "profile-form") {
        const account = getCurrentAccount();
        if (!account) throw new Error("Iniciá sesión para editar tu perfil.");
        const displayName = String(data.get("displayName")).trim();
        const username = String(data.get("username")).trim();
        const accounts = getAccounts();
        if (accounts.some((item) => item.email !== account.email && item.username.toLocaleLowerCase("en") === username.toLocaleLowerCase("en"))) {
          throw new Error("Ese usuario ya está en uso en este navegador.");
        }
        const avatarFile = data.get("avatar");
        const avatar = avatarFile instanceof File && avatarFile.size ? await readProfileImage(avatarFile) : account.avatar;
        const updatedAccounts = accounts.map((item) => item.email === account.email
          ? { ...item, displayName, username, avatar: avatar || "" }
          : item
        );
        saveAccounts(updatedAccounts);
        updateAccountButtons();
        renderAccountView("profile");
        showToast("Perfil actualizado.");
      }
    } catch (error) {
      console.error("No se pudo completar la acción de cuenta.", error);
      showAccountError(error instanceof Error ? error.message : "Ocurrió un error al guardar la cuenta.");
    }
  }

  function setupAccountDialog() {
    accountBackdrop = createAccountDialog();
    document.addEventListener("click", (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest("[data-login]")) {
        openAccountDialog();
        return;
      }
      if (target.closest("[data-account-close]") || target === accountBackdrop) {
        closeAccountDialog();
        return;
      }
      const viewButton = target.closest("[data-account-view]");
      if (viewButton) renderAccountView(viewButton.dataset.accountView);
      if (target.closest("[data-account-signout]")) {
        try {
          localStorage.removeItem(sessionStorageKey);
          updateAccountButtons();
          renderAccountView("login");
          showToast("Cerraste sesión en este navegador.");
        } catch (error) {
          console.error("No se pudo cerrar la sesión local.", error);
          showAccountError("No se pudo cerrar la sesión en este navegador.");
        }
      }
    });
    document.addEventListener("submit", (event) => {
      if (["register-form", "login-form", "profile-form"].includes(event.target.id)) {
        event.preventDefault();
        handleAccountSubmit(event);
      }
    });
    accountBackdrop.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        closeAccountDialog();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = [...accountBackdrop.querySelectorAll("button:not([disabled]), input:not([disabled])")];
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    });
    updateAccountButtons();
  }

  function updateCartCount() {
    const count = getCart().reduce((sum, item) => sum + item.quantity, 0);
    document.querySelectorAll(".cart-count").forEach((element) => { element.textContent = String(count); });
  }

  function addToCart(id) {
    const product = products.find((item) => item.id === id);
    if (!product || product.availability === "sold-out") return;
    const cart = getCart();
    const current = cart.find((item) => item.id === id);
    if (current) current.quantity += 1;
    else cart.push({ id, quantity: 1 });
    saveCart(cart);
    updateCartCount();
    showToast(`${product.name} se agregó al carrito.`);
  }

  function productCard(product) {
    const availabilityLabels = { available: "Disponible", few: "Pocas unidades", "sold-out": "Agotado" };
    const unavailable = product.availability === "sold-out";
    const imageMarkup = product.image
      ? `<img class="product-image" src="${escapeHtml(product.image)}" alt="${escapeHtml(product.name)}" loading="lazy" decoding="async">`
      : `<div class="image-placeholder" aria-hidden="true"></div>`;
    return `<article class="product-card">
      <div class="product-image-wrap">
        ${imageMarkup}
        <span class="availability${unavailable ? " sold-out" : ""}">${escapeHtml(availabilityLabels[product.availability] || "Consultar")}</span>
      </div>
      <div class="product-info">
        <span class="product-category">${escapeHtml(product.category)}</span>
        <h3 class="product-name">${escapeHtml(product.name)}</h3>
        <div class="product-meta"><span class="product-price">${formatPrice(product.price)}</span></div>
      </div>
    </article>`;
  }

  function renderProductGrid(element, items) {
    if (element) element.innerHTML = items.map(productCard).join("");
  }

  function setupHome() {
    const categoryImages = {
      "Damas": "photo-1483985988355-763728e1935b",
      "Caballeros": "photo-1516257984-b1b4d707412e",
      "Infantil": "photo-1519238263530-99bdd11df2ea",
      "Bebés": "photo-1519689680058-324335c77eba",
      "Juguetería": "photo-1596461404969-9ae70f2830c1",
      "Librería y útiles escolares": "photo-1455390582262-044cdead277a",
      "Hogar": "photo-1616486338812-3dadae4b4ace",
      "Navidad y regalos": "photo-1513201099705-a9746e1e201f"
    };
    const categoryAlt = {
      "Damas": "Ropa femenina en un perchero",
      "Caballeros": "Prendas casuales para caballero",
      "Infantil": "Ropa infantil",
      "Bebés": "Artículos suaves para bebé",
      "Juguetería": "Juguetes para la familia",
      "Librería y útiles escolares": "Cuadernos y útiles escolares",
      "Hogar": "Artículos para el hogar",
      "Navidad y regalos": "Regalos envueltos"
    };
    const grid = document.getElementById("category-grid");
    if (grid) {
      grid.innerHTML = categories.map((category, index) => {
        const photo = categoryImages[category];
        return `<a class="category-card" href="productos.html?categoria=${encodeURIComponent(category)}">
          <img src="https://images.unsplash.com/${photo}?auto=format&fit=crop&w=700&q=78" alt="${escapeHtml(categoryAlt[category])}" loading="lazy" decoding="async">
          <span class="category-number">${String(index + 1).padStart(2, "0")}</span>
          <span class="category-name">${escapeHtml(category)}</span>
        </a>`;
      }).join("");
    }
    renderProductGrid(document.getElementById("featured-products"), products.filter((item) => item.featured).slice(0, 8));

    const dayNames = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
    const weekdays = { Sun: "Domingo", Mon: "Lunes", Tue: "Martes", Wed: "Miércoles", Thu: "Jueves", Fri: "Viernes", Sat: "Sábado" };
    const updateOpenStatus = () => {
      const clockParts = new Intl.DateTimeFormat("en-US", {
        timeZone: config.timezone, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23"
      }).formatToParts(new Date());
      const weekdayShort = clockParts.find((part) => part.type === "weekday").value;
      const today = weekdays[weekdayShort] || dayNames[new Date().getDay()];
      const currentMinutes = Number(clockParts.find((part) => part.type === "hour").value) * 60 + Number(clockParts.find((part) => part.type === "minute").value);
      const hours = config.hours.find((item) => item.day === today);
      const isOpen = hours && currentMinutes >= timeToMinutes(hours.open) && currentMinutes < timeToMinutes(hours.close);
      const status = document.getElementById("open-status");
      if (status) {
        status.classList.toggle("is-open", Boolean(isOpen));
        const translate = window.amapolasTranslate || ((text) => text);
        status.innerHTML = `<span class="status-dot"></span><span>${translate(isOpen ? "Abierto ahora" : "Cerrado")} · ${translate("hora de Costa Rica")}</span>`;
      }
      return today;
    };
    const today = updateOpenStatus();
    if (openStatusInterval) window.clearInterval(openStatusInterval);
    openStatusInterval = window.setInterval(updateOpenStatus, 60_000);
    const todayIndex = config.hours.findIndex((item) => item.day === today);
    const orderedHours = todayIndex < 0 ? config.hours : [...config.hours.slice(todayIndex), ...config.hours.slice(0, todayIndex)];
    const hoursTable = document.getElementById("hours-table");
    if (hoursTable) {
      hoursTable.innerHTML = orderedHours.map((item) => `<div class="hours-row${item.day === today ? " today" : ""}"><span>${escapeHtml(item.day)}</span><span>${escapeHtml(formatHour(item.open))}–${escapeHtml(formatHour(item.close))}</span></div>`).join("");
    }
  }

  let revealObserver;
  const revealElements = new WeakSet();

  function setupReveal() {
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const targets = document.querySelectorAll(
      ".hero-copy, .hero-media, .trust-strip > div, .intro-text, .section-heading, " +
      ".category-card, .featured-grid .product-card, .story-image, .story-copy, " +
      ".reviews-score, .review-quotes blockquote, .visit-details, .map-frame, " +
      ".page-heading > *, .catalog-toolbar, .catalog-grid .product-card, " +
      ".contact-layout > *"
    );

    if (reducedMotion) {
      targets.forEach((element) => {
        element.classList.remove("reveal-ready", "reveal-active");
      });
      return;
    }

    if (!("IntersectionObserver" in window)) {
      targets.forEach((element) => {
        element.classList.remove("reveal-ready", "reveal-active");
      });
      return;
    }

    if (!revealObserver) {
      revealObserver = new IntersectionObserver((entries, observer) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("reveal-active");
          entry.target.classList.remove("reveal-ready");
          observer.unobserve(entry.target);
        });
      }, { threshold: .01, rootMargin: "0px 0px 22% 0px" });
    }

    targets.forEach((element, index) => {
      if (revealElements.has(element)) return;
      revealElements.add(element);
      element.classList.add("reveal");
      element.classList.add("reveal-ready");
      if (element.matches(".hero-copy")) element.classList.add("reveal-hero");
      else if (element.matches(".hero-media, .story-image, .map-frame")) element.classList.add("reveal-image");
      else if (element.matches(".category-card, .product-card, .review-quotes blockquote, .trust-strip > div")) {
        element.classList.add("reveal-card");
        const siblingIndex = element.parentElement
          ? Array.from(element.parentElement.children).indexOf(element)
          : index;
        element.style.setProperty("--reveal-delay", `${Math.max(0, siblingIndex % 4) * 85}ms`);
      } else {
        element.classList.add("reveal-copy");
      }
      revealObserver.observe(element);
    });
  }

  function timeToMinutes(value) {
    const [hour, minute] = value.split(":").map(Number);
    return hour * 60 + minute;
  }
  function formatHour(value) {
    const [hour, minute] = value.split(":").map(Number);
    const period = hour >= 12 ? "p. m." : "a. m.";
    const hour12 = hour % 12 || 12;
    return `${hour12}:${String(minute).padStart(2, "0")} ${period}`;
  }

  function setupCatalog() {
    const search = document.getElementById("product-search");
    const category = document.getElementById("category-filter");
    const sort = document.getElementById("sort-order");
    if (!search || !category || !sort) return;
    category.innerHTML = `<option value="">Todas las categorías</option>${categories.map((name) => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join("")}`;
    const params = new URLSearchParams(window.location.search);
    const requestedCategory = params.get("categoria");
    if (categories.includes(requestedCategory)) category.value = requestedCategory;
    const render = () => {
      const query = search.value.trim().toLocaleLowerCase("es-CR");
      let filtered = products.filter((item) =>
        (!category.value || item.category === category.value) &&
        (!query || `${item.name} ${item.category}`.toLocaleLowerCase("es-CR").includes(query))
      );
      if (sort.value === "name") filtered.sort((a, b) => a.name.localeCompare(b.name, "es"));
      if (sort.value === "price-asc") filtered.sort((a, b) => a.price - b.price);
      if (sort.value === "price-desc") filtered.sort((a, b) => b.price - a.price);
      renderProductGrid(document.getElementById("catalog-products"), filtered);
      document.getElementById("result-count").textContent = `${filtered.length} ${filtered.length === 1 ? "producto" : "productos"}`;
      document.getElementById("empty-state").hidden = filtered.length > 0;
    };
    search.addEventListener("input", render);
    category.addEventListener("change", render);
    sort.addEventListener("change", render);
    document.getElementById("clear-filters").addEventListener("click", () => {
      search.value = "";
      category.value = "";
      sort.value = "featured";
      render();
    });
    render();
  }

  function renderCart() {
    const container = document.getElementById("cart-items");
    if (!container) return;
    const cart = getCart();
    const totalItems = cart.reduce((sum, item) => sum + item.quantity, 0);
    const total = cart.reduce((sum, item) => {
      const product = products.find((entry) => entry.id === item.id);
      return sum + (product ? product.price * item.quantity : 0);
    }, 0);
    document.getElementById("cart-total-items").textContent = String(totalItems);
    document.getElementById("cart-total").textContent = formatPrice(total);
    const checkout = document.getElementById("checkout-whatsapp");
    if (!cart.length) {
      container.innerHTML = `<div class="cart-empty"><h2>El carrito está vacío.</h2><p>Buscá algo que te guste y aquí lo vamos guardando.</p><a class="button button-primary" href="productos.html">Ver productos</a></div>`;
      checkout.classList.add("is-disabled");
      checkout.setAttribute("aria-disabled", "true");
      checkout.removeAttribute("href");
      return;
    }
    checkout.classList.remove("is-disabled");
    checkout.removeAttribute("aria-disabled");
    const lines = cart.map((item) => {
      const product = products.find((entry) => entry.id === item.id);
      return `• ${product.name} x ${item.quantity} — ${formatPrice(product.price * item.quantity)}`;
    });
    const message = `Hola, quisiera consultar este pedido:\n${lines.join("\n")}\n\nTotal de referencia: ${formatPrice(total)}\n¿Me confirman disponibilidad y precio?`;
    checkout.href = `https://wa.me/${encodeURIComponent(config.whatsappNumber)}?text=${encodeURIComponent(message)}`;
    container.innerHTML = cart.map((item) => {
      const product = products.find((entry) => entry.id === item.id);
      const productImage = product.image
        ? `<img src="${product.image}" alt="${escapeHtml(product.name)}" class="cart-item-image" loading="lazy" decoding="async">`
        : `<div class="cart-image-placeholder" role="img" aria-label="Espacio para la foto de ${escapeHtml(product.name)}"><svg viewBox="0 0 32 32" aria-hidden="true"><rect x="4.5" y="5.5" width="23" height="21" rx="1"/><circle cx="12" cy="12" r="2.5"/><path d="m6 24 7-7 4 4 3-3 6 6"/></svg></div>`;
      return `<article class="cart-row">
        ${productImage}
        <div><span class="product-category">${escapeHtml(product.category)}</span><h2>${escapeHtml(product.name)}</h2><span class="cart-row-price">${formatPrice(product.price)}</span></div>
        <div class="quantity-control" aria-label="Cantidad de ${escapeHtml(product.name)}">
          <button type="button" data-quantity="${escapeHtml(product.id)}" data-change="-1" aria-label="Quitar una unidad">−</button><span>${item.quantity}</span><button type="button" data-quantity="${escapeHtml(product.id)}" data-change="1" aria-label="Agregar una unidad">+</button>
        </div>
        <button class="remove-item" type="button" data-remove="${escapeHtml(product.id)}">Quitar</button>
      </article>`;
    }).join("");
  }

  function changeQuantity(id, delta) {
    const cart = getCart();
    const item = cart.find((entry) => entry.id === id);
    if (!item) return;
    item.quantity += delta;
    saveCart(cart.filter((entry) => entry.quantity > 0));
    updateCartCount();
    renderCart();
  }

  function setupContactForm() {
    const form = document.getElementById("contact-form");
    if (!form) return;
    const endpoint = config.contactFormEndpoint;
    if (!endpoint) {
      document.getElementById("form-config-note").hidden = false;
      form.querySelector("button[type=submit]").disabled = true;
      return;
    }
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!form.reportValidity()) return;
      const submit = document.getElementById("contact-submit");
      const note = document.getElementById("form-note");
      submit.disabled = true;
      submit.textContent = "Enviando…";
      note.textContent = "";
      note.className = "form-note";
      try {
        const response = await fetch(endpoint, {
          method: "POST",
          headers: { Accept: "application/json" },
          body: new FormData(form)
        });
        if (!response.ok) throw new Error(`El servicio de contacto respondió ${response.status}.`);
        note.textContent = "¡Listo! Recibimos tu mensaje. Pronto te responderemos.";
        note.classList.add("success");
        form.reset();
      } catch (error) {
        console.error("No se pudo enviar el mensaje de contacto.", error);
        note.textContent = "No pudimos enviar el mensaje. Probá de nuevo o escribinos directamente al correo.";
        note.classList.add("error");
      } finally {
        submit.disabled = false;
        submit.textContent = "Enviar mensaje";
      }
    });
  }

  function setupLanguage() {
    const languageStorageKey = "amapolas-language";
    const translations = {
      en: {
        "Inicio": "Home", "Productos": "Products", "Nuestra historia": "Our story",
        "Contacto": "Contact", "Iniciar sesión": "Sign in", "Mi perfil": "My profile",
        "Abrir menú": "Open menu", "Cerrar menú": "Close menu",
        "La Guácima · Desde 1987": "La Guácima · Since 1987",
        "La Guácima · desde 1987": "La Guácima · since 1987",
        "Todo lo que": "Everything that", "hace hogar,": "makes a home,", "junto a vos.": "closer to you.",
        "Ropa, regalos, útiles y detalles para la vida diaria. Una tienda de familia que creció con La Guácima.": "Clothing, gifts, school supplies and details for everyday life. A family store that grew with La Guácima.",
        "Explorar productos": "Explore products", "Cómo llegar": "Get directions",
        "Selección de la tienda": "Store selection", "Para toda la familia": "For the whole family",
        "Desde 1987": "Since 1987", "Una tienda de familia": "A family store",
        "Un poco de todo": "A little bit of everything", "Ropa, hogar, regalos y útiles": "Clothing, home goods, gifts and school supplies",
        "Trato cercano": "Friendly service", "Consultanos por teléfono o WhatsApp": "Contact us by phone or WhatsApp",
        "De aquí, de toda la vida": "Local, as always",
        "Un lugar para encontrar": "A place to find", "un poquito de todo.": "a little bit of everything.",
        "Somos una tienda familiar de La Guácima. Desde hace más de 30 años compartimos con la comunidad ropa, regalos, para toda la familia.": "We are a family store in La Guácima. For more than 30 years, we have shared clothing and gifts for the whole family with our community.",
        "Pasá a ver lo que tenemos": "Come see what we have",
        "Para cada día y cada ocasión": "For every day and every occasion",
        "Buscá por categoría": "Browse by category", "Ver todo el catálogo": "View the full catalog",
        "Una probadita de la tienda": "A little taste of the store", "Productos destacados": "Featured products",
        "Conocé el catálogo": "Explore the catalog", "Una historia que sigue": "A story that continues",
        "Desde una bodega": "Starting in an adobe", "de adobe, en 1987.": "warehouse in 1987.",
        "Así comenzó Tienda Las Amapolas: en una bodega de adobe y con las puertas abiertas para la gente de La Guácima. Con los años hemos crecido junto a la comunidad, sin perder el trato cercano y familiar que nos acompaña desde el principio.": "Tienda Las Amapolas began in an adobe warehouse with its doors open to the people of La Guácima. Over the years, we have grown with the community without losing the close, familiar service that has accompanied us from the beginning.",
        "Gracias por hacernos parte de tantas historias. Aquí te esperamos.": "Thank you for making us part of so many stories. We look forward to seeing you.",
        "Lo que dice la gente": "What people say", "Una buena vecindad": "A good neighborhood",
        "se construye juntos.": "is built together.", "Ver reseñas en Google Maps": "View reviews on Google Maps",
        "de 5 · más de 200 reseñas": "out of 5 · more than 200 reviews",
        "“Me encanta entrar a un negocio y poder encontrar todo lo que necesito y éste es el caso ; muy buena atención , buenos precios.”": "“I love walking into a business and finding everything I need, and that is exactly the case; very good service and fair prices.”",
        "“Hay mucha variedad y todo bonito. Encontré lindos zapatos y ropa de niño. La atención muy buena. Recomendada , Tienda y bazar Amapolas .”": "“There is lots of variety and everything is lovely. I found beautiful shoes and children's clothing. The service was excellent. Highly recommended, Tienda y bazar Amapolas.”",
        "“Bien surtido, super amables, los mejores empaques de regalo, todo de librería, ropa, calzado, regalos, recomendado si vives en esta zona”": "“Well stocked, very friendly, the best gift wrapping, everything from school supplies and clothing to shoes and gifts. Recommended if you live in this area.”",
        "Ven a saludarnos": "Come say hello", "Te esperamos": "We are waiting",
        "en La Guácima.": "for you in La Guácima.", "Hablar por WhatsApp": "Chat on WhatsApp",
        "Consultando horario…": "Checking opening hours…", "Abierto ahora": "Open now", "Cerrado": "Closed",
        "hora de Costa Rica": "Costa Rica time", "Una tienda de familia, aquí cerquita.": "A family store, right nearby.",
        "Contacto": "Contact", "Encontranos": "Find us", "Horario": "Hours", "Fundada en 1987": "Founded in 1987",
        "Seguinos": "Follow us", "Damas": "Women", "Caballeros": "Men", "Infantil": "Kids",
        "Bebés": "Babies", "Juguetería": "Toys", "Librería y útiles escolares": "Books and school supplies",
        "Hogar": "Home", "Navidad y regalos": "Christmas and gifts",
        "Un poco de todo,": "A little bit of everything,", "para todos.": "for everyone.",
        "Tienda Las Amapolas · La Guácima": "Tienda Las Amapolas · La Guácima",
        "Explorá el catálogo y consultá directamente con la tienda sobre disponibilidad.": "Browse the catalog and contact the store directly to check availability.",
        "¿Qué andás buscando?": "What are you looking for?", "Todas las categorías": "All categories",
        "Ordenar: destacados": "Sort: featured", "Nombre: A–Z": "Name: A–Z",
        "Precio: menor a mayor": "Price: low to high", "Precio: mayor a menor": "Price: high to low",
        "Limpiar filtros": "Clear filters", "Estamos para ayudarte.": "We are here to help.",
        "No encontramos productos con esos filtros. Probá con otra búsqueda.": "We did not find products with those filters. Try another search.",
        "Escribinos o llamanos si tenés alguna consulta. Nos alegra saber de vos.": "Write or call us if you have any questions. We would love to hear from you.",
        "Hablemos": "Let’s talk", "¿En qué podemos ayudarte?": "How can we help?",
        "Estamos en La Guácima, Alajuela. Elegí la forma que te quede más cómoda para contactarnos.": "We are in La Guácima, Alajuela. Choose the way that works best for you.",
        "Llamar · 2438-0034": "Call · 2438-0034", "Enviar correo": "Send email",
        "Escribir por WhatsApp": "Chat on WhatsApp", "Nombre": "Name", "Correo electrónico": "Email",
        "Teléfono (opcional)": "Phone (optional)", "Mensaje": "Message", "Enviar mensaje": "Send message",
        "Domingo": "Sunday", "Lunes": "Monday", "Martes": "Tuesday", "Miércoles": "Wednesday",
        "Jueves": "Thursday", "Viernes": "Friday", "Sábado": "Saturday",
        "Ir al contenido principal": "Skip to main content", "Escribinos": "Write to us",
        "Acceso de administrador": "Administrator access", "Panel administrativo": "Admin panel",
        "Administrar catálogo": "Manage catalog", "Agregar producto": "Add product",
        "Guardar": "Save", "Publicar": "Publish", "Cerrar sesión": "Sign out",
        "Nueva publicación": "New publication", "Usuario": "Username", "Contraseña": "Password",
        "Categoría": "Category", "Precio": "Price", "Existencias": "Stock",
        "Disponibilidad": "Availability", "Disponible": "Available", "Pocas unidades": "Few in stock",
        "Agotado": "Sold out", "Destacado": "Featured", "Foto": "Photo", "Eliminar": "Delete",
        "Cancelar": "Cancel", "Editar": "Edit",
        "Productos | Tienda Las Amapolas": "Products | Tienda Las Amapolas",
        "Contacto | Tienda Las Amapolas": "Contact | Tienda Las Amapolas",
        "Panel administrativo | Tienda Las Amapolas": "Admin panel | Tienda Las Amapolas"
      }
    };
    const originalText = new WeakMap();
    const originalPlaceholders = new WeakMap();
    const originalTitle = document.title;

    function applyLanguage(language) {
      document.documentElement.lang = language === "en" ? "en" : "es-CR";
      document.querySelectorAll("[data-language]").forEach((button) => {
        const active = button.dataset.language === language;
        button.classList.toggle("is-active", active);
        button.setAttribute("aria-pressed", String(active));
      });

      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const textNodes = [];
      while (walker.nextNode()) textNodes.push(walker.currentNode);
      textNodes.forEach((node) => {
        if (!originalText.has(node)) originalText.set(node, node.nodeValue);
        const original = originalText.get(node);
        const value = original.trim();
        let translated = language === "en" ? translations.en[value] : null;
        if (!translated && language === "en" && node.parentElement?.id === "result-count") {
          const count = Number(value.match(/\d+/)?.[0]);
          if (Number.isFinite(count)) translated = `${count} ${count === 1 ? "product" : "products"}`;
        }
        node.nodeValue = translated ? original.replace(value, translated) : original;
      });

      document.querySelectorAll("input[placeholder], textarea[placeholder]").forEach((field) => {
        if (!originalPlaceholders.has(field)) originalPlaceholders.set(field, field.placeholder);
        const original = originalPlaceholders.get(field);
        const translated = language === "en" ? translations.en[original] : null;
        field.placeholder = translated || original;
      });
      const status = document.getElementById("open-status");
      if (status) {
        const open = status.classList.contains("is-open");
        const translate = (text) => language === "en" ? (translations.en[text] || text) : text;
        status.innerHTML = `<span class="status-dot"></span><span>${translate(open ? "Abierto ahora" : "Cerrado")} · ${translate("hora de Costa Rica")}</span>`;
      }
      document.title = language === "en" ? (translations.en[originalTitle] || originalTitle) : originalTitle;
    }

    let language = "es";
    try {
      language = localStorage.getItem(languageStorageKey) === "en" ? "en" : "es";
    } catch (error) {
      console.warn("No se pudo leer el idioma guardado.", error);
    }
    applyLanguage(language);
    window.amapolasTranslate = (text) => language === "en" ? (translations.en[text] || text) : text;

    document.querySelectorAll("[data-language]").forEach((button) => {
      button.addEventListener("click", () => {
        language = button.dataset.language === "en" ? "en" : "es";
        try {
          localStorage.setItem(languageStorageKey, language);
        } catch (error) {
          console.warn("No se pudo guardar el idioma.", error);
        }
        applyLanguage(language);
        window.amapolasTranslate = (text) => language === "en" ? (translations.en[text] || text) : text;
      });
    });
  }

  function setupCommon() {
    document.querySelectorAll("[data-phone]").forEach((element) => {
      element.textContent = element.textContent.includes("Llamar")
        ? `Llamar · ${config.phoneDisplay}`
        : config.phoneDisplay;
      element.href = `tel:${config.phoneTel}`;
    });
    document.querySelectorAll("[data-email]").forEach((element) => {
      element.textContent = config.email;
      element.href = `mailto:${config.email}`;
    });
    document.querySelectorAll("[data-social]").forEach((element) => {
      const network = element.dataset.social;
      if (network === "whatsapp") {
        element.href = `https://wa.me/${encodeURIComponent(config.whatsappNumber)}`;
        element.target = "_blank";
        element.rel = "noopener";
      } else if (config.social[network]) {
        element.href = config.social[network];
        element.target = "_blank";
        element.rel = "noopener";
      } else {
        element.removeAttribute("href");
        element.setAttribute("aria-disabled", "true");
        element.title = "Enlace oficial por confirmar";
      }
    });
    document.querySelectorAll("[data-whatsapp]").forEach((element) => {
      if (element.id !== "checkout-whatsapp") {
        element.href = `https://wa.me/${encodeURIComponent(config.whatsappNumber)}?text=${encodeURIComponent("Hola, Tienda Las Amapolas. Quisiera hacer una consulta.")}`;
      }
    });
    document.querySelectorAll("[data-directions]").forEach((element) => {
      element.href = config.directionsUrl;
    });
    document.querySelectorAll("[data-google-review]").forEach((element) => { element.href = config.googleMapsReviewsUrl; });
    document.querySelectorAll("#footer-hours").forEach((element) => {
      element.innerHTML = config.hours.map((item) => `<div class="footer-hours-row"><span>${escapeHtml(item.day)}</span><span>${escapeHtml(formatHour(item.open))}–${escapeHtml(formatHour(item.close))}</span></div>`).join("");
    });
    const year = document.getElementById("current-year");
    if (year) year.textContent = String(new Date().getFullYear());

    const nav = document.querySelector(".main-nav");
    if (nav) {
      nav.addEventListener("click", (event) => {
        const link = event.target.closest("a");
        if (!link) return;
        event.preventDefault();
        nav.querySelectorAll("a").forEach((item) => item.removeAttribute("aria-current"));
        link.setAttribute("aria-current", "page");
        window.location.assign(link.href);
      });
    }

    document.addEventListener("click", (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const add = target.closest("[data-add]");
      const quantity = target.closest("[data-quantity]");
      const remove = target.closest("[data-remove]");
      if (add) addToCart(add.dataset.add);
      if (quantity) changeQuantity(quantity.dataset.quantity, Number(quantity.dataset.change));
      if (remove) changeQuantity(remove.dataset.remove, -getCart().find((item) => item.id === remove.dataset.remove).quantity);
    });
  }

  function addStructuredData() {
    if (document.body.dataset.page !== "home") return;
    const schema = {
      "@context": "https://schema.org",
      "@type": "Store",
      name: config.name,
      foundingDate: String(config.founded),
      telephone: config.phoneTel,
      email: config.email,
      address: {
        "@type": "PostalAddress",
        streetAddress: config.address,
        addressLocality: "La Guácima",
        addressRegion: "Alajuela",
        addressCountry: "CR"
      },
      openingHoursSpecification: config.hours.map((item, index) => ({
        "@type": "OpeningHoursSpecification",
        dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][index],
        opens: item.open,
        closes: item.close
      })),
      aggregateRating: { "@type": "AggregateRating", ratingValue: "4.7", bestRating: "5" }
    };
    const script = document.createElement("script");
    script.type = "application/ld+json";
    script.textContent = JSON.stringify(schema);
    document.head.append(script);
  }

  async function initializeStorefront() {
    refreshCatalogFromApi().catch((error) => {
      console.warn("No se pudo sincronizar con el catálogo del servidor.", error);
    });
    setupCommon();
    setupAccountDialog();
    updateCartCount();
    addStructuredData();
    if (typeof setupHome === "function") setupHome();
    if (typeof setupCatalog === "function") setupCatalog();
    setupReveal();
    renderCart();
    setupContactForm();
    setupLanguage();
    if (document.body.dataset.page !== "admin") {
      try {
        const response = await fetch("/api/admin/publish-status", { cache: "no-store" });
        if (!response.ok) throw new Error(`El servidor respondió ${response.status}.`);
        const status = await response.json();
        publishedCatalogVersion = Number(status.version);
        window.setInterval(async () => {
          if (document.visibilityState === "hidden") return;
          try {
            const latestResponse = await fetch("/api/admin/publish-status", { cache: "no-store" });
            if (!latestResponse.ok) throw new Error(`El servidor respondió ${latestResponse.status}.`);
            const latest = await latestResponse.json();
            const latestVersion = Number(latest.version);
            if (Number.isFinite(latestVersion) && latestVersion !== publishedCatalogVersion) {
              window.location.reload();
            }
          } catch (error) {
            console.warn("No se pudo comprobar si la tienda publicó cambios.", error);
          }
        }, 15000);
      } catch (error) {
        console.warn("No se pudo consultar la versión publicada del catálogo.", error);
      }
    }
  }

  initializeStorefront();
})();
