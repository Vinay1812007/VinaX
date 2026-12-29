/* VinaX console — Email Results: did the emails arrive?
 * Route: GET /api/admin/email-results. Asked from the email service when the
 * page opens (its newest 500 emails); nothing is stored. */
(function () {
  'use strict';
  var VX = window.VX, h = VX.h, ui = VX.ui, fmt = VX.fmt, arr = VX.arr, obj = VX.obj, num = VX.num;
  var KIND = { welcome: 'Welcome', newSignIn: 'New sign-in', code: 'Sign-in codes', comeback: 'After a month away', adminInvite: 'Console invitations', weeklySummary: 'Weekly summary', message: 'Written by an owner', test: 'Tests' };
  var WHAT = { bounced: ['Did not arrive', 'bad'], spam: ['Marked as spam', 'bad'], failed: ['Not sent', 'warn'] };
  var WHY = {
    not_configured: ['Email is not set up', 'Add the email key on the server first (RESEND_API_KEY).'],
    restricted: ['The email key may only send', 'Reading results needs a key with full access. Make one in Resend, put it in RESEND_API_KEY on the server, and open this page again. Emails keep going out as they are.'],
    unavailable: ['The email service did not answer', 'Try again in a minute.']
  };
  function pct(a, b) { return num(b) ? (Math.round(num(a) / num(b) * 1000) / 10) + '%' : '—'; }

  VX.page({
    id: 'email-results', title: 'Email Results', group: 'Notifications', icon: 'mail', order: 8,
    desc: 'How many emails arrived, which addresses did not work, and who marked one as spam.',
    keywords: 'email delivered bounced spam complaint opened results',
    render: function (host, ctx) {
      return ui.load(host, function () { return VX.api.get('/api/admin/email-results', null, { fresh: true }); }, function (d) {
        var gate = ui.gate(d, ctx);
        if (gate) return gate;
        if (d.state && d.state !== 'ok') { var w = WHY[d.state] || WHY.unavailable; return ui.card({ title: w[0], tone: 'warn', body: h('p', w[1]) }); }
        var t = obj(d.totals), days = arr(d.days);
        var cols = function (first) {
          return [first].concat([['sent', 'Sent'], ['delivered', 'Arrived'], ['bounced', 'Did not arrive'], ['spam', 'Spam'], ['waiting', 'On the way']].map(function (c) { return { key: c[0], label: c[1], align: 'right', render: function (r) { return fmt.num(num(r[c[0]])); } }; }));
        };
        return [
          d.from ? h('p.muted.small', 'The newest ' + fmt.plural(num(t.sent), 'email') + ', since ' + fmt.date(d.from) + (d.more ? '. Older ones are not counted.' : '.')) : null,
          ui.stats([
            { label: 'Arrived', value: pct(t.delivered, t.sent), sub: fmt.num(num(t.delivered)) + ' of ' + fmt.num(num(t.sent)), info: 'The other mail service took the email. It may still have gone to a spam folder.' },
            { label: 'Did not arrive', value: fmt.num(num(t.bounced)), sub: pct(t.bounced, t.sent), tone: num(t.sent) && num(t.bounced) / num(t.sent) > 0.04 ? 'bad' : null, info: 'The address does not exist or its mailbox refused. Above 4% mail services start to distrust the sender.' },
            { label: 'Marked as spam', value: fmt.num(num(t.spam)), sub: pct(t.spam, t.sent), tone: num(t.sent) && num(t.spam) / num(t.sent) > 0.0008 ? 'bad' : null, info: 'The person pressed “spam”. Above 0.08% mail services start to distrust the sender.' },
            { label: 'On the way', value: fmt.num(num(t.waiting)), info: 'Sent, with no answer yet.' }
          ]),
          ui.card({ title: 'Emails each day', body: ui.chart({ type: 'bar', stacked: true, labels: days.map(function (x) { return fmt.day(x.day); }), series: [{ name: 'Arrived', values: days.map(function (x) { return num(x.delivered); }) }, { name: 'Did not arrive', values: days.map(function (x) { return num(x.bounced) + num(x.failed); }) }], empty: 'No emails yet' }) }),
          ui.card({ title: 'By kind', sub: 'Told apart by their subject', pad: false, body: ui.dataTable({ columns: cols({ key: 'kind', label: 'Email', always: true, render: function (r) { return KIND[r.kind] || fmt.label(r.kind); } }), rows: arr(d.kinds), rowId: function (r) { return String(r.kind); }, sortKey: 'sent', exportName: 'vinax-email-results', search: false, empty: { title: 'No emails yet' } }) }),
          ui.card({ title: 'Emails that went wrong', sub: 'Check the address with the person, or stop writing to it.', pad: false, body: ui.dataTable({
            columns: [
              { key: 'to', label: 'To', always: true },
              { key: 'what', label: 'What happened', render: function (r) { var w = WHAT[r.what] || ['Not sent', 'warn']; return ui.pill(w[0], w[1]); } },
              { key: 'subject', label: 'Email', render: function (r) { return fmt.trunc(r.subject, 60); } },
              { key: 'at', label: 'When', nowrap: true, render: function (r) { return ui.ago(r.at); } }
            ],
            rows: arr(d.problems), rowId: function (r) { return r.to + r.at; }, sortKey: 'at', exportName: 'vinax-email-problems', search: false,
            empty: { title: 'Every email arrived', hint: 'An address that refuses an email shows here.' }
          }) })
        ];
      });
    }
  });
})();
