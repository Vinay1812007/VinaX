/* App Settings › Notification Rules — how often people may get a
   notification, quiet hours, which kinds may be sent, and the account emails
   (key `email`, below). Stored key: push
   { minGapHours, quiet: { enabled, start, end }, types: { releases, recommendations, announcements, reminders } }.
   The push sender enforces it. */
(function () {
  'use strict';
  var VX = window.VX, h = VX.h, ui = VX.ui;

  var GAPS = [{ value: '6', label: '1 every 6 hours' }, { value: '12', label: '1 every 12 hours' }, { value: '24', label: '1 a day' }, { value: '48', label: '1 every 2 days' }];
  var GAP_NAME = { 6: '1 every 6 hours', 12: '1 every 12 hours', 24: '1 a day', 48: '1 every 2 days' };
  var TYPES = [
    { key: 'releases', title: 'New releases', desc: 'New songs and albums from artists people like.' },
    { key: 'recommendations', title: 'Recommendations', desc: 'Songs and playlists picked for each person.' },
    { key: 'announcements', title: 'Announcements', desc: 'News from the VinaX team, like new features.' },
    { key: 'reminders', title: 'Reminders', desc: 'Gentle nudges for people who have not listened in a while.' },
    { key: 'friends', title: 'Friends', desc: 'A friend started a room, added songs to your playlist or followed you, and planned parties. Each person can switch these off in the app.' }
  ];
  var hm = function (v, d) {
    if (typeof v === 'string' && /^\d{2}:\d{2}$/.test(v)) return v;
    if (typeof v === 'number' && v >= 0 && v < 24) return (v < 10 ? '0' : '') + Math.floor(v) + ':00';
    return d;
  };
  var nice = function (t) {
    var p = /^(\d{2}):(\d{2})$/.exec(t || '');
    if (!p) return t || '';
    var hr = Number(p[1]), am = hr < 12, h12 = hr % 12 || 12;
    return h12 + (p[2] !== '00' ? ':' + p[2] : '') + (am ? ' am' : ' pm');
  };

  var rules = {
    key: 'push', title: 'Notification Rules',
    desc: 'Limits that protect people from too many notifications. They apply to everything sent from Send Notification and to automatic ones.',
    fromValue: function (v) {
      var r = VX.obj(v);
      var gap = Number(r.minGapHours);
      var q = VX.obj(r.quiet);
      var legacyQuiet = typeof r.quietStart === 'number' && typeof r.quietEnd === 'number';
      var t = VX.obj(r.types);
      var types = {};
      TYPES.forEach(function (x) { types[x.key] = t[x.key] !== false; });
      return {
        minGapHours: GAP_NAME[gap] ? gap : 24,
        quiet: {
          enabled: q.enabled != null ? !!q.enabled : legacyQuiet,
          start: hm(q.start != null ? q.start : r.quietStart, '22:00'),
          end: hm(q.end != null ? q.end : r.quietEnd, '08:00')
        },
        types: types,
        _new: !v
      };
    },
    toValue: function (m) {
      if (m._new) return null;
      return { minGapHours: m.minGapHours, quiet: { enabled: !!m.quiet.enabled, start: m.quiet.start, end: m.quiet.end }, types: m.types };
    },
    validate: function (m) {
      if (m.quiet.enabled && m.quiet.start === m.quiet.end) return 'Quiet hours need different start and end times.';
      return null;
    },
    describe: function (v) {
      if (!v) return 'No limits';
      var m = rules.fromValue(v);
      var off = TYPES.filter(function (x) { return !m.types[x.key]; }).map(function (x) { return x.title.toLowerCase(); });
      return 'At most ' + (GAP_NAME[m.minGapHours] || '1 a day').toLowerCase() +
        (m.quiet.enabled ? ', quiet ' + nice(m.quiet.start) + '–' + nice(m.quiet.end) : ', no quiet hours') +
        (off.length ? ', no ' + off.join(', ') : '');
    },
    render: function (m, set, api) {
      // Editing anything turns the built-in "no limits" into the owner's rules.
      var touch = function () { m._new = false; set(m); };
      var quietTimes = h('div.form-row.b-two',
        ui.timePicker('Quiet from', m.quiet.start, function (v) { m.quiet.start = v || '22:00'; touch(); }),
        ui.timePicker('Quiet until', m.quiet.end, function (v) { m.quiet.end = v || '08:00'; touch(); }));
      quietTimes.hidden = !m.quiet.enabled;
      return [
        api.stored === null ? ui.notice('Right now no limits apply. Choose your rules and press Save & apply.', 'info') : null,
        ui.dropdown('Max notifications per person', GAPS, String(m.minGapHours), function (v) { m.minGapHours = Number(v); touch(); }),
        h('div',
          ui.switchRow('Quiet hours', 'Nothing is sent during these hours (India time). Notifications wait until quiet hours end.', m.quiet.enabled, function (on) { m.quiet.enabled = on; quietTimes.hidden = !on; touch(); }),
          quietTimes),
        h('div',
          ui.heading('Kinds of notification', 'Switch a kind off to stop sending it to everyone. Messages you send by hand on Send Notification count as announcements.'),
          TYPES.map(function (x) {
            return ui.switchRow(x.title, x.desc, m.types[x.key], function (on) { m.types[x.key] = on; touch(); });
          }))
      ];
    },
    preview: function (m) {
      var on = TYPES.filter(function (x) { return m.types[x.key]; });
      return h('div.b-rules',
        h('div.b-rule', h('span.b-rule-k', 'Most per person'), h('strong', GAP_NAME[m.minGapHours])),
        h('div.b-rule', h('span.b-rule-k', 'Quiet hours'), h('strong', m.quiet.enabled ? nice(m.quiet.start) + ' – ' + nice(m.quiet.end) + ' ' + VX.tzShort() : 'Off')),
        h('div.b-rule', h('span.b-rule-k', 'Allowed'), h('strong', on.length ? on.map(function (x) { return x.title; }).join(', ') : 'Nothing')));
    }
  };


  /* Automatic notifications — stored key: outreach { recap, winback, release }.
     Anything not false is on. The `outreach` job (_lib/outreach.ts) sends them;
     POST /api/admin/outreach { action: 'preview', kind } sends the real message to
     the signed-in admin's own phone. */
  var AUTO = [
    { key: 'recap', title: 'Weekly recap', desc: 'Sunday from 7 PM in each person’s own time: how long they listened this week, their top artist and most played song. Once a week, only to people who listened 30 minutes or more.' },
    { key: 'winback', title: 'Win-back', desc: 'When nothing has come from any of a person’s devices for 7 days (after they were active): a recent song from their top artist, in the daytime. One a week per person, and no more after three in a row go unanswered. Needs Reminders on above.' },
    { key: 'release', title: 'New releases from their artists', desc: 'Within a day and a half of a release by one of a person’s top three artists: the new song, in the daytime. One a day per person, never the same song twice. Needs New releases on above.' }
  ];
  var auto = {
    key: 'outreach', title: 'Automatic notifications',
    desc: 'Messages VinaX sends on its own, one per person. The limits above (how often, quiet hours) apply to them too.',
    fromValue: function (v) {
      var r = VX.obj(v), m = { _new: !v };
      AUTO.forEach(function (x) { m[x.key] = r[x.key] !== false; });
      return m;
    },
    toValue: function (m) {
      if (m._new) return null;
      var out = {};
      AUTO.forEach(function (x) { out[x.key] = !!m[x.key]; });
      return out;
    },
    describe: function (v) {
      var m = auto.fromValue(v);
      var off = AUTO.filter(function (x) { return !m[x.key]; }).map(function (x) { return x.title.toLowerCase(); });
      return off.length === AUTO.length ? 'All automatic notifications off' : off.length ? 'On, except ' + off.join(', ') : 'All three on';
    },
    render: function (m, set, api) {
      var touch = function () { m._new = false; set(m); };
      var preview = function (x) {
        return ui.button('Send me a preview', { small: true, icon: 'send', onClick: function () {
          return VX.api.post('/api/admin/outreach', { action: 'preview', kind: x.key }).then(function (r) {
            if (r.ok) VX.toast(x.title + ' preview sent to ' + VX.fmt.plural(VX.num(VX.obj(r.data).devices), 'device') + ' ✓', 'ok');
            else if (r.error === 'no_devices') VX.toast('None of your devices has notifications on. Open VinaX with your Google account on your phone and allow notifications first.', 'bad');
            else if (r.error === 'no_google') VX.toast('Previews need a Google sign-in to this console.', 'bad');
            else VX.toast('Not sent: ' + r.message, 'bad');
          });
        } });
      };
      return [
        h('p.muted', 'See what went out, and to whom, on ', h('a', { href: '#/automatic-notifications' }, 'Automatic Notifications'), '.'),
        h('div', AUTO.map(function (x) {
          return h('div.b-auto-row', ui.switchRow(x.title, x.desc, m[x.key], function (on) { m[x.key] = on; touch(); }),
            api.readOnly ? null : h('div.toolbar.b-auto-actions', preview(x)));
        }))
      ];
    },
    preview: function (m) {
      var on = AUTO.filter(function (x) { return m[x.key]; });
      return h('div.b-rules', h('div.b-rule', h('span.b-rule-k', 'Sent automatically'), h('strong', on.length ? on.map(function (x) { return x.title; }).join(', ') : 'Nothing')));
    }
  };

  /* Account emails — stored key: email { enabled, welcome, newSignIn, comeback, adminInvite,
     weeklySummary, weeklyTo: [email] }. Anything not false is on; an empty weeklyTo
     sends the weekly summary to every Owner. Sent through Resend; GET/POST
     /api/admin/email says whether the key is set, who gets the weekly summary and
     when it last went, and sends tests. */
  var EMAILS = [
    { key: 'welcome', title: 'Welcome email', desc: 'Sent once, the first time someone signs in to VinaX with Google.' },
    { key: 'newSignIn', title: 'Sign-in alert', desc: 'Sent each time someone signs in to VinaX again, with the time, browser, IP address and rough location; it says so when the phone or browser is new to their account.' },
    { key: 'comeback', title: 'Away for a month', desc: 'Sent once to someone who has not opened VinaX for 30 days: their most played artist and a few of that artist’s songs, with a link to stop these emails. From 10 AM to 8 PM India time, at most 40 a day.' },
    { key: 'adminInvite', title: 'Admin invite', desc: 'Sent when an Owner adds someone on Admins & Roles, with the console address.' },
    { key: 'weeklySummary', title: 'Weekly summary to you', desc: 'Every Monday from 9 AM India time: last week’s listening hours, active and new people, top songs and artists, At risk, errors and feedback, next to the week before.' }
  ];
  var cleanEmails = function (text) {
    var seen = {};
    return String(text || '').split(/[\s,;]+/).map(function (x) { return x.trim().toLowerCase(); }).filter(function (x) {
      if (!x || seen[x] || !/^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/.test(x)) return false;
      seen[x] = true; return true;
    }).slice(0, 10);
  };
  var emails = {
    key: 'email', title: 'Account emails', role: 'owner',
    desc: 'Emails VinaX sends people about their account. Sent through Resend. To write to someone yourself, use Send Email.',
    fromValue: function (v) {
      var r = VX.obj(v), m = { enabled: r.enabled !== false, _new: !v };
      EMAILS.forEach(function (x) { m[x.key] = r[x.key] !== false; });
      m.weeklyTo = cleanEmails((Array.isArray(r.weeklyTo) ? r.weeklyTo : []).join(' '));
      return m;
    },
    toValue: function (m) {
      if (m._new) return null;
      var out = { enabled: !!m.enabled };
      EMAILS.forEach(function (x) { out[x.key] = !!m[x.key]; });
      out.weeklyTo = (m.weeklyTo || []).slice(0, 10);
      return out;
    },
    describe: function (v) {
      var m = emails.fromValue(v);
      if (!m.enabled) return 'All account emails off';
      var off = EMAILS.filter(function (x) { return !m[x.key]; }).map(function (x) { return x.title.toLowerCase(); });
      return off.length ? 'On, except ' + off.join(', ') : 'All account emails on';
    },
    render: function (m, set, api) {
      var touch = function () { m._new = false; set(m); };
      var status = h('div', ui.notice('Checking the email service…', 'info'));
      VX.api.get('/api/admin/email', null, { fresh: true }).then(function (res) {
        var d = res.data || {};
        VX.clear(status);
        if (!res.ok) { status.appendChild(ui.notice('Could not check the email service: ' + res.message, 'bad')); return; }
        if (!d.configured) {
          status.appendChild(ui.notice('Emails are off: the Worker has no RESEND_API_KEY yet. Add it on the Worker (Health Checks › API Keys Status shows when it is set) and these switches take effect.', 'warn'));
          return;
        }
        status.appendChild(h('div.form-row',
          ui.notice('Email is set up.' + (d.from ? ' Sending from ' + d.from + '.' : '') + (d.replyTo ? ' Replies go to ' + d.replyTo + '.' : ''), 'ok'),
          api.readOnly ? null : ui.button('Send me a test email', { small: true, icon: 'send', onClick: function () {
            return VX.api.post('/api/admin/email', { action: 'test' }).then(function (r) {
              if (r.ok) VX.toast('Test email sent to ' + ((r.data && r.data.to) || []).join(', ') + ' ✓', 'ok');
              else VX.toast(r.error === 'validation_error' ? 'Resend refused it: check that the sender’s domain is verified in Resend.' : r.error === 'no_recipient' ? 'No Owner email to send to. Add your Google email as an Owner on Admins & Roles, or sign in with Google.' : 'Not sent: ' + r.message, 'bad');
            });
          } })));
        var c = d.comeback;
        comebackStatus.appendChild(h('div.form-row',
          h('p.muted', c ? VX.fmt.plural(c.waiting, 'person', 'people') + ' waiting for it now. Last 90 days: ' + c.sent + ' sent, ' + c.cameBack + ' came back. ' + c.stopped + ' asked for none.' : 'The numbers could not be read.'),
          api.readOnly ? null : ui.button('Send me this email', { small: true, icon: 'send', onClick: function () {
            return VX.api.post('/api/admin/email', { action: 'comeback-test' }).then(function (r) {
              if (r.ok) VX.toast('Test email sent to ' + ((r.data && r.data.to) || []).join(', ') + ' ✓', 'ok');
              else VX.toast('Not sent: ' + r.message, 'bad');
            });
          } })));
        var w = d.weekly || {};
        var last = w.last ? 'Last sent ' + VX.fmt.ago(w.last.at) + (w.last.to && w.last.to.length ? ' to ' + w.last.to.join(', ') : '') + '.' : 'Not sent yet: the first one goes out on Monday from 9 AM India time.';
        weeklyStatus.appendChild(h('div.form-row',
          h('p.muted', last + (w.to && w.to.length ? ' Goes to ' + w.to.join(', ') + (w.owners ? ' (every Owner)' : '') + '.' : '')),
          api.readOnly ? null : ui.button('Send a test now', { small: true, icon: 'send', onClick: function () {
            return VX.api.post('/api/admin/email', { action: 'weekly-test' }).then(function (r) {
              if (r.ok) VX.toast('Test weekly summary sent to ' + ((r.data && r.data.to) || []).join(', ') + ' ✓', 'ok');
              else VX.toast(r.error === 'validation_error' ? 'Resend refused it: check that the sender’s domain is verified in Resend.' : 'Not sent: ' + r.message, 'bad');
            });
          } })));
      });
      var weeklyStatus = h('div'), comebackStatus = h('div.b-weekly');
      var toInput = ui.input({ placeholder: 'Every Owner', 'aria-label': 'Who gets the weekly summary', value: (m.weeklyTo || []).join(', '), maxlength: 600 });
      toInput.addEventListener('change', function () {
        m.weeklyTo = cleanEmails(toInput.value);
        toInput.value = m.weeklyTo.join(', ');
        touch();
      });
      var weeklyExtra = h('div.b-weekly',
        ui.field('Send the weekly summary to', toInput, 'Email addresses, separated by commas (at most 10). Empty sends it to every Owner.'),
        weeklyStatus);
      weeklyExtra.hidden = !m.weeklySummary;
      var list = h('div', EMAILS.map(function (x) {
        var row = ui.switchRow(x.title, x.desc, m[x.key], function (on) {
          m[x.key] = on;
          if (x.key === 'weeklySummary') weeklyExtra.hidden = !on;
          touch();
        });
        return x.key === 'weeklySummary' ? h('div', row, weeklyExtra) : x.key === 'comeback' ? h('div', row, comebackStatus) : row;
      }));
      list.hidden = !m.enabled;
      return [
        status,
        ui.switchRow('Send account emails', 'Off stops every email below.', m.enabled, function (on) { m.enabled = on; list.hidden = !on; touch(); }),
        list
      ];
    }
  };

  VX.settingsPage({
    id: 'notification-rules', title: 'Notification Rules', group: 'Notifications', icon: 'bell', order: 4,
    desc: 'How often people may get a notification, when not to send, which kinds are allowed, the automatic ones, and account emails.',
    sections: [rules, auto, emails]
  });
})();
