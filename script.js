
"use strict";

/* Ubah nilai di bawah untuk mempersonalisasi surat. */
const CONFIG = {
  recipientName: "Kia (Key)", // Nama penerima. Kosongkan untuk menyembunyikan sapaan.
  senderName: "Abel (Reka)", // Nama pengirim. Kosongkan untuk menyembunyikan tanda tangan.
  letterMessage: "Anu, entah kenapa aku suka banget setiap sama kamu, jadi ada yang ingin aku bilang", // Isi surat yang diketik di layar.
  question: "Kia Will you be my Girlfriend?", // Pertanyaan di atas tombol YES dan NO.
  celebrationText: "Yayyy omak omagadddd! I Love You ♡", // Judul perayaan setelah YES.
  rejectionEndpoint: "", // Tempel URL formulir dari Formspree, misalnya https://formspree.io/f/FORM_ID.
  animationSpeed: 1, // Kecepatan animasi. 0.75 lebih pelan, 1.5 lebih cepat.
  particleCount: 58, // Jumlah partikel perayaan di desktop, lebih sedikit di HP. Isi 0 untuk mematikan.
  yesGrowth: 0.085, // Pertumbuhan YES per dodge. 0.085 berarti bertambah 8.5% ukuran awal.
  maxNoDodges: 3, // Jumlah NO menghindar sebelum tombol menetap. Isi 0 agar selalu diam.
  music: {
    file: "assets/audio/love-letter-loop.wav", // Ganti dengan jalur file audio atau kosongkan untuk menghapus tombol musik.
    volume: 0.35, // Volume 0 (senyap) hingga 1 (penuh). Pemutaran dimulai lewat tombol musik.
  },
};

const byId = (id) => document.getElementById(id);
const inbox = byId("inbox");
const letter = byId("letter");
const result = byId("result");
const openButton = byId("open-button");
const flap = byId("envelope-flap");
const seal = byId("envelope-seal");
const paper = byId("envelope-paper");
const messageLine = byId("message-line");
const typedMessage = byId("typed-message");
const letterPrompt = byId("letter-prompt");
const letterHeading = byId("letter-heading");
const choices = byId("choices");
const yesLane = byId("yes-lane");
const yesScale = byId("yes-scale");
const yesButton = byId("yes-button");
const noLane = byId("no-lane");
const noDrift = byId("no-drift");
const noButton = byId("no-button");
const stillButton = byId("still-button");
const feedback = byId("choice-feedback");
const rejectionDialog = byId("rejection-dialog");
const rejectionForm = byId("rejection-form");
const rejectionReason = byId("rejection-reason");
const rejectionNote = byId("rejection-note");
const rejectionSubmit = byId("rejection-submit");
const rejectionDismissButtons = rejectionDialog.querySelectorAll("[data-skip-rejection]");
const resultHeading = byId("result-heading");
const resultMessage = byId("result-message");
const resultReason = byId("result-reason");
const replayButton = byId("replay-button");
const effects = byId("effects");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);
const randomBetween = (min, max) => min + Math.random() * (max - min);
const randomItem = (items) => items[Math.floor(Math.random() * items.length)];
const speed = clamp(Number(CONFIG.animationSpeed) || 1, 0.35, 3);
const particleCount = clamp(Math.round(CONFIG.particleCount) || 0, 0, 84);
const yesGrowth = clamp(Number(CONFIG.yesGrowth) || 0, 0, 0.3);
const maxDodges = clamp(Math.round(CONFIG.maxNoDodges) || 0, 0, 6);
const rejectionEndpoint = CONFIG.rejectionEndpoint.trim();
const rejectionHint = rejectionEndpoint
  ? "Optional. Sending shares your reason with the letter’s sender via Formspree."
  : rejectionNote.textContent;

const dodgeMessages = ["Oops!", "Try again!", "Catch me!", "Hehe~"];
const pastel = ["#ff4785", "#ff97b9", "#ffbf7a", "#b88de1", "#83d4ba", "#f7d365"];

let phase = "inbox";
let transition = new AbortController();
let dodgeCount = 0;
let chaseStopped = false;
let dodgeReadyAt = 0;
let chosenAnchor = null;
let pointerFrame = 0;
let latestPointer;
let lastNoPointer = "";

document.documentElement.style.setProperty("--tempo", 1 / speed);
byId("letter-message").textContent = CONFIG.letterMessage;
letterHeading.textContent = CONFIG.question;
if (rejectionEndpoint) rejectionSubmit.textContent = "Send";

const recipient = CONFIG.recipientName.trim();
const sender = CONFIG.senderName.trim();

if (recipient) {
  const inboxRecipient = byId("inbox-recipient");
  const greeting = byId("letter-recipient");
  inboxRecipient.textContent = `To ${recipient}`;
  greeting.textContent = `Dear ${recipient},`;
  inboxRecipient.hidden = false;
  greeting.hidden = false;
}

if (sender) {
  const signature = byId("letter-signature");
  signature.textContent = `With love, ${sender} ♡`;
  signature.hidden = false;
}

/* Satu sinyal per adegan membatalkan animasi saat surat ditutup atau diulang. */
function beginTransition(nextPhase) {
  transition.abort();
  transition = new AbortController();
  phase = nextPhase;
  return transition.signal;
}

function playMotion(element, keyframes, timing, signal) {
  if (signal.aborted) return Promise.resolve(false);

  const animation = element.animate(keyframes, {
    ...timing,
    duration: timing.duration / speed,
    delay: (timing.delay ?? 0) / speed,
  });
  const cancel = () => animation.cancel();
  signal.addEventListener("abort", cancel, { once: true });

  return animation.finished.then(() => true, () => false).finally(() => {
    signal.removeEventListener("abort", cancel);
  });
}

/* Partikel hanya dibuat saat dibutuhkan dan dihapus ketika animasi selesai. */
function spawnParticle(kind, x, y, size, color, keyframes, timing, signal) {
  const particle = document.createElement("i");
  particle.className = `particle particle--${kind}`;
  particle.style.left = `${x}px`;
  particle.style.top = `${y}px`;
  particle.style.setProperty("--size", `${size}px`);
  particle.style.setProperty("--color", color);
  effects.append(particle);

  void playMotion(particle, keyframes, timing, signal).then(() => particle.remove());
}

function sparkleBurst(x, y, count, spread, signal) {
  for (let index = 0; index < count; index += 1) {
    const angle = (index / count) * Math.PI * 2 + randomBetween(-0.16, 0.16);
    const distance = spread * randomBetween(0.45, 1);
    const dx = Math.cos(angle) * distance;
    const dy = Math.sin(angle) * distance;
    const size = randomBetween(7, 17);

    spawnParticle("sparkle", x - size / 2, y - size / 2, size, randomItem(pastel), [
      { transform: "translate3d(0, 0, 0) scale(.2)", opacity: 0 },
      { transform: `translate3d(${dx * 0.6}px, ${dy * 0.6}px, 0) scale(1.2)`, opacity: 1, offset: 0.3 },
      { transform: `translate3d(${dx}px, ${dy}px, 0) scale(.3)`, opacity: 0 },
    ], { duration: randomBetween(510, 800), easing: "ease-out" }, signal);
  }
}

function celebrate(signal) {
  const width = effects.clientWidth;
  const height = effects.clientHeight;
  const count = width < 540 ? Math.round(particleCount * 0.68) : particleCount;
  const burstCount = Math.round(count * 0.22);
  const heart = byId("big-heart").getBoundingClientRect();
  sparkleBurst(heart.x + heart.width / 2, heart.y + heart.height / 2, burstCount, 112, signal);

  for (let index = 0; index < count - burstCount; index += 1) {
    const isHeart = index % 3 === 0;
    const size = isHeart ? randomBetween(11, 22) : randomBetween(5, 12);
    const x = randomBetween(0, width);
    const drift = randomBetween(-115, 115);
    const spin = randomBetween(-330, 330);

    spawnParticle(isHeart ? "heart" : "confetti", x, -size, size, randomItem(pastel), [
      { transform: "translate3d(0, 0, 0) rotate(0deg)", opacity: 0 },
      { opacity: 0.95, offset: 0.13 },
      { transform: `translate3d(${drift * 0.4}px, ${height * 0.57}px, 0) rotate(${spin * 0.56}deg)`, opacity: 0.85, offset: 0.58 },
      { transform: `translate3d(${drift}px, ${height + size * 2}px, 0) rotate(${spin}deg)`, opacity: 0 },
    ], { duration: randomBetween(2000, 3500), delay: randomBetween(0, 700), easing: "linear" }, signal);
  }
}

/* Urutan buka surat: Cupid, segel, lipatan, kertas, lalu perubahan bentuk. */
async function deliverArrow(signal) {
  const sealRect = seal.getBoundingClientRect();
  const x = sealRect.x + sealRect.width / 2;
  const y = sealRect.y + sealRect.height / 2;
  const startX = Math.max(12, x - Math.min(260, effects.clientWidth * 0.39));
  const startY = Math.max(16, y - Math.min(127, effects.clientHeight * 0.21));
  const angle = Math.atan2(y - startY, x - startX) * 180 / Math.PI;
  const arrowTransform = (px, py) => `translate3d(${px}px, ${py}px, 0) rotate(${angle}deg)`;

  const arrow = document.createElement("img");
  arrow.className = "cupid-arrow";
  arrow.src = "assets/images/cupid-arrow.svg";
  arrow.alt = "";
  arrow.style.transform = arrowTransform(x, y);
  effects.append(arrow);

  try {
    const impact = await playMotion(arrow, [
      { transform: arrowTransform(startX, startY), opacity: 0 },
      { opacity: 1, offset: 0.22 },
      { transform: arrowTransform(x, y), opacity: 1 },
    ], { duration: 475, easing: "cubic-bezier(.25,.1,.37,1)" }, signal);

    if (!impact || signal.aborted) return;

    if (!reducedMotion.matches) {
      sparkleBurst(x, y, Math.min(13, particleCount), 75, signal);
    }

    await Promise.all([
      playMotion(arrow, [
        { transform: arrowTransform(x, y), opacity: 1 },
        { transform: arrowTransform(x + 12, y + 9), opacity: 0 },
      ], { duration: 185, easing: "ease-out" }, signal),
      playMotion(seal, [
        { transform: "translate(-50%, -50%) scale(1)", opacity: 1 },
        { transform: "translate(-50%, -50%) scale(1.35)", opacity: 1, offset: 0.34 },
        { transform: "translate(-50%, -50%) scale(.18) rotate(16deg)", opacity: 0 },
      ], { duration: 185, easing: "ease-out" }, signal),
    ]);

    if (!signal.aborted) inbox.classList.add("is-unsealed");
  } finally {
    arrow.remove();
  }
}

async function liftPaper(signal) {
  inbox.classList.add("is-unfolded");
  const unfolded = await playMotion(flap, [
    { transform: "perspective(520px) rotateX(0deg)", zIndex: 5 },
    { transform: "perspective(520px) rotateX(88deg)", zIndex: 5, offset: 0.49 },
    { transform: "perspective(520px) rotateX(92deg)", zIndex: 2, offset: 0.51 },
    { transform: "perspective(520px) rotateX(180deg)", zIndex: 2 },
  ], { duration: 440, easing: "cubic-bezier(.44,.08,.23,1)" }, signal);

  if (!unfolded || signal.aborted) return;

  inbox.classList.add("is-lifted");
  await playMotion(paper, [
    { transform: "translateY(0)" },
    { transform: "translateY(-82%)" },
  ], { duration: 465, easing: "cubic-bezier(.27,.68,.38,1)" }, signal);
}

async function fadeBetween(outgoing, incoming, signal) {
  const gentle = reducedMotion.matches;
  outgoing.inert = true;
  outgoing.classList.add("is-leaving");
  incoming.hidden = false;

  await Promise.all([
    playMotion(outgoing, gentle ?
      [{ opacity: 1 }, { opacity: 0 }] :
      [{ opacity: 1, transform: "translateY(0)" }, { opacity: 0, transform: "translateY(-8px)" }],
    { duration: gentle ? 125 : 260, easing: "ease-out" }, signal),
    playMotion(incoming, gentle ?
      [{ opacity: 0 }, { opacity: 1 }] :
      [{ opacity: 0, transform: "translateY(14px)" }, { opacity: 1, transform: "translateY(0)" }],
    { duration: gentle ? 125 : 385, easing: "cubic-bezier(.19,.7,.28,1)" }, signal),
  ]);

  if (signal.aborted) return false;
  outgoing.hidden = true;
  outgoing.classList.remove("is-leaving");
  incoming.inert = false;
  return true;
}

async function expandPaperIntoLetter(signal) {
  const source = paper.getBoundingClientRect();
  letter.hidden = false;
  const target = letter.getBoundingClientRect();
  const dx = source.left - target.left;
  const dy = source.top - target.top;
  const scaleX = source.width / target.width;
  const scaleY = source.height / target.height;

  const cover = paper.cloneNode(true);
  cover.removeAttribute("id");
  cover.className = "paper morph-paper";
  cover.setAttribute("aria-hidden", "true");
  letter.append(cover);
  inbox.inert = true;
  inbox.classList.add("is-morphing-out", "is-leaving");

  try {
    await Promise.all([
      playMotion(letter, [
        { transform: `translate(${dx}px, ${dy}px) scale(${scaleX}, ${scaleY})` },
        { transform: "translate(0, 0) scale(1)" },
      ], { duration: 675, easing: "cubic-bezier(.2,.75,.23,1)" }, signal),
      playMotion(cover, [
        { opacity: 1 },
        { opacity: 1, offset: 0.27 },
        { opacity: 0 },
      ], { duration: 630, easing: "ease-in-out" }, signal),
      playMotion(inbox, [
        { opacity: 1 },
        { opacity: 0 },
      ], { duration: 490, easing: "ease-out" }, signal),
    ]);

    if (!signal.aborted) {
      inbox.hidden = true;
      letter.inert = false;
    }
  } finally {
    cover.remove();
  }
}

function typeLetter(signal) {
  const message = CONFIG.letterMessage;
  if (reducedMotion.matches || !message) {
    messageLine.classList.remove("is-typing");
    return Promise.resolve();
  }

  const characters = typeof Intl.Segmenter === "function"
    ? Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(message), ({ segment }) => segment)
    : Array.from(message);
  const interval = Math.min(31, 3800 / characters.length) / speed;
  const startedAt = performance.now();

  return new Promise((resolve) => {
    let frame = 0;
    let visible = -1;

    function finish() {
      cancelAnimationFrame(frame);
      signal.removeEventListener("abort", finish);
      messageLine.classList.remove("is-typing");
      typedMessage.textContent = "";
      resolve();
    }

    function tick(now) {
      const next = Math.floor((now - startedAt) / interval);
      if (next >= characters.length || reducedMotion.matches) {
        finish();
        return;
      }
      if (visible !== next) {
        visible = next;
        typedMessage.textContent = characters.slice(0, visible).join("");
      }
      frame = requestAnimationFrame(tick);
    }

    signal.addEventListener("abort", finish, { once: true });
    frame = requestAnimationFrame(tick);
  });
}

async function openLetter() {
  if (phase !== "inbox") return;

  const signal = beginTransition("opening");
  openButton.disabled = true;
  inbox.classList.add("is-opening");

  if (!reducedMotion.matches) {
    await deliverArrow(signal);
    if (signal.aborted) return;
    if (!reducedMotion.matches) await liftPaper(signal);
    if (signal.aborted) return;
  }

  if (!reducedMotion.matches && CONFIG.letterMessage) {
    messageLine.classList.add("is-typing");
  }

  if (reducedMotion.matches) {
    await fadeBetween(inbox, letter, signal);
  } else {
    await expandPaperIntoLetter(signal);
  }
  if (signal.aborted) return;

  phase = "typing";
  await typeLetter(signal);
  if (signal.aborted) return;

  phase = "letter";
  letter.classList.add("is-ready");
  letterPrompt.inert = false;
  stillButton.hidden = maxDodges === 0 || reducedMotion.matches;
  updateChoicePositions();
  letterHeading.focus({ preventScroll: true });

  if (!reducedMotion.matches) {
    void playMotion(letterPrompt, [
      { opacity: 0, transform: "translateY(8px)" },
      { opacity: 1, transform: "translateY(0)" },
    ], { duration: 330, easing: "ease-out" }, signal);
  }
}

/* NO membuka dialog opsional sebelum menampilkan hasil penolakan. */
function openRejection() {
  if (phase !== "letter") return;

  const signal = beginTransition("rejection");
  rejectionNote.textContent = rejectionHint;
  rejectionDialog.showModal();
  rejectionDialog.scrollTop = 0;

  const gentle = reducedMotion.matches;
  void playMotion(rejectionDialog, gentle ?
    [{ opacity: 0 }, { opacity: 1 }] : [
      { opacity: 0, transform: "translateY(13px) scale(.86)" },
      { opacity: 1, transform: "translateY(-3px) scale(1.035)", offset: 0.68 },
      { opacity: 1, transform: "translateY(0) scale(1)" },
    ], { duration: gentle ? 125 : 370, easing: "cubic-bezier(.2,.69,.31,1)" }, signal);
}

async function closeRejection(reason = "") {
  if (phase !== "rejection") return;

  const { opacity, transform } = getComputedStyle(rejectionDialog);
  const signal = beginTransition("closing-rejection");
  rejectionDialog.classList.add("is-closing");

  await playMotion(rejectionDialog, [
    { opacity, transform },
    { opacity: 0, transform },
  ], { duration: reducedMotion.matches ? 125 : 230, easing: "ease-out" }, signal);
  if (signal.aborted) return;

  rejectionDialog.close();
  rejectionDialog.classList.remove("is-closing");
  rejectionForm.reset();
  await answerLetter(false, reason);
}

async function answerLetter(accepted, reason = "") {
  if (phase !== (accepted ? "letter" : "closing-rejection")) return;

  const signal = beginTransition("answering");
  result.dataset.outcome = accepted ? "yes" : "no";
  resultHeading.textContent = accepted ? CONFIG.celebrationText : "That’s okay ♡";
  resultMessage.hidden = accepted;
  resultMessage.textContent = "Thanks for opening my little letter.";
  if (reason) {
    resultMessage.textContent = rejectionEndpoint ? "Thanks! Your reason was sent." : "Thanks for sharing your reason.";
  }
  resultReason.textContent = reason;
  resultReason.hidden = !reason;
  replayButton.textContent = accepted ? "Play again" : "Back to inbox";

  const reveal = fadeBetween(letter, result, signal);
  if (accepted && !reducedMotion.matches) {
    celebrate(signal);
    void playMotion(resultHeading, [
      { transform: "scale(.67)", opacity: 0 },
      { transform: "scale(1.075)", opacity: 1, offset: 0.68 },
      { transform: "scale(1)", opacity: 1 },
    ], { duration: 535, easing: "cubic-bezier(.21,.64,.4,1)" }, signal);
  }

  if (!await reveal) return;
  phase = "result";
  resultHeading.focus({ preventScroll: true });
}

async function backToInbox() {
  if (phase === "inbox" || phase === "resetting") return;

  const signal = beginTransition("resetting");
  const outgoing = !result.hidden ? result : !letter.hidden ? letter : null;
  effects.replaceChildren();
  inbox.classList.remove("is-opening", "is-unsealed", "is-unfolded", "is-lifted", "is-morphing-out", "is-leaving");

  if (outgoing === result) {
    letter.hidden = true;
    letter.inert = true;
  }

  if (outgoing) {
    await fadeBetween(outgoing, inbox, signal);
  } else {
    inbox.hidden = false;
    inbox.inert = false;
  }

  letter.classList.remove("is-ready", "is-leaving");
  messageLine.classList.remove("is-typing");
  letterPrompt.inert = true;
  resetChoices();
  resultReason.textContent = "";
  resultReason.hidden = true;

  phase = "inbox";
  openButton.disabled = false;
  openButton.focus({ preventScroll: true });
}

/* Jalur NO punya batas sendiri, sehingga tombol tidak bisa menabrak YES atau teks. */
const anchors = [
  [-1, -1], [0, -1], [1, -1],
  [-1, 0],           [1, 0],
  [-1, 1],  [0, 1],  [1, 1],
];

function canDodge() {
  return phase === "letter" && !reducedMotion.matches && !chaseStopped && dodgeCount < maxDodges;
}

function getNoGeometry(insideViewport) {
  const lane = noLane.getBoundingClientRect();
  const halfWidth = noButton.offsetWidth / 2;
  const halfHeight = noButton.offsetHeight / 2;
  const pad = 7;
  const viewport = window.visualViewport;
  const viewX = viewport?.offsetLeft ?? 0;
  const viewY = viewport?.offsetTop ?? 0;

  const left = (insideViewport ? Math.max(lane.left, viewX) : lane.left) + halfWidth + pad;
  const right = (insideViewport ? Math.min(lane.right, viewX + (viewport?.width ?? innerWidth)) : lane.right) - halfWidth - pad;
  const top = (insideViewport ? Math.max(lane.top, viewY) : lane.top) + halfHeight + pad;
  const bottom = (insideViewport ? Math.min(lane.bottom, viewY + (viewport?.height ?? innerHeight)) : lane.bottom) - halfHeight - pad;

  if (left > right || top > bottom) return null;
  return { left, right, top, bottom, halfWidth, halfHeight, originX: lane.x + lane.width / 2, originY: lane.y + lane.height / 2 };
}

function getAnchorPosition(anchor, geometry) {
  return {
    x: geometry.left + (geometry.right - geometry.left) * (anchor[0] + 1) / 2,
    y: geometry.top + (geometry.bottom - geometry.top) * (anchor[1] + 1) / 2,
  };
}

function positionNo(position, geometry) {
  noDrift.style.setProperty("--dodge-x", `${position.x - geometry.originX}px`);
  noDrift.style.setProperty("--dodge-y", `${position.y - geometry.originY}px`);
}

function scaleYes() {
  const width = yesButton.offsetWidth;
  const height = yesButton.offsetHeight;
  if (!width || !height) return;

  const room = Math.min((yesLane.clientWidth - 12) / width, (yesLane.clientHeight - 16) / height);
  const limit = clamp(room / 1.035, 1, 1.31);
  yesScale.style.setProperty("--yes-scale", Math.min(1 + yesGrowth * dodgeCount, limit));
}

function updateChoicePositions() {
  if (phase !== "letter") return;
  const geometry = getNoGeometry(false);
  if (chosenAnchor && geometry) positionNo(getAnchorPosition(chosenAnchor, geometry), geometry);
  scaleYes();
}

function dodgeNo(pointerX, pointerY) {
  const now = performance.now();
  if (!canDodge() || now < dodgeReadyAt || noButton.matches(":focus-visible")) return false;

  const geometry = getNoGeometry(true);
  if (!geometry) return false;

  const current = noButton.getBoundingClientRect();
  const centerX = current.x + current.width / 2;
  const centerY = current.y + current.height / 2;
  const candidates = anchors.map((anchor) => ({ anchor, ...getAnchorPosition(anchor, geometry) }))
    .filter(({ anchor, x, y }) => anchor !== chosenAnchor && Math.hypot(x - centerX, y - centerY) >= 15);
  if (candidates.length === 0) return false;

  const awayFromPointer = candidates.filter(({ x, y }) => (
    Math.abs(pointerX - x) > geometry.halfWidth + 5 || Math.abs(pointerY - y) > geometry.halfHeight + 5
  ));
  const pool = awayFromPointer.length ? awayFromPointer : candidates.sort((first, second) =>
    Math.hypot(second.x - pointerX, second.y - pointerY) - Math.hypot(first.x - pointerX, first.y - pointerY)
  ).slice(0, 2);
  const destination = randomItem(pool);

  chosenAnchor = destination.anchor;
  dodgeReadyAt = now + Math.max(245, 360 / speed);
  dodgeCount += 1;
  positionNo(destination, geometry);
  scaleYes();

  const exhausted = dodgeCount >= maxDodges;
  feedback.textContent = exhausted ? "Caught me!" : dodgeMessages[(dodgeCount - 1) % dodgeMessages.length];
  stillButton.hidden = exhausted;
  return true;
}

function resetChoices() {
  cancelAnimationFrame(pointerFrame);
  pointerFrame = 0;
  dodgeCount = 0;
  chaseStopped = false;
  dodgeReadyAt = 0;
  chosenAnchor = null;
  lastNoPointer = "";
  noDrift.style.removeProperty("--dodge-x");
  noDrift.style.removeProperty("--dodge-y");
  yesScale.style.removeProperty("--yes-scale");
  feedback.textContent = "";
  stillButton.hidden = true;
}

/* Hover untuk mouse, tap untuk layar sentuh, dan aktivasi langsung lewat keyboard. */
choices.addEventListener("pointermove", (event) => {
  if (event.pointerType !== "mouse" || event.buttons || !canDodge()) return;

  latestPointer = { x: event.clientX, y: event.clientY };
  if (pointerFrame) return;

  pointerFrame = requestAnimationFrame(() => {
    pointerFrame = 0;
    if (!canDodge()) return;

    const { x, y } = latestPointer;
    const rect = noButton.getBoundingClientRect();
    const dx = Math.max(0, rect.left - x, x - rect.right);
    const dy = Math.max(0, rect.top - y, y - rect.bottom);
    if (Math.hypot(dx, dy) <= 23) dodgeNo(x, y);
  });
}, { passive: true });

noButton.addEventListener("pointerdown", (event) => {
  lastNoPointer = event.pointerType;
});

noButton.addEventListener("click", (event) => {
  const touch = event.pointerType === "touch" || (!event.pointerType && lastNoPointer === "touch");
  if (event.detail > 0 && touch && dodgeNo(event.clientX, event.clientY)) return;
  openRejection();
});

rejectionForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (phase !== "rejection" || rejectionSubmit.disabled) return;

  const reason = rejectionReason.value.trim();
  if (!reason || !rejectionEndpoint) {
    await closeRejection(reason);
    return;
  }

  rejectionSubmit.disabled = true;
  rejectionReason.readOnly = true;
  rejectionDismissButtons.forEach((button) => { button.disabled = true; });
  rejectionNote.textContent = "Sending your reason…";

  const request = new AbortController();
  const timeout = setTimeout(() => request.abort(), 10000);

  try {
    const response = await fetch(rejectionEndpoint, {
      method: "POST",
      headers: { Accept: "application/json" },
      body: new URLSearchParams({ reason }),
      signal: request.signal,
      redirect: "error",
    });
    if (!response.ok) throw new Error("Formspree rejected the submission.");
  } catch {
    rejectionNote.textContent = "Couldn’t confirm it was sent. Try again or choose Skip.";
    return;
  } finally {
    clearTimeout(timeout);
    rejectionSubmit.disabled = false;
    rejectionReason.readOnly = false;
    rejectionDismissButtons.forEach((button) => { button.disabled = false; });
  }

  await closeRejection(reason);
});

rejectionDismissButtons.forEach((button) => {
  button.addEventListener("click", () => closeRejection());
});

rejectionDialog.addEventListener("cancel", (event) => {
  event.preventDefault();
  if (!rejectionSubmit.disabled) void closeRejection();
});

stillButton.addEventListener("click", () => {
  chaseStopped = true;
  feedback.textContent = "";
  stillButton.hidden = true;
  noButton.focus({ preventScroll: true });
});

const choiceObserver = new ResizeObserver(updateChoicePositions);
choiceObserver.observe(choices);
choiceObserver.observe(yesButton);
choiceObserver.observe(noButton);

reducedMotion.addEventListener("change", () => {
  if (phase === "letter") {
    stillButton.hidden = !canDodge();
    if (reducedMotion.matches) {
      chosenAnchor = null;
      noDrift.style.removeProperty("--dodge-x");
      noDrift.style.removeProperty("--dodge-y");
    }
  }
  if (reducedMotion.matches) {
    effects.querySelectorAll(".particle").forEach((particle) => {
      particle.getAnimations().forEach((animation) => animation.cancel());
      particle.remove();
    });
  }
});

openButton.addEventListener("click", openLetter);
yesButton.addEventListener("click", () => answerLetter(true));
document.querySelectorAll("[data-back-to-inbox]").forEach((button) => {
  button.addEventListener("click", backToInbox);
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !rejectionDialog.open && phase !== "inbox" && phase !== "resetting") {
    event.preventDefault();
    void backToInbox();
  }
});

/* Audio lokal opsional dimulai hanya setelah pengguna menekan tombol musik. */
if (CONFIG.music.file) {
  const music = byId("music");
  const musicToggle = byId("music-toggle");
  const musicLabel = byId("music-label");

  function showMusicState() {
    musicToggle.setAttribute("aria-pressed", String(!music.paused));
    musicLabel.textContent = music.paused ? "Music off" : "Music on";
  }

  function showMusicError() {
    musicToggle.setAttribute("aria-pressed", "false");
    musicLabel.textContent = "Music unavailable";
    musicToggle.disabled = true;
  }

  music.volume = clamp(Number(CONFIG.music.volume) || 0, 0, 1);
  music.src = CONFIG.music.file;
  musicToggle.hidden = false;
  music.addEventListener("play", showMusicState);
  music.addEventListener("pause", showMusicState);
  music.addEventListener("error", showMusicError);

  musicToggle.addEventListener("click", () => {
    if (!music.paused) {
      music.pause();
      return;
    }

    void music.play().catch((error) => {
      if (error.name !== "AbortError") showMusicError();
    });
  });
}

