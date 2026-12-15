(() => {

  // Konfiguracja – pola poniżej pozostają niezmienione
  const popupType = "";
  const WIDGET = "popup-timer";
  const DEFAULT_TEXT = "Skorzystaj z naszej oferty!";
  const root = document.getElementById("popup-timer");
  if (!root) return;

  const timerPanel = root.querySelector("[data-popup-timer]");
  const codePanel = root.querySelector(".promo-code");
  const actionPanel = root.querySelector(".snrs-bottom-button");
  const bottomPanel = root.querySelector(".snrs-modal-popup-bottom-section");
  const terms = root.querySelector(".promo-terms");
  const heading = root.querySelector(".promo-timer-heading");
  const productLinkButton = root.querySelector(".promo-products-link");
  const topSection = root.querySelector(".snrs-modal-popup-top-section");
  const isEnabled = (key) => root.getAttribute(`data-${key}`) === "on";
  const getProductUrl = () => {
    const value = root.getAttribute("data-product-link")?.trim();
    if (!value) return "";
    try {
      const url = new URL(value, document.baseURI);
      return url.protocol === "http:" || url.protocol === "https:" ? url.href : "";
    } catch {
      return "";
    }
  };
  const syncBottomPanel = () => {
    if (bottomPanel) {
      bottomPanel.hidden = !(
        isEnabled("text-enabled") || isEnabled("timer") || isEnabled("code")
      );
    }
  };
  const syncProductLink = () => {
    const target = getProductUrl();
    const hasLink = Boolean(target);
    if (productLinkButton) {
      productLinkButton.hidden = !hasLink || !isEnabled("text-enabled");
      if (hasLink) productLinkButton.href = target;
      else productLinkButton.removeAttribute("href");
    }
    if (!topSection) return;
    if (hasLink) {
      topSection.setAttribute("role", "link");
      topSection.setAttribute("tabindex", "0");
      topSection.setAttribute("aria-label", "Zobacz produkty");
      topSection.style.cursor = "pointer";
    } else {
      topSection.removeAttribute("role");
      topSection.removeAttribute("tabindex");
      topSection.removeAttribute("aria-label");
      topSection.style.cursor = "";
    }
  };
  const openProductLink = () => {
    const target = getProductUrl();
    if (!target) {
      if (root.getAttribute("data-product-link")?.trim()) {
        console.warn("[rk-popup-timer] Link do produktów musi być poprawnym adresem HTTP(S)");
      }
      return;
    }
    handleSendEvent("dynamicContent.click", "kliknięto w grafikę");
    window.location.href = target;
  };
  const toLocalInput = (ms) => {
    const date = new Date(ms);
    const pad = (value) => String(value).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  };
  if (!root.getAttribute("data-end")) {
    root.setAttribute("data-end", toLocalInput(Date.now() + 34 * 86400000 + 9 * 3600000));
  }

  const actionButton = document.getElementById("popup-timer-action-button");
  if (actionButton) {
    actionButton.textContent = popupType === "link" ? "SPRAWDŹ" : "ODBIERZ KOD -50%";
  }

  const attachFrameLabel = () => {
    const container = document.getElementById("popup-timer");
    const popup = container?.querySelector(".snrs-modal-popup");
    const frame = container?.closest(".roi-frame");
    const label = frame?.querySelector(".roi-frame__label");
    if (!popup || !frame || !label) return () => {};

    const frameStyles = getComputedStyle(frame);
    const cssPixels = (name) => Number.parseFloat(frameStyles.getPropertyValue(name)) || 0;
    const highlightOffset = cssPixels("--roi-highlight-offset");
    const highlightWidth = cssPixels("--roi-highlight-width");
    const labelInset = cssPixels("--space-4");

    const positionLabel = () => {
      const rect = popup.getBoundingClientRect();
      if (!rect.width || !rect.height) return;

      const highlightOutset = highlightOffset + highlightWidth;
      frame.style.setProperty("--roi-popup-frame-top", `${rect.top - highlightOutset}px`);
      frame.style.setProperty("--roi-popup-frame-left", `${rect.left - highlightOutset}px`);
      frame.style.setProperty("--roi-popup-frame-width", `${rect.width + highlightOutset * 2}px`);
      frame.style.setProperty("--roi-popup-frame-height", `${rect.height + highlightOutset * 2}px`);

      label.style.position = "fixed";
      label.style.zIndex = "1000001";
      label.style.left = `${rect.left - highlightOutset + labelInset}px`;
      label.style.top = `${rect.top - highlightOutset + highlightWidth / 2}px`;
      label.style.maxWidth = `${Math.max(0, rect.width - labelInset * 2)}px`;
    };

    window.addEventListener("resize", positionLabel);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(positionLabel);
    observer?.observe(popup);
    positionLabel();

    return () => {
      window.removeEventListener("resize", positionLabel);
      observer?.disconnect();
    };
  };
  const detachFrameLabel = attachFrameLabel();

  const generalIntervalStarted = Date.now();
  const searchTimeout = 10000; // 10 sekund

  // Funkcja pomocnicza – zwraca datę startu promocji (w formie znacznika czasu)
  const getLaunchDate = () => {
    const end = Date.parse(root.getAttribute("data-end") || "");
    return Number.isFinite(end) ? end : 0;
  };

  // Funkcja wstrzykująca HTML i CSS popupu do dokumentu
  const injectPopup = () => {
    // Definicja stylów – selektory bazują na unikalnym id instancji



    // Wstawienie kodu – jeśli istnieje element .snrs-modal-wrapper, wstawiamy za nim, w przeciwnym razie na koniec <body>
    const wrapper = document.querySelector(".snrs-modal-wrapper");
    if (wrapper) {
      wrapper.insertAdjacentHTML("afterend", html);
    } else {
      document.body.insertAdjacentHTML("beforeend", html);
    }

    // Oczekuj na pełne załadowanie obrazka i wyświetl popup
    const img = document.querySelector(`#popup-timer img`);
    if (img) {
      const imgInterval = setInterval(() => {
        if (Date.now() - generalIntervalStarted > searchTimeout) {
          clearInterval(imgInterval);
        } else if (img.complete) {
          document.getElementById(popup-timer).style.display = "flex";
          document.body.style.overflow = "hidden";
          clearInterval(imgInterval);
        }
      }, 500);
    }
  };

  const timerParts = {
    days: root.querySelector("#popup-timer-days"),
    hours: root.querySelector("#popup-timer-hours"),
    minutes: root.querySelector("#popup-timer-minutes"),
    seconds: root.querySelector("#popup-timer-seconds")
  };
  let timerInterval = null;

  const renderCounter = () => {
    const remaining = Math.max(0, Math.ceil((getLaunchDate() - Date.now()) / 1000));
    if (timerParts.days) timerParts.days.textContent = Math.floor(remaining / 86400);
    if (timerParts.hours) timerParts.hours.textContent = Math.floor(remaining % 86400 / 3600);
    if (timerParts.minutes) timerParts.minutes.textContent = Math.floor(remaining % 3600 / 60);
    if (timerParts.seconds) timerParts.seconds.textContent = remaining % 60;
  };

  const syncTimer = () => {
    const enabled = isEnabled("timer");
    if (timerPanel) timerPanel.hidden = !enabled;
    if (!enabled) {
      clearInterval(timerInterval);
      timerInterval = null;
      return;
    }

    renderCounter();
    if (timerInterval === null) timerInterval = setInterval(renderCounter, 1000);
  };

  root.rkPopupTimer = {
    update: (patch = {}) => {
      if ("timer" in patch) root.setAttribute("data-timer", patch.timer ? "on" : "off");
      if ("code" in patch) {
        const enabled = Boolean(patch.code);
        root.setAttribute("data-code", enabled ? "on" : "off");
        if (codePanel) codePanel.hidden = !enabled;
        if (actionPanel) actionPanel.hidden = !enabled;
        if (terms) terms.hidden = !enabled;
      }
      if ("textEnabled" in patch) {
        const enabled = Boolean(patch.textEnabled);
        root.setAttribute("data-text-enabled", enabled ? "on" : "off");
        if (heading) heading.hidden = !enabled;
        syncProductLink();
      }
      if ("end" in patch) root.setAttribute("data-end", String(patch.end ?? ""));
      if ("text" in patch) {
        const text = String(patch.text ?? "");
        root.setAttribute("data-text", text);
        if (heading) heading.textContent = text;
      }
      if ("codeValue" in patch) {
        const code = String(patch.codeValue ?? "");
        root.setAttribute("data-code-value", code);
        const codeValue = codePanel?.querySelector(".promo-code-value");
        if (codeValue) codeValue.textContent = code;
      }
      if ("productLink" in patch) {
        root.setAttribute("data-product-link", String(patch.productLink ?? "").trim());
        syncProductLink();
      }
      if ("textEnabled" in patch || "timer" in patch || "code" in patch) syncBottomPanel();
      if ("timer" in patch || "end" in patch) syncTimer();
    }
  };

  const registerOptions = () => {
    const ROI = window.ROI;
    if (!ROI || !ROI.options) {
      console.warn('[rk-popup-timer] ROI.options is missing: include core/preview-bridge.js to enable the preview options');
      return;
    }

    ROI.options.register({
      id: WIDGET,
      title: "Popup timer",
      base: {label: "Tylko banner", rbh: 0},
      fields: [
        {key: "textEnabled", type: "switch", label: "Tekst", rbh: 0, value: isEnabled("text-enabled")},
        {key: "text", type: "text", label: "Treść tekstu", value: root.getAttribute("data-text") || DEFAULT_TEXT},
        {key: "timer", type: "switch", label: "Timer", rbh: 0, value: isEnabled("timer")},
        {key: "code", type: "switch", label: "Kod promocyjny", rbh: 0, value: isEnabled("code")},
        {key: "end", type: "datetime", label: "Koniec promocji", value: root.getAttribute("data-end")},
        {key: "productLink", type: "text", label: "Link do produktów", placeholder: "https://…", value: root.getAttribute("data-product-link") || ""},
        {
          key: "codeValue",
          type: "text",
          label: "Kod rabatowy",
          maxlength: 24,
          value: root.getAttribute("data-code-value") || ""
        }
      ],
      onChange: (key, value) => {
        const patch = {};
        patch[key] = key === "codeValue" ? String(value ?? "").trim() : value;
        root.rkPopupTimer.update(patch);
      }
    });
  };

  // Funkcja pomocnicza do obsługi zdarzeń – wysyłanie eventów zostało usunięte, lecz miejsce na dodatkową logikę pozostawione
  const handleSendEvent = (type, element) => {
    // Tu można dodać dowolną logikę dla obsługi eventów, jeśli będzie potrzebna
  };

  // Sprawdza, czy data rozpoczęcia promocji jeszcze nie minęła
  const isPromoAvailable = () => getLaunchDate() - Date.now() > 0;
  console.log(isPromoAvailable);
  // Podpięcie listenerów – wszystkie wyszukiwania elementów odbywają się wewnątrz kontenera tej instancji
  const attachListeners = () => {
    const container = document.getElementById("popup-timer");
    if (!container) return;

    // Kliknięcie w górną część popupu – przekierowanie
    if (topSection) {
      topSection.addEventListener("click", openProductLink);
      topSection.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          openProductLink();
        }
      });
    }

    // Kliknięcie przycisku – w zależności od typu popupu (link lub voucher)
    const button = container.querySelector("#popup-timer-action-button");
    if (button) {
      button.addEventListener("click", () => {
        if (popupType === "link") {
          openProductLink();
        }
      });
    }

    // Obsługa kopiowania kodu – tylko dla typu voucher
    if (popupType !== "link") {
      const copyButton = container.querySelector("#popup-timer-action-button");
      if (copyButton) {
        const originalLabel = copyButton.textContent.trim();
        let resetLabelTimeout;
        const copyStringToClipboard = () => {
          const copyText = container.getAttribute("data-code-value") || "";
          const el = document.createElement("textarea");
          el.value = copyText;
          el.setAttribute("readonly", "");
          el.style.position = "absolute";
          el.style.left = "-9999px";
          document.body.appendChild(el);
          el.select();
          document.execCommand("copy");
          document.body.removeChild(el);
        };
        copyButton.addEventListener("click", () => {
          copyStringToClipboard();
          copyButton.textContent = "SKOPIOWANO KOD";
          clearTimeout(resetLabelTimeout);
          resetLabelTimeout = setTimeout(() => {
            copyButton.textContent = originalLabel;
          }, 2000);
          handleSendEvent("dynamicContent.click", "skopiowano kod");
        });
      }
    }

    // Zamknięcie popupu – kliknięcie w przycisk lub tło
    const closeBtn = container.querySelector(`#popup-timer-close`);
    if (closeBtn) {
      container.addEventListener("click", (e) => {
        if (e.target === closeBtn || e.target === container) {
          detachFrameLabel();
          const frame = container.closest(".roi-frame");
          if (frame) frame.remove();
          else container.remove();
          document.body.style.overflow = "";
        }
      });
    }
  };

  root.rkPopupTimer.update({
    textEnabled: isEnabled("text-enabled"),
    timer: isEnabled("timer"),
    code: isEnabled("code"),
    end: root.getAttribute("data-end"),
    text: root.getAttribute("data-text") || DEFAULT_TEXT,
    codeValue: root.getAttribute("data-code-value") || "",
    productLink: root.getAttribute("data-product-link") || ""
  });
  registerOptions();
  attachListeners();

  // Główny interwał – sprawdza warunki (m.in. istnienie elementu .snrs-modal-wrapper i dostępność promocji)
  const generalInterval = setInterval(() => {
    if (Date.now() - generalIntervalStarted > searchTimeout) {
      clearInterval(generalInterval);
    } else if (document.querySelector(".snrs-modal-wrapper") && isPromoAvailable()) {
      clearInterval(generalInterval);
      injectPopup();
    }
  }, 500);
})();
