/* VinaX console — Send Email.
 *
 * An owner writes an email to people they chose: signed-in users, typed
 * addresses, or both (at most 50). Everyone gets their own copy in the VinaX
 * card. It is for writing to people, not for mailing every listener (the
 * Privacy page promises no marketing emails), so there is no "everyone" here.
 * The automatic account emails are switches on Notification Rules.
 * Routes: GET /api/admin/email (is email set up), POST { action: 'send' }
 * (dryRun, test, send), and the Change Log's `email-send` rows for the list.
 */
(function () {
  'use strict';
  var VX = window.VX, h = VX.h, ui = VX.ui, fmt = VX.fmt;
  var arr = VX.arr, obj = VX.obj;

  var SUBJECT_MAX = 150, MESSAGE_MAX = 5000, PEOPLE_MAX = 50;
  var ADDRESS = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/;
  /** Pages the button can open (no typing of addresses). */
  var PAGES = [
    { value: '', label: 'No button' }, { value: '/', label: 'Home' }, { value: '/discover', label: 'Discover' }, { value: '/library', label: 'Library' },
    { value: '/made-for-you', label: 'Made For You' }, { value: '/podcasts', label: 'Podcasts' }, { value: '/together', label: 'Listen Together' },
    { value: '/vinaxai', label: 'VinaX AI' }, { value: '/settings', label: 'Settings' }, { value: '/help', label: 'Help Center' }
  ];
  var ERRORS = {
    not_configured: 'Email is not set up on the server yet (RESEND_API_KEY).',
    validation_error: 'Resend refused it: check that the sender’s domain is verified in Resend.',
    daily_quota_exceeded: 'Today’s email limit at Resend is used up. Try again tomorrow.',
    monthly_quota_exceeded: 'This month’s email limit at Resend is used up.',
    rate_limit_exceeded: 'Resend is busy. Wait a few seconds and try again.',
    too_many: 'At most ' + PEOPLE_MAX + ' people at a time.',
    bad_email: 'One of the addresses does not look right.',
    no_recipient: 'There is no address to send to.'
  };
  function plural(n, one, many) { return fmt.plural(n, one, many); }
  function errorOf(res) { return ERRORS[res.error] || 'Not sent: ' + res.message; }

  /** What was typed, split into addresses and the parts that are not one. */
  function readAddresses(text) {
    var good = [], bad = [];
    String(text || '').split(/[\s,;]+/).forEach(function (x) {
      var e = x.trim().toLowerCase();
      if (!e) return;
      var list = ADDRESS.test(e) ? good : bad;
      if (list.indexOf(e) < 0) list.push(e);
    });
    return { good: good, bad: bad };
  }

  function history(ctx) {
    var box = h('div', ui.notice('Loading…', 'info'));
    VX.api.get('/api/admin/audit', { action: 'email-send', limit: 20 }, { fresh: true }).then(function (res) {
      if (!res.ok) { VX.mount(box, ui.notice('Could not load the sent emails: ' + res.message, 'bad')); return; }
      var rows = arr(obj(res.data).rows);
      VX.mount(box, ui.dataTable({
        rows: rows, exportName: false, search: false,
        empty: { title: 'No emails sent yet', hint: 'Emails you send from here are listed with who got them.' },
        onRow: function (r) {
          var a = obj(r.after);
          VX.modal({ title: a.subject || 'Email', wide: true, body: [ui.dl([
            ['Result', r.summary], ['When', ui.ago(r.at)], ['Sent by', r.actor || '—'], ['To', arr(a.to).join(', ') || r.target || '—'],
            ['Message', h('span.em-text', a.message || '—')]
          ])] });
        },
        columns: [
          { key: 'at', label: 'Date', render: function (r) { return ui.ago(r.at); } },
          { key: 'summary', label: 'Email', render: function (r) { return h('div', h('div.cell-main', obj(r.after).subject || r.summary), h('div.cell-sub', fmt.trunc(obj(r.after).message || '', 90))); } },
          { key: 'target', label: 'To', render: function (r) { return r.target || '—'; } },
          { key: 'ok', label: 'Status', sort: false, render: function (r) { return / failed \(/.test(r.summary || '') ? ui.pill('Not sent', 'bad') : ui.pill('Sent', 'ok'); } },
          { key: 'actor', label: 'Sent by', hidden: true }
        ]
      }));
    });
    return ui.card({ title: 'Sent emails', sub: 'The last 20, from the Change Log.', pad: false, body: box });
  }

  function render(host, ctx) {
    var st = { subject: '', message: '', page: '', label: '', people: [], typed: '' };
    var dirty = false, dedupe = VX.rid();
    var ids = String((ctx.params || {}).users || '').split(',').filter(function (x) { return /^[\w-]{1,64}$/.test(x); }).slice(0, PEOPLE_MAX);
    ctx.onLeave(function () { return dirty && (st.subject || st.message) ? 'Your email is not sent yet. Leave without sending?' : null; });

    return ui.load(host, function () { return VX.api.get('/api/admin/email', null, { fresh: true }); }, function (d) {
      var gate = ui.gate(d.configured === false && d.from === undefined ? d : {}, ctx);
      if (gate) return gate;
      var owner = VX.can('owner');
      var errEl = h('p.form-error', { role: 'alert' });
      var preview = h('div.em-preview');
      var chips = h('div'), count = h('p.muted.small', { 'aria-live': 'polite' });

      // An edited email is a new email: only an untouched second click is a repeat.
      function touch() { dirty = true; dedupe = VX.rid(); errEl.textContent = ''; drawPreview(); }
      function drawPreview() {
        VX.mount(preview, h('div.preview-label.muted.small', 'Preview'),
          h('div.em-card', { role: 'group', 'aria-label': 'How the email will look' },
            h('span.em-bar', { 'aria-hidden': 'true' }),
            h('span.em-kicker', 'From the VinaX team'),
            h('strong.em-title', st.subject || 'Your subject'),
            h('p.em-text', st.message || 'Your message appears here.'),
            st.page ? h('span.em-button', st.label || buttonLabel()) : null),
          h('p.muted.small', 'From ' + (d.from || 'VinaX') + '. Replies go to ' + (d.replyTo || 'support') + '.'));
      }
      function buttonLabel() { var p = PAGES.filter(function (x) { return x.value === st.page; })[0]; return 'Open ' + (p ? p.label : 'VinaX'); }
      /** Every address the email goes to, once each. */
      function addresses() {
        var out = readAddresses(st.typed).good;
        st.people.forEach(function (u) { if (u.email && out.indexOf(u.email.toLowerCase()) < 0) out.push(u.email.toLowerCase()); });
        return out;
      }
      function drawPeople() {
        VX.mount(chips, ui.chips(st.people.map(function (u) { return { id: u.id, label: u.name || u.email || 'User', sub: u.name ? u.email : null, img: u.picture || null }; }), function (id) {
          st.people = st.people.filter(function (u) { return u.id !== id; }); drawPeople(); touch();
        }, { empty: 'Nobody chosen yet.', disabled: !owner }));
        drawCount();
      }
      function drawCount() {
        var bad = readAddresses(st.typed).bad, n = addresses().length;
        count.textContent = (n ? 'Goes to ' + plural(n, 'person', 'people') + '.' : 'Choose at least one person.')
          + (n > PEOPLE_MAX ? ' ' + ERRORS.too_many : '')
          + (bad.length ? ' Not an address: ' + bad.slice(0, 5).join(', ') + '.' : '');
      }

      var subject = ui.input({ maxlength: SUBJECT_MAX });
      subject.addEventListener('input', function () { st.subject = subject.value; touch(); });
      var message = ui.textarea({ rows: 9, maxlength: MESSAGE_MAX });
      var counter = h('span.counter.muted.small', '0 / ' + MESSAGE_MAX);
      message.addEventListener('input', function () { st.message = message.value; counter.textContent = message.value.length + ' / ' + MESSAGE_MAX; touch(); });
      var label = ui.input({ maxlength: 40, placeholder: 'Open VinaX' });
      label.addEventListener('input', function () { st.label = label.value.trim(); touch(); });
      var labelField = ui.field('Button text', label);
      labelField.hidden = true;
      var typed = ui.textarea({ rows: 2, placeholder: 'name@example.com, another@example.com' });
      typed.addEventListener('input', function () { st.typed = typed.value; drawCount(); touch(); });

      function body(extra) {
        return Object.assign({
          action: 'send', subject: st.subject.trim(), message: st.message.trim(),
          button: st.page ? { label: st.label || buttonLabel(), link: st.page } : undefined,
          users: st.people.map(function (u) { return u.id; }),
          emails: readAddresses(st.typed).good
        }, extra);
      }
      /** What stops a send, in words, or null. */
      function problem(test) {
        if (!st.subject.trim()) { subject.focus(); return 'Write a subject first.'; }
        if (!st.message.trim()) { message.focus(); return 'Write a message first.'; }
        if (test) return null;
        var bad = readAddresses(st.typed).bad;
        if (bad.length) { typed.focus(); return 'Not an address: ' + bad.slice(0, 5).join(', ') + '. Fix it or take it out.'; }
        if (!addresses().length) return 'Choose who gets it, or type an address.';
        return addresses().length > PEOPLE_MAX ? ERRORS.too_many : null;
      }
      function sendTest() {
        errEl.textContent = problem(true) || '';
        if (errEl.textContent) return;
        return VX.api.post('/api/admin/email', body({ test: true, users: [], emails: [] })).then(function (res) {
          if (res.ok) VX.toast('Test sent to ' + arr(res.data && res.data.to).join(', ') + ' ✓', 'ok');
          else errEl.textContent = errorOf(res);
        });
      }
      function send() {
        errEl.textContent = problem(false) || '';
        if (errEl.textContent) return;
        var to = addresses();
        return VX.confirm({
          title: 'Send this email to ' + plural(to.length, 'person', 'people') + '?',
          body: '“' + st.subject.trim() + '” goes to ' + to.slice(0, 6).join(', ') + (to.length > 6 ? ' and ' + (to.length - 6) + ' more' : '') + '. An email cannot be taken back.',
          confirmLabel: 'Send email'
        }).then(function (ok) {
          if (!ok) return;
          return VX.api.post('/api/admin/email', body({ dedupeKey: dedupe })).then(function (res) {
            if (!res.ok) { errEl.textContent = errorOf(res); return; }
            VX.toast('Sent to ' + plural(res.data.sent, 'person', 'people') + ' ✓', 'ok');
            dirty = false;
            ctx.go('send-email');
          });
        });
      }

      // People handed over by another page (Users › Send email) arrive as ids: ask for their names.
      if (ids.length && owner) {
        VX.api.post('/api/admin/email', { action: 'send', dryRun: true, users: ids }).then(function (res) {
          if (!res.ok) { errEl.textContent = 'Could not look up the chosen people: ' + errorOf(res); return; }
          st.people = arr(res.data.recipients).map(function (r) { return { id: r.id, name: r.name, email: r.email }; });
          if (res.data.missing) VX.toast(plural(res.data.missing, 'chosen user has', 'chosen users have') + ' no email address.', 'bad');
          drawPeople();
        });
      }
      drawPeople();
      drawPreview();

      var form = h('div.compose-main',
        ui.readOnlyNote('owner'),
        d.configured ? null : ui.notice(ERRORS.not_configured + ' Health Checks › API Keys Status shows when it is.', 'warn'),
        ui.card({ title: 'Who gets it', sub: 'Up to ' + PEOPLE_MAX + ' people. Each gets their own copy and does not see the others.', body: h('div.form-col',
          h('div.field', chips, ui.userPicker({ label: 'Add a person', hideLabel: true, onPick: function (u) {
            if (!u.email) { VX.toast('That user has no email address.', 'bad'); return; }
            if (!st.people.some(function (x) { return x.id === u.id; })) st.people.push(u);
            drawPeople(); touch();
          } })),
          ui.field('Or type email addresses', typed, 'Separated by commas or lines.'),
          count) }),
        ui.card({ title: 'Message', body: h('div.form-col',
          ui.field('Subject', subject),
          ui.field('Message', message, counter),
          h('div.form-row.two',
            ui.dropdown('Button opens', PAGES, st.page, function (v) { st.page = v; labelField.hidden = !v; label.placeholder = buttonLabel(); touch(); }),
            labelField)) }),
        errEl,
        h('div.toolbar.compose-actions',
          ui.button('Send me a test', { kind: 'ghost', icon: 'mail', onClick: sendTest }),
          h('span.grow'),
          ui.button('Send email', { kind: 'primary', icon: 'send', onClick: send })));
      return [
        h('div.compose', owner && d.configured ? form : h('fieldset.ro', { disabled: true }, form), h('aside.compose-side', preview)),
        history(ctx)
      ];
    });
  }

  VX.page({
    id: 'send-email', title: 'Send Email', group: 'Notifications', icon: 'mail', order: 1.5, noAuto: true,
    desc: 'Write an email to people you choose. For writing to someone, not for mailing every listener.',
    keywords: 'email mail message write compose reply contact user',
    render: render
  });
})();
