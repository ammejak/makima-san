/* Makima-san · Companion Bond, Affinity & Mini-Games Hub (v1.2.9)
 * Features:
 *   - Floating Bond & Affinity pill on stage (hidden in OBS overlay mode & toggleable in Settings)
 *   - Native <dialog closedby="any"> Play & Bond Hub (with Modern Web Guidance fallback & scroll containment)
 *   - Accessible Tabs: Bond (Daily Check-in, Pet Name, Tiers), Mini-Games (RPS, Mind-Read, Trivia, WYR), Gifts, Hangouts
 *   - Stage touch/head-pat affinity gains with floating +N heart feedback
 *   - Bond-Aware Prompt Context injected into Gemini Live & Voice Studio Multi-LLM
 *   - Syncs profile snapshot into MiyoriaFeatures ('web_companion') for optional GitHub Gist sync
 */
(function () {
  'use strict';

  const LS_BOND_KEY = 'makima_bond_state_v1';

  const BOND_TIERS = [
    { min: 90, name: 'Soulbound',         emoji: '💍', perk: 'Deepest warmth, personal tone, uses your chosen name naturally.', tone: 'utterly devoted, intimate warmth, naturally uses their preferred name, treats them as your favorite person' },
    { min: 75, name: 'Devoted Companion', emoji: '💛', perk: 'Unlocks Quiet Midnight Together hangout & openly affectionate tone.', tone: 'deeply fond, gentle, protective, openly affectionate and personal' },
    { min: 50, name: 'Close Confidant',   emoji: '🌹', perk: 'Unlocks Golden Sunset Walk hangout & softly playful warmth.', tone: 'noticeably warm, affectionate, remembers small details, softly playful' },
    { min: 25, name: 'Division Partner',  emoji: '☕', perk: 'Friendly banter, closer check-ins & attentive responses.', tone: 'warm, attentive, friendly banter' },
    { min: 0,  name: 'New Recruit',       emoji: '📋', perk: 'Calm, observant beginnings in Special Division 4.', tone: 'calm, observant, politely teasing' }
  ];

  const DEFAULT_BOND = {
    affinity: 50,
    petName: '',
    streak: 0,
    lastCheckinDate: '',
    gamesPlayed: 0,
    gamesWon: 0,
    giftsGiven: 0,
    lastGiftAt: 0,
    hangoutsDone: 0,
    lastHangoutAt: 0,
    recentMoments: []
  };

  const TRIVIA_BANK = [
    { q: 'Which Public Safety division does Makima-san lead?', choices: ['Division 1', 'Division 2', 'Special Division 4', 'Special Division 7'], answer: 2, note: 'Good memory. Division 4 answers to me.' },
    { q: 'What is the name of Denji’s chainsaw dog companion?', choices: ['Pochita', 'Meowy', 'Kon', 'Beam'], answer: 0, note: 'Pochita. Loyal to the very end.' },
    { q: 'What drink does Makima-san prefer during quiet desk work?', choices: ['Sweet matcha', 'Black coffee', 'Orange soda', 'Sparkling water'], answer: 1, note: 'Black, no sugar. I appreciate you noticing.' },
    { q: 'Which Devil Hunter wears an eyepatch and offers a ghost hand?', choices: ['Kishibe', 'Aki Hayakawa', 'Himeno', 'Kobeni'], answer: 2, note: 'Himeno cared deeply for her squad.' },
    { q: 'How many Siberian huskies live with Makima-san?', choices: ['Two', 'Four', 'Seven', 'Twelve'], answer: 2, note: 'Seven huskies, and every single one listens well.' },
    { q: 'What is Aki Hayakawa’s fox-contract hand gesture?', choices: ['Peace sign', 'Kon fox head', 'Finger snap', 'Closed fist'], answer: 1, note: 'Kon. Clean, swift, effective.' },
    { q: 'What color are Makima-san’s signature ringed eyes?', choices: ['Emerald green', 'Silver gray', 'Golden amber', 'Cobalt blue'], answer: 2, note: 'Looking closely, aren’t we?' },
    { q: 'Who is the veteran Devil Hunter who trained Denji and Power?', choices: ['Yoshida', 'Kishibe', 'Angel', 'Galgali'], answer: 1, note: 'Kishibe. Rough around the edges, unmatched.' },
    { q: 'What simple food makes Denji happiest in the morning?', choices: ['Jam on toast', 'Cold ramen', 'Croissant', 'Omelet rice'], answer: 0, note: 'Simple joys matter more than people admit.' },
    { q: 'Which Fiend keeps a white cat named Meowy?', choices: ['Beam', 'Violence', 'Power', 'Princi'], answer: 2, note: 'Power treasures that little cat.' },
    { q: 'What activity does Makima-san love on a quiet day off?', choices: ['Mountain climbing', 'Going to the cinema', 'Skydiving', 'Karaoke marathons'], answer: 1, note: 'A good film lingers with you afterward.' },
    { q: 'Which bureau oversees Devil Hunters in Tokyo?', choices: ['Public Safety Bureau', 'Shinjuku Guild', 'Kanto Guard', 'Imperial Patrol'], answer: 0, note: 'Public Safety keeps the city breathing.' },
    { q: 'Which contract lets Aki see a few seconds ahead?', choices: ['Curse Devil', 'Future Devil', 'Ghost Devil', 'Angel Devil'], answer: 1, note: 'The future rules, as it likes to say.' },
    { q: 'How does Makima-san describe finding a truly great movie?', choices: ['Loud explosions', 'Ten films before one masterpiece', 'Big budget', 'Always needs a sequel'], answer: 1, note: 'One unforgettable film is worth sitting through ten.' }
  ];

  const WYR_BANK = [
    { a: 'Rainy late-night cinema', b: 'Quiet sunset rooftop walk', makimaPick: 0, reactA: 'Our tastes match nicely. I’ll save two seats in the back row.', reactB: 'A sunset walk sounds peaceful too… walk beside me, not ahead.' },
    { a: 'Black coffee at dawn', b: 'Earl Grey tea at midnight', makimaPick: 1, reactA: 'Crisp and focused. A great start to our shift.', reactB: 'My favorite kind of quiet. Pour two cups?' },
    { a: 'Walk the huskies together', b: 'Stay inside reading together', makimaPick: 0, reactA: 'I think Tiramisu already likes you. Bring a leash.', reactB: 'Lazy evenings have their charm with the right company.' },
    { a: 'Remember every small detail', b: 'Live only in the moment', makimaPick: 0, reactA: 'I already remember more about you than you think.', reactB: 'Then stay right here in this moment with me.' },
    { a: 'Classic tragic film ending', b: 'Bittersweet hopeful ending', makimaPick: 1, reactA: 'Bold taste. Those stay with you for days.', reactB: 'A soft landing after a long story… I like that for us.' },
    { a: 'Private Tokyo diner booth', b: 'Homemade bento on the balcony', makimaPick: 1, reactA: 'Dim lights and good conversation. Pick the booth.', reactB: 'Much more personal. Save me a bite.' },
    { a: 'Whispered secrets', b: 'Playful banter all night', makimaPick: 0, reactA: 'Come closer then. You can tell me first.', reactB: 'Careful — I usually win those exchanges.' },
    { a: 'Hear a heartfelt compliment', b: 'Get a thoughtful surprise', makimaPick: 0, reactA: 'Then plainly: you make my days much better.', reactB: 'Oh? I’ll have to plan something sweet for you.' },
    { a: 'Morning light through blinds', b: 'Amber lamp & rain outside', makimaPick: 1, reactA: 'Fresh beginnings suit you.', reactB: 'Rain against the glass, just the two of us. Perfect.' },
    { a: 'Know all my thoughts', b: 'Keep a little mystery', makimaPick: 1, reactA: 'My, greedy. Earn it one conversation at a time.', reactB: 'Smart choice. Mystery keeps things interesting.' }
  ];

  const GIFTS = [
    { id: 'coffee', emoji: '☕', name: 'Warm Black Coffee', points: 4, preset: 'smile', line: 'Black, just the way I like it… and still warm. Stay a minute while I drink it.' },
    { id: 'tea',    emoji: '🍵', name: 'Earl Grey Tea',     points: 4, preset: 'smile', line: 'Bergamot steam against the window light… you really know how to spoil me.' },
    { id: 'roses',  emoji: '🌹', name: 'Red Roses',         points: 6, preset: 'winkL', line: 'Deep crimson… matching the room beautifully. I’ll keep these right on my desk.' },
    { id: 'cinema', emoji: '🎟️', name: 'Cinema Tickets',    points: 7, preset: 'smile', line: 'Two tickets for the late showing? I’d love to spend that evening with you.' },
    { id: 'treats', emoji: '🦴', name: 'Dog Treats',        points: 5, preset: 'winkL', line: 'Treats for the huskies too? That’s very sweet of you. They adore you already.' },
    { id: 'bento',  emoji: '🍱', name: 'Homemade Bento',    points: 8, preset: 'usume', line: 'You made this yourself? I’m genuinely touched. Sit with me so we can share it.' }
  ];

  const HANGOUTS = [
    {
      id: 'morning_coffee',
      emoji: '☀️',
      title: 'Morning Coffee Ritual',
      desc: 'Start the day softly with fresh black coffee and morning light.',
      room: 'morning',
      preset: 'smile',
      points: 4,
      minAff: 0,
      line: 'Good morning, {name}. Sit across from me — your cup is still warm.'
    },
    {
      id: 'rainy_tea',
      emoji: '🍵',
      title: 'Rainy Tea Break',
      desc: 'Take a calm afternoon pause together while the city slows down.',
      room: 'afternoon',
      preset: 'winkL',
      points: 5,
      minAff: 0,
      line: 'Step away from your tasks for a while, {name}. Tell me how your day really went.'
    },
    {
      id: 'sunset_walk',
      emoji: '🌇',
      title: 'Golden Sunset Walk',
      desc: 'Amber light over Public Safety HQ before the city turns crimson.',
      room: 'sunset',
      preset: 'smile',
      points: 6,
      minAff: 50,
      line: 'The sky looks lovely tonight, {name}… stay beside me until the sun disappears.'
    },
    {
      id: 'midnight_quiet',
      emoji: '🌙',
      title: 'Quiet Midnight Together',
      desc: 'Just the amber desk lamp, soft rain, and unhurried conversation.',
      room: 'night',
      preset: 'usume',
      points: 7,
      minAff: 75,
      line: 'Everyone else has gone home, {name}. It’s just us now — don’t rush away.'
    }
  ];

  const GIFT_COOLDOWN_MS = 25 * 1000;
  const HANGOUT_COOLDOWN_MS = 60 * 1000;
  const TOUCH_COOLDOWN_MS = 20 * 1000;

  let lastTouchAffAt = 0;
  let lastGameResult = '';
  let secretNumber = 1 + Math.floor(Math.random() * 10);
  let activeTriviaIdx = Math.floor(Math.random() * TRIVIA_BANK.length);
  let activeTriviaAnswered = false;
  let activeWyrIdx = Math.floor(Math.random() * WYR_BANK.length);
  let activeWyrAnswered = false;
  let activeTab = 'bond';
  let statusMsg = '';

  function esc(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function localDateKey() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function getSettings() {
    return window.MiyoriaFeatures?.getSettings?.() || {};
  }

  function isEnabled() {
    return getSettings().enableBondHub !== false;
  }

  function getBondTier(aff) {
    const a = Math.max(0, Math.min(100, Number(aff) || 0));
    for (const t of BOND_TIERS) {
      if (a >= t.min) return t;
    }
    return BOND_TIERS[BOND_TIERS.length - 1];
  }

  function getNextTier(aff) {
    const a = Math.max(0, Math.min(100, Number(aff) || 0));
    const ordered = [...BOND_TIERS].reverse();
    for (const t of ordered) {
      if (t.min > a) return t;
    }
    return null;
  }

  function loadState() {
    try {
      const raw = JSON.parse(localStorage.getItem(LS_BOND_KEY) || '{}');
      const merged = Object.assign({}, DEFAULT_BOND, raw);
      merged.affinity = Math.max(0, Math.min(100, Number(merged.affinity) || 50));
      merged.streak = Math.max(0, Number(merged.streak) || 0);
      merged.gamesPlayed = Math.max(0, Number(merged.gamesPlayed) || 0);
      merged.gamesWon = Math.max(0, Number(merged.gamesWon) || 0);
      merged.giftsGiven = Math.max(0, Number(merged.giftsGiven) || 0);
      merged.hangoutsDone = Math.max(0, Number(merged.hangoutsDone) || 0);
      if (!Array.isArray(merged.recentMoments)) merged.recentMoments = [];
      return merged;
    } catch {
      return Object.assign({}, DEFAULT_BOND);
    }
  }

  function saveState(st) {
    try {
      localStorage.setItem(LS_BOND_KEY, JSON.stringify(st));
    } catch {}
    if (window.MiyoriaFeatures?.upsertProfile) {
      window.MiyoriaFeatures.upsertProfile('web_companion', {
        name: st.petName || 'Web Companion',
        nickname: st.petName || '',
        affinity: st.affinity,
        streak: st.streak,
        gamesPlayed: st.gamesPlayed,
        gamesWon: st.gamesWon,
        giftsGiven: st.giftsGiven,
        hangoutsDone: st.hangoutsDone
      });
    }
    updatePillUi(st);
  }

  function displayName(st) {
    return (st && st.petName && st.petName.trim()) ? st.petName.trim() : 'you';
  }

  function formatLine(tpl, st) {
    return String(tpl || '').replace(/\{name\}/g, (st && st.petName && st.petName.trim()) ? st.petName.trim() : 'there');
  }

  function floatHeart(text, x, y) {
    const el = document.createElement('div');
    el.className = 'mk-float-heart';
    el.textContent = text;
    if (typeof x === 'number' && typeof y === 'number') {
      el.style.left = Math.max(36, Math.min(window.innerWidth - 90, x)) + 'px';
      el.style.top = Math.max(36, Math.min(window.innerHeight - 60, y)) + 'px';
    } else {
      const pill = document.getElementById('mkBondPill');
      const r = pill ? pill.getBoundingClientRect() : null;
      el.style.left = (r ? r.left + r.width / 2 : window.innerWidth - 110) + 'px';
      el.style.top = (r ? r.bottom + 4 : 96) + 'px';
    }
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 1250);
  }

  function reactOnStage(line, preset, sparkleCount, ringsCount, auraMs) {
    if (preset) window.CSMStage?.applyPreset?.(preset);
    if (sparkleCount) window.CSMStage?.spawnSparkles?.(window.innerWidth * 0.5, window.innerHeight * 0.42, sparkleCount);
    if (ringsCount) window.CSMStage?.spawnRings?.(window.innerWidth * 0.5, window.innerHeight * 0.4, ringsCount);
    if (auraMs) window.CSMStage?.triggerAura?.(auraMs);
    if (line) window.CSMStage?.say?.(line);
  }

  function addAffinity(delta, reason, meta) {
    const st = loadState();
    const oldAff = st.affinity;
    const oldTier = getBondTier(oldAff);
    st.affinity = Math.max(0, Math.min(100, st.affinity + (Number(delta) || 0)));
    if (meta && typeof meta === 'object') {
      if (meta.gamePlayed) st.gamesPlayed += 1;
      if (meta.gameWon) st.gamesWon += 1;
      if (meta.giftGiven) { st.giftsGiven += 1; st.lastGiftAt = Date.now(); }
      if (meta.hangoutDone) { st.hangoutsDone += 1; st.lastHangoutAt = Date.now(); }
      if (meta.streak !== undefined) st.streak = meta.streak;
      if (meta.lastCheckinDate) st.lastCheckinDate = meta.lastCheckinDate;
    }
    const gained = st.affinity - oldAff;
    if (reason) {
      st.recentMoments.push({ reason, delta: gained, ts: new Date().toISOString() });
      if (st.recentMoments.length > 10) st.recentMoments = st.recentMoments.slice(-10);
    }
    const newTier = getBondTier(st.affinity);
    const leveledUp = newTier.name !== oldTier.name && st.affinity > oldAff;
    saveState(st);
    window.dispatchEvent(new CustomEvent('makima:sync-request'));
    if (gained > 0) {
      floatHeart(`+${gained} ♡`, meta?.x, meta?.y);
    } else if (delta > 0 && st.affinity === 100) {
      floatHeart('MAX ♡', meta?.x, meta?.y);
    }
    if (leveledUp) {
      const who = st.petName ? `, ${st.petName}` : '';
      reactOnStage(`You’ve reached ${newTier.emoji} ${newTier.name} with me${who}… I feel even closer to you now.`, 'usume', 18, 3, 2400);
      try {
        window.MakimaLive?.sendCue?.(`Bond tier leveled up to ${newTier.name} (${st.affinity}/100). React warmly and personally in 1-2 short sentences.`);
      } catch {}
    }
    return { state: st, gained, oldTier, newTier, leveledUp };
  }

  function doDailyCheckin() {
    const st = loadState();
    const today = localDateKey();
    if (st.lastCheckinDate === today) {
      statusMsg = `Already checked in today! Current streak: ${st.streak}d.`;
      renderDialog();
      return { ok: false, reason: 'already' };
    }
    const yest = new Date(Date.now() - 86400000);
    const yestKey = `${yest.getFullYear()}-${String(yest.getMonth() + 1).padStart(2, '0')}-${String(yest.getDate()).padStart(2, '0')}`;
    const nextStreak = st.lastCheckinDate === yestKey ? st.streak + 1 : 1;
    const bonus = Math.min(3, Math.floor((nextStreak - 1) / 3));
    const total = 5 + bonus;
    const res = addAffinity(total, `Daily check-in (${nextStreak}d streak)`, {
      streak: nextStreak,
      lastCheckinDate: today
    });
    const greeting = formatLine('Welcome back, {name}. I’m glad you came to see me today.', res.state);
    reactOnStage(greeting, 'smile', 12, 1, 0);
    try { window.MakimaLive?.sendCue?.(`The user just completed their daily check-in (day ${nextStreak} streak, affinity ${res.state.affinity}/100). Greet them warmly.`); } catch {}
    statusMsg = `Checked in! Day ${nextStreak} streak · +${res.gained} affinity.`;
    renderDialog();
    return { ok: true, state: res.state, gained: res.gained };
  }

  function giveGift(giftId) {
    const gift = GIFTS.find(g => g.id === giftId);
    if (!gift) return { ok: false };
    const st = loadState();
    const waitMs = GIFT_COOLDOWN_MS - (Date.now() - (st.lastGiftAt || 0));
    if (waitMs > 0) {
      statusMsg = `Give it ${Math.ceil(waitMs / 1000)}s before offering another gift.`;
      renderDialog();
      return { ok: false, cooldown: true };
    }
    const res = addAffinity(gift.points, `Gave ${gift.name}`, { giftGiven: true });
    const line = formatLine(gift.line, res.state);
    reactOnStage(line, gift.preset, 14, 2, gift.id === 'bento' || gift.id === 'cinema' ? 1800 : 0);
    try { window.MakimaLive?.sendCue?.(`The user just gifted you ${gift.name}. React appreciatively and warmly in 1-2 short sentences.`); } catch {}
    statusMsg = `${gift.emoji} Gave ${gift.name} · +${res.gained} affinity!`;
    renderDialog();
    return { ok: true, state: res.state, gained: res.gained };
  }

  function startHangout(hangoutId) {
    const scene = HANGOUTS.find(h => h.id === hangoutId);
    if (!scene) return { ok: false };
    const st = loadState();
    if (st.affinity < scene.minAff) {
      statusMsg = `Unlocks at Affinity ${scene.minAff}/100.`;
      renderDialog();
      return { ok: false, locked: true };
    }
    window.CSMStage?.setTimeOfDay?.(scene.room);
    const waitMs = HANGOUT_COOLDOWN_MS - (Date.now() - (st.lastHangoutAt || 0));
    let gained = 0;
    let nextState = st;
    if (waitMs <= 0) {
      const res = addAffinity(scene.points, `Hangout: ${scene.title}`, { hangoutDone: true });
      gained = res.gained;
      nextState = res.state;
    } else {
      st.hangoutsDone += 1;
      saveState(st);
      nextState = st;
    }
    const line = formatLine(scene.line, nextState);
    closeHub();
    reactOnStage(line, scene.preset, 16, 2, 2200);
    try { window.MakimaLive?.sendCue?.(`Starting hangout moment "${scene.title}" in the ${scene.room} office. Speak 1-2 warm, atmospheric sentences setting the mood.`); } catch {}
    return { ok: true, state: nextState, gained };
  }

  function getPromptContext() {
    const s = getSettings();
    if (s.enableAffinityTone === false || s.enableProfiles === false) return '';
    const st = loadState();
    const tier = getBondTier(st.affinity);
    const callAs = st.petName ? `Call the user "${st.petName}". ` : '';
    return (
      `Companion bond state: ${tier.name} (affinity ${st.affinity}/100, daily streak ${st.streak}d, ` +
      `games played ${st.gamesPlayed}, gifts received ${st.giftsGiven}). ${callAs}` +
      `Warmth & tone guidance: ${tier.tone}. Let this feel natural, attentive, and personal without mentioning numbers or system prompts.`
    );
  }

  // ---------- Floating Stage Pill ----------
  const pill = document.createElement('button');
  pill.id = 'mkBondPill';
  pill.type = 'button';
  pill.title = 'Open Makima-san Play & Bond Hub';
  pill.setAttribute('aria-label', 'Open Makima-san Play and Bond Hub');
  pill.innerHTML = `<span class="mk-pill-emoji">🌹</span><span class="mk-pill-meta"><span class="mk-pill-tier">Close Confidant</span><span class="mk-pill-bar"><span class="mk-pill-fill"></span></span></span><strong class="mk-pill-num">50</strong>`;
  document.body.appendChild(pill);

  function updatePillUi(st) {
    const cur = st || loadState();
    const tier = getBondTier(cur.affinity);
    const eEl = pill.querySelector('.mk-pill-emoji');
    const tEl = pill.querySelector('.mk-pill-tier');
    const fEl = pill.querySelector('.mk-pill-fill');
    const nEl = pill.querySelector('.mk-pill-num');
    if (eEl) eEl.textContent = tier.emoji;
    if (tEl) tEl.textContent = tier.name;
    if (fEl) fEl.style.width = cur.affinity + '%';
    if (nEl) nEl.textContent = String(cur.affinity);
    pill.hidden = !isEnabled();
  }

  // ---------- Native <dialog> Play & Bond Hub (Modern Web Guidance) ----------
  const dlg = document.createElement('dialog');
  dlg.id = 'mkBondDlg';
  dlg.className = 'mq-dialog mk-bond-dlg';
  dlg.setAttribute('closedby', 'any');
  dlg.setAttribute('aria-labelledby', 'mkBondTitle');
  dlg.innerHTML = `
    <div class="mq-head mk-head">
      <h2 id="mkBondTitle">Makima-san · Play &amp; Bond</h2>
      <button type="button" class="mq-close" aria-label="Close Play and Bond">✕</button>
    </div>
    <div class="mk-tabs" role="tablist" aria-label="Play and Bond sections">
      <button type="button" role="tab" id="mkTabBond" data-mk-tab="bond" aria-selected="true">Bond</button>
      <button type="button" role="tab" id="mkTabGames" data-mk-tab="games" aria-selected="false">Mini-Games</button>
      <button type="button" role="tab" id="mkTabGifts" data-mk-tab="gifts" aria-selected="false">Gifts</button>
      <button type="button" role="tab" id="mkTabHangouts" data-mk-tab="hangouts" aria-selected="false">Hangouts</button>
    </div>
    <div class="mk-dlg-status" id="mkDlgStatus" aria-live="polite"></div>
    <div class="mk-panels">
      <div role="tabpanel" id="mkPanelBond" aria-labelledby="mkTabBond"></div>
      <div role="tabpanel" id="mkPanelGames" aria-labelledby="mkTabGames" hidden></div>
      <div role="tabpanel" id="mkPanelGifts" aria-labelledby="mkTabGifts" hidden></div>
      <div role="tabpanel" id="mkPanelHangouts" aria-labelledby="mkTabHangouts" hidden></div>
    </div>
  `;
  document.body.appendChild(dlg);

  // Fallback light-dismiss for browsers without <dialog closedby> support
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const isOutside = (e) => {
      const r = dlg.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    dlg.addEventListener('pointerdown', (e) => { pressedOutside = isOutside(e); });
    dlg.addEventListener('pointerup', (e) => { if (pressedOutside && isOutside(e)) dlg.close(); });
  }

  dlg.querySelector('.mq-close').addEventListener('click', () => dlg.close());

  const tabBtns = Array.from(dlg.querySelectorAll('[role="tab"]'));
  function selectTab(tabName) {
    activeTab = tabName || 'bond';
    tabBtns.forEach(btn => {
      const on = btn.dataset.mkTab === activeTab;
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
      btn.tabIndex = on ? 0 : -1;
    });
    dlg.querySelector('#mkPanelBond').hidden = activeTab !== 'bond';
    dlg.querySelector('#mkPanelGames').hidden = activeTab !== 'games';
    dlg.querySelector('#mkPanelGifts').hidden = activeTab !== 'gifts';
    dlg.querySelector('#mkPanelHangouts').hidden = activeTab !== 'hangouts';
    renderDialog();
  }

  tabBtns.forEach((btn, idx) => {
    btn.addEventListener('click', () => {
      statusMsg = '';
      selectTab(btn.dataset.mkTab);
    });
    btn.addEventListener('keydown', (e) => {
      let next = -1;
      if (e.key === 'ArrowRight') next = (idx + 1) % tabBtns.length;
      else if (e.key === 'ArrowLeft') next = (idx - 1 + tabBtns.length) % tabBtns.length;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = tabBtns.length - 1;
      if (next >= 0) {
        e.preventDefault();
        tabBtns[next].focus();
        statusMsg = '';
        selectTab(tabBtns[next].dataset.mkTab);
      }
    });
  });

  function renderDialog() {
    const st = loadState();
    const tier = getBondTier(st.affinity);
    const nextTier = getNextTier(st.affinity);
    const statusEl = dlg.querySelector('#mkDlgStatus');
    if (statusEl) {
      statusEl.textContent = statusMsg;
      statusEl.hidden = !statusMsg;
    }

    // 1. Bond Panel
    const pBond = dlg.querySelector('#mkPanelBond');
    if (pBond && !pBond.hidden) {
      const checkedToday = st.lastCheckinDate === localDateKey();
      pBond.innerHTML = `
        <div class="mk-panel-pad">
          <div class="mk-bond-card">
            <div class="mk-bond-top">
              <div class="mk-bond-tier-wrap">
                <span class="mk-bond-emoji">${tier.emoji}</span>
                <div>
                  <div class="mk-bond-tier">${esc(tier.name)}</div>
                  <div class="mk-bond-sub">${nextTier ? `${nextTier.min - st.affinity} pts to ${esc(nextTier.emoji + ' ' + nextTier.name)}` : 'Maximum bond reached'}</div>
                </div>
              </div>
              <div class="mk-bond-score">${st.affinity}<span>/100</span></div>
            </div>
            <div class="mk-progress"><span style="width:${st.affinity}%"></span></div>
            <div class="mk-stats-row">
              <div><strong>${st.streak}d</strong><span>Streak</span></div>
              <div><strong>${st.gamesWon}/${st.gamesPlayed}</strong><span>Won/Played</span></div>
              <div><strong>${st.giftsGiven}</strong><span>Gifts</span></div>
              <div><strong>${st.hangoutsDone}</strong><span>Hangouts</span></div>
            </div>
          </div>

          <div class="mk-action-row">
            <button type="button" class="mk-btn-primary" id="mkCheckinBtn" ${checkedToday ? 'disabled' : ''}>
              ${checkedToday ? '✓ Checked In Today' : '☀️ Daily Check-In (+5 to +8)'}
            </button>
          </div>

          <div class="mk-pet-row">
            <label for="mkPetInput">What should Makima-san call you?</label>
            <div class="mk-pet-inputs">
              <input id="mkPetInput" type="text" maxlength="28" value="${esc(st.petName)}" placeholder="Your name or nickname…">
              <button type="button" class="mk-btn" id="mkPetSaveBtn">Save</button>
            </div>
          </div>

          <div class="mk-milestones">
            <div class="mk-section-lbl">Bond Tiers</div>
            ${[...BOND_TIERS].reverse().map(t => {
              const unlocked = st.affinity >= t.min;
              return `<div class="mk-milestone ${unlocked ? 'unlocked' : ''}">
                <span>${t.emoji} <strong>${esc(t.name)}</strong> (${t.min}+)</span>
                <small>${unlocked ? 'Unlocked' : 'Locked'}</small>
              </div>`;
            }).join('')}
          </div>
        </div>
      `;
      pBond.querySelector('#mkCheckinBtn')?.addEventListener('click', doDailyCheckin);
      pBond.querySelector('#mkPetSaveBtn')?.addEventListener('click', () => {
        const val = (pBond.querySelector('#mkPetInput')?.value || '').trim().slice(0, 28);
        const cur = loadState();
        cur.petName = val;
        saveState(cur);
        window.dispatchEvent(new CustomEvent('makima:sync-request'));
        statusMsg = val ? `Makima-san will call you “${val}”.` : 'Cleared custom nickname.';
        if (val) reactOnStage(`Got it… I’ll call you ${val} from now on.`, 'smile', 8, 1, 0);
        renderDialog();
      });
    }

    // 2. Mini-Games Panel
    const pGames = dlg.querySelector('#mkPanelGames');
    if (pGames && !pGames.hidden) {
      const triv = TRIVIA_BANK[activeTriviaIdx % TRIVIA_BANK.length];
      const wyr = WYR_BANK[activeWyrIdx % WYR_BANK.length];
      pGames.innerHTML = `
        <div class="mk-panel-pad">
          ${lastGameResult ? `<div class="mk-game-banner">${esc(lastGameResult)}</div>` : ''}

          <div class="mk-game-card">
            <div class="mk-game-title">🪨 Rock · Paper · Scissors <small>+4 win · +2 draw · +1 play</small></div>
            <div class="mk-btn-row">
              <button type="button" class="mk-btn" data-mk-rps="rock">🪨 Rock</button>
              <button type="button" class="mk-btn" data-mk-rps="paper">📄 Paper</button>
              <button type="button" class="mk-btn" data-mk-rps="scissors">✂️ Scissors</button>
            </div>
          </div>

          <div class="mk-game-card">
            <div class="mk-game-title">🔮 Mind-Read (1–10) <small>+5 exact · +2 close · +1 try</small></div>
            <div class="mk-num-grid">
              ${Array.from({ length: 10 }, (_, i) => `<button type="button" class="mk-num-btn" data-mk-guess="${i + 1}">${i + 1}</button>`).join('')}
            </div>
          </div>

          <div class="mk-game-card">
            <div class="mk-game-title">🎯 Division 4 Trivia <small>+5 right · +1 try</small></div>
            <p class="mk-game-q">${esc(triv.q)}</p>
            <div class="mk-choice-grid">
              ${triv.choices.map((c, idx) => `<button type="button" class="mk-btn" data-mk-triv="${idx}" ${activeTriviaAnswered ? 'disabled' : ''}>${esc(c)}</button>`).join('')}
            </div>
            <div class="mk-game-foot">
              <button type="button" class="mk-link-btn" id="mkNextTrivia">Next Question →</button>
            </div>
          </div>

          <div class="mk-game-card">
            <div class="mk-game-title">💭 Would You Rather <small>+3 affinity</small></div>
            <div class="mk-choice-grid">
              <button type="button" class="mk-btn" data-mk-wyr="0" ${activeWyrAnswered ? 'disabled' : ''}>A: ${esc(wyr.a)}</button>
              <button type="button" class="mk-btn" data-mk-wyr="1" ${activeWyrAnswered ? 'disabled' : ''}>B: ${esc(wyr.b)}</button>
            </div>
            <div class="mk-game-foot">
              <button type="button" class="mk-link-btn" id="mkNextWyr">Next Pair →</button>
            </div>
          </div>
        </div>
      `;

      pGames.querySelectorAll('[data-mk-rps]').forEach(btn => {
        btn.addEventListener('click', () => {
          const p = btn.dataset.mkRps;
          const opts = ['rock', 'paper', 'scissors'];
          const m = opts[Math.floor(Math.random() * 3)];
          let pts = 1, won = false, line = 'I read that move before you played it. Good try.';
          if (p === m) { pts = 2; line = 'A draw… same wavelength today.'; }
          else if ((p === 'rock' && m === 'scissors') || (p === 'paper' && m === 'rock') || (p === 'scissors' && m === 'paper')) {
            pts = 4; won = true; line = 'Well played. You beat me this round.';
          }
          const res = addAffinity(pts, 'Rock-Paper-Scissors', { gamePlayed: true, gameWon: won });
          lastGameResult = `You: ${p} vs Makima-san: ${m} — ${line} (+${res.gained} ♡)`;
          reactOnStage(line, won ? 'winkL' : 'smile', won ? 12 : 6, won ? 2 : 0, 0);
          renderDialog();
        });
      });

      pGames.querySelectorAll('[data-mk-guess]').forEach(btn => {
        btn.addEventListener('click', () => {
          const n = Number(btn.dataset.mkGuess);
          const secret = secretNumber;
          secretNumber = 1 + Math.floor(Math.random() * 10);
          const diff = Math.abs(n - secret);
          let pts = 1, won = false, line = `I was thinking of ${secret}. Try reading me closer next time.`;
          if (diff === 0) { pts = 5; won = true; line = `Exact match (${secret})! Careful, you’re reading my mind.`; }
          else if (diff === 1) { pts = 2; line = `So close — I picked ${secret}.`; }
          const res = addAffinity(pts, 'Mind-Read (1-10)', { gamePlayed: true, gameWon: won });
          lastGameResult = `Guessed ${n} → ${line} (+${res.gained} ♡)`;
          reactOnStage(line, won ? 'surprise' : 'jito', won ? 14 : 5, won ? 2 : 0, 0);
          renderDialog();
        });
      });

      pGames.querySelectorAll('[data-mk-triv]').forEach(btn => {
        btn.addEventListener('click', () => {
          if (activeTriviaAnswered) return;
          activeTriviaAnswered = true;
          const idx = Number(btn.dataset.mkTriv);
          const ok = idx === triv.answer;
          const res = addAffinity(ok ? 5 : 1, 'Division 4 Trivia', { gamePlayed: true, gameWon: ok });
          lastGameResult = ok
            ? `Correct! ${triv.note} (+${res.gained} ♡)`
            : `Not quite — answer was "${triv.choices[triv.answer]}". ${triv.note} (+${res.gained} ♡)`;
          reactOnStage(ok ? triv.note : `The answer was ${triv.choices[triv.answer]}. Better luck next round.`, ok ? 'smile' : 'neutral', ok ? 10 : 4, 0, 0);
          renderDialog();
        });
      });

      pGames.querySelector('#mkNextTrivia')?.addEventListener('click', () => {
        activeTriviaIdx = (activeTriviaIdx + 1) % TRIVIA_BANK.length;
        activeTriviaAnswered = false;
        renderDialog();
      });

      pGames.querySelectorAll('[data-mk-wyr]').forEach(btn => {
        btn.addEventListener('click', () => {
          if (activeWyrAnswered) return;
          activeWyrAnswered = true;
          const idx = Number(btn.dataset.mkWyr);
          const same = idx === wyr.makimaPick;
          const line = idx === 0 ? wyr.reactA : wyr.reactB;
          const res = addAffinity(3, 'Would You Rather', { gamePlayed: true, gameWon: same });
          lastGameResult = `${same ? 'Same choice! ' : ''}${line} (+${res.gained} ♡)`;
          reactOnStage(line, same ? 'smile' : 'winkL', same ? 12 : 6, 1, 0);
          renderDialog();
        });
      });

      pGames.querySelector('#mkNextWyr')?.addEventListener('click', () => {
        activeWyrIdx = (activeWyrIdx + 1) % WYR_BANK.length;
        activeWyrAnswered = false;
        renderDialog();
      });
    }

    // 3. Gifts Panel
    const pGifts = dlg.querySelector('#mkPanelGifts');
    if (pGifts && !pGifts.hidden) {
      const waitSec = Math.max(0, Math.ceil((GIFT_COOLDOWN_MS - (Date.now() - (st.lastGiftAt || 0))) / 1000));
      pGifts.innerHTML = `
        <div class="mk-panel-pad">
          <div class="mk-section-lbl">${waitSec > 0 ? `Next gift ready in ${waitSec}s` : 'Choose a thoughtful gift for Makima-san'}</div>
          <div class="mk-gift-grid">
            ${GIFTS.map(g => `
              <button type="button" class="mk-gift-card" data-mk-gift="${g.id}" ${waitSec > 0 ? 'disabled' : ''}>
                <span class="mk-gift-emoji">${g.emoji}</span>
                <strong>${esc(g.name)}</strong>
                <small>+${g.points} ♡</small>
              </button>
            `).join('')}
          </div>
        </div>
      `;
      pGifts.querySelectorAll('[data-mk-gift]').forEach(btn => {
        btn.addEventListener('click', () => giveGift(btn.dataset.mkGift));
      });
    }

    // 4. Hangouts Panel
    const pHangouts = dlg.querySelector('#mkPanelHangouts');
    if (pHangouts && !pHangouts.hidden) {
      pHangouts.innerHTML = `
        <div class="mk-panel-pad">
          <div class="mk-section-lbl">Atmosphere &amp; hangout moments (changes room lighting &amp; mood)</div>
          <div class="mk-hangout-grid">
            ${HANGOUTS.map(h => {
              const locked = st.affinity < h.minAff;
              return `
                <button type="button" class="mk-hangout-card ${locked ? 'locked' : ''}" data-mk-hangout="${h.id}" ${locked ? 'disabled' : ''}>
                  <div class="mk-hangout-head">
                    <span>${h.emoji} <strong>${esc(h.title)}</strong></span>
                    <small>${locked ? `Unlock ${h.minAff}` : `+${h.points} ♡`}</small>
                  </div>
                  <p>${esc(h.desc)}</p>
                </button>
              `;
            }).join('')}
          </div>
        </div>
      `;
      pHangouts.querySelectorAll('[data-mk-hangout]').forEach(btn => {
        btn.addEventListener('click', () => startHangout(btn.dataset.mkHangout));
      });
    }
  }

  function openHub(tab) {
    if (!isEnabled()) return;
    statusMsg = '';
    selectTab(tab || activeTab || 'bond');
    if (!dlg.open) dlg.showModal();
  }

  function closeHub() {
    if (dlg.open) dlg.close();
  }

  pill.addEventListener('click', () => openHub('bond'));

  // Inject into #csmMoreMenu
  function injectMoreMenu() {
    const menu = document.getElementById('csmMoreMenu');
    if (!menu || document.getElementById('mkMenuBond')) return;
    const btn = document.createElement('button');
    btn.id = 'mkMenuBond';
    btn.type = 'button';
    btn.className = 'csm-menu-item';
    btn.setAttribute('role', 'menuitem');
    btn.innerHTML = '<span>❤️ Play &amp; Bond</span><kbd>Games</kbd>';
    btn.addEventListener('click', () => openHub('bond'));
    const anchor = document.getElementById('csmAllSettingsBtn');
    if (anchor && anchor.parentNode === menu) menu.insertBefore(btn, anchor);
    else menu.appendChild(btn);
    btn.hidden = !isEnabled();
  }

  // Stage head-pat / touch affinity gains (gentle cooldown)
  window.addEventListener('csm:touch', (e) => {
    if (!isEnabled()) return;
    const detail = e.detail || {};
    if (detail.kind !== 'body') return;
    if (!['hair', 'cheek', 'eyes'].includes(detail.target)) return;
    const now = Date.now();
    if (now - lastTouchAffAt < TOUCH_COOLDOWN_MS) return;
    lastTouchAffAt = now;
    const pts = detail.target === 'hair' ? 2 : 1;
    addAffinity(pts, `Stage ${detail.label || detail.target}`, {});
  });

  window.addEventListener('makima:qol-settings', () => {
    const show = isEnabled();
    pill.hidden = !show;
    const menuBtn = document.getElementById('mkMenuBond');
    if (menuBtn) menuBtn.hidden = !show;
    if (!show && dlg.open) dlg.close();
  });

  injectMoreMenu();
  updatePillUi();

  window.MakimaBond = {
    BOND_TIERS,
    GIFTS,
    HANGOUTS,
    getBondTier,
    getState: loadState,
    addAffinity,
    doDailyCheckin,
    giveGift,
    startHangout,
    openHub,
    closeHub,
    getPromptContext
  };
})();
