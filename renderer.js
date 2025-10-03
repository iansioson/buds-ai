// renderer.js - Final patched version (statue roast, always interactive, bubble auto-shift)
// Buds behavior: walking, sleeping, pixel right-click menu, mode switching, unhinged roasts

// ---- Elements ----
const buddy = document.getElementById("buddy");

// ---- State ----
let walking = false;
let sleeping = false;
let bubbleEl = null;
let menuEl = null;

let mode = "animate"; // 'animate' | 'roast' | 'chat'
let previousLeft = 50;
let previousTransform = "scaleX(1)";

let currentAppId = "";
let pendingSwitchTimer = null;
let lastTitleForApp = "";
let lastAppNameForApp = "";

// Track animation frame id so we can cancel animations when docking
let walkAnimationId = null;

// ---- Layout ----
const buddyHeight = 100;
const taskbarOffset = -20;
const taskbarY = window.innerHeight - buddyHeight - taskbarOffset;

// initial pos
previousLeft = 50;
buddy.style.left = previousLeft + "px";
buddy.style.top = taskbarY + "px";

// ---- Enable interaction once (no hover-lock behavior) ----
if (window.electronAPI && window.electronAPI.send) {
  try {
    window.electronAPI.send("enable-interaction");
  } catch (e) {
    // ignore if not available
  }
}

// ---- Bubble helpers (auto-edge detection) ----
function removeBubble() {
  if (bubbleEl && bubbleEl.parentNode) bubbleEl.parentNode.removeChild(bubbleEl);
  bubbleEl = null;
}

/**
 * Show a pixel bubble above Buds.
 * If bubble would be clipped on the right, shift it left of Buds so it's visible.
 * text: string
 * options:
 *   persistent (bool) - if true, won't auto remove
 *   duration (ms)
 *   aboveOffset (px)
 */
function showBubble(text, { persistent = false, duration = 4000, aboveOffset = 40 } = {}) {
  removeBubble();
  bubbleEl = document.createElement("div");
  bubbleEl.className = "bubble";
  bubbleEl.textContent = text;
  document.body.appendChild(bubbleEl);

  // compute coordinates
  const bubbleWidth = bubbleEl.offsetWidth;
  const bubbleHeight = bubbleEl.offsetHeight;

  const buddyLeft = buddy.offsetLeft;
  const buddyCenter = buddyLeft + buddy.offsetWidth / 2;
  const desiredLeft = Math.round(buddyCenter - bubbleWidth / 2);
  const desiredTop = Math.round(buddy.offsetTop - aboveOffset);

  // if bubble overflows right edge, position it to the left of buddy
  const rightEdge = desiredLeft + bubbleWidth;
  const margin = 8;
  if (rightEdge > (window.innerWidth - margin)) {
    // place bubble left of buddy, with a small gap
    const leftOfBuddy = Math.max(buddyLeft - bubbleWidth - 12, margin);
    bubbleEl.style.left = leftOfBuddy + "px";
  } else if (desiredLeft < margin) {
    // if it overflows left side, clamp it
    bubbleEl.style.left = margin + "px";
  } else {
    bubbleEl.style.left = desiredLeft + "px";
  }

  // don't let bubble go above top of window
  bubbleEl.style.top = Math.max(desiredTop, margin) + "px";

  if (!persistent) {
    setTimeout(removeBubble, duration);
  }
}

// ---- Pixel menu ----
function openPixelMenu(centerX, topY) {
  closePixelMenu();

  menuEl = document.createElement("div");
  menuEl.className = "pixel-menu";

  // Items
  const items = [
    { id: "roast", label: "Roast Mode" },
    { id: "chat", label: "ChatBot (In Progress)" },
    { id: "animate", label: "Animation Mode" },
    { id: "close", label: "Close" }
  ];

  items.forEach(it => {
    const el = document.createElement("div");
    el.className = "item";
    el.textContent = it.label;
    el.addEventListener("click", (e) => {
      e.stopPropagation();
      // close menu immediately (per request)
      closePixelMenu();
      if (it.id === "close") {
        window.close();
        return;
      }
      applyMode(it.id);
    });
    menuEl.appendChild(el);
  });

  document.body.appendChild(menuEl);

  // position menu centered above the given centerX/topY
  const menuWidth = menuEl.offsetWidth;
  const left = Math.min(Math.max(centerX - menuWidth / 2, 8), window.innerWidth - menuWidth - 8);
  const top = Math.max(topY - 60, 8);
  menuEl.style.left = left + "px";
  menuEl.style.top = top + "px";

  // close when clicking elsewhere
  setTimeout(() => {
    window.addEventListener("pointerdown", onWindowPointerDownForMenu);
  }, 0);
}
function onWindowPointerDownForMenu(e) {
  if (!menuEl) return;
  if (!menuEl.contains(e.target)) closePixelMenu();
}
function closePixelMenu() {
  if (menuEl && menuEl.parentNode) menuEl.parentNode.removeChild(menuEl);
  menuEl = null;
  window.removeEventListener("pointerdown", onWindowPointerDownForMenu);
}

// ---- Mode handling ----
function capitalize(s) { return s && s[0] ? s[0].toUpperCase() + s.slice(1) : s; }

function applyMode(newMode) {
  if (mode === newMode) {
    showBubble(`${capitalize(newMode)} Mode (already)`, { duration: 1400 });
    return;
  }

  // Save previous location if leaving animate
  if (mode === "animate") {
    previousLeft = buddy.offsetLeft;
    previousTransform = buddy.style.transform || "scaleX(1)";
  }

  mode = newMode;

  if (mode === "animate") {
    undockBuddy();
    showBubble("ANIMATION MODE", { duration: 1400 });
    setTimeout(() => { removeBubble(); setTimeout(walk, 800); }, 400);
  } else if (mode === "roast") {
    // Dock to right and wait silently for next app switch (per your choice)
    forceDockBuddyRightImmediate();
    showBubble("ROAST MODE ACTIVATED 🔥 (waiting for switch...)", { duration: 1600 });
    // clear any prior pending roast timer
    if (pendingSwitchTimer) { clearTimeout(pendingSwitchTimer); pendingSwitchTimer = null; }
  } else if (mode === "chat") {
    forceDockBuddyRightImmediate();
    showBubble("Chat Mode Coming Soon!", { duration: 2000 });
  }
}

// ---- Dock / undock ----
function forceDockBuddyRightImmediate() {
  // stop walking animations and sleeping
  walking = false;
  sleeping = false;
  if (walkAnimationId) {
    cancelAnimationFrame(walkAnimationId);
    walkAnimationId = null;
  }
  if (pendingSwitchTimer) { clearTimeout(pendingSwitchTimer); pendingSwitchTimer = null; }

  // ensure sprite shows awake (not sleeping)
  buddy.src = "buds_images/buds.png";

  // snap to right side and face left (no animation)
  const margin = 20;
  const targetLeft = Math.max(window.innerWidth - buddy.offsetWidth - margin, 8);
  buddy.style.left = targetLeft + "px";
  buddy.style.top = taskbarY + "px";
  buddy.style.transform = "scaleX(1)"; // face left
}

function dockBuddyRight() {
  forceDockBuddyRightImmediate();
}

function undockBuddy() {
  // restore previous pos and transform and resume walking
  buddy.style.left = (previousLeft || 50) + "px";
  buddy.style.top = taskbarY + "px";
  buddy.style.transform = previousTransform || "scaleX(1)";
  setTimeout(() => { if (mode === "animate") walk(); }, 800);
}

// ---- Sleep / Walk ----
function sleep() {
  if (mode !== "animate") return;
  sleeping = true;
  buddy.src = "buds_images/buds_sleep.png";
  showBubble("Zzz...", { persistent: true, duration: 0 });
  setTimeout(() => {
    sleeping = false;
    buddy.src = "buds_images/buds.png";
    removeBubble();
    setTimeout(walk, 800);
  }, 20000);
}

function walk() {
  if (mode !== "animate") return;
  if (walking || sleeping) return;
  walking = true;

  const buddyWidth = buddy.offsetWidth;
  const startX = buddy.offsetLeft;
  const targetX = Math.random() * (window.innerWidth - buddyWidth);
  const distance = targetX - startX;

  if (distance > 0) buddy.style.transform = "scaleX(-1)";
  else buddy.style.transform = "scaleX(1)";

  const duration = Math.random() * (5000 - 3000) + 3000;
  const startTime = performance.now();

  function animate(now) {
    const elapsed = now - startTime;
    const progress = Math.min(elapsed / duration, 1);
    buddy.style.left = startX + distance * progress + "px";
    buddy.style.top = taskbarY + "px";
    if (progress < 1) {
      walkAnimationId = requestAnimationFrame(animate);
    } else {
      walkAnimationId = null;
      walking = false;
      if (Math.random() < 0.3) sleep();
      else setTimeout(walk, 10000);
    }
  }
  walkAnimationId = requestAnimationFrame(animate);
}

// start walking if in animate mode
setTimeout(() => { if (mode === "animate") walk(); }, 1500);

// ---- Context awareness & unhinged goblin roasts ----
function mkAppId({ title = "", app = "" } = {}) {
  const t = (title || "").toLowerCase();
  const a = (app || "").toLowerCase();
  const isBrowser = a.includes("chrome") || a.includes("edge") || a.includes("firefox") || a.includes("brave") || a.includes("opera");
  if (isBrowser) {
    const trimmed = t.length > 80 ? t.slice(0, 80) : t;
    return `${a}::${trimmed}`;
  }
  return a || t || "unknown";
}

function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

function goblinRoast(title, app) {
  const t = (title || "").toLowerCase();
  const a = (app || "").toLowerCase();

  if (t.includes("youtube") || a.includes("youtube")) {
    return pick([
      "YouTube again? Hope your attention span brought snacks, because it's gone forever now.",
      "Back to the void of recommended chaos. Your dopamine wallet thanks you.",
      "One more 'just one video' and your productivity files a missing-person report.",
    ]);
  }

  if (t.includes("google docs") || t.includes("docs.google") || a.includes("word")) {
    return pick([
      "Staring at a blank doc? Cute. Call me when you actually produce something other than excuses.",
      "Another 'working' session where the cursor gets all the attention. Shameful.",
      "You're writing? Please add more commas and less crying.",
    ]);
  }

  if (a.includes("discord")) {
    return pick([
      "Discord? Ah yes, where your attention goes to be squandered and memery breeds.",
      "Talking to strangers who say 'brb' for five hours — legendary time investment.",
      "Your brain: 'I should be productive.' Discord: 'lol no.'",
    ]);
  }

  if (t.includes("visual studio code") || a.includes("code") || t.includes(".js") || t.includes(".ts")) {
    return pick([
      "Coding? More like creative procrastination dressed as bugs.",
      "Console.log everything, fix nothing — the sacred ritual continues.",
      "You write code to avoid your feelings. Commit and push the trauma.",
    ]);
  }

  if (t.includes("netflix") || a.includes("netflix") || t.includes("prime video") || a.includes("prime")) {
    return pick([
      "Netflix again? The cliff notes to your responsibilities start soon.",
      "Another episode = another hour of the life you won't get back.",
      "Pause the show. Your future self is weeping already.",
    ]);
  }

  if (a.includes("spotify") || t.includes("spotify")) {
    return pick([
      "Lo-fi rhythms to justify not doing anything — a classic.",
      "Playlists labeled 'focus' while you doomscroll — chef's kiss.",
      "Volume up, motivation down. Excellent choices.",
    ]);
  }

  if (a.includes("steam") || t.includes("steam") || t.includes("minecraft") || t.includes("roblox")) {
    return pick([
      "Games? Sure. Escape reality and dodge progress like a pro.",
      "One more 'five minute' session. Famous last five minutes.",
      "Your backlog cries out. You continue the massacre.",
    ]);
  }

  if (t.includes("gmail") || a.includes("outlook") || t.includes("inbox")) {
    return pick([
      "Inbox: 999+. Brave of you to open it and pretend it won't eat your day.",
      "Reply-all? The nuclear option for instant regret.",
      "Emails won't do your work for you, but they will make you feel busy.",
    ]);
  }

  if (a.includes("photoshop") || t.includes("photoshop") || a.includes("illustrator")) {
    return pick([
      "Layers upon layers of denial. Hope that gradient fixes your life choices.",
      "Liquify tool for your face, not your schedule.",
      "Designing chaos one rounded corner at a time.",
    ]);
  }

  if (t.includes("excel") || t.includes("powerpoint") || t.includes("word")) {
    return pick([
      "Spreadsheets: the only place you pretend to be in control.",
      "PowerPoint? More like Power-Pointless.",
      "Word docs: where good intentions go to sleep.",
    ]);
  }

  const niceName = (app || title || "that app");
  return pick([
    `Oh look — "${niceName}". Bold choice. Let's watch you honor it with mild attention.`,
    `"${niceName}" opened. Congratulations: you just scheduled disappointment.`,
    `Launching "${niceName}" again? This is the exact moment your to-do list files for divorce.`,
  ]);
}

function fireRoast(title, app) {
  if (sleeping) return; // don't wake the nap
  const line = goblinRoast(title, app);
  showBubble(line, { duration: 4500 });
  // per "roast every time" policy, we do not suppress future roasts for the same app
}

// Receive active-window updates from preload/main
if (window.electronAPI && window.electronAPI.onActiveWindowChange) {
  window.electronAPI.onActiveWindowChange(({ title, app }) => {
    lastTitleForApp = title || "";
    lastAppNameForApp = app || "";

    const seenId = mkAppId({ title, app });

    if (seenId !== currentAppId) {
      // app switched
      currentAppId = seenId;

      if (mode === "roast") {
        // clear any prior timer & schedule new roast after dramatic pause
        if (pendingSwitchTimer) { clearTimeout(pendingSwitchTimer); pendingSwitchTimer = null; }

        pendingSwitchTimer = setTimeout(() => {
          pendingSwitchTimer = null;
          if (mode === "roast" && !sleeping && currentAppId === seenId) {
            fireRoast(lastTitleForApp, lastAppNameForApp);
          }
        }, 2000); // dramatic 2s pause
      } else {
        // not in roast mode: clear any pending timers
        if (pendingSwitchTimer) { clearTimeout(pendingSwitchTimer); pendingSwitchTimer = null; }
      }
    }
  });
}

// mkAppId helper
function mkAppId({ title = "", app = "" } = {}) {
  const t = (title || "").toLowerCase();
  const a = (app || "").toLowerCase();
  const isBrowser = a.includes("chrome") || a.includes("edge") || a.includes("firefox") || a.includes("brave") || a.includes("opera");
  if (isBrowser) {
    const trimmed = t.length > 80 ? t.slice(0, 80) : t;
    return `${a}::${trimmed}`;
  }
  return a || t || "unknown";
}

// --------------------- Right-click & interaction handlers ---------------------
function removeExistingMenu() {
  document.querySelectorAll(".pixel-menu").forEach(el => el.remove());
}

// Right-click opens menu above Buds
buddy.addEventListener("contextmenu", (ev) => {
  ev.preventDefault();
  ev.stopPropagation();
  removeExistingMenu();
  const centerX = buddy.offsetLeft + buddy.offsetWidth / 2;
  const topY = buddy.offsetTop;
  openPixelMenu(centerX, topY - 10);
});

// We removed hover-based toggles: Buds remains interactive permanently

// Close menus on outside click
window.addEventListener("click", () => {
  removeExistingMenu();
});
