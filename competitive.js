"use strict";

const endpoint = "https://jmsxcnckfnftrvzwbsba.supabase.co/functions/v1/competitive-game";
const publishable = "sb_publishable_7m5k-3hU5AwSlHLxtyQqIw_XAy2ftRL";
const sessionKey = "unfilteredCompetitiveSession";
const $ = id => document.getElementById(id);
const query = new URLSearchParams(location.search);
const deckNames = {
  gettingToKnowYou:"Getting to Know You", friendship:"Friendship", funny:"Funny",
  deep:"Deep & Honest", daring:"Daring", dareMe:"Dare Me", wouldYouRather:"Would You Rather",
  relationshipAndCompatibility:"Relationship & Compatibility", deepAndEmotional:"Deep & Emotional",
  passionAndIntimacy:"Passion & Intimacy", secretsAndConfessions:"Secrets & Confessions",
  daringDesires:"Daring Desires", chaos:"Chaos Deck", kinky:"Kinky Deck",
  readMyMind:"Read My Mind", theVerdict:"The Verdict", loveInAction:"Love in Action",
};
const modes = new Set(["friends", "lovers"]);
if (modes.has(query.get("mode"))) $("mode").value = query.get("mode");
if (/^[A-Z0-9]{6}$/.test(query.get("code") || "")) $("code").value = query.get("code");
let session;
try { session = JSON.parse(localStorage.getItem(sessionKey)); }
catch { session = null; }
let game = null;
let stageKey = null;
let busy = false;
let statusRequest = null;
let offset = 0;
let recorder = null;
let recording = null;
let plotShown = new Set();
let lastChat = 0;
let seenAchievement = null;
let fieldCount = 0;
let compact = localStorage.getItem("unfilteredCompetitiveCompact") === "1";

function node(tag, content, parent, className) {
  const el = document.createElement(tag);
  if (content !== undefined) el.textContent = content;
  if (className) el.className = className;
  if (parent) parent.append(el);
  return el;
}

function button(parent, text, run, className) {
  const el = node("button", text, parent, className);
  el.type = "button";
  el.addEventListener("click", () => run(el));
  return el;
}

function player(p) {
  return game.players[p]?.name || `Player ${p + 1}`;
}

function actionButton(parent, text, action, extra, className) {
  return button(parent, text, () => perform(action, extra), className);
}

async function request(action, data = {}, keepalive = false) {
  const r = await fetch(endpoint, {
    method:"POST", keepalive, cache:"no-store",
    headers:{"Content-Type":"application/json", apikey:publishable},
    body:JSON.stringify({code:session.code, token:session.token, epoch:game?.epoch, action, ...data}),
    signal:keepalive ? undefined : AbortSignal.timeout(11000),
  });
  const result = await r.json();
  if (r.status === 404 || r.status === 403) clearSession();
  if (result.players || result.phase === "closed") {
    session.code = result.code || session.code;
    setState(result);
  }
  if (!r.ok) throw new Error(result.error || "Could not reach the game.");
  return result;
}

function clearSession() {
  stopRecorder();
  recording = null;
  localStorage.removeItem(sessionKey);
  session = null;
  game = null;
  stageKey = null;
  $("plot").hidden = true;
  $("chat").open = false;
  seenAchievement = null;
  $("room").hidden = true;
  $("entry").hidden = false;
}

function setState(state) {
  if (state.phase === "closed") {
    clearSession();
    $("notice").textContent = "Room closed.";
    return;
  }
  offset = state.now - Date.now();
  game = state;
  localStorage.setItem(sessionKey, JSON.stringify(session));
  $("entry").hidden = true;
  $("room").hidden = false;
  render();
}

async function perform(action, data = {}, feedback = $("notice")) {
  if (!session) return false;
  if (action === "status") {
    if (busy || statusRequest) return false;
    statusRequest = request(action).catch(error => { $("notice").textContent = error.message; });
    try { await statusRequest; }
    finally { statusRequest = null; }
    return true;
  }
  if (busy) {
    feedback.textContent = "Another action is in progress. Please try again.";
    return false;
  }
  const activeSession = session;
  const epoch = game?.epoch;
  busy = true;
  try {
    if (statusRequest) await statusRequest;
    if (session !== activeSession || game?.epoch !== epoch) {
      feedback.textContent = "The game has moved on. Check the current challenge.";
      return false;
    }
    const result = await request(action, data);
    if (game) feedback.textContent = "";
    return result;
  } catch (error) {
    feedback.textContent = error.message;
    return false;
  } finally { busy = false; }
}

async function enter(action) {
  if (busy) return;
  if (session && game) return;
  const code = $("code").value.trim().toUpperCase();
  if (action === "join" && !/^[A-Z0-9]{6}$/.test(code)) {
    $("notice").textContent = "Enter a six-character room code.";
    return;
  }
  session = {token:crypto.randomUUID(), code:action === "join" ? code : ""};
  const ok = await perform(action, {mode:$("mode").value, name:$("name").value});
  if (!ok && !game) clearSession();
}

function renderBoard() {
  const board = $("board");
  board.className = "card" + (compact ? " compact" : "") + (game.sudden ? " sudden" : game.round === 20 ? " final" : "");
  board.replaceChildren();
  const title = game.sudden ? `Sudden Death · ${game.sudden}/10`
    : game.round === 20 ? "FINAL ROUND. NO MORE HIDING."
      : game.round ? `Round ${game.round} of 20` : "Competitive lobby";
  node("h2", title, board);
  const grid = node("div", undefined, board, "scores");
  const scores = game.stats.map(p => p.score);
  for (const p of [0,1]) {
    const box = node("div", undefined, grid, "score");
    node("strong", `${scores[p] > scores[1-p] ? "♛ " : ""}${player(p)}${p === game.you ? " (you)" : ""}`, box);
    node("span", scores.length ? `${scores[p]} points` : game.players[p]?.online ? "Connected" : "Waiting", box);
    if (!compact && scores.length) node("div", `${game.stats[p].skips} skips · ${game.wins[p]} session wins`, box, "muted");
  }
  if (scores.length) {
    const gap = Math.abs(scores[0] - scores[1]);
    node("p", `${gap ? `${gap}-point lead` : "Tied"} · ${Math.max(0,20-game.round)} regular rounds remaining`, board);
  }
}
button($("room"), compact ? "Expand scoreboard" : "Compact scoreboard", el => {
  compact = !compact;
  localStorage.setItem("unfilteredCompetitiveCompact", compact ? "1" : "0");
  el.textContent = compact ? "Expand scoreboard" : "Compact scoreboard";
  renderBoard();
}).id = "compactControl";

function clock(parent) { node("p", "", parent).id = "clock"; }

function showLobby(stage) {
  node("h1", `Room ${game.code}`, stage);
  node("p", game.mode === "friends" ? "Friends Mode" : "Lovers Mode", stage, "muted");
  button(stage, "Copy invite link", async el => {
    const link = new URL(location.pathname, location.href);
    link.searchParams.set("code", game.code);
    try {
      await navigator.clipboard.writeText(link.href);
      el.textContent = "Invite copied";
    } catch { $("notice").textContent = `Share room code ${game.code}.`; }
  });
  for (const p of [0,1]) node("p", `${player(p)} · ${game.ready[p] ? "Ready" : game.players[p]?.online ? "Connected" : "Waiting"}`, stage);
  if (game.phase === "countdown") {
    node("div", "VS", stage, "vs");
    clock(stage);
  }
  actionButton(stage, game.ready[game.you] ? "Unready" : "Ready", "ready", {value:!game.ready[game.you]}, "primary");
}

function showDecks(stage) {
  node("h2", game.chooser === game.you ? "Choose the next deck" : `${player(game.chooser)} is choosing a deck`, stage);
  if (game.chooser !== game.you) return;
  const decks = window.UNFILTERED_QUESTIONS[game.mode];
  for (const deck of Object.keys(decks)) {
    if (deck === game.lastDeck) continue;
    if (deck === "dareMe") {
      const section = node("details", undefined, stage);
      node("summary", "Dare Me", section);
      for (const level of Object.keys(decks.dareMe)) {
        actionButton(section, level[0].toUpperCase()+level.slice(1), "deck", {deck,difficulty:level});
      }
    } else actionButton(stage, deckNames[deck] || deck, "deck", {deck});
  }
}

function input(parent, label, type = "text") {
  const element = node("label", label, parent);
  const field = node(type === "textarea" ? "textarea" : "input", undefined, element);
  field.id = "game-field-" + ++fieldCount;
  element.htmlFor = field.id;
  return field;
}

function choose(parent, label, values) {
  const field = node("label", label, parent);
  const select = node("select", undefined, field);
  select.id = "game-field-" + ++fieldCount;
  field.htmlFor = select.id;
  for (const [value, label] of values) node("option", label, select).value = value;
  return select;
}

function showBinaryChoice(form, label, name) {
  const group = node("fieldset", undefined, form);
  node("legend", label, group);
  for (const [value, caption] of [["A", "A · First option"], ["B", "B · Second option"]]) {
    const option = node("label", undefined, group);
    const radio = node("input", undefined, option);
    radio.type = "radio";
    radio.name = name;
    radio.value = value;
    radio.required = true;
    Object.assign(radio.style, {
      display: "inline-block", width: "1.25rem", minHeight: "0",
      margin: "0 .65rem 0 0", verticalAlign: "middle",
    });
    node("span", caption, option);
  }
}

function showAnswer(stage) {
  clock(stage);
  if (game.locked?.[game.you]) {
    node("p", "Answer locked. Waiting for your opponent.", stage);
    return;
  }
  const form = node("form", undefined, stage);
  const binary = game.deck === "wouldYouRather";
  const prediction = binary || game.deck === "readMyMind";
  let answer;
  let guess;
  if (binary) {
    showBinaryChoice(form, "Your choice", "answer");
    showBinaryChoice(form, "Your prediction of their choice", "guess");
  } else {
    answer = input(form, game.deck === "theVerdict" ? "State and defend your opinion" : "Your answer", "textarea");
    answer.required = true;
    answer.maxLength = 800;
    if (prediction) {
      guess = input(form, "Your prediction");
      guess.required = true;
      guess.maxLength = 400;
      node("p", "Use a short answer. The prediction must match the opponent’s wording, ignoring case and extra spaces.", form, "muted");
    }
  }
  node("button", "Lock " + (prediction ? "answer and prediction" : "answer"), form, "primary");
  form.addEventListener("submit", event => {
    event.preventDefault();
    const fields = binary ? new FormData(form) : null;
    perform("answer", {
      answer: binary ? fields.get("answer") : answer.value,
      guess: binary ? fields.get("guess") : guess?.value,
    });
  });
  actionButton(stage, "Skip prompt", "skip");
}

function stopRecorder() {
  if (recorder && recorder.state !== "inactive") recorder.stop();
}

async function readMedia(file, kind) {
  if (file && kind === "photo" && file.size > 2000000 && /^image\/(jpeg|png|webp)$/.test(file.type)) {
    const img = await createImageBitmap(file);
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 1400 / Math.max(img.width, img.height));
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
    img.close();
    file = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", .82));
  }
  if (!file) throw new Error("Choose a file before marking the challenge complete.");
  if (file.size > 2000000) throw new Error(kind === "photo" ? "Choose a smaller photo." : "Choose a recording under 2 MB.");
  const mime = file.type.split(";")[0];
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read the selected proof."));
    reader.onload = () => resolve({kind, mime, base64:String(reader.result).split(",")[1]});
    reader.readAsDataURL(file);
  });
}

function showProofForm(stage) {
  const form = node("form", undefined, stage);
  const type = choose(form, "Completion proof", [["none","Mark complete without proof"],["text","Text"],["voice","Voice memo"],["photo","Photo"],["video","Video"]]);
  const fields = node("div", undefined, form);
  let proofInput;
  function renderFields() {
    stopRecorder();
    recording = null;
    proofInput = null;
    fields.replaceChildren();
    if (type.value === "text") {
      proofInput = input(fields, "Proof text", "textarea");
      proofInput.required = true;
      proofInput.maxLength = 2000;
    }
    if (["voice","photo","video"].includes(type.value)) {
      proofInput = input(fields, {photo:"Choose a saved photo", video:"Choose a saved video under 2 MB", voice:"Choose an audio file under 2 MB"}[type.value]);
      proofInput.type = "file";
      proofInput.accept = {voice:"audio/*",photo:"image/jpeg,image/png,image/webp",video:"video/mp4,video/webm,video/3gpp"}[type.value];
      const selected = node("p", "", fields, "muted");
      selected.setAttribute("role", "status");
      proofInput.addEventListener("change", () => {
        const file = proofInput.files[0];
        selected.textContent = file ? `Selected: ${file.name}` : "";
      });
    }
    if (type.value === "voice" && navigator.mediaDevices?.getUserMedia && window.MediaRecorder) {
      button(fields, "Record voice memo", async el => {
        if (recorder?.state === "recording") { stopRecorder(); return; }
        const epoch = game.epoch;
        try {
          const stream = await navigator.mediaDevices.getUserMedia({audio:true});
          if (!game || game.epoch !== epoch || !el.isConnected) {
            stream.getTracks().forEach(track => track.stop());
            return;
          }
          const parts = [];
          const capture = new MediaRecorder(stream);
          recorder = capture;
          capture.ondataavailable = event => { if (event.data.size) parts.push(event.data); };
          capture.onstop = () => {
            stream.getTracks().forEach(track => track.stop());
            if (!el.isConnected) return;
            recording = new Blob(parts, {type:capture.mimeType});
            el.textContent = "Record again";
            $("notice").textContent = "Voice memo ready. Mark complete to submit it for review.";
          };
          capture.start();
          el.textContent = "Stop recording";
        } catch { $("notice").textContent = "Microphone unavailable. You can upload an audio file."; }
      });
    }
  }
  type.addEventListener("change", renderFields);
  const submit = node("button", "Mark challenge complete", form, "primary");
  const feedback = node("p", "", form);
  feedback.setAttribute("role", "status");
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (submit.disabled) return;
    if (recorder?.state === "recording") {
      feedback.textContent = "Stop your recording before submitting.";
      return;
    }
    submit.disabled = true;
    feedback.textContent = "Submitting for review…";
    try {
      const epoch = game.epoch;
      const kind = type.value;
      const proof = kind === "none" ? null : kind === "text" ? {kind, text:proofInput.value}
        : await readMedia(proofInput.files[0] || (kind === "voice" && recording), kind);
      if (game?.epoch === epoch) await perform("complete", {proof}, feedback);
      else $("notice").textContent = "The challenge changed before your proof could be submitted.";
    } catch (error) { feedback.textContent = error.message; }
    finally { submit.disabled = false; }
  });
  actionButton(stage, "Skip and replace prompt", "skip");
  button(stage, "Withdraw without using a skip", () => {
    if (confirm("End this challenge and give up the completion bonus?")) perform("withdraw");
  });
}

async function showProof(container, el) {
  if (el.disabled) return;
  el.disabled = true;
  const feedback = container.querySelector("[role=status]") || node("p", "", container);
  feedback.textContent = "Loading proof…";
  feedback.setAttribute("role", "status");
  const epoch = game.epoch;
  try {
    const result = await perform("proof", {}, feedback);
    if (!result || game?.epoch !== epoch || !container.isConnected) return;
    const {proof} = result;
    if (!proof) {
      feedback.textContent = "Proof is no longer available.";
      return;
    }
    feedback.remove();
    el.remove();
    if (proof.kind === "text") node("p", proof.text, container);
    else {
      const tag = {photo:"img", voice:"audio", video:"video"}[proof.kind];
      const media = node(tag, undefined, container);
      media.controls = true;
      media.playsInline = true;
      media.alt = "Challenge proof";
      media.addEventListener("error", () => node("p", "This browser could not play or display the proof.", container), {once:true});
      media.src = `data:${proof.mime};base64,${proof.base64}`;
    }
  } catch (error) { feedback.textContent = error.message; }
  finally { el.disabled = false; }
}

function showChallenge(stage) {
  node("p", `${player(game.actor)}’s challenge`, stage);
  const actor = game.actor === game.you;
  if (game.phase === "offer") {
    if (actor) {
      actionButton(stage, "Accept challenge", "accept", {}, "primary");
      actionButton(stage, "Skip and replace prompt", "skip");
    } else node("p", "Waiting for your opponent to accept.", stage);
  }
  if (game.phase === "challenge") {
    clock(stage);
    if (actor) showProofForm(stage);
  }
  if (game.phase === "review") {
    clock(stage);
    node("p", game.disputed ? "Review disputed. Discuss in chat while the review window is open."
      : actor ? "Waiting for your opponent’s review." : "Review your opponent’s completion.", stage);
    if (game.proofType) {
      const container = node("div", undefined, stage);
      button(container, "View " + game.proofType + " proof", el => showProof(container, el));
    } else node("p", "Marked complete without proof.", stage);
    if (!actor) {
      actionButton(stage, "Approve completion", "approve", {}, "primary");
      if (!game.disputed) actionButton(stage, "Dispute and discuss", "dispute");
      actionButton(stage, "Decline completion", "reject");
    }
  }
}

function showReveal(stage) {
  node("h2", game.sudden ? "Predictions revealed" : "Round breakdown", stage);
  for (const p of [0,1]) {
    const locked = game.answers?.[p];
    if (locked) {
      node("p", `${player(p)} · ${locked.answer}`, stage);
      if (locked.guess) {
        node("p", `Predicted ${locked.guess} · ${game.correct?.[p] ? "Correct" : "Incorrect"}`, stage, "muted");
      }
    }
  }
  for (const entry of game.breakdown) node("p", `${player(entry.player)} · ${entry.label} · ${entry.points >= 0 ? "+" : ""}${entry.points}`, stage);
  if (!game.breakdown.length && !game.answers?.some(Boolean)) node("p", "Round closed without a scoring result.", stage);
  clock(stage);
  if (!game.ready[game.you]) actionButton(stage, "Ready for next", "next");
}

function showPaused(stage) {
  node("h2", game.paused.kind === "manual" ? "Match paused" : "Waiting for reconnection", stage);
  clock(stage);
  if (game.players.every(p => p?.online)) {
    node("p", "Both players must be Ready to resume.", stage);
    actionButton(stage, game.ready[game.you] ? "Unready" : "Ready to resume", "ready", {value:!game.ready[game.you]}, "primary");
  } else {
    node("p", "Your score and round are saved.", stage);
    const end = actionButton(stage, "End as interrupted", "interrupt");
    end.id = "interrupt";
  }
}

function showResults(stage) {
  const result = game.result;
  const title = result.reason === "draw" ? "Nobody blinked. It’s a draw."
    : result.reason === "interrupted" ? "The showdown was interrupted."
      : result.winner === game.you ? "You came. You saw. You left no survivors."
        : `${player(result.winner)} takes the crown. That’s going to sting.`;
  node("h1", title, stage);
  if (result.reason === "forfeit") node("p", "Victory by forfeit.", stage);
  for (const p of [0,1]) {
    const role = result.winner === null ? "" : result.winner === p ? " · Winner" : " · Runner-up";
    node("h3", player(p) + role, stage);
    node("p", `${result.scores[p]} points · ${result.stats[p].completed} challenges · ${result.stats[p].skips} skips`, stage);
    node("p", `${game.wins[p]} session wins · Streak ${game.streaks[p]} · Best ${game.best[p]}`, stage);
    if (game.achievements[p].length) node("p", game.achievements[p].join(" · "), stage);
    const awards = result.awards.filter(a => a.player === p).map(a => a.name);
    if (awards.length) node("p", awards.join(" · "), stage);
  }
  const history = node("details", undefined, stage);
  node("summary", "Match history", history);
  for (const match of game.history) {
    const outcome = match.winner === null ? match.reason : `${player(match.winner)} won (${match.reason})`;
    node("p", `Match ${match.match} · ${match.scores.join("–")} · ${outcome}`, history);
  }
  actionButton(stage, game.votes[game.you] ? "Cancel rematch vote" : "Play a rematch", "rematch", {value:!game.votes[game.you]}, "primary");
  if (game.votes[1-game.you]) node("p", "Your opponent wants a rematch.", stage);
  button(stage, "End session", () => {
    if (confirm("Close this room and clear its session history for both players?")) perform("close");
  });
  if (result.unlocks.length && seenAchievement !== result.match) {
    seenAchievement = result.match;
    $("achievement").textContent = result.unlocks.map(a => `${player(a.player)} unlocked ${a.name}`).join(" · ");
    setTimeout(() => { $("achievement").textContent = ""; }, 6500);
  }
  const plotKey = game.code + "/" + result.match;
  if (result.unlocks.some(a => a.name === "PLOT TWIST") && !plotShown.has(plotKey)) {
    plotShown.add(plotKey);
    $("plot").hidden = false;
    setTimeout(() => { $("plot").hidden = true; }, 4200);
  }
}

function renderChat() {
  const active = game.match > 0 && !["results","countdown","lobby"].includes(game.phase);
  $("chat").hidden = !active;
  const id = game.chats.at(-1)?.id || 0;
  if (id === lastChat) return;
  lastChat = id;
  const box = $("messages");
  box.replaceChildren();
  for (const entry of game.chats) node("p", `${player(entry.player)} · ${entry.message}`, box);
  $("chatTitle").textContent = "Live chat" + (game.chats.length && !$("chat").open ? " · New message" : "");
  if (!active) $("message").value = "";
  box.scrollTop = box.scrollHeight;
}

function renderTools() {
  const tools = $("tools");
  const key = JSON.stringify([game.phase, game.match, game.votes]);
  if (tools.dataset.key === key) return;
  tools.dataset.key = key;
  tools.replaceChildren();
  if (game.phase === "lobby") actionButton(tools, "Close room", "close");
  if (game.match && !["lobby","countdown","results"].includes(game.phase)) {
    if (game.phase !== "paused") actionButton(tools, game.votes[game.you] ? "Cancel pause request" : "Request pause", "pause", {value:!game.votes[game.you]});
    if (game.phase !== "paused" && game.votes[1-game.you]) node("p", "Your opponent requested a pause.", tools);
    button(tools, "Forfeit match", () => $("forfeitDialog").showModal(), "danger");
  }
}

function render() {
  // Keep inputs and media intact during heartbeat refreshes.
  const key = JSON.stringify([game.epoch, game.ready, game.disputed,
    game.phase === "answer" ? game.locked?.[game.you] : null,
    ["lobby","countdown","paused"].includes(game.phase) ? game.players : null,
    game.phase === "results" ? game.votes : null]);
  const preserve = stageKey === key;
  const scoreKey = JSON.stringify([game.players,game.round,game.sudden,game.stats,game.wins]);
  if ($("board").dataset.key !== scoreKey) {
    $("board").dataset.key = scoreKey;
    renderBoard();
  }
  renderChat();
  renderTools();
  if (preserve) { showTime(); return; }
  stageKey = key;
  const stage = $("stage");
  if (stage.dataset.epoch !== String(game.epoch)) {
    stopRecorder();
    recording = null;
  }
  stage.dataset.epoch = game.epoch;
  stage.replaceChildren();
  if (game.phase === "lobby" || game.phase === "countdown") showLobby(stage);
  if (game.phase === "select") showDecks(stage);
  if (game.phase === "surprise") { node("h2", "SURPRISE ROUND", stage); clock(stage); }
  if (["answer","offer","challenge","review","reveal"].includes(game.phase)) {
    node("h3", (game.surprise ? "Surprise · " : "") + (deckNames[game.deck] || "") + (game.difficulty ? ` · ${game.difficulty}` : ""), stage);
    node("p", game.prompt, stage);
    if (game.phase === "answer") showAnswer(stage);
    else if (game.phase === "reveal") showReveal(stage);
    else showChallenge(stage);
  }
  if (game.phase === "paused") showPaused(stage);
  if (game.phase === "results") showResults(stage);
  showTime();
}

function showTime() {
  if (!game || !$("clock")) return;
  const now = Date.now() + offset;
  const el = $("clock");
  if (game.phase === "paused") {
    if (game.paused.kind !== "disconnect" || game.players.every(p => p?.online)) return;
    const left = Math.max(0, Math.ceil((game.paused.at + 300000 - now) / 1000));
    el.textContent = left ? `Reconnection window · ${Math.floor(left/60)}:${String(left%60).padStart(2,"0")}` : "Keep waiting or end the interrupted match.";
    if ($("interrupt")) $("interrupt").disabled = left > 0;
    return;
  }
  const left = Math.max(0, Math.ceil((game.deadline - now) / 1000));
  if (["answer","challenge"].includes(game.phase)) {
    el.textContent = left > 15 ? `${left - 15}s remaining` : `Grace period · ${left}s`;
  } else if (game.phase === "review") {
    el.textContent = left <= 15 ? `Review closes in ${left}s` : `Review · ${left}s`;
  } else el.textContent = game.phase === "countdown" && !left ? "Synchronizing…" : `${left}s`;
}

$("create").addEventListener("click", () => enter("create"));
$("join").addEventListener("submit", e => { e.preventDefault(); enter("join"); });
$("chatForm").addEventListener("submit", async e => {
  e.preventDefault();
  const input = $("message");
  const message = input.value;
  if (await perform("chat", {message, match:game.match, messageId:crypto.randomUUID()})) {
    if (input.value === message) input.value = "";
  }
});
$("chat").addEventListener("toggle", () => {
  if ($("chat").open) $("chatTitle").textContent = "Live chat";
});
$("forfeitDialog").addEventListener("close", () => {
  if ($("forfeitDialog").returnValue === "confirm") perform("forfeit", {confirm:"FORFEIT"});
  $("forfeitDialog").returnValue = "";
});
$("dismissPlot").addEventListener("click", () => { $("plot").hidden = true; });
window.addEventListener("pagehide", () => {
  if (session && game && game.phase !== "results") request("away", {}, true).catch(() => {});
});
window.addEventListener("pageshow", e => {
  if (e.persisted && session) perform("resume");
});
if (session?.code && session?.token) perform("resume");
setInterval(() => { if (session && game && !document.hidden) perform("status");
  else if (session?.code && !game) perform("resume"); }, 1800);
setInterval(showTime, 250);
