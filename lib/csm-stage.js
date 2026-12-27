/* Makima · Special Division 4 — Interactive Chainsaw Man Stage Engine (Static-Safe & Touch-Ready) */
(function () {
  'use strict';

  const QUERY = new URLSearchParams(location.search);
  const START_STUDIO = QUERY.get('edit') === '1';
  const START_PET = QUERY.get('pet') === '1';

  const ROOMS = {
    morning:   { label: 'Morning',   img: 'rooms/morning.jpg',   desc: 'Crisp Tokyo morning light through the Division 4 blinds.' },
    afternoon: { label: 'Afternoon', img: 'rooms/afternoon.jpg', desc: 'Warm golden afternoon before patrol.' },
    sunset:    { label: 'Sunset',    img: 'rooms/sunset.jpg',    desc: 'Crimson-amber dusk over Public Safety HQ.' },
    night:     { label: 'Night',     img: 'rooms/night.jpg',     desc: 'Rainy Tokyo night under the brass desk lamp.' }
  };

  // Preload all 4 room images for instant, flicker-free switching
  Object.values(ROOMS).forEach(r => { const im = new Image(); im.src = r.img; });

  const OUTFITS = [
    {
      id: 'maid',
      name: 'Gothic Maid',
      tag: '?outfit=maid',
      headwear: true,
      tod: null,
      desc: 'Black lace maid dress with the white frilled headdress on.',
      line: 'Does this suit me? Try not to stare too openly.',
      replies: [
        { label: 'It suits you perfectly.', line: 'Good answer. You learn quickly.', preset: 'smile' },
        { label: 'Woof.', line: 'My, my… already so obedient today.', preset: 'smile' }
      ]
    },
    {
      id: 'offduty',
      name: 'Off-Duty',
      tag: '?outfit=offduty',
      headwear: false,
      tod: null,
      desc: 'Headdress removed for a quieter evening after Division 4 hours.',
      line: 'The headdress was getting in the way. Is this better?',
      replies: [
        { label: 'Much more relaxed.', line: 'Even Public Safety needs a quiet hour now and then.', preset: 'neutral' },
        { label: 'Both look great, Miss Makima.', line: 'Careful—flattery makes me expect more from you.', preset: 'winkL' }
      ]
    },
    {
      id: 'sunset',
      name: 'Crimson Sunset',
      tag: '?outfit=sunset',
      headwear: true,
      tod: 'sunset',
      desc: 'Warm amber-crimson rim lighting in the Division 4 office at dusk.',
      line: 'The evening light in Tokyo always looks a little like rust, doesn’t it?',
      replies: [
        { label: 'It’s peaceful from up here.', line: 'Peace is something you have to keep on a very short leash.', preset: 'usume' },
        { label: 'Are we heading out soon?', line: 'Just finish your coffee first. We have time.', preset: 'smile' }
      ]
    },
    {
      id: 'bloodmoon',
      name: 'Blood Moon',
      tag: '?outfit=bloodmoon',
      headwear: false,
      tod: 'night',
      desc: 'Rainy night Tokyo with deep crimson Control Devil atmosphere.',
      line: 'The rain makes everyone speak louder. I can hear every word in the ward.',
      replies: [
        { label: 'Should I close the blinds?', line: 'Leave them open. I like watching the city from here.', preset: 'jito' },
        { label: 'Yes, Miss Makima.', line: 'Good. Stay right where I can see you.', preset: 'smile' }
      ]
    }
  ];

  const PROPS = [
    {
      id: 'fan',
      name: 'Desk fan',
      tag: 'Office',
      desc: 'Circulates the warm Tokyo air across the Division 4 desk.',
      hotspot: { x: 75, y: 66, label: 'Desk Fan' },
      run() {
        fanOn = !fanOn;
        applyPreset(fanOn ? 'smile' : 'neutral');
        say(
          fanOn ? 'A little breeze is nice in this office. Keeps the air clear.' : 'Quiet again. Better for listening.',
          fanOn
            ? [{ label: 'Feels much cooler.', line: 'Let it run for a while then.', preset: 'smile' }]
            : [{ label: 'Listening to what?', line: 'Birds. Rats. Whatever happens to be nearby.', preset: 'usume' }]
        );
      }
    },
    {
      id: 'phone',
      name: 'Red office phone',
      tag: 'HQ Line',
      desc: 'Direct line to Public Safety Devil Hunter Headquarters.',
      hotspot: { x: 31, y: 74, label: 'HQ Phone' },
      run() {
        phonePulse = 1;
        applyPreset('usume');
        say('Public Safety Headquarters. Tell Kishibe I’ll review the report in five minutes.', [
          { label: 'Sounds urgent.', line: 'Everything is urgent to them. Sit tight.', preset: 'neutral' },
          { label: 'Should I answer it?', line: 'No. Let it ring once more.', preset: 'jito' }
        ]);
      }
    },
    {
      id: 'coffee',
      name: 'Coffee break',
      tag: 'Desk',
      desc: 'A freshly poured mug on the right side of the desk.',
      hotspot: { x: 65, y: 78, label: 'Coffee' },
      run() {
        applyPreset('smile');
        say('Black, no sugar. I remembered how you take it.', [
          { label: 'Thank you, Miss Makima.', line: 'Drink it while it’s warm. We have a long night ahead.', preset: 'smile' },
          { label: 'You remembered?', line: 'I remember everything about the people who work for me.', preset: 'usume' }
        ]);
      }
    },
    {
      id: 'dossiers',
      name: 'Division 4 dossiers',
      tag: 'Classified',
      desc: 'Red-stamped Public Safety case files on Gun Devil fragments.',
      hotspot: { x: 18, y: 74, label: 'Dossiers' },
      run() {
        applyPreset('neutral');
        say('Gun Devil fragments. Nothing you need to trouble your head about.', [
          { label: 'Let me help.', line: 'If you want to help, just follow my orders to the letter.', preset: 'smile' },
          { label: 'Are we hunting it?', line: 'When the time is right, yes. Together.', preset: 'usume' }
        ]);
      }
    },
    {
      id: 'tickets',
      name: 'Cinema tickets',
      tag: 'Date',
      desc: 'Two paper stubs for the late showing downtown.',
      hotspot: { x: 70, y: 86, label: 'Cinema Tickets' },
      run() {
        applyPreset('smile');
        say('Two tickets for the late showing. Don’t fall asleep this time.', [
          { label: 'What are we watching?', line: 'An old film. Maybe this one will be the one in ten that moves me.', preset: 'smile' },
          { label: 'I’ll stay awake.', line: 'Good. I want to hear what you think afterward.', preset: 'winkL' }
        ]);
      }
    },
    {
      id: 'leash',
      name: 'Contract & collar',
      tag: 'Control',
      desc: 'A quiet reminder of who leads Special Division 4.',
      run() {
        triggerAura(2600);
        spawnRings(window.innerWidth * 0.5, window.innerHeight * 0.42, 3);
        applyPreset('jito');
        say('Good dogs don’t ask difficult questions. They just answer “yes” or “woof.”', [
          { label: 'Woof.', line: 'There’s a good boy.', preset: 'smile' },
          { label: 'Yes, Miss Makima.', line: 'Very good. I knew you understood.', preset: 'smile' }
        ]);
      }
    },
    {
      id: 'shrine',
      name: 'Kyoto shrine charm',
      tag: 'Ritual',
      desc: 'A folded white paper talisman from a high-altitude shrine.',
      run() {
        triggerAura(3200);
        spawnRings(window.innerWidth * 0.5, window.innerHeight * 0.36, 4);
        applyPreset('usume');
        say('Close your eyes for a moment… and say their name clearly for me.', [
          { label: '…What did you just do?', line: 'Nothing you need to see. Open your eyes.', preset: 'smile' },
          { label: 'I’m listening.', line: 'Good. Keep your focus right here.', preset: 'neutral' }
        ]);
      }
    },
    {
      id: 'bang',
      name: 'Finger gun (“Bang.”)',
      tag: 'Iconic',
      desc: 'A calm smile and a single whispered word.',
      run() {
        triggerBang();
        applyPreset('smile');
        say('Bang.', [
          { label: '…!', line: 'Oh, don’t look so startled. I was only teasing.', preset: 'winkL' },
          { label: 'Do that again.', line: 'Careful what you wish for.', preset: 'usume' }
        ]);
      }
    }
  ];

  const REACTIONS = [
    { id: 'listen',   name: 'Listening Intently', tag: 'Calm',    desc: 'Poised, attentive golden gaze.', preset: 'neutral', line: 'Go on. I’m listening.' },
    { id: 'warm',     name: 'Warm Smile',         tag: 'Soft',    desc: 'Gentle smile and relaxed eyes.', preset: 'smile', line: 'You’ve been working hard today.' },
    { id: 'control',  name: 'Control Gaze',       tag: 'Devil',   desc: 'Half-lidded stare with concentric golden ring pulse.', preset: 'usume', aura: true, rings: true, line: 'Look directly at me. Don’t look away.' },
    { id: 'bang',     name: 'Finger Gun · Bang',  tag: 'Iconic',  desc: 'Serene smile followed by a sharp crimson flash.', preset: 'smile', bang: true, line: 'Bang.' },
    { id: 'jito',     name: 'Cold Stare (Jito)',  tag: 'Sharp',   desc: 'Unblinking, unimpressed stare.', preset: 'jito', line: 'Is that really the answer you want to give me?' },
    { id: 'wink',     name: 'Amused Wink',        tag: 'Playful', desc: 'A rare, quick wink when you say something entertaining.', preset: 'winkL', line: 'Just between us, alright?' },
    { id: 'sigh',     name: 'Quiet Composure',    tag: 'Calm',    desc: 'Eyes softly lowered in quiet thought.', preset: 'usume', line: '…Honestly. You’re quite a handful.' },
    { id: 'surprise', name: 'Surprised Glance',   tag: 'React',   desc: 'Eyes widen slightly at an unexpected remark.', preset: 'surprise', line: 'Oh? I didn’t expect you to say that.' },
    { id: 'cinema',   name: 'Watching the Screen',tag: 'Date',    desc: 'Quiet concentration as if seated in a dark theater.', preset: 'neutral', line: 'This scene… wait. Don’t talk yet.' },
    { id: 'eavesdrop',name: 'Hearing from Afar',  tag: 'Ability', desc: 'Half-lidded focus listening across Tokyo.', preset: 'usume', rings: true, line: 'Shh… a sparrow just landed on the power line.' },
    { id: 'chains',   name: 'Summoning Chains',   tag: 'Devil',   desc: 'Crimson aura deepens while she holds an unshakable gaze.', preset: 'jito', aura: true, rings: true, line: 'Everything in this room belongs to me.' },
    { id: 'goodboy',  name: 'Good Boy',           tag: 'Reward',  desc: 'Warm approving smile.', preset: 'smile', line: 'Good boy. You earned your reward.' }
  ];

  const MOMENTS = [
    {
      id: 'induction',
      title: 'Division 4 Induction',
      tag: 'Ep. 01',
      desc: 'The morning everything changed at Public Safety.',
      beats: [
        { delay: 0,    preset: 'neutral', line: 'You have two choices from today onward.' },
        { delay: 2600, preset: 'usume',   aura: true, line: 'Be eliminated as a devil… or be kept by me as a human.' },
        { delay: 5400, preset: 'smile',   line: 'If you’re my dog, you’ll be fed well. Answer with “yes” or “woof.”' }
      ]
    },
    {
      id: 'cinema',
      title: 'The Cinema Date',
      tag: 'Movie Marathon',
      desc: 'Ten films in one day, searching for a single honest tear.',
      beats: [
        { delay: 0,    preset: 'neutral', line: 'Out of every ten movies I watch, only one is truly good.' },
        { delay: 2800, preset: 'usume',   line: 'But that one movie can change your entire life.' },
        { delay: 5600, preset: 'smile',   line: 'Shall we see if today’s is the one?' }
      ]
    },
    {
      id: 'mouse',
      title: 'Country Mouse or City Mouse',
      tag: 'Fable',
      desc: 'A quiet question over the Tokyo skyline.',
      beats: [
        { delay: 0,    preset: 'neutral', line: 'Do you prefer the country mouse, or the city mouse?' },
        { delay: 2900, preset: 'smile',   line: 'I like the country mouse, too. Peaceful fields… quiet skies.' },
        { delay: 5700, preset: 'usume',   aura: true, line: 'Before winter arrives, though, someone has to clear the fields.' }
      ]
    },
    {
      id: 'kyoto',
      title: 'Kyoto Shrine',
      tag: 'Contract',
      desc: 'High above the city, where distance means nothing.',
      beats: [
        { delay: 0,    preset: 'neutral', aura: true, line: 'Bring them up to the shrine. Blindfold everyone.' },
        { delay: 2600, preset: 'usume',   rings: true, line: 'Say their name clearly for me.' },
        { delay: 5200, preset: 'smile',   line: 'Thank you. That will be all.' }
      ]
    },
    {
      id: 'corpse',
      title: 'A Corpse Is Talking',
      tag: 'Confrontation',
      desc: 'Absolute stillness before the room goes silent.',
      beats: [
        { delay: 0,    preset: 'jito',  aura: true, line: '…' },
        { delay: 1800, preset: 'usume', rings: true, line: 'A corpse is talking.' }
      ]
    },
    {
      id: 'bang_moment',
      title: 'Open the Door · Bang.',
      tag: 'Climax',
      desc: 'A birthday cake, a closed door, and one soft word.',
      beats: [
        { delay: 0,    preset: 'neutral', line: 'Go ahead. Open the door.' },
        { delay: 2400, preset: 'smile',   bang: true, line: 'Bang.' }
      ]
    },
    {
      id: 'listening',
      title: 'I Am Always Listening',
      tag: 'Tokyo',
      desc: 'Through every lower creature in the city.',
      beats: [
        { delay: 0,    preset: 'usume', line: 'You thought we were alone in this room?' },
        { delay: 2800, preset: 'smile', line: 'The birds and rats in Tokyo tell me everything you say.' }
      ]
    },
    {
      id: 'reward',
      title: 'After Hours Reward',
      tag: 'Division 4',
      desc: 'Sunset fades over the office desk.',
      beats: [
        { delay: 0,    preset: 'smile', line: 'You did well today. Better than anyone else in Division 4.' },
        { delay: 2900, preset: 'winkL', line: 'If you keep listening to me, I’ll grant you one wish.' }
      ]
    }
  ];

  const TIPS = [
    'Tap or stroke her hair for a head pat.',
    'Tap her golden ringed eyes.',
    'Tap her cheek for a playful reaction.',
    'Click desk props directly (phone, coffee, tickets, fan).',
    'Press L to explore Division 4 or M for CSM moments.'
  ];

  let currentTod = ROOMS[QUERY.get('time')] ? QUERY.get('time') : 'sunset';
  let currentOutfit = OUTFITS.some(o => o.id === QUERY.get('outfit')) ? QUERY.get('outfit') : 'maid';
  let zoomedFull = false;
  let fanOn = false;
  let phonePulse = 0;
  let activeModal = null;
  let activeReactionIdx = -1;
  let activeMoment = null;
  let momentTimers = [];
  let auraTimer = 0;
  let tipIdx = 0;
  let rings = [];
  let sparkles = [];

  // ---------- Inject DOM ----------
  const roomWrap = document.createElement('div');
  roomWrap.id = 'csmRoomWrap';
  roomWrap.innerHTML = `<div id="csmRoomImg"></div>`;
  document.body.prepend(roomWrap);

  const floorEl = document.createElement('div');
  floorEl.id = 'csmFloor';
  document.body.appendChild(floorEl);

  const fxCanvas = document.createElement('canvas');
  fxCanvas.id = 'csmFxCanvas';
  document.body.appendChild(fxCanvas);

  const auraEl = document.createElement('div');
  auraEl.id = 'csmAura';
  document.body.appendChild(auraEl);

  const flashEl = document.createElement('div');
  flashEl.id = 'csmFlash';
  document.body.appendChild(flashEl);

  // Dedicated interactive hit layer (sits above #main/#stage so lib/app.js never swallows clicks or drags)
  const hitLayer = document.createElement('div');
  hitLayer.id = 'csmHitLayer';
  hitLayer.setAttribute('aria-label', 'Interactive Division 4 stage');
  PROPS.filter(p => p.hotspot).forEach(p => {
    const hs = document.createElement('button');
    hs.type = 'button';
    hs.className = 'csm-hotspot';
    hs.style.left = p.hotspot.x + '%';
    hs.style.top = p.hotspot.y + '%';
    hs.dataset.hotspot = p.id;
    hs.title = p.hotspot.label;
    hs.setAttribute('aria-label', p.hotspot.label);
    hs.innerHTML = `<span class="csm-hotspot-dot"></span><span class="csm-hotspot-lbl">${p.hotspot.label}</span>`;
    hs.addEventListener('click', e => {
      e.stopPropagation();
      const rect = hs.getBoundingClientRect();
      spawnRings(rect.left + rect.width / 2, rect.top + rect.height / 2, 2);
      p.run();
      window.dispatchEvent(new CustomEvent('csm:touch', { detail: { kind: 'prop', target: p.id, label: p.name } }));
    });
    hitLayer.appendChild(hs);
  });
  document.body.appendChild(hitLayer);

  const curtainEl = document.createElement('div');
  curtainEl.id = 'csmCurtain';
  curtainEl.innerHTML = `
    <svg class="csm-curtain-eye" viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <circle cx="32" cy="32" r="26" stroke="#ffcf92" stroke-width="1.6" stroke-opacity="0.7"/>
      <circle cx="32" cy="32" r="18" stroke="#e2a256" stroke-width="1.6" stroke-opacity="0.85"/>
      <circle cx="32" cy="32" r="10.5" stroke="#c9384a" stroke-width="1.6"/>
      <circle cx="32" cy="32" r="3.6" fill="#ffcf92"/>
    </svg>
    <h2>Special Division 4</h2>
    <p id="csmCurtainStatus">Opening Public Safety HQ…</p>
  `;
  document.body.appendChild(curtainEl);

  const hud = document.createElement('div');
  hud.id = 'csmHud';
  hud.innerHTML = `
    <div class="csm-top">
      <div id="csmIdentity">
        <button id="csmExploreBtn" type="button" title="Explore Division 4 (L)">
          <span>Explore Division 4</span>
          <svg viewBox="0 0 16 16"><path d="m3.5 6 4.5 4.5L12.5 6"/></svg>
        </button>
        <div class="csm-title-wrap" id="csmTitleTrigger" title="Explore Division 4 (L)">
          <div class="csm-title-row">
            <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
              <circle cx="18" cy="18" r="14" stroke="#ffcf92" stroke-width="1.5"/>
              <circle cx="18" cy="18" r="9.5" stroke="#e2a256" stroke-width="1.4"/>
              <circle cx="18" cy="18" r="5" stroke="#c9384a" stroke-width="1.4"/>
              <circle cx="18" cy="18" r="1.8" fill="#ffcf92"/>
            </svg>
            <h1>Makima-san</h1>
          </div>
          <span class="csm-subtitle" id="csmSubtitleText">Control Devil · Division 4</span>
        </div>
        <div id="csmSwitcher" role="group" aria-label="Switch look or studio">
          <button type="button" data-switch="maid" class="active">Maid</button>
          <button type="button" data-switch="offduty">Off-Duty</button>
          <button type="button" data-switch="studio">Studio</button>
        </div>
      </div>

      <nav id="csmNav" aria-label="Stage controls">
        <button id="csmViewBtn" type="button" title="Toggle close-up / full view (C)" aria-label="Toggle view">
          <svg viewBox="0 0 24 24"><path d="M9 4H4v5M15 4h5v5M4 15v5h5M20 15v5h-5"/><circle cx="12" cy="9.5" r="2.6"/><path d="M8 16.5q4-5.5 8 0"/></svg>
        </button>
        <button id="csmHideBtn" type="button" title="Hide controls (H)" aria-label="Hide controls">
          <svg viewBox="0 0 24 24"><path d="M2 12q10-12 20 0-10 12-20 0Z"/><circle cx="12" cy="12" r="3"/></svg>
        </button>
        <button id="gcMemoryBtn" type="button" title="Memory Manager" aria-label="Memory Manager">
          <svg viewBox="0 0 24 24"><path d="M12 4a5 5 0 0 0-5 5c0 1.4.5 2.5 1.3 3.4-.5.7-.8 1.5-.8 2.4A3.7 3.7 0 0 0 11 18.5V20h2v-1.5a3.7 3.7 0 0 0 3.5-3.7c0-.9-.3-1.7-.8-2.4.8-.9 1.3-2 1.3-3.4a5 5 0 0 0-5-5Z"/><path d="M12 4v14"/></svg>
        </button>
        <button id="gcSettingsBtn" type="button" title="Gemini Live Settings" aria-label="Gemini Live Settings">
          <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
        </button>
        <button id="csmHelpBtn" type="button" title="How to play (?)" aria-label="How to play">
          <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M9.2 9.2a2.8 2.8 0 1 1 4.8 2c-1 .8-2 1.2-2 2.8M12 17.2h.01"/></svg>
        </button>
      </nav>
    </div>

    <div class="csm-bottom">
      <div id="csmExchange">
        <div id="csmCaption">
          <div class="csm-speaker-row">
            <span class="csm-speaker-line"></span>
            <span id="csmSpeaker">MAKIMA-SAN</span>
            <span id="csmLiveDot"></span>
          </div>
          <div id="csmLine">Welcome back to Special Division 4. You’re right on time.</div>
        </div>
        <div id="csmReplies" role="group" aria-label="Reply to Makima-san"></div>
        <form id="gcTextRow" autocomplete="off">
          <input id="gcTextInput" type="text" placeholder="Say something to Makima-san…">
          <button id="gcSendBtn" type="submit">Send</button>
        </form>
      </div>

      <div class="csm-footer">
        <button id="csmTip" type="button" title="See touch & keyboard controls">
          <svg viewBox="0 0 24 24"><path d="M4 3l15 7.5-6.5 2-2 6.5Z"/><path d="m13 13 6 6"/></svg>
          <span id="csmTipText">Tap or stroke her hair for a head pat.</span>
        </button>

        <div id="csmActions">
          <div id="csmDeck" role="group" aria-label="Reaction playback">
            <span id="csmDeckTrack"></span>
            <button id="csmPrevBtn" type="button" title="Previous">‹</button>
            <button id="csmReplayBtn" type="button" title="Replay">↻</button>
            <button id="csmNextBtn" type="button" title="Next">›</button>
            <button id="csmDeckClose" type="button" title="Close">✕</button>
          </div>

          <div id="csmMoreWrap">
            <div id="csmMoreMenu" role="menu" aria-label="Stage & Tools Menu">
              <button id="csmMotionsBtn" class="csm-menu-item" type="button" role="menuitem"><span>🎬 Reactions</span><kbd>G</kbd></button>
              <button id="csmExprBtn" class="csm-menu-item" type="button" role="menuitem"><span>😊 Expressions</span><kbd>K</kbd></button>
              <button id="csmMomentsBtn" class="csm-menu-item" type="button" role="menuitem"><span>🎞 CSM Moments</span><kbd>M</kbd></button>
              <button id="csmOutfitsBtn" class="csm-menu-item" type="button" role="menuitem"><span>👗 Outfits &amp; Rooms</span><kbd>W</kbd></button>
              <div class="csm-menu-sep"></div>
              <button id="airiBtn" class="csm-menu-item airi-btn" type="button" role="menuitem" title="AIRI Standalone Studio (Multi-LLM, Voice TTS, Beras-TTS, Memory)"><span style="display:inline-flex;align-items:center;gap:7px;"><span class="airi-dot" aria-hidden="true"></span><span>AIRI Studio</span></span><small>Multi-LLM / Beras</small></button>
              <button id="airiVoiceBtn" class="csm-menu-item airi-voice-btn" type="button" role="menuitem" title="Hands-free voice chat with Standalone AIRI Brain + TTS">🎙 AIRI Voice</button>
              <button id="obsOverlayBtn" class="csm-menu-item" type="button" role="menuitem" title="Toggle OBS Broadcast Overlay (typewriter subtitles, emotion dot, voice bars)"><span>📺 OBS Overlay</span><small>Broadcast</small></button>
              <button id="miyoriaHubBtn" class="csm-menu-item" type="button" role="menuitem" title="View User Profiles, Affinity & Reminders"><span>📌 Profiles &amp; Reminders</span><small>Sync</small></button>
              <button id="vtSuiteBtn" class="csm-menu-item" type="button" role="menuitem"><span>⚡ VTuber Suite</span><small>Local / TTS / MCP</small></button>
              <button id="gcDiscordBtn" class="csm-menu-item" type="button" role="menuitem"><span>🎧 Discord &amp; Watch</span><small>Bot</small></button>
            </div>
            <button id="csmMoreBtn" class="csm-live-mini" type="button" title="Stage, Outfits, AIRI Studio, VTuber Suite & Discord" aria-haspopup="true" aria-expanded="false">⋯</button>
          </div>

          <button id="gcMuteBtn" class="csm-live-mini" type="button" title="Mute / Unmute mic" hidden>🎙</button>
          <button id="gcCamBtn" class="csm-live-mini" type="button" title="Turn on webcam so Makima-san can see you">📷</button>
          <button id="gcScreenBtn" class="csm-live-mini" type="button" title="Share Discord or movie screen so Makima-san can watch with you">🖥</button>
          <button id="gcChatToggle" class="csm-live-mini" type="button" title="Type a message to Makima-san">💬</button>
          <button id="gcCallBtn" type="button" title="Start live voice chat with Makima-san">Talk · Live 🎙</button>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(hud);

  const restoreBtn = document.createElement('button');
  restoreBtn.id = 'csmRestoreBtn';
  restoreBtn.type = 'button';
  restoreBtn.title = 'Show controls (H)';
  restoreBtn.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M2 12q10-12 20 0-10 12-20 0Z"/><circle cx="12" cy="12" r="3"/></svg>`;
  document.body.appendChild(restoreBtn);

  const returnStageBtn = document.createElement('button');
  returnStageBtn.id = 'csmReturnStage';
  returnStageBtn.type = 'button';
  returnStageBtn.textContent = '← Back to Division 4';
  document.body.appendChild(returnStageBtn);

  const modalBackdrop = document.createElement('div');
  modalBackdrop.id = 'csmModalBackdrop';
  modalBackdrop.innerHTML = `<div class="csm-modal" id="csmModalContent" role="dialog" aria-modal="true"></div>`;
  document.body.appendChild(modalBackdrop);

  // ---------- Helpers for Anime2.5DRig ----------
  function setParam(id, val) {
    const el = document.getElementById(id);
    if (!el) return;
    el.value = String(val);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function applyPreset(name) {
    const target = document.querySelector(`button[data-preset="${name}"]`);
    if (!target) return;
    if (!target.classList.contains('active')) target.click();
  }

  function clearPreset() {
    document.querySelectorAll('button[data-preset].active').forEach(b => b.click());
  }

  function setLayerVisible(layerName, visible) {
    const cards = document.querySelectorAll('#layers .layer-card');
    cards.forEach(card => {
      const nameEl = card.querySelector('.layer-name');
      const cb = card.querySelector('input[type="checkbox"]');
      if (nameEl && cb && nameEl.textContent.trim().toLowerCase() === layerName.toLowerCase()) {
        if (cb.checked !== visible) {
          cb.checked = visible;
          cb.dispatchEvent(new Event('change', { bubbles: true }));
        }
      }
    });
  }

  function keepMakimaStill() {
    ['tgTalk', 'tgRand', 'tgIdle', 'tgMouse', 'tgBlink', 'tgPhys'].forEach(id => {
      const b = document.getElementById(id);
      if (b && b.classList.contains('on')) b.click();
    });
    ['pAngleX', 'pAngleY', 'pAngleZ', 'pBody', 'pBodyTurn', 'pEyeX', 'pEyeY', 'pWind', 'pBust', 'pPhysAmp', 'pFhAmp', 'pAccAmp'].forEach(id => {
      setParam(id, 0);
    });
  }

  // ---------- Dialogue & Replies ----------
  const speakerEl = document.getElementById('csmSpeaker');
  const lineEl = document.getElementById('csmLine');
  const repliesEl = document.getElementById('csmReplies');
  const liveDotEl = document.getElementById('csmLiveDot');

  function say(text, replies = [], isError = false) {
    lineEl.textContent = text;
    lineEl.classList.toggle('error', !!isError);
    repliesEl.innerHTML = '';
    if (Array.isArray(replies) && replies.length) {
      replies.forEach(r => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'csm-reply-btn';
        b.textContent = r.label;
        b.addEventListener('click', () => {
          if (r.preset) applyPreset(r.preset);
          if (r.aura) triggerAura(2200);
          if (r.bang) triggerBang();
          say(r.line, r.next || []);
        });
        repliesEl.appendChild(b);
      });
    }
  }

  // ---------- Visual FX (Control Rings, Sparkles, Aura, Bang, Ambient Particles) ----------
  function triggerAura(ms = 2600) {
    clearTimeout(auraTimer);
    auraEl.classList.add('active');
    auraTimer = setTimeout(() => auraEl.classList.remove('active'), ms);
  }

  function triggerBang() {
    document.body.classList.remove('csm-bang');
    void document.body.offsetWidth;
    document.body.classList.add('csm-bang');
    triggerAura(2000);
    spawnRings(window.innerWidth * 0.5, window.innerHeight * 0.44, 4);
    setTimeout(() => document.body.classList.remove('csm-bang'), 600);
  }

  function spawnRings(x, y, count = 3) {
    for (let i = 0; i < count; i++) {
      rings.push({ x, y, r: 8 + i * 14, maxR: 115 + i * 44, alpha: 0.85 - i * 0.14, delay: i * 4 });
    }
  }

  function spawnSparkles(x, y, count = 10) {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.5;
      const spd = 1.1 + Math.random() * 2.2;
      sparkles.push({
        x, y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 0.6,
        r: 1.6 + Math.random() * 2.2,
        alpha: 0.95
      });
    }
  }

  // ---------- Time of Day & Outfit Management ----------
  const roomImgEl = document.getElementById('csmRoomImg');

  function setTimeOfDay(tod) {
    if (!ROOMS[tod]) return;
    currentTod = tod;
    document.body.dataset.tod = tod;
    roomImgEl.style.backgroundImage = `url("${ROOMS[tod].img}")`;
    const sub = document.getElementById('csmSubtitleText');
    if (sub) sub.textContent = `Control Devil · Division 4 (${ROOMS[tod].label})`;
    if (activeModal === 'explore') renderModal('explore');
  }

  function setOutfit(outfitId, announce = true) {
    const o = OUTFITS.find(x => x.id === outfitId) || OUTFITS[0];
    currentOutfit = o.id;
    document.body.dataset.outfit = o.id;
    setLayerVisible('headwear', o.headwear);
    if (o.tod) setTimeOfDay(o.tod);

    document.querySelectorAll('#csmSwitcher button').forEach(b => {
      const m = b.dataset.switch;
      b.classList.toggle('active', (m === 'maid' && o.headwear) || (m === 'offduty' && !o.headwear));
    });

    try {
      const u = new URL(location.href);
      u.searchParams.set('outfit', o.id);
      history.replaceState(null, '', u.toString());
    } catch {}

    if (announce) {
      applyPreset('smile');
      say(o.line, o.replies);
    }
    if (activeModal === 'outfits') renderModal('outfits');
  }

  // ---------- Camera Framing (Close-up vs Full) ----------
  function applyStageCamera() {
    const btn = document.getElementById('btnZoom');
    if (btn) btn.click();
    const cv = document.getElementById('cv');
    if (!cv) return;
    const scaleBoost = zoomedFull ? 0.96 : 1.12;
    const yShift = zoomedFull ? 10 : 42;
    cv.style.transformOrigin = '50% 24%';
    cv.style.transition = 'transform 0.35s cubic-bezier(0.22, 1, 0.36, 1)';
    cv.style.transform = `translate3d(0px, ${yShift}px, 0) scale(${scaleBoost})`;
    document.getElementById('csmViewBtn')?.classList.toggle('active', zoomedFull);
  }

  // ---------- Reactions & Moments Playback ----------
  const deckEl = document.getElementById('csmDeck');
  const deckTrackEl = document.getElementById('csmDeckTrack');

  function stopMoments() {
    momentTimers.forEach(t => clearTimeout(t));
    momentTimers = [];
    activeMoment = null;
  }

  function playReaction(idx) {
    stopMoments();
    activeReactionIdx = (idx + REACTIONS.length) % REACTIONS.length;
    const m = REACTIONS[activeReactionIdx];
    deckEl.classList.add('open');
    deckTrackEl.textContent = `${activeReactionIdx + 1}/${REACTIONS.length} · ${m.name}`;
    applyPreset(m.preset);
    if (m.aura) triggerAura(2600);
    if (m.rings) spawnRings(window.innerWidth * 0.5, window.innerHeight * 0.4, 3);
    if (m.bang) triggerBang();
    say(m.line);
  }

  function playMoment(moment) {
    stopMoments();
    activeMoment = moment;
    activeReactionIdx = -1;
    closeModal();
    deckEl.classList.add('open');
    moment.beats.forEach((beat, idx) => {
      const tid = setTimeout(() => {
        deckTrackEl.textContent = `${moment.title} (${idx + 1}/${moment.beats.length})`;
        if (beat.preset) applyPreset(beat.preset);
        if (beat.aura) triggerAura(2400);
        if (beat.rings) spawnRings(window.innerWidth * 0.5, window.innerHeight * 0.4, 3);
        if (beat.bang) triggerBang();
        say(beat.line);
      }, beat.delay);
      momentTimers.push(tid);
    });
  }

  // ---------- Take Composited Photo ----------
  function takePhoto() {
    const cv = document.getElementById('cv');
    if (!cv) return;
    const out = document.createElement('canvas');
    out.width = 1600;
    out.height = 900;
    const ctx = out.getContext('2d');
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const ir = img.width / img.height;
      const cr = out.width / out.height;
      let sx = 0, sy = 0, sw = img.width, sh = img.height;
      if (ir > cr) { sw = img.height * cr; sx = (img.width - sw) / 2; }
      else { sh = img.width / cr; sy = (img.height - sh) / 2; }
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, out.width, out.height);

      const mh = out.height * 1.05;
      const mw = (cv.width / Math.max(1, cv.height)) * mh;
      ctx.drawImage(cv, (out.width - mw) / 2, out.height - mh + 35, mw, mh);

      const a = document.createElement('a');
      a.download = `makima-division4-${currentTod}-${currentOutfit}.png`;
      a.href = out.toDataURL('image/png');
      a.click();
      say('A souvenir from Special Division 4. Keep it somewhere safe.');
    };
    img.src = ROOMS[currentTod].img;
  }

  // ---------- Modals ----------
  const modalContent = document.getElementById('csmModalContent');

  function openModal(kind) {
    activeModal = kind;
    renderModal(kind);
    modalBackdrop.classList.add('open');
  }

  function closeModal() {
    activeModal = null;
    modalBackdrop.classList.remove('open');
  }

  function renderModal(kind) {
    if (kind === 'explore') {
      modalContent.innerHTML = `
        <div class="csm-modal-head">
          <div>
            <div class="csm-modal-eyebrow">Public Safety HQ</div>
            <h3>Division 4 · ${ROOMS[currentTod].label}</h3>
          </div>
          <button class="csm-modal-close" type="button" aria-label="Close">✕</button>
        </div>
        <div class="csm-section-label">Time of Day</div>
        <div class="csm-pill-grid">
          ${Object.entries(ROOMS).map(([k, r]) => `<button type="button" class="csm-chip ${k === currentTod ? 'active' : ''}" data-tod="${k}">${r.label}</button>`).join('')}
        </div>
        <div class="csm-section-label">Interact with Office Props</div>
        <div class="csm-card-grid">
          ${PROPS.map(p => `
            <button type="button" class="csm-card" data-prop="${p.id}">
              <div class="csm-card-title"><span>${p.name}</span><span class="csm-card-tag">${p.tag}</span></div>
              <div class="csm-card-desc">${p.desc}</div>
            </button>
          `).join('')}
        </div>
      `;
      modalContent.querySelectorAll('[data-tod]').forEach(b => b.addEventListener('click', () => setTimeOfDay(b.dataset.tod)));
      modalContent.querySelectorAll('[data-prop]').forEach(b => b.addEventListener('click', () => {
        const p = PROPS.find(x => x.id === b.dataset.prop);
        closeModal();
        if (p) p.run();
      }));
    } else if (kind === 'motions') {
      modalContent.innerHTML = `
        <div class="csm-modal-head">
          <div>
            <div class="csm-modal-eyebrow">Expression Library</div>
            <h3>12 Makima Reactions</h3>
          </div>
          <button class="csm-modal-close" type="button" aria-label="Close">✕</button>
        </div>
        <div class="csm-card-grid">
          ${REACTIONS.map((m, i) => `
            <button type="button" class="csm-card ${i === activeReactionIdx ? 'active' : ''}" data-motion="${i}">
              <div class="csm-card-title"><span>${m.name}</span><span class="csm-card-tag">${m.tag}</span></div>
              <div class="csm-card-desc">${m.desc}</div>
            </button>
          `).join('')}
        </div>
      `;
      modalContent.querySelectorAll('[data-motion]').forEach(b => b.addEventListener('click', () => {
        closeModal();
        playReaction(Number(b.dataset.motion));
      }));
    } else if (kind === 'expressions') {
      const presets = [
        ['neutral', 'Calm'], ['smile', 'Warm Smile'], ['usume', 'Half-Closed'],
        ['jito', 'Cold Stare'], ['surprise', 'Surprised'], ['winkL', 'Wink Left'], ['winkR', 'Wink Right']
      ];
      const activePreset = window.Anime25D?.state?.()?.activePreset || null;
      const curEye = document.getElementById('pEyeL')?.value || '0.44';
      const curSmile = document.getElementById('pMouthForm')?.value || '0';
      const curBrow = document.getElementById('pBrow')?.value || '0';
      modalContent.innerHTML = `
        <div class="csm-modal-head">
          <div>
            <div class="csm-modal-eyebrow">Direct Face Control</div>
            <h3>Expressions</h3>
          </div>
          <button class="csm-modal-close" type="button" aria-label="Close">✕</button>
        </div>
        <div class="csm-section-label">Expression Presets</div>
        <div class="csm-pill-grid">
          ${presets.map(([k, lbl]) => `<button type="button" class="csm-chip ${activePreset === k ? 'active' : ''}" data-expr-pick="${k}">${lbl}</button>`).join('')}
          <button type="button" class="csm-chip" data-expr-clear="1">Reset</button>
        </div>
        <div class="csm-section-label">Fine Tuning</div>
        <div class="csm-slider-row"><label>Eye Open</label><input id="csmSlEye" type="range" min="0" max="1" step="0.01" value="${curEye}"><span id="csmValEye">${Number(curEye).toFixed(2)}</span></div>
        <div class="csm-slider-row"><label>Smile Form</label><input id="csmSlSmile" type="range" min="-1" max="1" step="0.01" value="${curSmile}"><span id="csmValSmile">${Number(curSmile).toFixed(2)}</span></div>
        <div class="csm-slider-row"><label>Brow Height</label><input id="csmSlBrow" type="range" min="-1" max="1" step="0.01" value="${curBrow}"><span id="csmValBrow">${Number(curBrow).toFixed(2)}</span></div>
        <div class="csm-section-label">Snapshot & Effects</div>
        <div class="csm-pill-grid">
          <button type="button" class="csm-chip active" id="csmPhotoBtn">Take a Photo (PNG)</button>
          <button type="button" class="csm-chip" id="csmAuraToggleBtn">Pulse Control Aura</button>
        </div>
      `;
      modalContent.querySelectorAll('[data-expr-pick]').forEach(b => b.addEventListener('click', () => {
        applyPreset(b.dataset.exprPick);
        modalContent.querySelectorAll('[data-expr-pick]').forEach(x => x.classList.toggle('active', x === b));
      }));
      modalContent.querySelector('[data-expr-clear]')?.addEventListener('click', () => {
        clearPreset();
        setParam('pEyeL', 0.44); setParam('pEyeR', 0.44); setParam('pMouthForm', 0); setParam('pBrow', 0);
        renderModal('expressions');
      });
      const bindSl = (slId, valId, targets) => {
        const sl = modalContent.querySelector('#' + slId);
        const vl = modalContent.querySelector('#' + valId);
        if (!sl) return;
        sl.addEventListener('input', () => {
          vl.textContent = Number(sl.value).toFixed(2);
          targets.forEach(t => setParam(t, sl.value));
        });
      };
      bindSl('csmSlEye', 'csmValEye', ['pEyeL', 'pEyeR']);
      bindSl('csmSlSmile', 'csmValSmile', ['pMouthForm']);
      bindSl('csmSlBrow', 'csmValBrow', ['pBrow']);
      modalContent.querySelector('#csmPhotoBtn')?.addEventListener('click', () => { closeModal(); takePhoto(); });
      modalContent.querySelector('#csmAuraToggleBtn')?.addEventListener('click', () => { triggerAura(3200); spawnRings(window.innerWidth * 0.5, window.innerHeight * 0.42, 4); });
    } else if (kind === 'moments') {
      modalContent.innerHTML = `
        <div class="csm-modal-head">
          <div>
            <div class="csm-modal-eyebrow">Chainsaw Man Archive</div>
            <h3>Captioned Moments</h3>
          </div>
          <button class="csm-modal-close" type="button" aria-label="Close">✕</button>
        </div>
        <div class="csm-card-grid">
          ${MOMENTS.map(m => `
            <button type="button" class="csm-card" data-moment="${m.id}">
              <div class="csm-card-title"><span>${m.title}</span><span class="csm-card-tag">${m.tag}</span></div>
              <div class="csm-card-desc">${m.desc}</div>
            </button>
          `).join('')}
        </div>
      `;
      modalContent.querySelectorAll('[data-moment]').forEach(b => b.addEventListener('click', () => {
        const m = MOMENTS.find(x => x.id === b.dataset.moment);
        if (m) playMoment(m);
      }));
    } else if (kind === 'outfits') {
      modalContent.innerHTML = `
        <div class="csm-modal-head">
          <div>
            <div class="csm-modal-eyebrow">Wardrobe & Mood</div>
            <h3>Outfits & Atmosphere</h3>
          </div>
          <button class="csm-modal-close" type="button" aria-label="Close">✕</button>
        </div>
        <div class="csm-card-grid">
          ${OUTFITS.map(o => `
            <button type="button" class="csm-card ${o.id === currentOutfit ? 'active' : ''}" data-outfit-pick="${o.id}">
              <div class="csm-card-title"><span>${o.name}</span><span class="csm-card-tag">${o.tag}</span></div>
              <div class="csm-card-desc">${o.desc}</div>
            </button>
          `).join('')}
        </div>
      `;
      modalContent.querySelectorAll('[data-outfit-pick]').forEach(b => b.addEventListener('click', () => {
        closeModal();
        setOutfit(b.dataset.outfitPick, true);
      }));
    } else if (kind === 'help') {
      modalContent.innerHTML = `
        <div class="csm-modal-head">
          <div>
            <div class="csm-modal-eyebrow">Controls & Guide</div>
            <h3>How to Interact</h3>
          </div>
          <button class="csm-modal-close" type="button" aria-label="Close">✕</button>
        </div>
        <div class="csm-section-label">Direct Touch & Click</div>
        <ul class="csm-guide-list">
          <li><b>Head Pat</b><span>Tap or stroke her red hair</span></li>
          <li><b>Control Gaze</b><span>Tap her golden ringed eyes</span></li>
          <li><b>Cheek Tap</b><span>Tap her cheek for a reaction</span></li>
          <li><b>Office Props</b><span>Click the glowing desk dots (phone, coffee, fan, tickets, dossiers)</span></li>
        </ul>
        <div class="csm-section-label">Keyboard Shortcuts</div>
        <ul class="csm-guide-list">
          <li><span>Explore Division 4</span><kbd>L</kbd></li>
          <li><span>Reactions / Expressions / Moments / Outfits</span><span><kbd>G</kbd> <kbd>K</kbd> <kbd>M</kbd> <kbd>W</kbd></span></li>
          <li><span>Close-up / Hide HUD</span><span><kbd>C</kbd> <kbd>H</kbd></span></li>
        </ul>
        <p style="margin:14px 0 0;font-size:11.5px;color:var(--csm-muted);line-height:1.5;">
          Unofficial Chainsaw Man fan companion · Static 2.5D PSD Rig + Gemini Live Voice API with Persistent Memory. Switch to <b>Studio</b> in the top-left to edit layers or OBS sync.
        </p>
      `;
    }
    modalContent.querySelector('.csm-modal-close')?.addEventListener('click', closeModal);
  }

  modalBackdrop.addEventListener('click', e => { if (e.target === modalBackdrop) closeModal(); });

  // ---------- Direct Character Interactions on #csmHitLayer (Mouse + Touch) ----------
  function getMakimaZone(clientX, clientY) {
    const cv = document.getElementById('cv');
    if (!cv) return null;
    const r = cv.getBoundingClientRect();
    if (r.width < 10 || r.height < 10) return null;
    const rx = (clientX - r.left) / r.width;
    const ry = (clientY - r.top) / r.height;
    if (rx < 0.14 || rx > 0.86 || ry < 0.02 || ry > 0.98) return null;
    if (ry < 0.30 && rx >= 0.20 && rx <= 0.80) return 'hair';
    if (ry >= 0.30 && ry < 0.44 && rx >= 0.25 && rx <= 0.75) return 'eyes';
    if (ry >= 0.44 && ry < 0.56 && rx >= 0.25 && rx <= 0.75) return 'cheek';
    if (ry >= 0.56 && ry <= 0.95 && rx >= 0.18 && rx <= 0.82) return 'outfit';
    return null;
  }

  let strokePrev = null;
  let strokeDist = 0;
  let lastHeadPatAt = 0;

  function triggerHeadPat(x, y) {
    const now = performance.now();
    if (now - lastHeadPatAt < 900) return;
    lastHeadPatAt = now;
    spawnSparkles(x, y, 12);
    spawnRings(x, y, 1);
    applyPreset('smile');
    window.dispatchEvent(new CustomEvent('csm:touch', { detail: { kind: 'body', target: 'hair', label: 'head pat' } }));
    say('My, my… you’re quite bold today.', [
      { label: 'Sorry, Miss Makima.', line: 'I didn’t say you had to stop.', preset: 'winkL' },
      { label: 'Your hair looked soft.', line: 'Careful—I might start expecting you to brush it.', preset: 'smile' }
    ]);
  }

  hitLayer.addEventListener('pointermove', e => {
    if (!document.body.classList.contains('csm-stage') || activeModal) return;
    const zone = getMakimaZone(e.clientX, e.clientY);
    hitLayer.style.cursor = zone ? 'pointer' : 'default';

    // Stroke detection works on both mouse hover-stroke and touch drag (no e.movementX dependency!)
    if (zone === 'hair') {
      if (strokePrev) {
        strokeDist += Math.hypot(e.clientX - strokePrev.x, e.clientY - strokePrev.y);
        if (strokeDist > 110) {
          strokeDist = 0;
          triggerHeadPat(e.clientX, e.clientY);
        }
      }
      strokePrev = { x: e.clientX, y: e.clientY };
    } else {
      strokePrev = null;
      strokeDist = 0;
    }
  });

  hitLayer.addEventListener('pointerup', () => { strokePrev = null; strokeDist = 0; });

  hitLayer.addEventListener('click', e => {
    if (!document.body.classList.contains('csm-stage') || activeModal) return;
    if (e.target.closest('.csm-hotspot')) return;
    const zone = getMakimaZone(e.clientX, e.clientY);
    if (!zone) return;

    if (zone === 'hair') {
      triggerHeadPat(e.clientX, e.clientY);
    } else if (zone === 'eyes') {
      spawnRings(e.clientX, e.clientY, 3);
      triggerAura(2200);
      applyPreset('usume');
      window.dispatchEvent(new CustomEvent('csm:touch', { detail: { kind: 'body', target: 'eyes', label: 'golden ringed eyes' } }));
      say('Look directly at me. Don’t look away.', [
        { label: 'Yes, Miss Makima.', line: 'Good. Now tell me what you’re thinking.', preset: 'smile' },
        { label: 'I can’t look away…', line: 'That’s the point, isn’t it?', preset: 'winkL' }
      ]);
    } else if (zone === 'cheek') {
      spawnRings(e.clientX, e.clientY, 2);
      spawnSparkles(e.clientX, e.clientY, 8);
      applyPreset('winkL');
      window.dispatchEvent(new CustomEvent('csm:touch', { detail: { kind: 'body', target: 'cheek', label: 'cheek tap' } }));
      say('Are you testing my patience, or asking for a reward?', [
        { label: 'A reward, please.', line: 'Finish your shift first. Then we’ll talk.', preset: 'smile' },
        { label: 'Just checking.', line: 'Bold as ever.', preset: 'usume' }
      ]);
    } else if (zone === 'outfit') {
      spawnSparkles(e.clientX, e.clientY, 8);
      applyPreset('jito');
      window.dispatchEvent(new CustomEvent('csm:touch', { detail: { kind: 'body', target: 'outfit', label: 'outfit tap' } }));
      say(
        currentOutfit === 'maid'
          ? 'Mind the lace and the cat charms. You’re still on duty in Division 4.'
          : 'Mind your hands. You’re still on duty in Special Division 4.',
        [
          { label: 'Apologies, Miss Makima.', line: 'Forgiven. Just stay focused.', preset: 'smile' },
          { label: 'Woof.', line: 'Heh… good dog.', preset: 'winkL' }
        ]
      );
    }
  });

  // ---------- Wire Buttons & Shortcuts ----------
  const moreBtn = document.getElementById('csmMoreBtn');
  const moreMenu = document.getElementById('csmMoreMenu');
  function closeMoreMenu() {
    moreMenu?.classList.remove('open');
    moreBtn?.setAttribute('aria-expanded', 'false');
  }
  moreBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = moreMenu?.classList.toggle('open');
    moreBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  });
  moreMenu?.addEventListener('click', () => closeMoreMenu());
  document.addEventListener('click', (e) => {
    if (moreMenu?.classList.contains('open') && !e.target.closest('#csmMoreWrap')) closeMoreMenu();
  });

  document.getElementById('csmExploreBtn').addEventListener('click', () => openModal('explore'));
  document.getElementById('csmTitleTrigger').addEventListener('click', () => openModal('explore'));
  document.getElementById('csmMotionsBtn').addEventListener('click', () => openModal('motions'));
  document.getElementById('csmExprBtn').addEventListener('click', () => openModal('expressions'));
  document.getElementById('csmMomentsBtn').addEventListener('click', () => openModal('moments'));
  document.getElementById('csmOutfitsBtn').addEventListener('click', () => openModal('outfits'));
  document.getElementById('csmHelpBtn').addEventListener('click', () => openModal('help'));
  document.getElementById('csmTip').addEventListener('click', () => openModal('help'));

  document.getElementById('csmPrevBtn').addEventListener('click', () => {
    if (activeMoment) {
      const i = (MOMENTS.indexOf(activeMoment) - 1 + MOMENTS.length) % MOMENTS.length;
      playMoment(MOMENTS[i]);
    } else {
      playReaction(activeReactionIdx - 1);
    }
  });
  document.getElementById('csmReplayBtn').addEventListener('click', () => {
    if (activeMoment) playMoment(activeMoment);
    else playReaction(activeReactionIdx < 0 ? 0 : activeReactionIdx);
  });
  document.getElementById('csmNextBtn').addEventListener('click', () => {
    if (activeMoment) {
      const i = (MOMENTS.indexOf(activeMoment) + 1) % MOMENTS.length;
      playMoment(MOMENTS[i]);
    } else {
      playReaction(activeReactionIdx + 1);
    }
  });
  document.getElementById('csmDeckClose').addEventListener('click', () => {
    stopMoments();
    deckEl.classList.remove('open');
    activeReactionIdx = -1;
  });

  document.getElementById('csmViewBtn').addEventListener('click', () => {
    zoomedFull = !zoomedFull;
    applyStageCamera();
  });

  function toggleHudHidden() {
    document.body.classList.toggle('csm-hud-hidden');
  }
  document.getElementById('csmHideBtn').addEventListener('click', toggleHudHidden);
  restoreBtn.addEventListener('click', toggleHudHidden);

  function enterStudio() {
    closeModal();
    document.body.classList.remove('csm-stage');
    const cv = document.getElementById('cv');
    if (cv) { cv.style.transform = ''; cv.style.transformOrigin = ''; }
    setTimeout(() => document.getElementById('btnZoom')?.click(), 60);
  }
  function enterStage() {
    document.body.classList.add('csm-stage');
    keepMakimaStill();
    setTimeout(applyStageCamera, 60);
  }

  returnStageBtn.addEventListener('click', enterStage);

  document.querySelectorAll('#csmSwitcher button').forEach(b => {
    b.addEventListener('click', () => {
      const target = b.dataset.switch;
      if (target === 'studio') enterStudio();
      else setOutfit(target, true);
    });
  });

  window.addEventListener('keydown', e => {
    if (!document.body.classList.contains('csm-stage')) return;
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    const k = e.key.toLowerCase();
    if (k === 'escape') {
      if (activeModal) closeModal();
      else if (document.body.classList.contains('csm-hud-hidden')) toggleHudHidden();
      else if (deckEl.classList.contains('open')) { stopMoments(); deckEl.classList.remove('open'); }
      return;
    }
    if (k === 'l') openModal('explore');
    else if (k === 'g') openModal('motions');
    else if (k === 'k') openModal('expressions');
    else if (k === 'm') openModal('moments');
    else if (k === 'w') openModal('outfits');
    else if (k === 'c') { zoomedFull = !zoomedFull; applyStageCamera(); }
    else if (k === 'h') toggleHudHidden();
    else if (e.key === '?') openModal('help');
  });

  // ---------- Atmospheric Canvas Loop (Dust Motes / Rain / Control Rings / Sparkles) ----------
  const fxCtx = fxCanvas.getContext('2d');
  const motes = Array.from({ length: 38 }, () => ({
    x: Math.random(),
    y: Math.random(),
    r: 0.9 + Math.random() * 2.0,
    vx: (Math.random() - 0.5) * 0.00016,
    vy: -0.00011 - Math.random() * 0.0002,
    phase: Math.random() * Math.PI * 2
  }));
  const raindrops = Array.from({ length: 64 }, () => ({
    x: Math.random(),
    y: Math.random(),
    len: 14 + Math.random() * 22,
    speed: 0.008 + Math.random() * 0.009
  }));

  function resizeFx() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
    fxCanvas.width = Math.floor(window.innerWidth * dpr);
    fxCanvas.height = Math.floor(window.innerHeight * dpr);
    fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  resizeFx();
  window.addEventListener('resize', () => { resizeFx(); if (document.body.classList.contains('csm-stage')) applyStageCamera(); });

  let lastFxTick = 0;
  function renderFx(t) {
    requestAnimationFrame(renderFx);
    if (document.hidden || !document.body.classList.contains('csm-stage') || document.body.classList.contains('csm-pet')) return;
    // Cap ambient particle canvas to ~30fps (cuts CPU/GPU overhead in half with identical visual feel)
    if (t - lastFxTick < 32 && rings.length === 0 && sparkles.length === 0) return;
    lastFxTick = t;
    {
      const W = window.innerWidth, H = window.innerHeight;
      fxCtx.clearRect(0, 0, W, H);

      if (currentTod === 'night') {
        fxCtx.strokeStyle = 'rgba(195, 220, 255, 0.16)';
        fxCtx.lineWidth = 1;
        fxCtx.beginPath();
        for (const d of raindrops) {
          d.y += d.speed;
          d.x -= d.speed * 0.14;
          if (d.y > 0.72) { d.y = -0.05; d.x = Math.random() * 1.1; }
          const x = d.x * W, y = d.y * H;
          fxCtx.moveTo(x, y);
          fxCtx.lineTo(x - 3, y + d.len);
        }
        fxCtx.stroke();
      } else {
        for (const m of motes) {
          m.x += m.vx + (fanOn ? 0.00075 : 0);
          m.y += m.vy;
          if (m.y < -0.04) { m.y = 1.04; m.x = Math.random(); }
          if (m.x > 1.04) m.x = -0.04;
          if (m.x < -0.04) m.x = 1.04;
          const a = 0.18 + 0.24 * Math.sin(t * 0.0014 + m.phase);
          fxCtx.fillStyle = currentTod === 'sunset'
            ? `rgba(255, 208, 148, ${a.toFixed(3)})`
            : `rgba(255, 244, 218, ${a.toFixed(3)})`;
          fxCtx.beginPath();
          fxCtx.arc(m.x * W, m.y * H, m.r, 0, Math.PI * 2);
          fxCtx.fill();
        }
      }

      if (phonePulse > 0.01) {
        phonePulse *= 0.975;
        const gx = W * 0.31, gy = H * 0.74;
        const grad = fxCtx.createRadialGradient(gx, gy, 4, gx, gy, 110);
        grad.addColorStop(0, `rgba(235, 58, 72, ${(phonePulse * 0.45).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(235, 58, 72, 0)');
        fxCtx.fillStyle = grad;
        fxCtx.beginPath();
        fxCtx.arc(gx, gy, 110, 0, Math.PI * 2);
        fxCtx.fill();
      }

      for (let i = rings.length - 1; i >= 0; i--) {
        const rg = rings[i];
        if (rg.delay > 0) { rg.delay--; continue; }
        rg.r += 2.8;
        rg.alpha *= 0.94;
        if (rg.alpha < 0.02 || rg.r > rg.maxR) { rings.splice(i, 1); continue; }
        fxCtx.strokeStyle = `rgba(255, 207, 146, ${rg.alpha.toFixed(3)})`;
        fxCtx.lineWidth = 1.6;
        fxCtx.beginPath();
        fxCtx.arc(rg.x, rg.y, rg.r, 0, Math.PI * 2);
        fxCtx.stroke();
      }

      for (let i = sparkles.length - 1; i >= 0; i--) {
        const sp = sparkles[i];
        sp.x += sp.vx;
        sp.y += sp.vy;
        sp.vy += 0.03;
        sp.alpha *= 0.93;
        if (sp.alpha < 0.03) { sparkles.splice(i, 1); continue; }
        fxCtx.fillStyle = `rgba(255, 218, 158, ${sp.alpha.toFixed(3)})`;
        fxCtx.beginPath();
        fxCtx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2);
        fxCtx.fill();
      }
    }
  }
  requestAnimationFrame(renderFx);

  setInterval(() => {
    tipIdx = (tipIdx + 1) % TIPS.length;
    const el = document.getElementById('csmTipText');
    if (el) el.textContent = TIPS[tipIdx];
  }, 6000);

  // ---------- Boot & Wait for Makima PSD ----------
  if (!START_STUDIO) {
    document.body.classList.add('csm-stage');
  }
  if (START_PET) {
    document.body.classList.add('csm-pet');
  }
  setTimeOfDay(currentTod);

  say('Welcome back to Special Division 4. You’re right on time.', [
    { label: 'Yes, Miss Makima.', line: 'Good. Take a breath before we begin.', preset: 'smile' },
    { label: 'Woof.', line: 'Heh… already in a good mood today, I see.', preset: 'winkL' }
  ]);

  let stageReadyDone = false;
  function finishStageBoot() {
    if (stageReadyDone) return;
    stageReadyDone = true;
    clearInterval(bootTimer);
    setOutfit(currentOutfit, false);
    keepMakimaStill();
    if (document.body.classList.contains('csm-stage')) {
      applyStageCamera();
    }
    setTimeout(() => curtainEl.classList.add('done'), 220);
  }

  window.addEventListener('anime25d:ready', finishStageBoot);

  const curtainStatusEl = document.getElementById('csmCurtainStatus');
  let bootChecks = 0;
  const bootTimer = setInterval(() => {
    bootChecks++;
    const nativeStatus = document.getElementById('appStatus')?.textContent?.trim();
    if (curtainStatusEl && nativeStatus) {
      curtainStatusEl.textContent = nativeStatus;
    }
    if (bootChecks > 400) {
      clearInterval(bootTimer);
      curtainEl.classList.add('done');
      say('The 2.5D model took too long to load. Switch to Studio to open a PSD manually.', [], true);
    }
  }, 150);

  // ---------- Public Bridge for Gemini Live Companion ----------
  window.CSMStage = {
    say,
    setLiveStatus(label, dotState) {
      speakerEl.textContent = label ? `MAKIMA · ${label.toUpperCase()}` : 'MAKIMA';
      liveDotEl.className = dotState || '';
    },
    triggerAura,
    triggerBang,
    spawnRings,
    spawnSparkles,
    applyPreset,
    keepMakimaStill,
    setOutfit(outfitId, announce = false) {
      const found = OUTFITS.find(o => o.id === outfitId);
      if (!found) return false;
      setOutfit(found.id, announce);
      return true;
    },
    setTimeOfDay(tod) {
      if (!ROOMS[tod]) return false;
      setTimeOfDay(tod);
      return true;
    },
    playMomentById(id) {
      const m = MOMENTS.find(x => x.id === id);
      if (!m) return false;
      playMoment(m);
      return true;
    },
    playPropById(id) {
      const p = PROPS.find(x => x.id === id);
      if (!p) return false;
      p.run();
      return true;
    },
    playReactionById(id) {
      const idx = REACTIONS.findIndex(x => x.id === id);
      if (idx < 0) return false;
      playReaction(idx);
      return true;
    },
    setCameraView(view) {
      zoomedFull = (view === 'full');
      applyStageCamera();
      return true;
    },
    getState() {
      return {
        timeOfDay: currentTod,
        outfit: currentOutfit,
        fanOn: !!fanOn,
        cameraView: zoomedFull ? 'full' : 'closeup',
        availableOutfits: OUTFITS.map(o => o.id),
        availableTimes: Object.keys(ROOMS),
        availableProps: PROPS.map(p => p.id),
        availableMoments: MOMENTS.map(m => m.id)
      };
    }
  };
})();
