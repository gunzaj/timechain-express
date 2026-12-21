(() => {
  const THEMES = {
    current: 'Current Baseline: Warm Cream + Rounded-2xl + Pastel Breakdown',
    posthog: 'PostHog: Playful Editorial + Hairline Data Panels',
    iris: 'Iris Pay: Calm, Museum-Grade Financial Ledger',
    editorial: 'Warm Editorial: Printed Postal Almanac & Courier Dispatch Sheet',
    titanium: 'Titanium Deck: Industrial Freight-Dispatch Console',
    mailchimp: 'Mailchimp: Illustration-First Consumer Brand Craft',
  };

  const KEY_TO_THEME = {
    '0': 'current',
    '1': 'posthog',
    '2': 'iris',
    '3': 'editorial',
    '4': 'titanium',
    '5': 'mailchimp',
  };

  const MOMENTS = {
    genesis: {
      name: 'Bitcoin Genesis Block',
      date: '2009-01-03',
      time: '18:15',
      tz: 'UTC',
      block: 'Block #0',
      sub: '3 January 2009, 18:15:05 UTC · Driver: Satoshi Nakamoto · 5 seconds after your moment',
      rows: [
        ['Bitcoin price then', 'No market price yet'],
        ['Block reward', '50 BTC'],
        ['Parcels carried', '1'],
        ['Trucks since then', '980,910'],
        ['Block size', '285 bytes'],
        ['Coinbase note', 'The Times 03/Jan/2009 Chancellor on brink of second bailout for banks'],
      ],
      cta: 'Open truck #0',
    },
    pizza: {
      name: 'Bitcoin Pizza Day',
      date: '2010-05-22',
      time: '18:16',
      tz: 'UTC',
      block: 'Block #57,043',
      sub: '22 May 2010, 18:16:31 UTC · Driver: Unknown miner · 31 seconds after your moment',
      rows: [
        ['Bitcoin price then', '~$0.0041'],
        ['Block reward', '50 BTC'],
        ['Parcels carried', '2'],
        ['Trucks since then', '923,867'],
        ['Block size', '412 bytes'],
        ['Notable parcel', '10,000 BTC sent for two pizzas'],
      ],
      cta: 'Open truck #57,043',
    },
    halving2020: {
      name: 'Third Bitcoin Halving',
      date: '2020-05-11',
      time: '19:23',
      tz: 'UTC',
      block: 'Block #630,000',
      sub: '11 May 2020, 19:23:43 UTC · Driver: AntPool · 43 seconds after your moment',
      rows: [
        ['Bitcoin price then', '$8,601'],
        ['Block reward', '6.25 BTC'],
        ['Parcels carried', '2,803'],
        ['Trucks since then', '350,910'],
        ['Block size', '1,316,541 bytes'],
        ['Coinbase note', 'NYTimes 09/Apr/2020 With $2.3T Injection...'],
      ],
      cta: 'Open truck #630,000',
    },
    taproot: {
      name: 'Taproot Activation',
      date: '2021-11-14',
      time: '05:15',
      tz: 'UTC',
      block: 'Block #709,632',
      sub: '14 November 2021, 05:15:27 UTC · Driver: F2Pool · 27 seconds after your moment',
      rows: [
        ['Bitcoin price then', '$64,469'],
        ['Block reward', '6.25 BTC'],
        ['Parcels carried', '1,910'],
        ['Trucks since then', '271,278'],
        ['Block size', '1,248,912 bytes'],
        ['Milestone', 'Taproot rules switched on across mainnet'],
      ],
      cta: 'Open truck #709,632',
    },
  };

  const root = document.documentElement;
  const themeTabs = [...document.querySelectorAll('[data-set-theme]')];
  const screenBtns = [...document.querySelectorAll('[data-set-screen]')];
  const navLinks = [...document.querySelectorAll('[data-nav-screen]')];
  const sections = [...document.querySelectorAll('.screen-section')];
  const themeCaption = document.querySelector('[data-theme-caption]');

  function setTheme(themeId, updateUrl = true) {
    if (!THEMES[themeId]) return;
    root.setAttribute('data-theme', themeId);
    for (const btn of themeTabs) {
      const active = btn.dataset.setTheme === themeId;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    }
    if (themeCaption) themeCaption.textContent = THEMES[themeId];
    if (updateUrl) {
      const url = new URL(window.location.href);
      url.searchParams.set('theme', themeId);
      window.history.replaceState(null, '', url);
    }
  }

  function setScreen(screenId, updateUrl = true) {
    const valid = ['all', 'depot', 'parcel', 'timemachine', 'milestones', 'depot-parcel'];
    const target = valid.includes(screenId) ? screenId : 'all';

    for (const sec of sections) {
      const id = sec.dataset.screen;
      const visible =
        target === 'all' ||
        id === target ||
        (target === 'depot-parcel' && (id === 'depot' || id === 'parcel'));
      sec.hidden = !visible;
    }

    for (const btn of screenBtns) {
      const active = btn.dataset.setScreen === target;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    }

    for (const link of navLinks) {
      const active =
        link.dataset.navScreen === target ||
        ((target === 'all' || target === 'depot-parcel') && link.dataset.navScreen === 'depot');
      link.classList.toggle('is-active', active);
    }

    if (updateUrl) {
      const url = new URL(window.location.href);
      if (target === 'all') url.searchParams.delete('screen');
      else url.searchParams.set('screen', target);
      window.history.replaceState(null, '', url);
    }
  }

  for (const btn of themeTabs) {
    btn.addEventListener('click', () => setTheme(btn.dataset.setTheme));
  }

  for (const btn of screenBtns) {
    btn.addEventListener('click', () => setScreen(btn.dataset.setScreen));
  }

  for (const link of navLinks) {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      setScreen(link.dataset.navScreen);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  document.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    const theme = KEY_TO_THEME[e.key];
    if (theme) {
      e.preventDefault();
      setTheme(theme);
    }
  });

  // Truck view / List view switcher
  const truckViewBtns = [...document.querySelectorAll('[data-truck-view]')];
  const truckStageEl = document.getElementById('truck-stage-view');
  const truckListEl = document.getElementById('truck-list-view');
  for (const btn of truckViewBtns) {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.truckView;
      for (const b of truckViewBtns) {
        const active = b.dataset.truckView === mode;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-selected', String(active));
      }
      if (truckStageEl) truckStageEl.hidden = mode !== 'truck';
      if (truckListEl) truckListEl.hidden = mode !== 'list';
    });
  }

  // Truck parcel hover / focus / click inspector
  const inspector = document.getElementById('truck-inspector');
  const cargoBoxes = [...document.querySelectorAll('.cargo-box')];
  for (const box of cargoBoxes) {
    const show = () => {
      if (inspector) inspector.textContent = box.dataset.parcelInfo || '';
    };
    box.addEventListener('mouseenter', show);
    box.addEventListener('focus', show);
    box.addEventListener('click', show);
  }

  // Copy parcel ID button
  const copyBtn = document.getElementById('copy-tx-btn');
  if (copyBtn) {
    copyBtn.addEventListener('click', () => {
      copyBtn.textContent = 'Copied';
      setTimeout(() => {
        copyBtn.textContent = 'Copy ID';
      }, 1500);
    });
  }

  // Universal search fixture feedback
  const searchForm = document.getElementById('prototype-search');
  const searchInput = document.getElementById('site-search');
  const searchFeedback = document.getElementById('search-feedback');
  if (searchForm && searchInput && searchFeedback) {
    searchForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const q = searchInput.value.trim();
      if (!q) {
        searchFeedback.textContent = 'Enter a parcel ID, Bitcoin address, XPUB, or truck number.';
        return;
      }
      searchFeedback.textContent = `Prototype mode: showing bundled fixture for "${q}".`;
    });
  }

  // Time Machine quick moments & receipt updates
  const tmName = document.getElementById('tm-name');
  const tmDate = document.getElementById('tm-date');
  const tmTime = document.getElementById('tm-time');
  const tmTz = document.getElementById('tm-tz');
  const tmForm = document.getElementById('tm-form');
  const quickBtns = [...document.querySelectorAll('[data-moment]')];
  const receiptTitle = document.getElementById('receipt-title');
  const receiptBlockNum = document.getElementById('receipt-block-num');
  const receiptBlockSub = document.getElementById('receipt-block-sub');
  const receiptDl = document.getElementById('receipt-dl');
  const receiptCta = document.querySelector('.receipt-foot .btn-primary');

  function applyMoment(key) {
    const m = MOMENTS[key];
    if (!m) return;
    if (tmName) tmName.value = m.name;
    if (tmDate) tmDate.value = m.date;
    if (tmTime) tmTime.value = m.time;
    if (tmTz) tmTz.value = m.tz;
    if (receiptTitle) receiptTitle.textContent = m.name;
    if (receiptBlockNum) receiptBlockNum.textContent = m.block;
    if (receiptBlockSub) receiptBlockSub.textContent = m.sub;
    if (receiptCta) receiptCta.textContent = m.cta;
    if (receiptDl) {
      receiptDl.innerHTML = m.rows
        .map(
          ([k, v]) =>
            `<div class="receipt-dl-row"><dt>${k}</dt><dd class="mono">${v}</dd></div>`,
        )
        .join('');
    }
    for (const b of quickBtns) {
      b.classList.toggle('is-selected', b.dataset.moment === key);
    }
  }

  for (const btn of quickBtns) {
    btn.addEventListener('click', () => applyMoment(btn.dataset.moment));
  }

  if (tmForm) {
    tmForm.addEventListener('submit', (e) => {
      e.preventDefault();
      if (receiptTitle && tmName) {
        receiptTitle.textContent = tmName.value.trim() || 'Unnamed moment';
      }
    });
  }

  // Initialize from URL params if provided
  const params = new URLSearchParams(window.location.search);
  const initialTheme = params.get('theme') || 'posthog';
  const initialScreen = params.get('screen') || 'all';
  setTheme(THEMES[initialTheme] ? initialTheme : 'posthog', false);
  setScreen(initialScreen, false);
})();
