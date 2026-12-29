/* VinaX console — Feature Use: how many people use each part of the app.
 * Route: GET /api/admin/analytics?view=features&days= (stats_features, schema 37).
 * One mark per device, feature and day, from people who share usage. */
(function () {
  'use strict';
  var VX = window.VX, h = VX.h, ui = VX.ui, fmt = VX.fmt, arr = VX.arr, obj = VX.obj, num = VX.num;
  var NAMES = {
    flow: ['Flow', 'The swipe feed'], puzzle: ['Daily Puzzle', 'Played a day'], karaoke: ['Karaoke', 'Opened it'], disco: ['Disco lights', 'Opened it'],
    listenTogether: ['Listen Together', 'Started or joined a room'], party: ['Planned parties', 'Opened a party’s page'], drive: ['Drive Mode', 'Opened it'], radio: ['Radio', 'Opened it'],
    lyrics: ['Lyrics', 'Opened a song’s lyrics'], downloads: ['Downloads', 'Opened their downloads'], podcasts: ['Podcasts', 'Opened them'], recap: ['Recap', 'Opened theirs'], search: ['Search', 'Opened it'], friends: ['Friends', 'Opened a profile']
  };
  VX.featureName = function (id) { return (NAMES[id] || [fmt.label(id)])[0]; };
  function pct(a, b) { return b ? Math.round(num(a) / num(b) * 100) + '%' : '—'; }
  function change(r) {
    var was = num(r.before), is = num(r.people);
    if (!was) return h('span.muted', is ? 'New' : '—');
    var d = Math.round((is - was) / was * 100);
    return ui.pill((d > 0 ? '+' : '') + d + '%', d > 0 ? 'ok' : d < 0 ? 'warn' : null);
  }

  VX.page({
    id: 'feature-use', title: 'Feature Use', group: 'People', icon: 'grid', order: 11, range: true,
    desc: 'How many people use each part of the app, and whether it is growing.',
    keywords: 'usage features popular flow puzzle karaoke disco lyrics downloads adoption',
    render: function (host, ctx) {
      return ui.load(host, function () {
        return VX.api.get('/api/admin/analytics', { view: 'features', days: ctx.range.days }).then(function (res) {
          return !res.ok && res.error === 'db_update_needed' ? { ok: true, status: res.status, data: { data: {} } } : res;
        });
      }, function (d) {
        var gate = ui.gate(d, ctx);
        if (gate) return gate;
        var data = obj(d.data), rows = arr(data.features).filter(function (r) { return num(r.people) || num(r.before); }), active = num(data.active);
        var top = rows.slice().sort(function (a, b) { return num(b.people) - num(a.people); });
        var line = arr(data.timeline), lead = top.slice(0, 4);
        return [
          data.since ? h('p.muted.small', 'Counted since ' + fmt.date(data.since) + ', from people who share usage. A person counts once a day for each feature.') : null,
          ui.card({ title: 'People each day', sub: 'The four most used', body: ui.chart({ type: 'line', labels: line.map(function (x) { return fmt.day(x.day); }), series: lead.map(function (r) { return { name: VX.featureName(r.feature), values: line.map(function (x) { return num(obj(x.counts)[r.feature]); }) }; }), empty: 'Nothing counted yet', emptyHint: 'The numbers start when people open the updated app.' }) }),
          ui.card({ title: 'Every feature', sub: active ? 'Out of ' + fmt.plural(active, 'person', 'people') + ' who used VinaX in this time' : null, pad: false, body: ui.dataTable({
            columns: [
              { key: 'feature', label: 'Feature', always: true, sortVal: function (r) { return VX.featureName(r.feature); }, render: function (r) { return h('div', h('div.cell-main', VX.featureName(r.feature)), h('div.cell-sub', (NAMES[r.feature] || ['', ''])[1])); } },
              { key: 'people', label: 'People', align: 'right', render: function (r) { return fmt.num(r.people); } },
              { key: 'share', label: 'Of everyone', align: 'right', sortVal: function (r) { return num(r.people); }, render: function (r) { return pct(r.people, active); } },
              { key: 'uses', label: 'Days used', align: 'right', render: function (r) { return fmt.num(r.uses); } },
              { key: 'before', label: 'Against the time before', align: 'right', render: change }
            ],
            rows: top, rowId: function (r) { return String(r.feature); }, sortKey: 'people', exportName: 'vinax-feature-use', search: false,
            empty: { title: 'Nothing counted yet', hint: 'The numbers start when people open the updated app.' }
          }) })
        ];
      });
    }
  });
})();
