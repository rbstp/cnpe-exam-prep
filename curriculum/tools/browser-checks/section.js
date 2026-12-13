/* A section page's working parts: the copy button, the needs chip, the exercises tile. */
'use strict';

/** @param {import('./lib').Harness} h */
module.exports = async function (h) {
  const { url, fresh, assert, group } = h;

  /* Every wait below is for a state — the mark the spy moves, or the rail the
     width takes away — bar one, which waits out the spy's own throttle window
     and says so where it stands. */
  /** the rail's mark reads `want`, or anything but it when `want` is prefixed with "!"
      @param {import('playwright').Page} page @param {string} want */
  const mark = (page, want) => page.waitForFunction(
    (/** @type {string} */ w) => {
      const a = document.querySelector('#toc a.active');
      const t = a ? a.textContent : null;
      return w.charAt(0) === '!' ? t !== w.slice(1) : t === w;
    }, want, { timeout: 4000 }).catch(() => {});
  /** the rail is off the page, which is the whole point of the narrow width
      @param {import('playwright').Page} page */
  const railGone = page => page.waitForFunction(() => {
    const t = document.querySelector('#toc');
    return !t || getComputedStyle(t).display === 'none' || !t.getBoundingClientRect().width;
  }, null, { timeout: 4000 }).then(() => true, () => false);

  async function freshWithClipboard() {
    const { ctx, page } = await fresh();
    await page.addInitScript(() => {
      window.__copied = [];
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: /** @param {string} t */ function (t) { window.__copied.push(t); return Promise.resolve(); } },
      });
    });
    return { ctx, page };
  }

  await group('wrapping long commands on a phone does not change the clipboard or output', async () => {
    const { ctx, page } = await freshWithClipboard();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(url('02-gitops/02-argocd.html'));
    const block = page.locator('.exercise .cb').first();
    const pre = block.locator('pre').first();
    const command = await pre.textContent();
    const wrap = block.locator('.wrap-btn');
    assert(await pre.evaluate(e => e.scrollWidth > e.clientWidth), 'commands scroll horizontally by default');
    await wrap.click();
    await block.locator('summary').click();
    assert(await block.locator('pre').evaluateAll(nodes => nodes.every(e => e.scrollWidth <= e.clientWidth)),
      'the command and its output both fit when wrapped');
    await block.locator('.copy-btn').click();
    assert(await page.evaluate(() => window.__copied[0]) === command, 'copy keeps the original line breaks');
    await wrap.click();
    assert(await pre.evaluate(e => e.scrollWidth > e.clientWidth), 'turning wrap off restores scrolling');
    await ctx.close();
  });

  /* 1. the copy button copies the block, whole */
  await group('the code-block copy button copies the block', async () => {
    const { ctx, page } = await freshWithClipboard();
    await page.goto(url('01-architecture/01-networking.html'));
    // the block under test is the first one inside an exercise, whose panel is rebuilt via innerHTML at boot;
    // theory panels may carry reference blocks of their own before it
    assert(await page.evaluate(() => !!document.querySelector('.exercise .cb').closest('.exercise')),
      'the block under test lives inside an exercise panel');
    // syntax-test.mjs proves the coloring; this proves it reaches the page at
    // all, which the copy button cannot see (it reads textContent) and neither
    // does check-site.sh. Without it a highlighter that throws deploys green.
    assert(await page.evaluate(() => !!document.querySelector('.exercise .cb code span.t-cmd')),
      'the block came out colored, so syntax.js loaded and app.js called it');
    const expected = await page.evaluate(() => document.querySelector('.exercise .cb code').textContent);
    await page.click('.exercise .cb .copy-btn');
    const copied = await page.evaluate(() => window.__copied);
    assert(copied.length === 1 && copied[0] === expected, 'the first block arrived on the clipboard, verbatim');
    const btn = () => page.evaluate(() => {
      const b = document.querySelector('.exercise .cb .copy-btn');
      return { text: b.textContent, ok: b.classList.contains('ok') };
    });
    let b = await btn();
    assert(b.text === 'copied' && b.ok, 'the button acknowledges the copy');
    await page.waitForFunction(() => document.querySelector('.exercise .cb .copy-btn').textContent === 'copy');
    b = await btn();
    assert(b.text === 'copy' && !b.ok, 'and settles back to copy');
    assert(page.errors.length === 0, 'no console errors: ' + page.errors.join(' | '));
    await ctx.close();
  });

  /* 2. the needs chip copies its make command on click and on Enter */
  await group('the needs chip copies its make command', async () => {
    const { ctx, page } = await freshWithClipboard();
    await page.goto(url('01-architecture/01-networking.html'));
    const cmd = await page.evaluate(() => document.querySelector('.needs code').textContent);
    assert(/^make /.test(cmd), 'the chip carries a make command: ' + JSON.stringify(cmd));
    await page.click('.needs code');
    assert((await page.evaluate(() => document.querySelector('.needs code').textContent)) === 'copied ✓',
      'the chip acknowledges the copy');
    await page.waitForFunction(c => document.querySelector('.needs code').textContent === c, cmd);
    await page.focus('.needs code');
    await page.keyboard.press('Enter');
    const copied = await page.evaluate(() => window.__copied);
    assert(copied.length === 2 && copied.every(c => c === cmd), 'click and Enter both copied the command');
    assert(page.errors.length === 0, 'no console errors: ' + page.errors.join(' | '));
    await ctx.close();
  });

  /* 3. the exercises tile and the toc counter follow every tick */
  await group('the exercises tile and toc counter follow the ticks', async () => {
    const { ctx, page } = await fresh();
    await page.goto(url('01-architecture/01-networking.html'));
    const state = () => page.evaluate(() => ({
      total: document.querySelectorAll('.exercise').length,
      tile: document.querySelector('#stat-ex .val').textContent.replace(/\s+/g, ''),
      toc: document.getElementById('toc-ex-count').textContent.replace(/\s+/g, ''),
      bar: /** @type {HTMLElement} */ (document.querySelector('#stat-ex .spark i')).style.width,
    }));
    let s = await state();
    assert(s.total > 0 && s.tile === '0/' + s.total, 'the tile starts at 0/' + s.total + ': ' + JSON.stringify(s.tile));
    assert(s.toc === '0/' + s.total, 'so does the toc counter');
    await page.click('.exercise .mark');
    s = await state();
    assert(s.tile === '1/' + s.total, 'a tick moves the tile to 1/' + s.total);
    assert(s.toc === '1/' + s.total, 'and the toc counter with it');
    assert(s.bar === Math.round(1 / s.total * 100) + '%', 'the spark bar follows: ' + s.bar);
    await page.click('.exercise .mark');
    s = await state();
    assert(s.tile === '0/' + s.total && s.toc === '0/' + s.total, 'un-ticking walks both back to zero');
    assert(page.errors.length === 0, 'no console errors: ' + page.errors.join(' | '));
    await ctx.close();
  });

  /* the scroll spy across the 1180px breakpoint, where the column comes and goes */
  await group('the toc mark is right after the column comes back', async () => {
    const { ctx, page } = await fresh();
    await page.setViewportSize({ width: 1400, height: 900 });
    await page.goto(url('02-gitops/04-tekton.html'));
    const marked = () => page.evaluate(() =>
      (document.querySelector('#toc a.active') || {}).textContent || null);
    const first = await page.evaluate(() => (document.querySelector('#toc .reading-outline a') || {}).textContent);
    // Instant, or smooth scrolling keeps firing events that hide the bug.
    /** @param {number} y */
    const to = y => page.evaluate(n => window.scrollTo({ top: n, behavior: 'instant' }), y);
    await to(5000);
    await mark(page, '!' + first);                     // the spy has moved it off the first panel
    const deep = await marked();
    assert(deep !== first, 'reading deep in the page marks a later panel: ' + JSON.stringify(deep));
    // spy leaves the mark alone while the column is gone, so widening back has to
    // re-read; nothing else will, since the reader has not scrolled since.
    await page.setViewportSize({ width: 1000, height: 900 });
    assert(await railGone(page), 'at 1000px the column is gone, which is what this width is for');
    await to(0);
    /* app.js throttles the spy at 120 ms and a scroll inside that window defers a
       trailing call, so this is the one wait here that is really a duration: the
       throttle's own window, waited out while the column is still away. Without it
       that deferred call can land after the widen and put the mark back for the
       scroll's sake, and the resize this check is about goes untested. */
    await page.waitForTimeout(200);
    assert(await marked() === deep, 'and while it is gone the mark stays where the reader left it: ' + JSON.stringify(await marked()));
    await page.setViewportSize({ width: 1400, height: 900 });
    await mark(page, first);
    assert(await marked() === first,
      'back at the top and wide again, the first panel is marked: ' + JSON.stringify(await marked()));
    assert(page.errors.length === 0, 'no console errors: ' + page.errors.join(' | '));
    await ctx.close();
  });

  /* href() splices the root into markup that six builders hand to innerHTML, so
     the root must be rebuilt from a literal rather than carried out of the DOM.
     CodeQL called that path js/xss-through-dom twelve times over. */
  await group('the page root is rebuilt, not carried out of the DOM', async () => {
    const { ctx, page } = await fresh();
    await page.goto(url('01-architecture/01-networking.html'));
    await page.waitForSelector('.pager a[href]');      // boot() has built the chrome this reads

    // a section page sits one directory down, and its generated links say so
    const real = await page.evaluate(() => ({
      attr: document.body.getAttribute('data-root'),
      logo: document.querySelector('.logo').getAttribute('href'),
      // the first pager slot is a hrefless ghost when there is no previous
      // section, so ask for one that actually carries a link
      pager: (document.querySelector('.pager a[href]') || {}).getAttribute
        ? document.querySelector('.pager a[href]').getAttribute('href') : null
    }));
    assert(real.attr === '../', 'the page declares a root one level up: ' + JSON.stringify(real.attr));
    assert(real.logo === '../index.html', 'and the logo link is built from it: ' + JSON.stringify(real.logo));
    assert(real.pager && real.pager.indexOf('../') === 0,
      'as is the pager: ' + JSON.stringify(real.pager));

    /* Now hand it a root no page writes. The value must not reach the markup,
       and the builders must fall back to the top of the site rather than splice
       it in: this is the assertion the twelve alerts were about. */
    const hostile = await page.evaluate(() => {
      document.body.setAttribute('data-root', '"><img src=x onerror="document.title=String.fromCharCode(88)">');
      window.CNPE_BOOT();
      return {
        injected: document.querySelectorAll('img[src="x"]').length,
        title: document.title,
        logo: document.querySelector('.logo').getAttribute('href'),
        // nothing anywhere in the rebuilt chrome may carry the attribute's text
        leaked: document.querySelector('.topbar').innerHTML.indexOf('onerror') >= 0
      };
    });
    assert(hostile.injected === 0, 'a hostile root injects no element: ' + hostile.injected + ' found');
    assert(hostile.title !== 'X', 'and runs no script: title is ' + JSON.stringify(hostile.title));
    assert(!hostile.leaked, 'its text reaches no markup');
    assert(hostile.logo === 'index.html',
      'the builders fall back to the top of the site: ' + JSON.stringify(hostile.logo));
    assert(page.errors.length === 0, 'no console errors: ' + page.errors.join(' | '));
    await ctx.close();
  });

  /* the last panels sit above the pager and the footer, so their headings never
     reach the spy line and the rail used to stop short of them */
  await group('the bottom of the page marks the last panel', async () => {
    const { ctx, page } = await fresh();
    await page.setViewportSize({ width: 1400, height: 900 });
    await page.goto(url('03-platform-apis/04-argo-workflows.html'));
    const marked = () => page.evaluate(() =>
      (document.querySelector('#toc a.active') || {}).textContent || null);
    const last = await page.evaluate(() => {
      const as = document.querySelectorAll('#toc .reading-outline a');
      return as.length ? as[as.length - 1].textContent : null;
    });
    assert(last, 'the page has a rail to mark: ' + JSON.stringify(last));
    await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
    await mark(page, last);
    assert(await marked() === last,
      'at the bottom the last panel is marked: ' + JSON.stringify(await marked()) + ' want ' + JSON.stringify(last));
    // and it is the bottom that does it, not a one-way latch: scrolling back up releases
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await mark(page, '!' + last);
    assert(await marked() !== last, 'back at the top it lets go again: ' + JSON.stringify(await marked()));
    assert(page.errors.length === 0, 'no console errors: ' + page.errors.join(' | '));
    await ctx.close();
  });
};
